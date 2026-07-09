import { EventType, MsgType, type MatrixClient, type Room } from "matrix-js-sdk";
import { decryptAttachment, encryptAttachment, type IEncryptedFile } from "matrix-encrypt-attachment";

/**
 * Medien-Schicht. Zwei Besonderheiten von Matrix/Synapse:
 *
 * 1. Neuere Synapse-Versionen liefern Medien nur noch über authentifizierte
 *    Endpoints aus — ein nacktes <img src> kann den Authorization-Header
 *    aber nicht mitschicken. Deshalb laden wir per fetch (mit Token) und
 *    zeigen Blob-URLs an.
 * 2. In E2EE-Räumen sind Anhänge separat verschlüsselt (content.file statt
 *    content.url) — nach dem Download wird per matrix-encrypt-attachment
 *    entschlüsselt, vor dem Upload entsprechend verschlüsselt.
 */

/** Inhalt eines Medien-Events (m.image, m.file, m.sticker, …) */
export interface MediaContent {
  body?: string;
  /** Dateiname (MSC2530); wenn body davon abweicht, ist body eine Caption */
  filename?: string;
  url?: string;
  file?: IEncryptedFile & { url: string };
  info?: { mimetype?: string; size?: number };
}

const mediaCache = new Map<string, Promise<string>>();

/** mxc:// → Blob-URL (gecacht, damit Re-Renders nicht neu herunterladen) */
export function resolveMedia(client: MatrixClient, content: MediaContent): Promise<string> | null {
  const mxc = content.file?.url ?? content.url;
  if (!mxc || typeof mxc !== "string" || !mxc.startsWith("mxc://")) return null;
  const cacheKey = content.file ? `${mxc}#enc` : mxc;
  let promise = mediaCache.get(cacheKey);
  if (!promise) {
    promise = fetchMedia(client, mxc, content.file, content.info?.mimetype);
    mediaCache.set(cacheKey, promise);
    promise.catch(() => mediaCache.delete(cacheKey));
  }
  return promise;
}

async function fetchMedia(
  client: MatrixClient,
  mxc: string,
  file: (IEncryptedFile & { url: string }) | undefined,
  mimetype: string | undefined,
): Promise<string> {
  const httpUrl = client.mxcUrlToHttp(mxc, undefined, undefined, undefined, false, true, true);
  if (!httpUrl) throw new Error(`invalid mxc url: ${mxc}`);
  const res = await fetch(httpUrl, {
    headers: { Authorization: `Bearer ${client.getAccessToken()}` },
  });
  if (!res.ok) throw new Error(`media download failed: HTTP ${res.status}`);
  let buf = await res.arrayBuffer();
  if (file) buf = await decryptAttachment(buf, file);
  return URL.createObjectURL(new Blob([buf], { type: mimetype ?? "application/octet-stream" }));
}

function msgTypeForFile(file: File): MsgType {
  if (file.type.startsWith("image/")) return MsgType.Image;
  if (file.type.startsWith("video/")) return MsgType.Video;
  if (file.type.startsWith("audio/")) return MsgType.Audio;
  return MsgType.File;
}

/** Datei hochladen und als Nachricht senden — verschlüsselt, wenn der Raum es ist. */
export async function sendFile(client: MatrixClient, room: Room, file: File): Promise<void> {
  const content: MediaContent & { msgtype: MsgType } = {
    msgtype: msgTypeForFile(file),
    body: file.name || "attachment",
    info: { mimetype: file.type || "application/octet-stream", size: file.size },
  };

  if (room.hasEncryptionStateEvent()) {
    const encrypted = await encryptAttachment(await file.arrayBuffer());
    const upload = await client.uploadContent(new Blob([encrypted.data]), {
      type: "application/octet-stream",
      includeFilename: false,
    });
    content.file = { ...encrypted.info, url: upload.content_uri } as MediaContent["file"];
  } else {
    const upload = await client.uploadContent(file, { type: file.type || undefined });
    content.url = upload.content_uri;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await client.sendEvent(room.roomId, EventType.RoomMessage, content as any);
}
