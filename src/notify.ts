import {
  isPermissionGranted,
  requestPermission as tauriRequestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";

/**
 * Desktop-Benachrichtigungen, vereinheitlicht für Browser (Web-Notification-
 * API) und die Tauri-Mac-App: die WKWebView hat keine Notification-API,
 * dort übernimmt das Tauri-Notification-Plugin.
 */

const isTauri = "__TAURI_INTERNALS__" in window;
const hasWebApi = typeof Notification !== "undefined";

export const isTauriApp = isTauri;
export const notificationsSupported = isTauri || hasWebApi;

export type NotifyPermission = "granted" | "denied" | "default" | "unsupported";

// Synchron abfragbarer Cache — der Timeline-Handler kann nicht bei jedem
// Event auf die asynchrone Tauri-Permission-Abfrage warten.
let granted = false;

export function notifyAllowed(): boolean {
  return granted;
}

export async function getNotifyPermission(): Promise<NotifyPermission> {
  let p: NotifyPermission;
  if (isTauri) p = (await isPermissionGranted()) ? "granted" : "default";
  else if (hasWebApi) p = Notification.permission;
  else p = "unsupported";
  granted = p === "granted";
  return p;
}

export async function requestNotifyPermission(): Promise<NotifyPermission> {
  let p: NotifyPermission;
  if (isTauri) p = (await tauriRequestPermission()) as NotifyPermission;
  else if (hasWebApi) p = await Notification.requestPermission();
  else p = "unsupported";
  granted = p === "granted";
  return p;
}

// Cache beim Start füllen, damit notifyAllowed() ab dem ersten Sync stimmt
void getNotifyPermission();

export function showNotification(
  title: string,
  body: string,
  opts?: { tag?: string; onClick?: () => void },
): void {
  if (!granted) return;
  if (isTauri) {
    // Das Plugin kennt (Desktop, Stand v2) keine Klick-Callbacks — ein
    // Klick holt nur die App nach vorn, springt aber nicht in den Raum.
    sendNotification({ title, body });
    return;
  }
  const n = new Notification(title, { body, tag: opts?.tag });
  if (opts?.onClick) {
    n.onclick = () => {
      window.focus();
      opts.onClick!();
      n.close();
    };
  }
}
