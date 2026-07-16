import { useState } from "react";
import { EventType, NotificationCountType, type MatrixClient, type Room } from "matrix-js-sdk";
import { isRoomMuted } from "../matrix";
import { foreignDomain, roomNetwork, type Network } from "../network";
import { roomLabel } from "../format";
import type { Settings } from "../settings";

interface Props {
  client: MatrixClient;
  rooms: Room[];
  selectedRoomId: string | null;
  onSelect: (roomId: string) => void;
  onAcceptInvite: (roomId: string) => void;
  onBrowseSpace: (space: Room) => void;
  grouping: Settings["roomGrouping"];
  onGroupingChange: (grouping: Settings["roomGrouping"]) => void;
}

type SortMode = "activity" | "alpha";

const SORT_KEY = "matrixclient.sidebar.sort";
const COLLAPSED_KEY = "matrixclient.sidebar.collapsed";

function loadCollapsed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

/**
 * Sidebar im Stil klassischer IRC-Clients: Spaces sind die "Netzwerke"
 * (bei Bridges typischerweise eine Sektion pro Bridge), darunter die Räume.
 * Räume ohne Space landen unter "channels", Direktnachrichten (m.direct)
 * ohne Space unter "queries". Sektionen sind einklappbar, Sortierung
 * per Klick umschaltbar (Aktivität ↔ Alphabet) — beides bleibt gespeichert.
 */
