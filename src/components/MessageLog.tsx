import { useEffect, useRef, useState, type ReactNode } from "react";
import { EventType, MsgType, type MatrixClient, type MatrixEvent, type Room } from "matrix-js-sdk";
import { formatTime, nickColor } from "../format";
import type { MediaContent } from "../media";
import type { Settings } from "../settings";
import { MediaLink, MxcImage } from "./MxcMedia";

interface Props {
  client: MatrixClient;
  room: Room;
  settings: Settings;
}

export function MessageLog({ client, room, settings }: Props) {
  const logRef = useRef<HTMLDivElement>(null);
  // true = am unteren Ende "festkleben", solange der Nutzer nicht hochscrollt
  const stickRef = useRef(true);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const events = room.getLiveTimeline().getEvents();

  useEffect(() => {
    stickRef.current = true;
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
      {events.map((ev) => {
        const line = renderEvent(ev, room, client, settings);
        if (!line) return null;
        return (
          <div key={ev.getId() ?? `${ev.getTs()}-${ev.getSender()}`} className={`line ${line.className}`}>
            <span className="ts">{formatTime(ev.getTs())}</span> {line.body}
          </div>
        );
      })}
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
): { className: string; body: ReactNode } | null {
  if (ev.isRedacted()) return null;

  const type = ev.getType();
  const sender = ev.getSender() ?? "?";
  const nick = room.getMember(sender)?.name ?? sender;
  const color = nickColor(sender);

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
    const content = ev.getContent();
    const body = String(content.body ?? "");
    switch (content.msgtype) {
      case MsgType.Emote:
        return {
          className: "action",
          body: (
            <>
              <span style={{ color }}>{`* ${nick}`}</span> {body}
            </>
          ),
        };
      case MsgType.Notice:
        return {
          className: "notice",
          body: (
            <>
              -<span style={{ color }}>{nick}</span>- {body}
            </>
          ),
        };
      case MsgType.Image:
        return {
          className: "msg",
          body: (
            <>
              <span className="nick" style={{ color }}>{`<${nick}>`}</span>{" "}
              {settings.inlineImages ? (
                <MxcImage client={client} content={content as MediaContent} />
              ) : (
                <MediaLink client={client} content={content as MediaContent} label={`[image: ${body || "attachment"}]`} />
              )}
            </>
          ),
        };
      case MsgType.File:
      case MsgType.Video:
      case MsgType.Audio: {
        const kind = String(content.msgtype).replace("m.", "");
        return {
          className: "msg",
          body: (
            <>
              <span className="nick" style={{ color }}>{`<${nick}>`}</span>{" "}
              <MediaLink client={client} content={content as MediaContent} label={`[${kind}: ${body || "attachment"}]`} />
            </>
          ),
        };
      }
      default:
        return {
          className: "msg",
          body: (
            <>
              <span className="nick" style={{ color }}>{`<${nick}>`}</span> {body}
            </>
          ),
        };
    }
  }

  if (type === EventType.Sticker) {
    const content = ev.getContent() as MediaContent;
    return {
      className: "msg",
      body: (
        <>
          <span className="nick" style={{ color }}>{`<${nick}>`}</span>{" "}
          {settings.inlineImages ? (
            <MxcImage client={client} content={content} />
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
