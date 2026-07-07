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

export function errorMessage(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  return String(e);
}
