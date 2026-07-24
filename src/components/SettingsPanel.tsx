import { useEffect, useRef, useState } from "react";
import type { IMyDevice, MatrixClient } from "matrix-js-sdk";
import type { VerificationRequest } from "matrix-js-sdk/lib/crypto-api/index.js";
import { FONT_SIZES, type Settings } from "../settings";
import { errorMessage, getSyncCacheStatus, verifyWithRecoveryKey } from "../matrix";
import { getNotifyPermission, notificationsSupported, requestNotifyPermission } from "../notify";
import { resolveMedia } from "../media";

type Tab = "account" | "appearance" | "notifications" | "sessions";

const TABS: { id: Tab; label: string }[] = [
  { id: "account", label: "account" },
  { id: "appearance", label: "appearance" },
  { id: "notifications", label: "notifications" },
  { id: "sessions", label: "sessions" },
];

interface Props {
  client: MatrixClient;
  settings: Settings;
  onChange: (settings: Settings) => void;
  /** Geräte-Verifikation aus der Sessions-Liste heraus starten */
  onVerify: (request: VerificationRequest) => void;
  onClose: () => void;
}

/** Element-artiger Einstellungsdialog: Tabs links, Inhalt rechts — im IRC-Look. */
export function SettingsPanel({ client, settings, onChange, onVerify, onClose }: Props) {
  const [tab, setTab] = useState<Tab>("account");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="settings">
        <nav className="settings-tabs">
          <div className="settings-title">*** settings ***</div>
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`settings-tab${tab === t.id ? " active" : ""}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
          <span className="spacer" />
          <button className="settings-tab" onClick={onClose}>
            close [esc]
          </button>
        </nav>
        <div className="settings-content">
          {tab === "account" && <AccountTab client={client} />}
          {tab === "appearance" && <AppearanceTab settings={settings} onChange={onChange} />}
          {tab === "notifications" && <NotificationsTab settings={settings} onChange={onChange} />}
          {tab === "sessions" && <SessionsTab client={client} onVerify={onVerify} />}
        </div>
      </div>
    </div>
  );
}

function AccountTab({ client }: { client: MatrixClient }) {
  const me = client.getUserId() ?? "";
  const [displayName, setDisplayName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    void client
      .getProfileInfo(me)
      .then((profile) => {
        if (!alive) return;
        if (profile.displayname) setDisplayName(profile.displayname);
        if (profile.avatar_url) {
          void resolveMedia(client, { url: profile.avatar_url })
            ?.then((u) => alive && setAvatarUrl(u))
            .catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [client, me]);

  const saveName = async () => {
    try {
      await client.setDisplayName(displayName.trim());
      setStatus(`display name saved: ${displayName.trim()}`);
    } catch (e) {
      setStatus(errorMessage(e));
    }
  };

  const uploadAvatar = async (file: File) => {
    try {
      setStatus("uploading avatar …");
      const upload = await client.uploadContent(file, { type: file.type || undefined });
      await client.setAvatarUrl(upload.content_uri);
      const url = await resolveMedia(client, { url: upload.content_uri });
      if (url) setAvatarUrl(url);
      setStatus("avatar updated");
    } catch (e) {
      setStatus(errorMessage(e));
    }
  };

  return (
    <div>
      <h3>account</h3>
      <div className="setting-row">
        <span className="setting-label">user</span>
        <span>{me}</span>
      </div>
      <div className="setting-row">
        <span className="setting-label">server</span>
        <span>{new URL(client.baseUrl).host}</span>
      </div>
      <div className="setting-row">
        <span className="setting-label">display name</span>
        <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        <button className="linkbtn" onClick={() => void saveName()}>
          [save]
        </button>
      </div>
      <div className="setting-row">
        <span className="setting-label">avatar</span>
        {avatarUrl ? <img className="avatar-img" src={avatarUrl} alt="avatar" /> : <span className="dim">none</span>}
        <button className="linkbtn" onClick={() => fileRef.current?.click()}>
          [change]
        </button>
        <input
          type="file"
          accept="image/*"
          hidden
          ref={fileRef}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void uploadAvatar(file);
            e.target.value = "";
          }}
        />
      </div>
      {status && <div className="setting-status">-!- {status}</div>}
    </div>
  );
}

function AppearanceTab({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  return (
    <div>
      <h3>appearance</h3>
      <div className="setting-row">
        <span className="setting-label">theme</span>
        <select
          value={settings.theme}
          onChange={(e) => onChange({ ...settings, theme: e.target.value as Settings["theme"] })}
        >
          <option value="dark">dark (irssi)</option>
          <option value="light">light (paper)</option>
          <option value="system">system</option>
        </select>
      </div>
      <div className="setting-row">
        <span className="setting-label">font size</span>
        <select
          value={settings.fontSize}
          onChange={(e) => onChange({ ...settings, fontSize: e.target.value as Settings["fontSize"] })}
        >
          {(Object.keys(FONT_SIZES) as Settings["fontSize"][]).map((size) => (
            <option key={size} value={size}>
              {size} ({FONT_SIZES[size]})
            </option>
          ))}
        </select>
      </div>
      <div className="setting-row">
        <span className="setting-label">grouping</span>
        <select
          value={settings.roomGrouping}
          onChange={(e) => onChange({ ...settings, roomGrouping: e.target.value as Settings["roomGrouping"] })}
        >
          <option value="network">by network</option>
          <option value="spaces">by space</option>
          <option value="none">none (flat list)</option>
        </select>
        <span className="dim">Raumliste in der Seitenleiste</span>
      </div>
      <label className="setting-row">
        <span className="setting-label">inline images</span>
        <input
          type="checkbox"
          checked={settings.inlineImages}
          onChange={(e) => onChange({ ...settings, inlineImages: e.target.checked })}
        />
        <span className="dim">off = Bilder nur als Link (IRC-puristisch)</span>
      </label>
      <label className="setting-row">
        <span className="setting-label">joins/parts</span>
        <input
          type="checkbox"
          checked={settings.showMembershipEvents}
          onChange={(e) => onChange({ ...settings, showMembershipEvents: e.target.checked })}
        />
        <span className="dim">off = keine {"-->"} joined / {"<--"} left Zeilen</span>
      </label>
      <div className="setting-row">
        <span className="setting-label">version</span>
        <span>raute-chat {__APP_VERSION__}</span>
      </div>
    </div>
  );
}

function NotificationsTab({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const [permission, setPermission] = useState<string>("…");

  useEffect(() => {
    void getNotifyPermission().then(setPermission);
  }, []);

  const toggle = (enabled: boolean) => {
    onChange({ ...settings, desktopNotifications: enabled });
    if (enabled && notificationsSupported) {
      void requestNotifyPermission().then(setPermission);
    }
  };

  return (
    <div>
      <h3>notifications</h3>
      <label className="setting-row">
        <span className="setting-label">desktop</span>
        <input
          type="checkbox"
          checked={settings.desktopNotifications}
          disabled={!notificationsSupported}
          onChange={(e) => toggle(e.target.checked)}
        />
        <span className="dim">
          {notificationsSupported ? `permission: ${permission}` : "not supported here"}
        </span>
      </label>
      <p className="dim">
        Benachrichtigt nach deinen Matrix-Push-Regeln (Mentions, DMs, …), wenn das Fenster nicht
        fokussiert oder der Raum nicht aktiv ist.
      </p>
      <SyncCacheRow />
    </div>
  );
}

/** Diagnose: greift der IndexedDB-Sync-Cache oder lief der Start ohne? */
function SyncCacheRow() {
  const s = getSyncCacheStatus();
  const text =
    s.state === "ok"
      ? `✔ aktiv (Start in ${s.ms} ms)`
      : s.state === "fallback"
        ? `✘ Fallback auf Memory-Store: ${s.reason}`
        : "unbekannt";
  return (
    <label className="setting-row">
      <span className="setting-label">sync cache</span>
      <span className="dim">{text}</span>
    </label>
  );
}

function SessionsTab({
  client,
  onVerify,
}: {
  client: MatrixClient;
  onVerify: (request: VerificationRequest) => void;
}) {
  const [devices, setDevices] = useState<IMyDevice[] | null>(null);
  const [verifiedMap, setVerifiedMap] = useState<Record<string, boolean>>({});
  const [backupVersion, setBackupVersion] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [sessionName, setSessionName] = useState("");
  const [recoveryKey, setRecoveryKey] = useState("");
  const [reload, setReload] = useState(0);
  const me = client.getUserId() ?? "";
  const myDeviceId = client.getDeviceId();
  const crypto = client.getCrypto();

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await client.getDevices();
        const list = [...res.devices].sort((a, b) => (b.last_seen_ts ?? 0) - (a.last_seen_ts ?? 0));
        if (!alive) return;
        setDevices(list);
        const current = list.find((d) => d.device_id === myDeviceId);
        if (current?.display_name) setSessionName(current.display_name);
        if (crypto) {
          const entries = await Promise.all(
            list.map(async (d) => {
              const st = await crypto.getDeviceVerificationStatus(me, d.device_id).catch(() => null);
              // Für die EIGENE Session zählt nur Cross-Signing: isVerified() wäre
              // hier durch lokales Selbstvertrauen (localVerified) immer true und
              // würde eine unverifizierte Sitzung fälschlich als ✔ zeigen.
              const verified = st
                ? d.device_id === myDeviceId
                  ? st.crossSigningVerified
                  : st.isVerified()
                : false;
              return [d.device_id, verified] as const;
            }),
          );
          if (!alive) return;
          setVerifiedMap(Object.fromEntries(entries));
          setBackupVersion(await crypto.getActiveSessionBackupVersion());
        }
      } catch (e) {
        if (alive) {
          setStatus(errorMessage(e));
          setDevices([]);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [client, reload]);

  const verifyDevice = async (deviceId: string) => {
    if (!crypto) return;
    try {
      onVerify(await crypto.requestDeviceVerification(me, deviceId));
    } catch (e) {
      setStatus(errorMessage(e));
    }
  };

  const renameSession = async () => {
    if (!myDeviceId) return;
    try {
      await client.setDeviceDetails(myDeviceId, { display_name: sessionName.trim() });
      setStatus("session renamed");
    } catch (e) {
      setStatus(errorMessage(e));
    }
  };

  const restoreBackup = async () => {
    if (!crypto) return;
    try {
      setStatus("restoring key backup …");
      const res = await crypto.restoreKeyBackup();
      setStatus(`key backup restored: ${res.imported}/${res.total} keys`);
    } catch (e) {
      setStatus(errorMessage(e));
    }
  };

  const verifyWithKey = async () => {
    if (!recoveryKey.trim()) return;
    try {
      setStatus("verifying this session …");
      const res = await verifyWithRecoveryKey(client, recoveryKey);
      setStatus(
        res ? `session verified ✔ — key backup: ${res.imported}/${res.total} keys` : "session verified ✔",
      );
      setRecoveryKey("");
      setReload((n) => n + 1);
    } catch (e) {
      setStatus(errorMessage(e));
    }
  };

  return (
    <div>
      <h3>sessions</h3>
      <div className="setting-row">
        <span className="setting-label">this session</span>
        <input value={sessionName} onChange={(e) => setSessionName(e.target.value)} placeholder="session name" />
        <button className="linkbtn" onClick={() => void renameSession()}>
          [rename]
        </button>
      </div>
      <div className="setting-row">
        <span className="setting-label">key backup</span>
        <span>{crypto ? (backupVersion ? `enabled (v${backupVersion})` : "not enabled") : "crypto off"}</span>
        {backupVersion && (
          <button className="linkbtn" onClick={() => void restoreBackup()}>
            [restore]
          </button>
        )}
      </div>
      {crypto && myDeviceId && verifiedMap[myDeviceId] === false && (
        <>
          <div className="setting-row">
            <span className="setting-label">verify session</span>
            <input
              type="password"
              value={recoveryKey}
              onChange={(e) => setRecoveryKey(e.target.value)}
              placeholder="recovery key or security phrase"
              onKeyDown={(e) => e.key === "Enter" && void verifyWithKey()}
            />
            <button className="linkbtn" onClick={() => void verifyWithKey()}>
              [verify]
            </button>
          </div>
          <p className="dim">
            Verifiziert diese Sitzung mit deinem Wiederherstellungsschlüssel oder deiner
            Sicherheitsphrase — kein zweites Gerät nötig.
          </p>
        </>
      )}
      {status && <div className="setting-status">-!- {status}</div>}
      {devices === null ? (
        <p className="dim">loading devices …</p>
      ) : (
        <div className="devicelist">
          {devices.map((d) => {
            const isMe = d.device_id === myDeviceId;
            const verified = verifiedMap[d.device_id];
            return (
              <div key={d.device_id} className="devicerow">
                <span className={verified ? "dev-ok" : "dev-warn"}>{verified ? "✔" : "✘"}</span>
                <span className="dev-name">
                  {d.display_name || d.device_id}
                  {isMe && <span className="dim"> (this session)</span>}
                </span>
                <span className="dim">{d.device_id}</span>
                <span className="dim">
                  {d.last_seen_ts ? new Date(d.last_seen_ts).toLocaleString() : ""}
                </span>
                {!verified && !isMe && crypto && (
                  <button className="linkbtn" onClick={() => void verifyDevice(d.device_id)}>
                    [verify]
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
