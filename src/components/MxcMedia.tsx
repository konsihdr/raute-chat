import { useEffect, useState, type MouseEvent } from "react";
import type { MatrixClient } from "matrix-js-sdk";
import { resolveMedia, type MediaContent } from "../media";

/** Inline-Bildvorschau; Klick öffnet die Lightbox (oder neuen Tab als Fallback) */
export function MxcImage({
  client,
  content,
  onOpen,
}: {
  client: MatrixClient;
  content: MediaContent;
  onOpen?: () => void;
}) {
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
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      onClick={
        onOpen &&
        ((e) => {
          e.preventDefault();
          onOpen();
        })
      }
    >
      <img className="inline-image" src={url} alt={content.body ?? "image"} loading="lazy" />
    </a>
  );
}

/** Vollbild-Overlay: Esc schließt, ←/→ blättern durch die Bilder des Raums */
export function Lightbox({
  client,
  images,
  index,
  onClose,
  onNavigate,
}: {
  client: MatrixClient;
  images: MediaContent[];
  index: number;
  onClose: () => void;
  onNavigate: (index: number) => void;
}) {
  const content = images[index];
  const [url, setUrl] = useState<string | null>(null);

  const mxc = content?.file?.url ?? content?.url;
  useEffect(() => {
    let alive = true;
    setUrl(null);
    if (!content) return;
    resolveMedia(client, content)
      ?.then((u) => alive && setUrl(u))
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, mxc]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && index > 0) onNavigate(index - 1);
      if (e.key === "ArrowRight" && index < images.length - 1) onNavigate(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, images.length, onClose, onNavigate]);

  if (!content) return null;
  const label = content.body ?? content.filename ?? "";
  return (
    <div className="lightbox" onClick={onClose}>
      {index > 0 && (
        <button
          className="lightbox-nav prev"
          onClick={(e) => {
            e.stopPropagation();
            onNavigate(index - 1);
          }}
        >
          ‹
        </button>
      )}
      {url ? (
        <img src={url} alt={label} onClick={(e) => e.stopPropagation()} />
      ) : (
        <span className="dim">loading …</span>
      )}
      {index < images.length - 1 && (
        <button
          className="lightbox-nav next"
          onClick={(e) => {
            e.stopPropagation();
            onNavigate(index + 1);
          }}
        >
          ›
        </button>
      )}
      <div className="lightbox-caption">
        {label} ({index + 1}/{images.length})
      </div>
    </div>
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
