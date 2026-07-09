/**
 * Client-seitige Einstellungen (localStorage, pro Browser/Gerät) —
 * bewusst getrennt von der ausgelieferten config.json, die die
 * Verteilungs-/Server-Konfiguration enthält.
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
}

export const DEFAULT_SETTINGS: Settings = {
  fontSize: "normal",
  theme: "dark",
  inlineImages: true,
  showMembershipEvents: true,
  desktopNotifications: false,
};

export const FONT_SIZES: Record<Settings["fontSize"], string> = {
  small: "12px",
  normal: "13px",
  large: "15px",
};

const KEY = "matrixclient.settings.v1";

export function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(settings));
}
