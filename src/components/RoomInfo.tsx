import { useEffect } from "react";
import { EventType, type MatrixClient, type Room } from "matrix-js-sdk";
import { roomLabel } from "../format";
import { roomNetwork } from "../network";

function stateContent(room: Room, type: EventType | string): Record<string, unknown> {
  return room.currentState.getStateEvents(type as EventType, "")?.getContent() ?? {};
}

/** Rauminfo-Overlay (/info): das Wichtigste auf einen Blick, IRC-nüchtern. */
export function RoomInfo({
  client,
  room,
  onClose,
}: {
  client: MatrixClient;
  room: Room;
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
  const net = roomNetwork(client, room);
  const me = room.getMember(client.getUserId() ?? "");
  const rows: [string, string][] = [
    ["name", room.name || "—"],
    ["alias", room.getCanonicalAlias() ?? "—"],
    ["room id", room.roomId],
    ["network", net ? net.label : "Matrix (eigener Server)"],
    ["encryption", encryption ? `yes — ${encryption}` : "no"],
    ["members", String(room.getJoinedMemberCount())],
    ["your power", String(me?.powerLevel ?? 0)],
    ["join rule", String(stateContent(room, EventType.RoomJoinRules).join_rule ?? "?")],
    ["history", String(stateContent(room, EventType.RoomHistoryVisibility).history_visibility ?? "?")],
    ["room version", String(stateContent(room, EventType.RoomCreate).room_version ?? "1")],
  ];
  const topic = stateContent(room, EventType.RoomTopic).topic as string | undefined;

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