export function RoomList({
  client,
  rooms,
  selectedRoomId,
  onSelect,
  onAcceptInvite,
  onBrowseSpace,
  grouping,
  onGroupingChange,
}: Props) {
  const [sort, setSort] = useState<SortMode>(() =>
    localStorage.getItem(SORT_KEY) === "alpha" ? "alpha" : "activity",
  );
  const [collapsed, setCollapsed] = useState<Set<string>>(loadCollapsed);

  const toggleSort = () => {
    const next: SortMode = sort === "alpha" ? "activity" : "alpha";
    setSort(next);
    localStorage.setItem(SORT_KEY, next);
  };

  // Toolbar-Button: network → spaces → none → network (dieselbe Einstellung
  // wie im Settings-Dialog, liegt in settings.roomGrouping).
  const cycleGroup = () => {
    onGroupingChange(grouping === "network" ? "spaces" : grouping === "spaces" ? "none" : "network");
  };

  const toggleSection = (key: string) => {
    const next = new Set(collapsed);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setCollapsed(next);
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
  };

  const joined = rooms.filter((r) => r.getMyMembership() === "join");
  const invites = rooms.filter((r) => r.getMyMembership() === "invite");

  const directContent = client.getAccountData(EventType.Direct)?.getContent() ?? {};
  const dmIds = new Set(Object.values(directContent).flat() as string[]);

  const sections: { key: string; label: string; rooms: Room[]; space?: Room }[] = [];

  if (grouping === "none") {
    // Gruppierung aus: alle Räume (inkl. DMs) flach in EINER Sektion.
    sections.push({
      key: "::all",
      label: "rooms",
      rooms: joined.filter((r) => !r.isSpaceRoom()),
    });
  } else if (grouping === "network") {
    // Nach Messenger gruppieren: matrix zuerst, dann Netzwerke a–z,
    // Direktnachrichten wie im IRC gesammelt unter queries.
    const buckets = new Map<string, { label: string; rooms: Room[] }>();
    for (const room of joined) {
      if (room.isSpaceRoom() || dmIds.has(room.roomId)) continue;
      const net = roomNetwork(client, room);
      // Eigener Server → "matrix"; fremder Matrix-Server → eigene Sektion
      // je Domain (net.key ist dort immer "matrix", unterschieden über die
      // Domain in net.label); Bridge → eine Sektion pro Netzwerk.
      let key: string;
      let label: string;
      if (!net) {
        key = "net::matrix";
        label = "matrix";
      } else if (net.key === "matrix") {
        key = `net::server::${net.label}`;
        label = net.label;
      } else {
        key = `net::${net.key}`;
        label = net.label.toLowerCase();
      }
      const bucket = buckets.get(key) ?? { label, rooms: [] };
      bucket.rooms.push(room);
      buckets.set(key, bucket);
    }
    const ordered = [...buckets.entries()].sort(([ka, a], [kb, b]) => {
      if (ka === "net::matrix") return -1;
      if (kb === "net::matrix") return 1;
      return a.label.localeCompare(b.label);
    });
    for (const [key, bucket] of ordered) {
      sections.push({ key, label: bucket.label, rooms: bucket.rooms });
    }
    const dms = joined.filter((r) => !r.isSpaceRoom() && dmIds.has(r.roomId));
    sections.push({ key: "::queries", label: "queries", rooms: dms });
  } else {
    // Space → beigetretene Kind-Räume (über m.space.child-State des Space).
    // Auch Spaces ohne beigetretene Kinder bleiben sichtbar — sonst käme
    // man nicht an [browse] heran.
    const spaces = joined
      .filter((r) => r.isSpaceRoom())
      .sort((a, b) => a.name.localeCompare(b.name));
    const byId = new Map(joined.map((r) => [r.roomId, r]));
    const inSpace = new Set<string>();
    for (const space of spaces) {
      const children = space.currentState
        .getStateEvents(EventType.SpaceChild)
        .filter((ev) => ev.getContent().via) // entfernte Kinder haben leeren Content
        .map((ev) => byId.get(ev.getStateKey() ?? ""))
        .filter((r): r is Room => !!r && !r.isSpaceRoom());
      children.forEach((r) => inSpace.add(r.roomId));
      sections.push({ key: space.roomId, label: space.name, rooms: children, space });
    }
    const rest = joined.filter((r) => !r.isSpaceRoom() && !inSpace.has(r.roomId));
    sections.unshift({ key: "::channels", label: "channels", rooms: rest.filter((r) => !dmIds.has(r.roomId)) });
    sections.push({ key: "::queries", label: "queries", rooms: rest.filter((r) => dmIds.has(r.roomId)) });
  }

  const cmp =
    sort === "alpha"
      ? (a: Room, b: Room) => roomLabel(a).localeCompare(roomLabel(b))
      : (a: Room, b: Room) => b.getLastActiveTimestamp() - a.getLastActiveTimestamp();

  // Spaces bleiben in JEDEM Modus erreichbar: in der Space-Gruppierung sind
  // sie schon die Sektionen; sonst zeigen wir unten einen eigenen
  // "spaces"-Block zum Durchstöbern ([…] öffnet den Space-Browser).
  const SPACE_BROWSE_KEY = "::spaces";
  const joinedSpaces = joined
    .filter((r) => r.isSpaceRoom())
    .sort((a, b) => a.name.localeCompare(b.name));
  const showSpaceBrowse = grouping !== "spaces" && joinedSpaces.length > 0;

  const visibleKeys = [
    ...sections.filter((s) => s.rooms.length > 0 || s.space).map((s) => s.key),
    ...(showSpaceBrowse ? [SPACE_BROWSE_KEY] : []),
  ];
  const allCollapsed = visibleKeys.length > 0 && visibleKeys.every((k) => collapsed.has(k));
  const toggleAll = () => {
    const next = allCollapsed ? new Set<string>() : new Set(visibleKeys);
    setCollapsed(next);
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
  };

  return (
    <nav className="roomlist">
      <div className="roomlist-tools">
        <button className="linkbtn" onClick={toggleSort} title="toggle sorting">
          sort: {sort === "alpha" ? "a–z" : "activity"}
        </button>
        <button className="linkbtn" onClick={cycleGroup} title="cycle grouping: network → spaces → none">
          group: {grouping}
        </button>
        <button
          className="linkbtn"
          onClick={toggleAll}
          title={allCollapsed ? "expand all sections" : "collapse all sections"}
        >
          {allCollapsed ? "expand all" : "collapse all"}
        </button>
      </div>

      <div className="roomlist-scroll">
      {sections.map((section) => {
        if (section.rooms.length === 0 && !section.space) return null;
        const isCollapsed = collapsed.has(section.key);
        const unreadSum = section.rooms.reduce((n, r) => n + (r.getUnreadNotificationCount() ?? 0), 0);
        // Der Netzwerk-Tag am Raum ist innerhalb einer Netzwerk-Sektion
        // redundant (die Sektion IST das Netzwerk) — nur in den gemischten
        // Sektionen "queries" und der Space-Ansicht zeigen.
        const showNet = grouping === "network" ? section.key === "::queries" : true;
        return (
          <div key={section.key}>
            <div className="roomlist-headerrow">
              <button className="roomlist-header linkbtn" onClick={() => toggleSection(section.key)}>
                {isCollapsed ? "+" : "−"} {section.label} ({section.rooms.length})
                {section.space && foreignDomain(client, section.space) && (
                  <span className="netdomain">@{foreignDomain(client, section.space)}</span>
                )}
                {isCollapsed && unreadSum > 0 && <span className="badge">{unreadSum}</span>}
              </button>
              {section.space && (
                <button
                  className="linkbtn browsebtn"
                  title="browse this space"
                  onClick={() => onBrowseSpace(section.space!)}
                >
                  […]
                </button>
              )}
            </div>
            {!isCollapsed &&
              [...section.rooms].sort(cmp).map((room) => (
                <RoomItem
                  key={`${section.key}:${room.roomId}`}
                  room={room}
                  selected={room.roomId === selectedRoomId}
                  muted={isRoomMuted(client, room.roomId)}
                  net={showNet ? roomNetwork(client, room) : null}
                  onSelect={onSelect}
                />
              ))}
          </div>
        );
      })}

      {showSpaceBrowse && (
        <div>
          <div className="roomlist-headerrow">
            <button className="roomlist-header linkbtn" onClick={() => toggleSection(SPACE_BROWSE_KEY)}>
              {collapsed.has(SPACE_BROWSE_KEY) ? "+" : "−"} spaces ({joinedSpaces.length})
            </button>
          </div>
          {!collapsed.has(SPACE_BROWSE_KEY) &&
            joinedSpaces.map((space) => (
              <button
                key={space.roomId}
                className="roomitem spacebrowse"
                onClick={() => onBrowseSpace(space)}
                title="browse this space"
              >
                <span className="roomitem-name">{space.name}</span>
                <span className="dim browsehint">[…]</span>
              </button>
            ))}
        </div>
      )}

      {invites.length > 0 && (
        <div>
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
        </div>
      )}
      </div>
    </nav>
  );
}

function RoomItem({
  room,
  selected,
  muted,
  net,
  onSelect,
}: {
  room: Room;
  selected: boolean;
  muted: boolean;
  net: Network | null;
  onSelect: (roomId: string) => void;
}) {
  const unread = room.getUnreadNotificationCount() ?? 0;
  const highlight = room.getUnreadNotificationCount(NotificationCountType.Highlight) ?? 0;
  const classes = [
    "roomitem",
    selected ? "selected" : "",
    !muted && unread > 0 ? "unread" : "",
    !muted && highlight > 0 ? "highlight" : "",
    muted ? "muted" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button className={classes} onClick={() => onSelect(room.roomId)} title={muted ? `${room.roomId} (muted — /unmute)` : room.roomId}>
      {net && (
        <span className={`nettag ${net.key}`} title={net.label}>
          {net.tag}
        </span>
      )}
      <span className="roomitem-name">{roomLabel(room)}</span>
      {muted ? <span className="mutemark">[m]</span> : unread > 0 && <span className="badge">{unread}</span>}
    </button>
  );
}
