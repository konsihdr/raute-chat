import { useEffect } from "react";
import type { MatrixClient, Room } from "matrix-js-sdk";
import { nickColor } from "../format";

/**
 * Kleines User-Overlay (Klick auf einen Nick): Anzeigename, Matrix-ID,
 * Power-Level im aktuellen Raum, Absprung in den Privatchat.
 */
export function UserInfo({
  client,
  userId,
  room,
  onClose,
  onOpenDM,
}: {
  client: MatrixClient;
  userId: string;
  room: Room | null;
  onClose: () => void;
  onOpenDM: (userId: string) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const member = room?.getMember(userId) ?? null;
  const name = member?.name ?? client.getUser(userId)?.displayName ?? userId;
  const isMe = userId === client.getUserId();

  return (
    <div className="overlay" onClick={onClose}>
      <div className="infobox" onClick={(e) => e.stopPropagation()}>
        <div className="infobox-title">
          *** <span style={{ color: nickColor(userId) }}>{name}</span> ***
          <span className="spacer" />
          <button className="linkbtn" onClick={onClose}>
            close [esc]
          </button>
        </div>
        <div className="inforow">
          <span className="infolabel">matrix id</span>
          <span className="infovalue">{userId}</span>
        </div>
        {member && (
          <div className="inforow">
            <span className="infolabel">power level</span>
            <span className="infovalue">
              {member.powerLevel}
              {member.powerLevel >= 100 ? " (@ op)" : member.powerLevel >= 50 ? " (+ voice)" : ""}
            </span>
          </div>
        )}
        {!isMe && (
          <div className="inforow">
            <span className="infolabel" />
            <span className="infovalue">
              <button className="linkbtn" onClick={() => onOpenDM(userId)}>
                [private message]
              </button>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
