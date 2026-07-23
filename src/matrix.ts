import * as sdk from "matrix-js-sdk";
import { decodeRecoveryKey, deriveRecoveryKeyFromPassphrase } from "matrix-js-sdk/lib/crypto-api/index.js";

const SESSION_KEY = "matrixclient.session.v1";

// --- Verifizierung per Wiederherstellungsschlüssel / Sicherheitsphrase ---
// Der SDK-Callback getSecretStorageKey liefert den aus dem Recovery-Key bzw.
// der Phrase abgeleiteten 4S-Schlüssel, wenn die Krypto-Schicht ihn braucht.
// Wir hinterlegen ihn nur kurz während verifyWithRecoveryKey() und räumen
// danach wieder auf — er liegt nie dauerhaft herum.
let pendingSsss: { keyId: string; key: Uint8Array<ArrayBuffer> } | null = null;

const cryptoCallbacks: NonNullable<sdk.ICreateClientOpts["cryptoCallbacks"]> = {
  getSecretStorageKey: async ({ keys }) => {
    if (pendingSsss && keys[pendingSsss.keyId]) return [pendingSsss.keyId, pendingSsss.key];
    return null;
  },
};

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
    // "eingeloggt bleiben" landet in localStorage, sonst in sessionStorage
    // (endet mit dem Browserfenster) — beim Laden gewinnt localStorage.
    const raw = localStorage.getItem(SESSION_KEY) ?? sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    return s.homeserverUrl && s.userId && s.accessToken ? s : null;
  } catch {
    return null;
  }
}

/**
 * `remember` an → localStorage (überlebt Browser-Schließen und Reboot) und
 * wir fordern persistenten Speicher an, damit der Browser das Token nicht
 * wegräumt (siehe requestPersistentStorage). `remember` aus → sessionStorage,
 * der Login endet mit dem Browserfenster. Den jeweils anderen Store räumen
 * wir, damit keine Kopie mit einem veralteten Token zurückbleibt.
 */
export function saveSession(session: Session, remember: boolean): void {
  const raw = JSON.stringify(session);
  if (remember) {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.setItem(SESSION_KEY, raw);
    void requestPersistentStorage();
  } else {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.setItem(SESSION_KEY, raw);
  }
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
}

/** true, wenn die gespeicherte Session eine "eingeloggt bleiben"-Session ist. */
export function sessionIsPersistent(): boolean {
  return localStorage.getItem(SESSION_KEY) !== null;
}

