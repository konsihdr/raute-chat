import type { Room } from "matrix-js-sdk";

/** IRC-Stil: Kanäle als #alias, direkte Chats als Name des Gegenübers. */
export function roomLabel(room: Room): string {
  const alias = room.getCanonicalAlias();
  if (alias) return alias.split(":")[0];
  if (room.getJoinedMemberCount() <= 2) return room.name;
  return `#${room.name}`;
}

/**
 * Klassische IRC-Nickfarben: stabil pro User über einen Hash der Matrix-ID.
 * Liefert eine CSS-Variable (--nick-0 … --nick-11), damit das Theme
 * (hell/dunkel) die konkreten Farbwerte bestimmt — siehe irc.css.
 */
const NICK_COLOR_COUNT = 12;

export function nickColor(userId: string): string {
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) >>> 0;
  return `var(--nick-${h % NICK_COLOR_COUNT})`;
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
