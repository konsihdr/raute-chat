import type { ReactNode } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";

const isTauri = "__TAURI_INTERNALS__" in window;

const URL_RE = /https?:\/\/[^\s<>"«»„']+/g;

/**
 * URLs im Nachrichtentext anklickbar machen. Im Browser öffnet der Link
 * normal im neuen Tab; in der Tauri-App (Mac/iOS) übernimmt das
 * Opener-Plugin und öffnet den Standard-Browser — die WKWebView würde
 * target=_blank sonst einfach verschlucken.
 */
export function linkify(text: string): ReactNode {
  if (!/https?:\/\//.test(text)) return text;
  const parts: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const start = m.index ?? 0;
    // Satzzeichen am Ende gehören meist zum Satz, nicht zur URL
    const url = m[0].replace(/[.,;:!?)\]}>'"]+$/, "");
    if (start > last) parts.push(text.slice(last, start));
    parts.push(
      <a
        key={start}
        href={url}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => {
          if (isTauri) {
            e.preventDefault();
            void openUrl(url).catch(() => window.open(url, "_blank"));
          }
        }}
      >
        {url}
      </a>,
    );
    last = start + url.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