/**
 * Persistenten Speicher anfordern. Ohne das darf der Browser localStorage UND
 * den IndexedDB-Sync-/Crypto-Store als "best effort" behandeln und unter
 * Speicherdruck wegräumen; Safari/WebKit (ITP) löscht skript-beschreibbaren
 * Speicher ohnehin nach ~7 Tagen ohne Interaktion. Genau deshalb "blieb" der
 * Login bisher nicht. Ein gewährter Persistenz-Grant nimmt den Origin davon
 * aus. Das ist funktionaler First-Party-Speicher (kein Tracking) → kein
 * Cookie-Banner nötig. Best effort: nicht jeder Browser gewährt es sofort
 * (Chrome nach Engagement-Heuristik, Firefox fragt nach), ein Fehlschlag darf
 * den Login nie blockieren.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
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
    initial_device_display_name: "Raute Chat",
  });
  return {
    homeserverUrl,
    userId: res.user_id,
    accessToken: res.access_token,
    deviceId: res.device_id,
  };
}

export type SyncCacheStatus =
  | { state: "ok"; ms: number }
  | { state: "fallback"; reason: string }
  | { state: "unknown" };

let syncCacheStatus: SyncCacheStatus = { state: "unknown" };

export function getSyncCacheStatus(): SyncCacheStatus {
  return syncCacheStatus;
}

export async function createMatrixClient(session: Session): Promise<sdk.MatrixClient> {
  // Sync-Cache in IndexedDB: Räume und Timelines überleben den Neustart —
  // die UI steht sofort, der eigentliche Sync läuft im Hintergrund weiter.
  // Der Cache ist aber nur ein Bonus: hängt oder scheitert das Öffnen
  // (z.B. korrupte DB nach einem App-Update), darf das den Start nicht
  // blockieren → Timeout + Fallback auf den Memory-Store, kaputte DB weg.
  // Wichtig: das SDK verlangt createClient({store}) ZUERST, startup()
  // danach — andersherum wirft startup() sofort ("must be called after
  // assigning it to the client"). Kein Timeout: bei großen Accounts darf
  // das Cache-Laden ruhig ein paar Sekunden dauern, das ist immer noch
  // um Größenordnungen schneller als der volle Initial-Sync.
  const baseOpts = {
    baseUrl: session.homeserverUrl,
    userId: session.userId,
    accessToken: session.accessToken,
    deviceId: session.deviceId,
    cryptoCallbacks,
  };
  const store = new sdk.IndexedDBStore({
    indexedDB: window.indexedDB,
    localStorage: window.localStorage,
    dbName: "matrixclient-sync",
  });
  const client = sdk.createClient({ ...baseOpts, store });
  const t0 = Date.now();
  try {
    await store.startup();
    syncCacheStatus = { state: "ok", ms: Date.now() - t0 };
    return client;
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    syncCacheStatus = { state: "fallback", reason };
    console.warn("sync cache unavailable — falling back to memory store", e);
    try {
      window.indexedDB.deleteDatabase("matrixclient-sync");
    } catch {
      // dann eben beim nächsten Start
    }
    // frischer Client ohne den kaputten Store (Default: MemoryStore)
    return sdk.createClient(baseOpts);
  }
}

/**
 * Diese Session mit Wiederherstellungsschlüssel ODER Sicherheitsphrase
 * verifizieren — ohne zweites Gerät. Holt die Cross-Signing-Schlüssel aus dem
 * Secret Storage (4S), signiert damit dieses Gerät (→ verifiziert) und
 * entsperrt das Key-Backup. Rückgabe: wiederhergestellte Backup-Schlüssel
 * (oder null, wenn kein Backup vorhanden).
 */
export async function verifyWithRecoveryKey(
  client: sdk.MatrixClient,
  input: string,
): Promise<{ imported: number; total: number } | null> {
  const crypto = client.getCrypto();
  if (!crypto) throw new Error("Verschlüsselung ist nicht aktiv.");

  const keyId = await client.secretStorage.getDefaultKeyId();
  if (!keyId) {
    throw new Error(
      "Auf diesem Account ist kein Wiederherstellungsschlüssel eingerichtet (Secret Storage fehlt).",
    );
  }
  const keyInfo = (await client.secretStorage.getKey(keyId))?.[1];
  if (!keyInfo) throw new Error("Secret-Storage-Schlüsselinfo nicht gefunden.");

  // Eingabe kann ein Wiederherstellungsschlüssel ODER eine Sicherheitsphrase
  // sein. Wir probieren BEIDE Wege und prüfen jeweils mit checkKey, welcher
  // passt — so ist die Reihenfolge egal, und ein korrekter Recovery-Key wird
  // nie fälschlich als (falsche) Passphrase interpretiert.
  let key: Uint8Array<ArrayBuffer> | null = null;

  // 1. Als Wiederherstellungsschlüssel (base58, Leerzeichen egal).
  try {
    const k = decodeRecoveryKey(input.trim());
    if (await client.secretStorage.checkKey(k, keyInfo)) key = k;
  } catch {
    // kein gültiger Recovery-Key — unten als Phrase versuchen
  }

  // 2. Als Sicherheitsphrase (nur wenn der Key eine Passphrase hinterlegt hat).
  if (!key && keyInfo.passphrase) {
    const k = await deriveRecoveryKeyFromPassphrase(
      input,
      keyInfo.passphrase.salt,
      keyInfo.passphrase.iterations,
    );
    if (await client.secretStorage.checkKey(k, keyInfo)) key = k;
  }

  if (!key) {
    throw new Error(
      "Wiederherstellungsschlüssel bzw. Sicherheitsphrase passt nicht zu diesem Account.",
    );
  }

  pendingSsss = { keyId, key };
  try {
    // Cross-Signing aus 4S laden und dieses Gerät signieren → verifiziert.
    await crypto.bootstrapCrossSigning({});
    // Key-Backup entsperren und wiederherstellen (falls vorhanden).
    try {
      await crypto.loadSessionBackupPrivateKeyFromSecretStorage();
      return await crypto.restoreKeyBackup();
    } catch {
      return null; // kein/leeres Backup — die Verifizierung selbst hat geklappt
    }
  } finally {
    pendingSsss = null;
  }
}

