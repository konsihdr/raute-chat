import { useEffect, useState } from "react";
import { EventType, type MatrixClient, type Room } from "matrix-js-sdk";
import { roomLabel } from "../format";
import { ALL_NETWORKS, autoNetwork, getNetworkOverride, setNetworkOverride } from "../network";

function stateContent(room: Room, type: EventType | string): Record<string, unknown> {
  return room.currentState.getStateEvents(type as EventType, "")?.getContent() ?? {};
}

/** Rauminfo-Overlay (/info): das Wichtigste auf einen Blick, IRC-nüchtern. */
export function RoomInfo({
  client,
  room,
  onChange,
  onClose,
}: {
  client: MatrixClient;
  room: Room;
  /** nach einer Netzwerk-Änderung: Neu-Rendern anstoßen (Sidebar + dieses Panel) */
  onChange: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const encryption = stateContent(room, EventType.RoomEncryption).algorithm as string | undefined;
  const auto = autoNetwork(client, room);
  const override = getNetworkOverride(room.roomId);
  const me = room.getMember(client.getUserId() ?? "");
  const rows: [string, string][] = [
    ["name", room.name || "—"],
    ["alias", room.getCanonicalAlias() ?? "—"],
    ["room id", room.roomId],
    ["encryption", encryption ? `yes — ${encryption}` : "no"],
    ["members", String(room.getJoinedMemberCount())],
    ["your power", String(me?.powerLevel ?? 0)],
    ["join rule", String(stateContent(room, EventType.RoomJoinRules).join_rule ?? "?")],
    ["history", String(stateContent(room, EventType.RoomHistoryVisibility).history_visibility ?? "?")],
    ["room version", String(stateContent(room, EventType.RoomCreate).room_version ?? "1")],
  ];
  const topic = stateContent(room, EventType.RoomTopic).topic as string | undefined;

  const [status, setStatus] = useState<string | null>(null);

  // Übergeordnete Space(s): aus m.space.parent des Raums (findet auch Spaces,
  // in denen man NICHT Mitglied ist — der einzige Weg, sie überhaupt zu
  // entdecken) und rückwärts aus beigetretenen Spaces, die den Raum als Kind
  // führen.
  const parentSpaces = (() => {
    const found = new Map<string, { id: string; name?: string; via: string[]; joined: boolean }>();
    for (const ev of room.currentState.getStateEvents(EventType.SpaceParent)) {
      const id = ev.getStateKey();
      const via = ev.getContent().via as string[] | undefined;
      if (!id || !Array.isArray(via) || via.length === 0) continue; // leerer Content = entfernt
      const sp = client.getRoom(id);
      found.set(id, { id, name: sp?.name, via, joined: sp?.getMyMembership() === "join" });
    }
    for (const sp of client.getRooms()) {
      if (!sp.isSpaceRoom() || sp.getMyMembership() !== "join" || found.has(sp.roomId)) continue;
      const listsRoom = sp.currentState
        .getStateEvents(EventType.SpaceChild)
        .some((ev) => ev.getStateKey() === room.roomId && Array.isArray(ev.getContent().via));
      if (listsRoom) found.set(sp.roomId, { id: sp.roomId, name: sp.name, via: [], joined: true });
    }
    return [...found.values()];
  })();

  const joinSpace = async (id: string, via: string[]) => {
    try {
      setStatus(`joining ${id} …`);
      await client.joinRoom(id, { viaServers: via });
      setStatus("joined — open with /space");
      onChange();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="infobox" onClick={(e) => e.stopPropagation()}>
        <div className="infobox-title">
          *** {roomLabel(room)} ***
          <span className="spacer" />
          <button className="linkbtn" onClick={onClose}>
            close [esc]
          </button>
        </div>
        {rows.map(([label, value]) => (
          <div key={label} className="inforow">
            <span className="infolabel">{label}</span>
            <span className="infovalue">{value}</span>
          </div>
        ))}
        {parentSpaces.length === 0 ? (
          <div className="inforow">
            <span className="infolabel">space</span>
            <span className="infovalue">—</span>
          </div>
        ) : (
          parentSpaces.map((sp) => (
            <div key={sp.id} className="inforow">
              <span className="infolabel">space</span>
              <span className="infovalue">
                {sp.name ?? sp.id}
                {sp.joined ? (
                  <span className="dim"> — joined (/space)</span>
                ) : (
                  <>
                    {" "}
                    <button className="linkbtn" onClick={() => void joinSpace(sp.id, sp.via)}>
                      [join]
                    </button>
                  </>
                )}
              </span>
            </div>
          ))
        )}
        {status && (
          <div className="inforow">
            <span className="infolabel" />
            <span className="infovalue dim">-!- {status}</span>
          </div>
        )}
        <div className="inforow">
          <span className="infolabel">network</span>
          <span className="infovalue">
            <select
              className="net-select"
              value={override}
              onChange={(e) => {
                setNetworkOverride(room.roomId, e.target.value);
                onChange();
              }}
              title="assign this room's messenger network manually (used for grouping/sorting)"
            >
              <option value="">auto{auto ? ` → ${auto.label}` : " → Matrix (eigener Server)"}</option>
              <option value="matrix">Matrix (eigener Server)</option>
              {ALL_NETWORKS.map((n) => (
                <option key={n.key} value={n.key}>
                  {n.label}
                </option>
              ))}
            </select>
          </span>
        </div>
        {topic && (
          <div className="inforow">
            <span className="infolabel">topic</span>
            <span className="infovalue">{topic}</span>
          </div>
        )}
      </div>
    </div>
  );
}
