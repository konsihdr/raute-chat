/**
 * Client-seitige Einstellungen (localStorage, pro Browser/Gerät).
 * Gelten bewusst nur lokal: Mac dunkel und iPhone hell ist damit kein
 * Widerspruch. Geräteübergreifendes gehört ins Matrix-Konto (z.B. Mute
 * als Push-Rule, siehe matrix.ts).
 */
export interface Settings {
  fontSize: "small" | "normal" | "large";
  /** dark = klassisch, light = Papier, system = folgt dem OS */
  theme: "dark" | "light" | "system";
  /** Bilder als Inline-Thumbnail (true) oder nur als Link (IRC-puristisch) */
  inlineImages: boolean;
  /** Join/Leave/Rename-Zeilen anzeigen — bei Bridge-Räumen gern laut */
  showMembershipEvents: boolean;
  desktopNotifications: boolean;
  /** Raumliste gruppieren: nach Netzwerk, nach Space, oder gar nicht (flach) */
  roomGrouping: "network" | "spaces" | "none";
}

export const DEFAULT_SETTINGS: Settings = {
  fontSize: "normal",
  theme: "dark",
  inlineImages: true,
  showMembershipEvents: true,
  desktopNotifications: false,
  roomGrouping: "network",
};

export const FONT_SIZES: Record<Settings["fontSize"], string> = {
  small: "12px",
  normal: "13px",
  large: "15px",
};

const KEY = "matrixclient.settings.v1";

export function loadSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    const merged = { ...DEFAULT_SETTINGS, ...stored };
    // Migration: früher lag die Gruppierung in einem eigenen localStorage-Key
    // (matrixclient.sidebar.group, Wert "network"/"space") — einmalig übernehmen.
    if (stored.roomGrouping === undefined && localStorage.getItem("matrixclient.sidebar.group") === "space") {
      merged.roomGrouping = "spaces";
    }
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(settings));
}
