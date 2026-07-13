import { isTauriApp } from "./notify";

/**
 * Self-hosted, cookielose Nutzungsstatistik (Plausible): zählt App-Starts
 * ohne Cookies, ohne persistente IDs, ohne Cross-Site-Tracking — siehe
 * docs/betrieb.md für die Details und warum das ohne Cookie-Banner auskommt.
 *
 * Relativer Pfad ("js/script.js" statt "/js/script.js") wie bei config.json:
 * funktioniert same-origin hinter dem Docker/NetBird-Deployment (wo
 * deploy/app-nginx.conf den Pfad zu Plausible proxied) UND bricht bei der
 * persönlichen Ein-Nutzer-Verteilung (scripts/install.sh, keine Analytics
 * dort) nur in einen harmlosen 404 statt einen falschen Host anzufragen.
 *
 * Läuft nur im Web-Build: in den Tauri-Apps (Mac/iOS) gibt es keinen
 * nginx-Proxy für /js/script.js, der Fetch würde dort nur sinnlos 404en.
 * Opt-out für Einzelne: `localStorage.plausible_ignore = "true"` in der
 * Browser-Konsole (vom Tracker-Skript selbst respektiert).
 */
export function initAnalytics(): void {
  if (isTauriApp || !import.meta.env.PROD) return;
  const script = document.createElement("script");
  script.defer = true;
  script.dataset.domain = "app.raute.chat";
  script.src = "js/script.js";
  document.head.appendChild(script);
}
