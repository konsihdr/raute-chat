import { isTauriApp } from "./notify";

const CHECK_INTERVAL_MS = 20 * 60 * 1000;

/**
 * Pollt version.json (schreibt der Vite-Build, siehe vite.config.ts) gegen
 * die einkompilierte __APP_VERSION__ und ruft onUpdate() auf, sobald der
 * Server eine neuere Version ausliefert — die Chat-Session bleibt oft
 * tagelang offen, ohne Hinweis würde ein neuer Build sonst nie bemerkt.
 *
 * Nur im Web-Build relevant: Tauri-Apps laden ihr eigenes gebündeltes
 * dist/, ein Reload würde dort keine neue Version holen (kein Auto-Updater,
 * siehe README) — Updates kommen dort über einen neuen App-Build.
 */
export function watchForUpdates(onUpdate: (version: string) => void): () => void {
  if (isTauriApp || !import.meta.env.PROD) return () => {};

  const check = async () => {
    try {
      const res = await fetch("version.json", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { version?: string };
      if (data.version && data.version !== __APP_VERSION__) onUpdate(data.version);
    } catch {
      // offline oder version.json fehlt (z.B. Ein-Nutzer-Verteilung ohne
      // Docker-Build) — dann gibt es einfach keinen Update-Hinweis
    }
  };

  void check();
  const interval = setInterval(check, CHECK_INTERVAL_MS);
  const onVisible = () => {
    if (!document.hidden) void check();
  };
  document.addEventListener("visibilitychange", onVisible);

  return () => {
    clearInterval(interval);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