/**
 * Stummschalten à la Element/FluffyChat: eine Override-Push-Rule mit der
 * Raum-ID als rule_id und der Action `dont_notify`. Serverseitig, gilt also
 * auf allen Geräten — Badges und Benachrichtigungen verstummen überall.
 *
 * Erkennung bewusst tolerant: jede aktivierte Override-Regel für den Raum,
 * deren Actions KEIN `notify` enthalten (also `dont_notify` ODER — wie in
 * unserer alten Version — leere Actions), zählt als stumm. So sehen wir auch
 * Stummschaltungen, die Element oder FluffyChat gesetzt haben (und umgekehrt:
 * mit `dont_notify` erkennen die jetzt unsere).
 */
export function isRoomMuted(client: sdk.MatrixClient, roomId: string): boolean {
  const rule = client.pushRules?.global?.override?.find((r) => r.rule_id === roomId);
  if (!rule || rule.enabled === false) return false;
  return !(rule.actions ?? []).includes(sdk.PushRuleActionName.Notify);
}

export async function setRoomMuted(
  client: sdk.MatrixClient,
  roomId: string,
  muted: boolean,
): Promise<void> {
  if (muted) {
    // `dont_notify` (NICHT leere Actions!) — nur diese Form erkennen Element
    // und FluffyChat als Stummschaltung, sonst bliebe der Zustand pro Client.
    await client.addPushRule("global", sdk.PushRuleKind.Override, roomId, {
      conditions: [{ kind: sdk.ConditionKind.EventMatch, key: "room_id", pattern: roomId }],
      actions: [sdk.PushRuleActionName.DontNotify],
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

/**
 * Direktnachricht öffnen: existierenden DM-Raum (m.direct) wiederverwenden,
 * sonst einen neuen verschlüsselten 1:1-Raum anlegen und in m.direct
 * eintragen (damit alle Clients ihn als DM einsortieren).
 */
export async function openDirectMessage(client: sdk.MatrixClient, userId: string): Promise<string> {
  const direct = {
    ...((client.getAccountData(sdk.EventType.Direct)?.getContent() ?? {}) as Record<string, string[]>),
  };
  const existing = (direct[userId] ?? []).find(
    (id) => client.getRoom(id)?.getMyMembership() === "join",
  );
  if (existing) return existing;
  // Offene Einladung zu einem DM-Raum? Annehmen statt neu erstellen.
  const invited = (direct[userId] ?? []).find(
    (id) => client.getRoom(id)?.getMyMembership() === "invite",
  );
  if (invited) {
    await client.joinRoom(invited);
    return invited;
  }
  const createOpts = {
    is_direct: true,
    invite: [userId],
    preset: sdk.Preset.TrustedPrivateChat,
  };
  let res;
  try {
    res = await client.createRoom({
      ...createOpts,
      initial_state: [
        {
          type: sdk.EventType.RoomEncryption,
          state_key: "",
          content: { algorithm: "m.megolm.v1.aes-sha2" },
        },
      ],
    });
  } catch (e) {
    // Manche Gegenstellen (v.a. Bridge-Ghosts) verweigern verschlüsselte
    // Räume — dann unverschlüsselt anlegen statt gar nicht.
    console.warn("verschlüsselter DM-Raum fehlgeschlagen, Retry ohne E2EE", e);
    res = await client.createRoom(createOpts);
  }
  direct[userId] = [...(direct[userId] ?? []), res.room_id];
  await client.setAccountData(sdk.EventType.Direct, direct);
  return res.room_id;
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  return String(e);
}
