import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { EventType, MsgType, RelationType, type MatrixClient, type MatrixEvent, type Room } from "matrix-js-sdk";
import { formatTime, nickColor } from "../format";
import type { MediaContent } from "../media";
import type { Settings } from "../settings";
import { Lightbox, MediaLink, MxcImage } from "./MxcMedia";
import { linkify } from "../linkify";

export interface ReplyTarget {
  eventId: string;
  senderId: string;
  nick: string;
  excerpt: string;
}

interface Props {
  client: MatrixClient;
  room: Room;
  settings: Settings;
  onUserClick: (userId: string) => void;
  onReply: (target: ReplyTarget) => void;
}

const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🎉"];

/** Einzeiler-Auszug für Reply-Zitate */
function excerptOf(text: string): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > 80 ? `${oneLine.slice(0, 80)}…` : oneLine;
}

export function MessageLog({ client, room, settings, onUserClick, onReply }: Props) {
  const logRef = useRef<HTMLDivElement>(null);
  // true = am unteren Ende "festkleben", solange der Nutzer nicht hochscrollt
  const stickRef = useRef(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  // Event-ID, für die gerade die Schnell-Emoji-Auswahl offen ist
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  // Index in die Bilderliste des Raums, wenn die Lightbox offen ist
  const [lightbox, setLightbox] = useState<number | null>(null);
  const me = client.getUserId() ?? "";

  const events = room.getLiveTimeline().getEvents();

  // "new messages"-Trennlinie: die Leseposition beim Öffnen des Raums EINMAL
  // festhalten (ignoreSynthetic=true → der servergestützte Stand vom letzten
  // Besuch, nicht die gerade automatisch gesendete Lese-Quittung), damit die
  // Linie stehen bleibt, während man liest. Wird bei Raumwechsel neu gesetzt.
  const readBoundaryRef = useRef<{ roomId: string | null; eventId: string | null }>({
    roomId: null,
    eventId: null,
  });
  if (readBoundaryRef.current.roomId !== room.roomId) {
    readBoundaryRef.current = { roomId: room.roomId, eventId: room.getEventReadUpTo(me, true) };
  }
  // Index der ersten ungelesenen (= neuen) Nachricht. Nur wenn die Grenze im
  // geladenen Fenster liegt und nicht schon die letzte Nachricht ist —
  // liegt sie noch weiter oben, holt "load older" sie herein und die Linie
  // erscheint dann. Kein Treffer → keine Linie (konservativ).
  const boundaryId = readBoundaryRef.current.eventId;
  let firstUnreadIndex = -1;
  if (boundaryId) {
    const bi = events.findIndex((e) => e.getId() === boundaryId);
    if (bi !== -1 && bi < events.length - 1) firstUnreadIndex = bi + 1;
  }
  let dividerPlaced = false;

  // Edits (m.replace): Ziel-Event → jüngstes Replacement. Die Replacement-
  // Events selbst werden nicht gerendert, das Ziel zeigt den neuen Inhalt.
  const replacements = new Map<string, MatrixEvent>();
  for (const ev of events) {
    if (ev.isRedacted()) continue;
    const rel = ev.getContent()["m.relates_to"] as
      | { rel_type?: string; event_id?: string }
      | undefined;
    if (rel?.rel_type !== RelationType.Replace || !rel.event_id) continue;
    const prev = replacements.get(rel.event_id);
    if (!prev || ev.getTs() >= prev.getTs()) replacements.set(rel.event_id, ev);
  }

  // Bilder des Raums (in Timeline-Reihenfolge) für die Lightbox-Navigation
  const images: MediaContent[] = [];
  const imageIndex = new Map<string, number>();
  for (const ev of events) {
    if (ev.isRedacted()) continue;
    const isImage =
      (ev.getType() === EventType.RoomMessage && ev.getContent().msgtype === MsgType.Image) ||
      ev.getType() === EventType.Sticker;
    if (!isImage) continue;
    const id = ev.getId();
    if (!id) continue;
    imageIndex.set(id, images.length);
    images.push((replacements.get(id)?.getContent()["m.new_content"] ?? ev.getContent()) as MediaContent);
  }

  // Reaktionen (m.annotation) aus der geladenen Timeline aggregieren:
  // Ziel-Event → Emoji → Reaktions-Events
  const reactions = new Map<string, Map<string, MatrixEvent[]>>();
  for (const ev of events) {
    if (ev.getType() !== EventType.Reaction || ev.isRedacted()) continue;
    const rel = ev.getContent()["m.relates_to"] as
      | { rel_type?: string; event_id?: string; key?: string }
      | undefined;
    if (rel?.rel_type !== RelationType.Annotation || !rel.event_id || !rel.key) continue;
    const perKey = reactions.get(rel.event_id) ?? new Map<string, MatrixEvent[]>();
    perKey.set(rel.key, [...(perKey.get(rel.key) ?? []), ev]);
    reactions.set(rel.event_id, perKey);
  }

  const toggleReaction = (targetId: string, key: string, existing?: MatrixEvent[]) => {
    setPickerFor(null);
    const mine = existing?.find((e) => e.getSender() === me);
    if (mine?.getId()) {
      void client.redactEvent(room.roomId, mine.getId()!);
    } else {
      void client.sendEvent(room.roomId, EventType.Reaction, {
        "m.relates_to": { rel_type: RelationType.Annotation, event_id: targetId, key },
      });
    }
  };

  useEffect(() => {
    stickRef.current = true;
    setLightbox(null);
    setPickerFor(null);
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [room.roomId]);

  useEffect(() => {
    const el = logRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [events.length]);

  const onScroll = () => {
    const el = logRef.current;
    if (!el) return;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  };

  const loadOlder = async () => {
    setLoadingOlder(true);
    try {
      await client.scrollback(room, 50);
    } finally {
      setLoadingOlder(false);
    }
  };

  return (
    <div className="log" ref={logRef} onScroll={onScroll}>
      <button className="linkbtn loadolder" onClick={loadOlder} disabled={loadingOlder}>
        {loadingOlder ? "loading …" : "— load older messages —"}
      </button>
      {events.map((ev, idx) => {
        // Replacement-Events selbst überspringen — ihr Inhalt erscheint im Ziel
        const evRel = ev.getContent()["m.relates_to"] as { rel_type?: string } | undefined;
        if (evRel?.rel_type === RelationType.Replace) return null;
        const replacement = ev.getId() ? replacements.get(ev.getId()!) : undefined;
        const line = renderEvent(ev, room, client, settings, {
          replacement,
          openImage: ev.getId() && imageIndex.has(ev.getId()!)
            ? () => setLightbox(imageIndex.get(ev.getId()!)!)
            : undefined,
          onUserClick,
        });
        if (!line) return null;
        const key = ev.getId() ?? `${ev.getTs()}-${ev.getSender()}`;
        const id = ev.getId();
        const reactable = id && ["msg", "action", "notice"].includes(line.className.split(" ")[0]);
        const perKey = id ? reactions.get(id) : undefined;
        // Trennlinie vor die erste sichtbare neue Nachricht setzen (einmal).
        const showDivider = !dividerPlaced && firstUnreadIndex >= 0 && idx >= firstUnreadIndex;
        if (showDivider) dividerPlaced = true;
        return (
          <Fragment key={key}>
            {showDivider && (
              <div className="unreadline">
                <span>new messages</span>
              </div>
            )}
            <div className={`line ${line.className}`}>
            <span className="ts">{formatTime(ev.getTs())}</span> {line.body}
            {replacement && <span className="dim"> (edited)</span>}
            {reactable && (
              <>
                {perKey &&
                  [...perKey.entries()].map(([emoji, list]) => (
                    <button
                      key={emoji}
                      className={list.some((e) => e.getSender() === me) ? "reaction mine" : "reaction"}
                      title={list.map((e) => room.getMember(e.getSender() ?? "")?.name ?? e.getSender()).join(", ")}
                      onClick={() => toggleReaction(id, emoji, list)}
                    >
                      {emoji} {list.length}
                    </button>
                  ))}
                <button
                  className="reactbtn"
                  title="react"
                  onClick={() => setPickerFor(pickerFor === id ? null : id)}
                >
                  [+]
                </button>
                <button
                  className="reactbtn"
                  title="reply"
                  onClick={() =>
                    onReply({
                      eventId: id,
                      senderId: ev.getSender() ?? "",
                      nick: room.getMember(ev.getSender() ?? "")?.name ?? ev.getSender() ?? "?",
                      excerpt: excerptOf(
                        String(
                          (replacement?.getContent()["m.new_content"] as { body?: string } | undefined)?.body ??
                            ev.getContent().body ??
                            "",
                        ),
                      ),
                    })
                  }
                >
                  [↩]
                </button>
                {pickerFor === id &&
                  QUICK_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      className="reaction"
                      onClick={() => toggleReaction(id, emoji, perKey?.get(emoji))}
                    >
                      {emoji}
                    </button>
                  ))}
              </>
            )}
            </div>
          </Fragment>
        );
      })}
      {lightbox !== null && (
        <Lightbox
          client={client}
          images={images}
          index={lightbox}
          onClose={() => setLightbox(null)}
          onNavigate={setLightbox}
        />
      )}
    </div>
  );
}

/**
 * Übersetzt ein Matrix-Event in eine IRC-Zeile:
 *   <nick> text        normale Nachricht
 *   * nick text        /me-Action
 *   -nick- text        Notice (Bots)
 *   --> / <--          Join / Leave
 *   ***                Status (Topic, Umbenennung, …)
 * null = Event wird nicht angezeigt.
 */
function renderEvent(
  ev: MatrixEvent,
  room: Room,
  client: MatrixClient,
  settings: Settings,
  extras: {
    replacement?: MatrixEvent;
    openImage?: () => void;
    onUserClick?: (userId: string) => void;
  } = {},
): { className: string; body: ReactNode } | null {
  if (ev.isRedacted()) return null;

  const type = ev.getType();
  const sender = ev.getSender() ?? "?";
  const nick = room.getMember(sender)?.name ?? sender;
  const color = nickColor(sender);
  const nickClick = extras.onUserClick ? () => extras.onUserClick!(sender) : undefined;

  // Nach erfolgreicher Entschlüsselung liefert getType() den Klartext-Typ,
  // die Branches unten greifen dann normal. Hier nur die Fehlerfälle:
  if (ev.isDecryptionFailure()) {
    return {
      className: "system dim",
      body: <>{`-!- unable to decrypt message from ${nick} (missing keys — try /verify)`}</>,
    };
  }
  if (type === EventType.RoomMessageEncrypted) {
    return {
      className: "system dim",
      body: <>{`-!- decrypting message from ${nick} …`}</>,
    };
  }

  if (type === EventType.RoomMessage) {
    // Bei editierten Nachrichten (m.replace) den neuen Inhalt anzeigen
    const content = (extras.replacement?.getContent()["m.new_content"] as
      | Record<string, unknown>
      | undefined) ?? ev.getContent();
    const body = String(content.body ?? "");
    switch (content.msgtype) {
      case MsgType.Emote:
        return {
          className: "action",
          body: (
            <>
              <span className="nickclick" style={{ color }} onClick={nickClick}>{`* ${nick}`}</span>{" "}
              {linkify(body)}
            </>
          ),
        };
      case MsgType.Notice:
        return {
          className: "notice",
          body: (
            <>
              -<span className="nickclick" style={{ color }} onClick={nickClick}>{nick}</span>-{" "}
              {linkify(body)}
            </>
          ),
        };
      case MsgType.Image: {
        // MSC2530: gibt es filename UND davon abweichenden body, ist body die Caption
        const filename = typeof content.filename === "string" ? content.filename : undefined;
        const caption = filename && body && body !== filename ? body : undefined;
        return {
          className: "msg",
          body: (
            <>
              <span className="nick" style={{ color }} onClick={nickClick}>{`<${nick}>`}</span>{" "}
              {settings.inlineImages ? (
                <MxcImage client={client} content={content as MediaContent} onOpen={extras.openImage} />
              ) : (
                <MediaLink
                  client={client}
                  content={content as MediaContent}
                  label={`[image: ${filename ?? body ?? "attachment"}]`}
                />
              )}
              {caption && <span className="caption">{linkify(caption)}</span>}
            </>
          ),
        };
      }
      case MsgType.File:
      case MsgType.Video:
      case MsgType.Audio: {
        const kind = String(content.msgtype).replace("m.", "");
        const filename = typeof content.filename === "string" ? content.filename : undefined;
        const caption = filename && body && body !== filename ? body : undefined;
        return {
          className: "msg",
          body: (
            <>
              <span className="nick" style={{ color }} onClick={nickClick}>{`<${nick}>`}</span>{" "}
              <MediaLink
                client={client}
                content={content as MediaContent}
                label={`[${kind}: ${filename ?? body ?? "attachment"}]`}
              />
              {caption && <span className="caption">{linkify(caption)}</span>}
            </>
          ),
        };
      }
      default: {
        // Rich Reply: Zitat-Fallback ("> …"-Zeilen) strippen und stattdessen
        // eine kompakte ↳-Zeile über der Nachricht zeigen
        const inReplyTo = (
          content["m.relates_to"] as { "m.in_reply_to"?: { event_id?: string } } | undefined
        )?.["m.in_reply_to"]?.event_id;
        let displayBody = body;
        let quote: { nick: string; excerpt: string } | null = null;
        if (inReplyTo) {
          displayBody = body.replace(/^(?:> .*\n?)+\n?/, "");
          const target = room.findEventById(inReplyTo);
          if (target) {
            const tSender = target.getSender() ?? "?";
            quote = {
              nick: room.getMember(tSender)?.name ?? tSender,
              excerpt: excerptOf(String(target.getContent().body ?? "…")),
            };
          }
        }
        return {
          className: "msg",
          body: (
            <>
              {quote && (
                <span className="replyquote">
                  ↳ {quote.nick}: {quote.excerpt}
                </span>
              )}
              <span className="nick" style={{ color }} onClick={nickClick}>{`<${nick}>`}</span>{" "}
              {linkify(displayBody)}
            </>
          ),
        };
      }
    }
  }

  if (type === EventType.Sticker) {
    const content = ev.getContent() as MediaContent;
    return {
      className: "msg",
      body: (
        <>
          <span className="nick" style={{ color }} onClick={nickClick}>{`<${nick}>`}</span>{" "}
          {settings.inlineImages ? (
            <MxcImage client={client} content={content} onOpen={extras.openImage} />
          ) : (
            <MediaLink client={client} content={content} label={`[sticker: ${content.body || "sticker"}]`} />
          )}
        </>
      ),
    };
  }

  if (type === EventType.RoomMember) {
    if (!settings.showMembershipEvents) return null;
    const content = ev.getContent();
    const prev = ev.getPrevContent();
    const target = (content.displayname as string | undefined) ?? ev.getStateKey() ?? "?";
    if (content.membership === "join") {
      if (prev.membership === "join") {
        if (prev.displayname && content.displayname && prev.displayname !== content.displayname) {
          return {
            className: "system",
            body: <>{`*** ${prev.displayname} is now known as ${content.displayname}`}</>,
          };
        }
        return null; // z.B. Avatar-Wechsel — im IRC-Log uninteressant
      }
      return { className: "system join", body: <>{`--> ${target} has joined`}</> };
    }
    if (content.membership === "leave") {
      const left = (prev.displayname as string | undefined) ?? ev.getStateKey() ?? "?";
      if (sender === ev.getStateKey()) {
        return { className: "system part", body: <>{`<-- ${left} has left`}</> };
      }
      return { className: "system part", body: <>{`<-- ${left} was removed by ${nick}`}</> };
    }
    if (content.membership === "ban") {
      return { className: "system part", body: <>{`<-- ${target} was banned by ${nick}`}</> };
    }
    if (content.membership === "invite") {
      return { className: "system", body: <>{`*** ${nick} invited ${target}`}</> };
    }
    return null;
  }

  if (type === EventType.RoomTopic) {
    return {
      className: "system",
      body: <>{`*** ${nick} has set the topic to: ${String(ev.getContent().topic ?? "")}`}</>,
    };
  }

  if (type === EventType.RoomName) {
    return {
      className: "system",
      body: <>{`*** ${nick} has renamed the room to: ${String(ev.getContent().name ?? "")}`}</>,
    };
  }

  if (type === EventType.RoomCreate) {
    return { className: "system dim", body: <>{`*** ${nick} created the room`}</> };
  }

  return null;
}
