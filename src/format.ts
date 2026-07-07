import type { Room } from "matrix-js-sdk";

/** IRC-Stil: Kanäle als #alias, direkte Chats als Name des Gegenübers. */
export function roomLabel(room: Room): string {
  const alias = room.getCanonicalAlias();
  if (alias) return alias.split(":")[0];
  if (room.getJoinedMemberCount() <= 2) return room.name;
  return `#${room.name}`;
}

/** Klassische IRC-Nickfarben: stabil pro User über einen Hash der Matrix-ID. */
const NICK_COLORS = [
  "#e06c75", "#98c379", "#e5c07b", "#61afef",
  "#c678dd", "#56b6c2", "#d19a66", "#f47fb0",
  "#8ab4f8", "#7ee787", "#ffa657", "#79c0ff",
];

export function nickColor(userId: string): string {
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) >>> 0;
  return NICK_COLORS[h % NICK_COLORS.length];
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
