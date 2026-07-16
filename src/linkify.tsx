import type { ReactNode } from "react";

const URL_RE = /https?:\/\/[^\s<>"«»„']+/g;

/** URLs im Nachrichtentext anklickbar machen (öffnet im neuen Tab). */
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
      <a key={start} href={url} target="_blank" rel="noreferrer">
        {url}
      </a>,
    );
    last = start + url.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
