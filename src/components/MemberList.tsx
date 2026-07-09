import type { Room } from "matrix-js-sdk";
import { nickColor } from "../format";

/** Wie viele Nicks maximal gerendert werden (Telegram-Gruppen können riesig sein) */
const MEMBER_CAP = 400;

/**
 * IRC-Nickliste: rechte Spalte mit den Mitgliedern des Raums.
 * Präfixe nach Power-Level wie im IRC: @ (Op, PL ≥ 100), + (Voice, PL ≥ 50).
 */
export function MemberList({
  room,
  onUserClick,
}: {
  room: Room;
  onUserClick: (userId: string) => void;
}) {
  const members = room
    .getJoinedMembers()
    .sort((a, b) => b.powerLevel - a.powerLevel || a.name.localeCompare(b.name));
  const shown = members.slice(0, MEMBER_CAP);

  return (
    <aside className="memberlist">
      <div className="memberlist-header">users ({members.length})</div>
      {shown.map((m) => (
        <button
          key={m.userId}
          className="memberitem"
          title={`${m.userId} (PL ${m.powerLevel})`}
          onClick={() => onUserClick(m.userId)}
        >
          <span className="memberprefix">
            {m.powerLevel >= 100 ? "@" : m.powerLevel >= 50 ? "+" : " "}
          </span>
          <span className="membername" style={{ color: nickColor(m.userId) }}>
            {m.name}
          </span>
        </button>
      ))}
      {members.length > shown.length && (
        <div className="memberitem dim">… and {members.length - shown.length} more</div>
      )}
    </aside>
  );
}
