import type { AppConfig } from "./config";

/**
 * Cookieloser, anonymer App-Start-Ping an den eigenen Collector. Opt-in:
 * feuert nur, wenn eine Ziel-URL konfiguriert ist — zur Laufzeit über
 * config.json (`statsUrl`) oder zur Build-Zeit über `VITE_STATS_URL` (zentrale
 * Instanz). Opt-out pro Gerät: `localStorage.stats_optout = "true"`.
 *
 * sendBeacon: „simple request" ohne CORS-Preflight, feuert zuverlässig auch
 * beim Laden. Fehler werden verschluckt — die Statistik darf die App nie stören.
 */
export function pingUsage(config: AppConfig): void {
  const url = config.statsUrl || import.meta.env.VITE_STATS_URL || "";
  if (!url) return;
  if (localStorage.getItem("stats_optout") === "true") return;
  try {
    navigator.sendBeacon?.(url, new Blob([""], { type: "text/plain" }));
  } catch {
    // egal
  }
}
