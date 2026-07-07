import { useEffect, useState, type MouseEvent } from "react";
import type { MatrixClient } from "matrix-js-sdk";
import { resolveMedia, type MediaContent } from "../media";

/** Inline-Bildvorschau (klickbar für volle Größe im neuen Tab) */
export function MxcImage({ client, content }: { client: MatrixClient; content: MediaContent }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const mxc = content.file?.url ?? content.url;
  useEffect(() => {
    let alive = true;
    setUrl(null);
    setFailed(false);
    const promise = resolveMedia(client, content);
    if (!promise) {
      setFailed(true);
      return;
    }
    promise
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, mxc]);

  if (failed) return <span className="dim">[image: {content.body ?? "?"} — unavailable]</span>;
  if (!url) return <span className="dim">[image: loading …]</span>;
  return (
    <a href={url} target="_blank" rel="noreferrer">
      <img className="inline-image" src={url} alt={content.body ?? "image"} loading="lazy" />
    </a>
  );
}

/** Download-Link für Dateien/Audio/Video — lädt erst beim Klick */
export function MediaLink({
  client,
  content,
  label,
}: {
  client: MatrixClient;
  content: MediaContent;
  label: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const open = async (e: MouseEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const promise = resolveMedia(client, content);
      if (!promise) throw new Error("no media url");
      const url = await promise;
      const a = document.createElement("a");
      a.href = url;
      a.download = content.body ?? "file";
      a.click();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <span className="dim">{label} — download failed</span>;
  return (
    <a href="#download" onClick={open}>
      {busy ? `${label} — downloading …` : label}
    </a>
  );
}
