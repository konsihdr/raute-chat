import * as sdk from "matrix-js-sdk";

const SESSION_KEY = "matrixclient.session.v1";

/**
 * Nach dem ersten Login arbeiten wir nur noch mit dem Access-Token —
 * das Passwort aus der config.json wird danach nicht mehr gebraucht.
 */
export interface Session {
  homeserverUrl: string;
  userId: string;
  accessToken: string;
  deviceId: string;
}

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    return s.homeserverUrl && s.userId && s.accessToken ? s : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

/**
 * Login-Eingabe "user:server" (auch "@user:server" oder volle Matrix-ID)
 * in Localpart + Homeserver-URL auflösen. Der Homeserver wird per
 * Standard-Discovery gefunden: erst https://<domain>/.well-known/matrix/client,
 * sonst https://<domain> direkt. Ohne Domain-Teil greift der Fallback aus
 * der config.json (homeserverUrl).
 */
export async function resolveLogin(
  input: string,
  fallbackHomeserver?: string,
): Promise<{ user: string; homeserverUrl: string }> {
  const trimmed = input.trim().replace(/^@/, "");
  const idx = trimmed.indexOf(":");
  if (idx === -1) {
    if (!fallbackHomeserver) {
      throw new Error("user als user:server angeben, z.B. konsi:matrix.example.org");
    }
    return { user: trimmed, homeserverUrl: fallbackHomeserver };
  }
  const user = trimmed.slice(0, idx);
  const domain = trimmed.slice(idx + 1).trim().toLowerCase();
  if (!user || !domain) {
    throw new Error("user als user:server angeben, z.B. konsi:matrix.example.org");
  }
  return { user, homeserverUrl: await discoverHomeserver(domain) };
}

async function discoverHomeserver(domain: string): Promise<string> {
  try {
    const res = await fetch(`https://${domain}/.well-known/matrix/client`, { cache: "no-store" });
    if (res.ok) {
      const wk = (await res.json()) as { "m.homeserver"?: { base_url?: string } };
      const base = wk["m.homeserver"]?.base_url;
      if (typeof base === "string" && base.startsWith("http")) return base.replace(/\/+$/, "");
    }
  } catch {
    // kein .well-known erreichbar → Domain direkt als Homeserver versuchen
  }
  return `https://${domain}`;
}

export async function loginWithPassword(
  homeserverUrl: string,
  user: string,
  password: string,
): Promise<Session> {
  const tmp = sdk.createClient({ baseUrl: homeserverUrl });
  const res = await tmp.login("m.login.password", {
    identifier: { type: "m.id.user", user },
    password,
    initial_device_display_name: "MatrixClient (Web)",
  });
  return {
    homeserverUrl,
    userId: res.user_id,
    accessToken: res.access_token,
    deviceId: res.device_id,
  };
}

export function createMatrixClient(session: Session): sdk.MatrixClient {
  return sdk.createClient({
    baseUrl: session.homeserverUrl,
    userId: session.userId,
    accessToken: session.accessToken,
    deviceId: session.deviceId,
  });
}

/**
 * Stummschalten à la Element: eine Override-Push-Rule mit der Raum-ID als
 * rule_id und leeren Actions. Der Server zählt dann keine Notifications
 * mehr für den Raum — Badges und Desktop-Benachrichtigungen verstummen.
 */
export function isRoomMuted(client: sdk.MatrixClient, roomId: string): boolean {
  const rule = client.pushRules?.global?.override?.find((r) => r.rule_id === roomId);
  return !!rule && rule.enabled !== false;
}

export async function setRoomMuted(
  client: sdk.MatrixClient,
  roomId: string,
  muted: boolean,
): Promise<void> {
  if (muted) {
    await client.addPushRule("global", sdk.PushRuleKind.Override, roomId, {
      conditions: [{ kind: sdk.ConditionKind.EventMatch, key: "room_id", pattern: roomId }],
      actions: [],
    });
  } else {
    await client.deletePushRule("global", sdk.PushRuleKind.Override, roomId);
  }
  // lokale Regel-Kopie sofort aktualisieren, nicht erst mit dem nächsten Sync
  try {
    client.setPushRules(await client.getPushRules());
  } catch {
    // Sync liefert die Regeln ohnehin nach
  }
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  return String(e);
}
