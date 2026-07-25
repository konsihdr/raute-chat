/**
 * Laufzeit-Konfiguration: wird als config.json neben dem Build ausgeliefert
 * (nicht einkompiliert). So kann ein und derselbe Build für verschiedene
 * Server/Nutzer vorkonfiguriert verteilt werden — der Installer schreibt
 * einfach eine passende config.json daneben.
 */
export interface AppConfig {
  /** Basis-URL des Homeservers, z.B. "https://matrix.example.org" */
  homeserverUrl?: string;
  /** Vorbelegter Login-Name: volle Matrix-ID oder Localpart */
  userId?: string;
  /** Passwort für Auto-Login — nur für persönliche Ein-Nutzer-Verteilung gedacht */
  password?: string;
  /** true = mit den obigen Zugangsdaten ohne Login-Maske direkt anmelden */
  autoLogin?: boolean;
  /** Raum (Alias oder Raum-ID), der nach dem Start ausgewählt wird */
  defaultRoom?: string;
  /**
   * Cookieloser Nutzungs-Ping an den eigenen Collector, z.B. "/api/hit"
   * (same-origin) oder eine absolute URL. Leer/fehlt = kein Tracking.
   */
  statsUrl?: string;
}

export async function loadConfig(): Promise<AppConfig> {
  try {
    const res = await fetch("config.json", { cache: "no-store" });
    if (!res.ok) return {};
    return (await res.json()) as AppConfig;
  } catch {
    // Keine config.json ausgeliefert → unkonfigurierter Client mit Login-Maske
    return {};
  }
}
