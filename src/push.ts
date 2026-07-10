import type { MatrixClient } from "matrix-js-sdk";

/**
 * Echte iOS-Pushes (APNs): auf dem iPhone holt das Mobile-Push-Plugin den
 * Device-Token, der als HTTP-Pusher bei Synapse registriert wird. Synapse
 * schickt Events dann an unser Sygnal-Gateway, Sygnal an Apple.
 *
 * Ohne laufendes Gateway ist die Registrierung harmlos — Synapse versucht
 * die Zustellung einfach später erneut.
 */

export const PUSH_GATEWAY_URL = "https://push.raute.chat/_matrix/push/v1/notify";

// Kabel-/Xcode-Builds bekommen von Apple nur SANDBOX-Tokens — die laufen
// über die eigene app_id chat.raute.app.dev (Sygnal: platform sandbox).
// Gesetzt wird das beim Bauen: VITE_PUSH_SANDBOX=1 npx tauri ios build …
// TestFlight-/Store-Builds (ohne die Variable) nutzen production.
const SANDBOX = import.meta.env.VITE_PUSH_SANDBOX === "1";
const PUSH_APP_ID = SANDBOX ? "chat.raute.app.dev" : "chat.raute.app";

const isTauri = "__TAURI_INTERNALS__" in window;
const isIOS = isTauri && /iPhone|iPad|iPod/.test(navigator.userAgent);

export type PushStatus =
  | { state: "unsupported" }
  | { state: "denied" }
  | { state: "error"; message: string }
  | { state: "registered"; token: string };

let status: PushStatus = { state: "unsupported" };

export function getPushStatus(): PushStatus {
  return status;
}

const PUSHKEY_STORAGE = `matrixclient.push.pushkey.${PUSH_APP_ID}`;

export async function initMobilePush(client: MatrixClient): Promise<void> {
  if (!isIOS) return;
  try {
    const { getToken, requestPermission } = await import("tauri-plugin-mobile-push-api");
    const { granted } = await requestPermission();
    if (!granted) {
      status = { state: "denied" };
      return;
    }
    const token = await getToken();
    if (!token) throw new Error("kein APNs-Token erhalten");

    // Pusher nur (neu) registrieren, wenn sich der Token geändert hat
    if (localStorage.getItem(PUSHKEY_STORAGE) !== token) {
      await client.setPusher({
        kind: "http",
        app_id: PUSH_APP_ID,
        pushkey: token,
        app_display_name: "Raute Chat",
        device_display_name: "Raute Chat (iPhone)",
        lang: "de",
        // default_payload ist eine Sygnal-Erweiterung, die das SDK nicht
        // typisiert: ohne Notification-Extension kann das Gerät den Inhalt
        // nicht entschlüsseln — Sygnal schickt so eine generische Meldung.
        data: {
          url: PUSH_GATEWAY_URL,
          format: "event_id_only",
          default_payload: {
            aps: {
              alert: { title: "Raute Chat", body: "Neue Nachricht" },
              sound: "default",
              "mutable-content": 1,
            },
          },
        } as unknown as { url: string; format: string },
        append: false,
      });
      localStorage.setItem(PUSHKEY_STORAGE, token);
    }
    status = { state: "registered", token };
  } catch (e) {
    status = { state: "error", message: e instanceof Error ? e.message : String(e) };
    console.warn("mobile push setup failed", e);
  }
}
