/// <reference types="vite/client" />

/** Zur Build-Zeit aus package.json eingesetzt (vite.config.ts) */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** Ziel-URL für den Nutzungs-Ping (Build-Zeit, zentrale Instanz). Leer = aus. */
  readonly VITE_STATS_URL?: string;
}
