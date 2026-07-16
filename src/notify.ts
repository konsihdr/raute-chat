/**
 * Desktop-Benachrichtigungen über die Web-Notification-API des Browsers.
 */

const hasWebApi = typeof Notification !== "undefined";

export const notificationsSupported = hasWebApi;

export type NotifyPermission = "granted" | "denied" | "default" | "unsupported";

// Synchron abfragbarer Cache — der Timeline-Handler kann nicht bei jedem
// Event auf die asynchrone Permission-Abfrage warten.
let granted = false;

export function notifyAllowed(): boolean {
  return granted;
}

export async function getNotifyPermission(): Promise<NotifyPermission> {
  const p: NotifyPermission = hasWebApi ? Notification.permission : "unsupported";
  granted = p === "granted";
  return p;
}

export async function requestNotifyPermission(): Promise<NotifyPermission> {
  const p: NotifyPermission = hasWebApi ? await Notification.requestPermission() : "unsupported";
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
  const n = new Notification(title, { body, tag: opts?.tag });
  if (opts?.onClick) {
    n.onclick = () => {
      window.focus();
      opts.onClick!();
      n.close();
    };
  }
}
