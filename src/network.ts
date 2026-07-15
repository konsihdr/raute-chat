import type { MatrixClient, Room } from "matrix-js-sdk";

/**
 * Herkunft eines Raums: Bridge-Netzwerk (WhatsApp, Telegram, …) oder
 * fremder Matrix-Server. Erkennung in drei Stufen:
 *   1. m.bridge-State (MSC2346, setzen alle mautrix-Bridges) → protocol.id
 *   2. Heuristik über Bridge-Bot-/Ghost-Mitglieder (@whatsappbot:…, @telegram_…)
 *   3. Room-ID-Domain ≠ eigener Homeserver → föderierter Matrix-Raum
 */
export interface Network {
  /** CSS-Klasse (.nettag.<key>) */
  key: string;
  /** Kurz-Tag fürs UI, z.B. "wa" */
  tag: string;
  /** voller Name für Tooltips */
  label: string;
}

const BRIDGES: Network[] = [
  { key: "whatsapp", tag: "wa", label: "WhatsApp" },
  { key: "telegram", tag: "tg", label: "Telegram" },
  { key: "signal", tag: "sig", label: "Signal" },
  { key: "discord", tag: "dc", label: "Discord" },
  { key: "slack", tag: "sl", label: "Slack" },
  { key: "instagram", tag: "ig", label: "Instagram" },
  { key: "facebook", tag: "fb", label: "Messenger" },
  { key: "irc", tag: "irc", label: "IRC" },
];

const cache = new Map<string, Network | null>();

const OVERRIDE_KEY = "matrixclient.network.overrides";

/**
 * Manuelle Netzwerk-Zuordnung pro Raum (localStorage) — schlägt die
 * Heuristik, wenn die mal danebenliegt (Issue #4). Wert: ein Bridge-key
 * aus BRIDGES, "matrix" (eigener Server, kein Tag) oder Abwesenheit =
 * automatisch erkennen.
 */
function loadOverrides(): Map<string, string> {
  try {
    const obj = JSON.parse(localStorage.getItem(OVERRIDE_KEY) ?? "{}") as Record<string, string>;
    return new Map(Object.entries(obj));
  } catch {
    return new Map();
  }
}
const overrides = loadOverrides();

/** Manuell wählbare Bridge-Netzwerke fürs Override-Menü. */
export const ALL_NETWORKS: readonly Network[] = BRIDGES;

/** Aktuelles Override eines Raums ("" = automatisch erkennen). */
export function getNetworkOverride(roomId: string): string {
  return overrides.get(roomId) ?? "";
}

/** Override setzen und speichern ("" = wieder automatisch erkennen). */
export function setNetworkOverride(roomId: string, key: string): void {
  if (key) overrides.set(roomId, key);
  else overrides.delete(roomId);
  localStorage.setItem(OVERRIDE_KEY, JSON.stringify(Object.fromEntries(overrides)));
}

function resolveOverride(key: string): Network | null {
  if (key === "matrix") return null; // eigener Server → Matrix-Bucket, kein Tag
  return BRIDGES.find((n) => n.key === key) ?? null;
}

/** Automatisch erkanntes Netzwerk — ignoriert ein manuelles Override. */
export function autoNetwork(client: MatrixClient, room: Room): Network | null {
  const cached = cache.get(room.roomId);
  if (cached !== undefined) return cached;
  const net = detect(client, room);
  cache.set(room.roomId, net);
  return net;
}

/**
 * Effektives Netzwerk eines Raums: manuelles Override (falls gesetzt),
 * sonst die automatische Erkennung. Steuert Gruppierung/Sortierung in der
 * Sidebar und die Netzwerk-Tags.
 */
export function roomNetwork(client: MatrixClient, room: Room): Network | null {
  const ov = overrides.get(room.roomId);
  if (ov !== undefined) return resolveOverride(ov);
  return autoNetwork(client, room);
}

function detect(client: MatrixClient, room: Room): Network | null {
  const myDomain = (client.getUserId() ?? "").split(":")[1];
  const roomDomain = room.roomId.split(":")[1];
  const isForeign = !!roomDomain && !!myDomain && roomDomain !== myDomain;

  // 1. Explizites Bridge-State-Event (MSC2346) — verlässlich, gilt immer.
  for (const type of ["m.bridge", "uk.half-shot.bridge"]) {
    for (const ev of room.currentState.getStateEvents(type)) {
      const proto = (ev.getContent().protocol as { id?: string } | undefined)?.id ?? "";
      const hit = BRIDGES.find((n) => proto.toLowerCase().includes(n.key));
      if (hit) return hit;
    }
  }

  // 2. Fuzzy-Heuristik über Bridge-Bot-/Ghost-Mitglieder — NUR für eigene
  //    Räume. Bridge-Ghosts legt die eigene Bridge auf dem EIGENEN
  //    Homeserver an; in einem föderierten Fremdraum (z.B. GNOME auf
  //    gnome.org, 800+ Mitglieder) ist ein ähnlich benannter Nutzer wie
  //    @irc_…:gnome.org ein normaler Teilnehmer, kein Bridge-Marker —
  //    sonst kippt der ganze Raum fälschlich auf "IRC" (Issue #4). Und nur,
  //    wenn GENAU EIN Netzwerk vertreten ist (mehrere Bots = Matrix-Steuerraum).
  if (!isForeign) {
    const found = new Set<Network>();
    for (const member of room.getMembers()) {
      const local = member.userId.slice(1).split(":")[0].toLowerCase();
      for (const n of BRIDGES) {
        if (local === `${n.key}bot` || local.startsWith(`${n.key}_`) || local.startsWith(`${n.key}-`)) {
          found.add(n);
        }
      }
    }
    if (found.size === 1) return [...found][0];
  }

  // 3. Fremder Server → föderierter Matrix-Raum.
  if (isForeign) {
    return { key: "matrix", tag: shortDomain(roomDomain), label: roomDomain };
  }

  return null;
}

/** "matrix.envs.net" → "envs", "tchncs.de" → "tchncs" — kompakt für die Sidebar */
function shortDomain(domain: string): string {
  const first = domain.replace(/^matrix\./, "").split(".")[0];
  return first.slice(0, 8);
}

/** Domain eines Raums, wenn er auf einem fremden Server liegt (sonst null) */
export function foreignDomain(client: MatrixClient, room: Room): string | null {
  const myDomain = (client.getUserId() ?? "").split(":")[1];
  const roomDomain = room.roomId.split(":")[1];
  return roomDomain && myDomain && roomDomain !== myDomain ? roomDomain : null;
}
