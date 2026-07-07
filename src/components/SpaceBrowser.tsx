import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { HierarchyRoom, MatrixClient, Room } from "matrix-js-sdk";
import { errorMessage } from "../matrix";

interface Props {
  client: MatrixClient;
  space: Room;
  /** Beigetretenen Raum im Client öffnen (schließt den Browser) */
  onSelectRoom: (roomId: string) => void;
  onClose: () => void;
}

/**
 * Space-Browser über die Hierarchy-API (wie Elements "Space erkunden"):
 * zeigt den kompletten Baum eines Space inkl. Subspaces und Räumen,
 * denen man noch nicht beigetreten ist — mit Mitgliederzahl, Topic
 * und direktem [join] (mit via-Servern aus dem m.space.child-Event).
 */
export function SpaceBrowser({ client, space, onSelectRoom, onClose }: Props) {
  const [rooms, setRooms] = useState<HierarchyRoom[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    setRooms(null);
    setError(null);
    try {
      const all: HierarchyRoom[] = [];
      let from: string | undefined;
      do {
        const res = await client.getRoomHierarchy(space.roomId, 100, undefined, false, from);
        all.push(...res.rooms);
        from = res.next_batch;
      } while (from && all.length < 1000);
      setRooms(all);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [client, space.roomId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const join = async (child: HierarchyRoom, via: string[]) => {
    setBusy((prev) => new Set(prev).add(child.room_id));
    try {
      await client.joinRoom(child.room_id, { viaServers: via });
      setStatus(`joined ${label(child)}`);
      setTick((t) => t + 1);
    } catch (e) {
      setStatus(`join failed: ${errorMessage(e)}`);
    } finally {
      setBusy((prev) => {
        const next = new Set(prev);
        next.delete(child.room_id);
        return next;
      });
    }
  };

  let tree: ReactNode = null;
  if (rooms) {
    const byId = new Map(rooms.map((r) => [r.room_id, r]));
    const root = byId.get(space.roomId);
    // verhindert Zyklen und doppelte Einträge, wenn Räume in mehreren Subspaces hängen
    const visited = new Set([space.roomId]);

    const renderChildren = (parent: HierarchyRoom, depth: number): ReactNode =>
      parent.children_state.map((rel) => {
        const child = byId.get(rel.state_key);
        if (!child || visited.has(child.room_id)) return null;
        visited.add(child.room_id);
        const via = rel.content.via ?? [];

        if (child.room_type === "m.space") {
          return (
            <div key={child.room_id}>
              <div className="sb-space" style={{ paddingLeft: depth * 16 }}>
                = {child.name ?? label(child)} =
              </div>
              {renderChildren(child, depth + 1)}
            </div>
          );
        }

        const joined = client.getRoom(child.room_id)?.getMyMembership() === "join";
        return (
          <div key={child.room_id} className="sb-row" style={{ paddingLeft: depth * 16 }}>
            {rel.content.suggested && <span className="sb-sugg" title="suggested">★</span>}
            {joined ? (
              <button className="linkbtn sb-name sb-joined" onClick={() => onSelectRoom(child.room_id)}>
                {label(child)}
              </button>
            ) : (
              <span className="sb-name">{label(child)}</span>
            )}
            <span className="dim">({child.num_joined_members})</span>
            {child.join_rule && child.join_rule !== "public" && (
              <span className="dim">[{child.join_rule}]</span>
            )}
            {child.topic && <span className="sb-topic dim">— {child.topic}</span>}
            {!joined && (
              <button
                className="linkbtn"
                disabled={busy.has(child.room_id)}
                onClick={() => void join(child, via)}
              >
                {busy.has(child.room_id) ? "[joining …]" : "[join]"}
              </button>
            )}
          </div>
        );
      });

    tree = root ? (
      renderChildren(root, 0)
    ) : (
      <p className="dim">space not found in hierarchy response</p>
    );
  }

  return (
    <div
      className="overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="spacebrowser">
        <div className="sb-header">
          <span className="sb-title">*** browse space: {space.name} ***</span>
          <span className="spacer" />
          <button className="linkbtn" onClick={() => void load()}>
            [reload]
          </button>
          <button className="linkbtn" onClick={onClose}>
            close [esc]
          </button>
        </div>
        {status && <div className="sb-status">-!- {status}</div>}
        <div className="sb-list">
          {error && <p className="loginerror">-!- {error}</p>}
          {!rooms && !error && <p className="dim">loading hierarchy …</p>}
          {tree}
        </div>
      </div>
    </div>
  );
}

/** IRC-Stil: Alias vor Name vor Raum-ID */
function label(room: HierarchyRoom): string {
  return room.canonical_alias?.split(":")[0] ?? room.name ?? room.room_id;
}
