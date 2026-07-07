import type { Room } from "matrix-js-sdk";
import { roomLabel } from "../format";

interface Props {
  rooms: Room[];
  selectedRoomId: string | null;
  onSelect: (roomId: string) => void;
  onAcceptInvite: (roomId: string) => void;
}

export function RoomList({ rooms, selectedRoomId, onSelect, onAcceptInvite }: Props) {
  const joined = rooms
    .filter((r) => r.getMyMembership() === "join")
    .sort((a, b) => roomLabel(a).localeCompare(roomLabel(b)));
  const invites = rooms.filter((r) => r.getMyMembership() === "invite");

  return (
    <nav className="roomlist">
      <div className="roomlist-header">channels ({joined.length})</div>
      {joined.map((room) => {
        const unread = room.getUnreadNotificationCount() ?? 0;
        const classes = [
          "roomitem",
          room.roomId === selectedRoomId ? "selected" : "",
          unread > 0 ? "unread" : "",
        ]
          .filter(Boolean)
          .join(" ");
        return (
          <button key={room.roomId} className={classes} onClick={() => onSelect(room.roomId)} title={room.roomId}>
            <span className="roomitem-name">{roomLabel(room)}</span>
            {unread > 0 && <span className="badge">{unread}</span>}
          </button>
        );
      })}
      {invites.length > 0 && (
        <>
          <div className="roomlist-header">invites</div>
          {invites.map((room) => (
            <button
              key={room.roomId}
              className="roomitem invite"
              onClick={() => onAcceptInvite(room.roomId)}
              title="click to accept the invite"
            >
              <span className="roomitem-name">{roomLabel(room)}</span>
              <span className="badge">+</span>
            </button>
          ))}
        </>
      )}
    </nav>
  );
}
