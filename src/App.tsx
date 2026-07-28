import { useCallback, useEffect, useRef, useState } from "react";
import { ClientEvent, EventType, MatrixEventEvent, MsgType, RoomEvent, RoomMemberEvent, type MatrixClient, type MatrixEvent, type Room } from "matrix-js-sdk";
import { CryptoEvent, type VerificationRequest } from "matrix-js-sdk/lib/crypto-api/index.js";
import { loadConfig, type AppConfig } from "./config";
import { pingUsage } from "./stats";
import {
  clearSession,
  createMatrixClient,
  errorMessage,
  isRoomMuted,
  loadSession,
  loginWithPassword,
  openDirectMessage,
  requestPersistentStorage,
  resolveLogin,
  saveSession,
  sessionIsPersistent,
  setRoomMuted,
  verifyWithRecoveryKey,
  type Session,
} from "./matrix";
import { notifyAllowed, showNotification } from "./notify";
import { watchForUpdates } from "./update";
import { roomNetwork } from "./network";
import { roomLabel } from "./format";
import { sendFile } from "./media";
import { FONT_SIZES, loadSettings, saveSettings, type Settings } from "./settings";
import { SettingsPanel } from "./components/SettingsPanel";
import { MemberList } from "./components/MemberList";
import { RoomInfo } from "./components/RoomInfo";
import { UserInfo } from "./components/UserInfo";
import { SpaceBrowser } from "./components/SpaceBrowser";
import { LoginScreen } from "./components/LoginScreen";
import { RoomList } from "./components/RoomList";
import { MessageLog } from "./components/MessageLog";
import { InputBar } from "./components/InputBar";
import { VerificationPanel } from "./components/VerificationPanel";

type Phase = "boot" | "login" | "connecting" | "ready";

export default function App() {
  const [phase, setPhase] = useState<Phase>("boot");
  const [config, setConfig] = useState<AppConfig>({});
  const [client, setClient] = useState<MatrixClient | null>(null);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [syncState, setSyncState] = useState("connecting");
  const [flash, setFlash] = useState<string | null>(null);
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const [verification, setVerification] = useState<VerificationRequest | null>(null);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [showSettings, setShowSettings] = useState(false);
  const [browseSpace, setBrowseSpace] = useState<Room | null>(null);
  // Mobile: Raumliste als Drawer (Toggle [#] in der Statusleiste)
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // IRC-Nickliste rechts ([names] bzw. /names), Sichtbarkeit bleibt gespeichert
  const [showMembers, setShowMembers] = useState(() => localStorage.getItem("matrixclient.members") === "1");
  const [showRoomInfo, setShowRoomInfo] = useState(false);
  // Klick auf einen Nick (Log oder Nickliste) → User-Overlay
  const [userInfo, setUserInfo] = useState<string | null>(null);
  // Antworten: Ziel-Event für die nächste gesendete Nachricht
  const [replyTo, setReplyTo] = useState<{
    eventId: string;
    senderId: string;
    nick: string;
    excerpt: string;
  } | null>(null);

  const toggleMembers = () => {
    setShowMembers((v) => {
      localStorage.setItem("matrixclient.members", v ? "0" : "1");
      return !v;
    });
  };

  // Das SDK hält den Zustand (Räume, Timelines) selbst; wir lesen ihn beim
  // Rendern direkt aus dem Client und stoßen bei Events nur ein Re-Render an.
  const [, setTick] = useState(0);
  const bump = useCallback(() => setTick((t) => t + 1), []);

  const bootedRef = useRef(false);
  const defaultRoomRef = useRef<string | undefined>(undefined);
  const lastReceiptRef = useRef<string | null>(null);

  // Refs für Event-Listener, die den jeweils aktuellen Wert brauchen,
  // ohne dass connect() neu erzeugt werden muss
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const selectedRoomIdRef = useRef<string | null>(null);
  selectedRoomIdRef.current = selectedRoomId;

  const updateSettings = useCallback((next: Settings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  useEffect(() => {
    document.body.style.fontSize = FONT_SIZES[settings.fontSize];
  }, [settings.fontSize]);

  // Theme auf <html> stempeln; bei "system" dem OS folgen (live)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      const effective = settings.theme === "system" ? (mq.matches ? "light" : "dark") : settings.theme;
      document.documentElement.dataset.theme = effective;
      document.documentElement.style.colorScheme = effective;
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [settings.theme]);

  const connect = useCallback(
    async (session: Session) => {
      setPhase("connecting");
      const c = await createMatrixClient(session);
      // Das SDK persistiert den Sync-Stand nur alle 5 Minuten — auf dem
      // iPhone wird die App aber oft vorher suspendiert/gekillt, und ohne
      // gespeicherten Sync-Token startet jede Sitzung mit einem vollen
      // Initial-Sync. Deshalb: sofort nach dem ersten Sync speichern,
      // alle 30 s, und immer beim Gang in den Hintergrund.
      const persist = () => {
        c.store.save(true).catch(() => {});
      };
      setInterval(persist, 30_000);
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) persist();
      });
      window.addEventListener("pagehide", persist);
      c.on(ClientEvent.Sync, (state) => {
        setSyncState(String(state).toLowerCase());
        if (String(state) === "PREPARED") {
          setPhase("ready");
          persist();
        }
        bump();
      });
      // Desktop-Benachrichtigung nach Push-Regeln (Mentions, DMs, …), aber
      // nicht für den gerade aktiven, fokussierten Raum. In verschlüsselten
      // Räumen ist das Event beim Timeline-Ereignis noch Ciphertext — dort
      // erst NACH der Entschlüsselung bewerten (Decrypted-Handler unten),
      // sonst sieht getPushActionsForEvent nur Ciphertext und es kommt nie
      // eine Benachrichtigung an. Dedup über die Event-ID, weil Timeline und
      // Decrypted für dasselbe Event feuern können.
      const notified = new Set<string>();
      const maybeNotify = (ev: MatrixEvent, room: Room | null | undefined) => {
        if (!room) return;
        const s = settingsRef.current;
        if (!s.desktopNotifications || !notifyAllowed()) return;
        if (ev.getSender() === c.getUserId()) return;
        const id = ev.getId();
        if (!id || notified.has(id)) return;
        if (!c.getPushActionsForEvent(ev, true)?.notify) return;
        if (room.roomId === selectedRoomIdRef.current && document.hasFocus()) return;
        // Alt-Events (Backfill/Scrollback/initialer Sync, verspätet
        // entschlüsselt) nicht nachträglich melden.
        if (Date.now() - ev.getTs() > 60_000) return;
        notified.add(id);
        const nick = room.getMember(ev.getSender() ?? "")?.name ?? ev.getSender() ?? "?";
        const body = typeof ev.getContent().body === "string" ? String(ev.getContent().body) : "new message";
        showNotification(roomLabel(room), `<${nick}> ${body}`, {
          tag: room.roomId,
          onClick: () => setSelectedRoomId(room.roomId),
        });
      };
      c.on(RoomEvent.Timeline, (ev, room, toStartOfTimeline, _removed, data) => {
        bump();
        if (toStartOfTimeline || !data.liveEvent) return;
        // Verschlüsseltes, noch nicht entschlüsseltes Event: der
        // Decrypted-Handler übernimmt die Benachrichtigung mit dem Klartext.
        if (ev.isEncrypted() && !ev.getClearContent()) return;
        maybeNotify(ev, room);
      });
      c.on(RoomEvent.Name, bump);
      c.on(RoomEvent.Receipt, bump);
      c.on(RoomEvent.MyMembership, bump);
      c.on(ClientEvent.Room, bump);
      // Push-Rules (z.B. /mute von einem anderen Gerät) kommen per Sync
      c.on(ClientEvent.AccountData, bump);
      c.on(RoomMemberEvent.Typing, bump);
      // Nachträglich entschlüsselte Events neu rendern und — jetzt mit
      // Klartext — auf Benachrichtigung prüfen (E2EE-Räume).
      c.on(MatrixEventEvent.Decrypted, (ev) => {
        bump();
        if (ev.isDecryptionFailure()) return;
        maybeNotify(ev, c.getRoom(ev.getRoomId() ?? ""));
      });
      c.on(CryptoEvent.VerificationRequestReceived, (req) => setVerification(req));
      // Nach der Verifikation gossippt das andere Gerät den Backup-Schlüssel —
      // sobald er da ist, die Nachrichtenhistorie aus dem Key-Backup holen.
      c.on(CryptoEvent.KeyBackupDecryptionKeyCached, () => {
        void (async () => {
          try {
            const res = await c.getCrypto()!.restoreKeyBackup();
            setFlash(`key backup restored: ${res.imported}/${res.total} keys`);
            bump();
          } catch (e) {
            console.warn("key backup restore failed", e);
          }
        })();
      });
      setClient(c);
      void (async () => {
        try {
          await c.initRustCrypto();
        } catch (e) {
          // z.B. IndexedDB gesperrt (zweiter Tab) — Client läuft dann unverschlüsselt weiter
          console.error("initRustCrypto failed", e);
          setFlash(`encryption unavailable: ${errorMessage(e)}`);
        }
        try {
          await c.startClient({ initialSyncLimit: 50 });
        } catch (e) {
          setFlash(`sync start failed: ${errorMessage(e)}`);
        }
        // Nicht auf PREPARED warten: mit Sync-Cache stehen die Räume sofort,
        // ohne Cache füllt sich die Liste sichtbar im Hintergrund — besser
        // als ein minutenlanger "connecting"-Screen auf dem iPhone.
        setPhase("ready");
      })();
    },
    [bump],
  );

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    void (async () => {
      const cfg = await loadConfig();
      setConfig(cfg);
      pingUsage(cfg);
      defaultRoomRef.current = cfg.defaultRoom;

      // Reihenfolge: gespeicherte Session (Access-Token) vor dem
      // vorkonfigurierten Passwort-Login — so loggen wir uns nicht
      // bei jedem Seitenaufruf neu ein.
      const existing = loadSession();
      if (existing) {
        // Persist-Grant bei jedem Start erneuern: Browser gewähren ihn oft
        // erst nach etwas Engagement (mehrfache Besuche), also ruhig erneut
        // fragen, wenn die Session bleiben soll.
        if (sessionIsPersistent()) void requestPersistentStorage();
        connect(existing).catch((e) => {
          // lieber Login-Maske mit Fehler als ein hängender Boot-Screen
          setLoginError(`reconnect failed: ${errorMessage(e)}`);
          setPhase("login");
        });
        return;
      }
      if (cfg.autoLogin && cfg.homeserverUrl && cfg.userId && cfg.password) {
        try {
          const s = await loginWithPassword(cfg.homeserverUrl, cfg.userId, cfg.password);
          saveSession(s, true);
          void connect(s);
          return;
        } catch (e) {
          setLoginError(`auto-login failed: ${errorMessage(e)}`);
        }
      }
      setPhase("login");
    })();
  }, [connect]);

  // Nach dem ersten Sync den Default-Raum (aus der Config) oder den ersten
  // Raum auswählen. Läuft bei jedem Render, weil Räume erst nach und nach
  // aus dem Sync auftauchen.
  useEffect(() => {
    if (phase !== "ready" || !client || selectedRoomId) return;
    const rooms = client
      .getRooms()
      .filter((r) => r.getMyMembership() === "join" && !r.isSpaceRoom());
    if (rooms.length === 0) return;
    const wanted = defaultRoomRef.current;
    const match = wanted
      ? rooms.find((r) => r.roomId === wanted || r.getCanonicalAlias() === wanted)
      : undefined;
    const fallback = [...rooms].sort((a, b) => roomLabel(a).localeCompare(roomLabel(b)))[0];
    setSelectedRoomId((match ?? fallback).roomId);
  });

  // Lesebestätigung für die letzte sichtbare Nachricht des aktiven Raums,
  // damit die Unread-Zähler (auch auf anderen Geräten) stimmen.
  useEffect(() => {
    if (phase !== "ready" || !client || !selectedRoomId) return;
    const room = client.getRoom(selectedRoomId);
    const events = room?.getLiveTimeline().getEvents() ?? [];
    const last = events[events.length - 1];
    if (!last || last.getId() === lastReceiptRef.current) return;
    lastReceiptRef.current = last.getId() ?? null;
    client.sendReadReceipt(last).catch(() => {});
  });

  // Reply-Kontext gilt nur für den Raum, in dem er gesetzt wurde
  useEffect(() => {
    setReplyTo(null);
  }, [selectedRoomId]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 6000);
    return () => clearTimeout(t);
  }, [flash]);

  useEffect(() => watchForUpdates(setUpdateVersion), []);

  // Seitenleisten per Drag anpassen; Breiten leben als CSS-Variablen
  // (kein Re-Render beim Ziehen) und werden in localStorage gemerkt.
  useEffect(() => {
    const rl = localStorage.getItem("matrixclient.sidebar.width");
    const ml = localStorage.getItem("matrixclient.members.width");
    if (rl) document.documentElement.style.setProperty("--roomlist-w", `${rl}px`);
    if (ml) document.documentElement.style.setProperty("--memberlist-w", `${ml}px`);
  }, []);

  const startResize = (e: React.MouseEvent, which: "roomlist" | "members") => {
    e.preventDefault();
    const move = (ev: MouseEvent) => {
      if (which === "roomlist") {
        const w = Math.min(420, Math.max(140, ev.clientX));
        document.documentElement.style.setProperty("--roomlist-w", `${w}px`);
      } else {
        const w = Math.min(420, Math.max(120, window.innerWidth - ev.clientX));
        document.documentElement.style.setProperty("--memberlist-w", `${w}px`);
      }
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      const style = document.documentElement.style;
      const rl = style.getPropertyValue("--roomlist-w").replace("px", "");
      const ml = style.getPropertyValue("--memberlist-w").replace("px", "");
      if (rl) localStorage.setItem("matrixclient.sidebar.width", rl);
      if (ml) localStorage.setItem("matrixclient.members.width", ml);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  // Eigene Tipp-Anzeige: gedrosselt senden (max. alle 3s), Stop sofort
  const typingSentRef = useRef(0);
  const handleTyping = (typing: boolean) => {
    if (!client || !selectedRoomId) return;
    const now = Date.now();
    if (typing) {
      if (now - typingSentRef.current < 3000) return;
      typingSentRef.current = now;
      client.sendTyping(selectedRoomId, true, 5000).catch(() => {});
    } else {
      if (typingSentRef.current === 0) return; // nichts angekündigt → nichts zu stoppen
      typingSentRef.current = 0;
      client.sendTyping(selectedRoomId, false, 0).catch(() => {});
    }
  };

  const handleOpenDM = async (userId: string) => {
    if (!client) return;
    setUserInfo(null);
    try {
      const roomId = await openDirectMessage(client, userId);
      setSelectedRoomId(roomId);
      setSidebarOpen(false);
    } catch (e) {
      setFlash(errorMessage(e));
    }
  };

  const handleLogin = async (userInput: string, password: string, remember: boolean) => {
    setLoginError(null);
    try {
      const { user, homeserverUrl } = await resolveLogin(userInput, config.homeserverUrl);
      const s = await loginWithPassword(homeserverUrl, user, password);
      saveSession(s, remember);
      await connect(s);
    } catch (e) {
      setLoginError(errorMessage(e));
    }
  };

  const handleLogout = async () => {
    try {
      await client?.logout(true);
    } catch {
      // Token evtl. schon ungültig — Session lokal trotzdem verwerfen
    }
    try {
      await client?.clearStores(); // inkl. Crypto-Store, sonst bleiben Schlüssel des alten Geräts liegen
    } catch {}
    clearSession();
    location.reload();
  };

  const handleVerified = useCallback(() => {
    setFlash("session verified ✔");
    // Falls der Backup-Schlüssel schon im Cache ist, direkt restaurieren;
    // sonst übernimmt der KeyBackupDecryptionKeyCached-Listener.
    const crypto = client?.getCrypto();
    if (!crypto) return;
    void (async () => {
      try {
        await crypto.checkKeyBackupAndEnable();
        const res = await crypto.restoreKeyBackup();
        setFlash(`key backup restored: ${res.imported}/${res.total} keys`);
        bump();
      } catch {
        // Schlüssel noch nicht da — kommt per Gossip, siehe Listener
      }
    })();
  }, [client, bump]);

  const runCommand = async (input: string) => {
    if (!client) return;
    const [cmd, ...rest] = input.split(" ");
    const arg = rest.join(" ").trim();
    switch (cmd.toLowerCase()) {
      case "join": {
        if (!arg) return setFlash("usage: /join #room:server");
        const room = await client.joinRoom(arg);
        setSelectedRoomId(room.roomId);
        break;
      }
      case "part":
      case "leave": {
        if (!selectedRoomId) return;
        await client.leave(selectedRoomId);
        setSelectedRoomId(null);
        break;
      }
      case "me": {
        if (selectedRoomId && arg) await client.sendEmoteMessage(selectedRoomId, arg);
        break;
      }
      case "topic": {
        if (!selectedRoomId) return;
        if (!arg) {
          const room = client.getRoom(selectedRoomId);
          const topic = room?.currentState.getStateEvents(EventType.RoomTopic, "")?.getContent().topic;
          return setFlash(topic ? `topic: ${topic}` : "no topic set");
        }
        await client.sendStateEvent(selectedRoomId, EventType.RoomTopic, { topic: arg }, "");
        break;
      }
      case "nick": {
        if (!arg) return setFlash("usage: /nick <name>");
        await client.setDisplayName(arg);
        setFlash(`you are now known as ${arg}`);
        break;
      }
      case "shrug": {
        if (selectedRoomId) await client.sendTextMessage(selectedRoomId, `¯\\_(ツ)_/¯ ${arg}`.trimEnd());
        break;
      }
      case "verify": {
        const crypto = client.getCrypto();
        if (!crypto) return setFlash("encryption not initialised");
        // /verify <recovery key | security phrase> → diese Session ohne
        // zweites Gerät verifizieren. /verify ohne Argument → Emoji-SAS.
        if (arg) {
          try {
            setFlash("verifying this session …");
            const res = await verifyWithRecoveryKey(client, arg);
            setFlash(
              res
                ? `session verified ✔ — key backup: ${res.imported}/${res.total} keys`
                : "session verified ✔",
            );
            bump();
          } catch (e) {
            setFlash(errorMessage(e));
          }
          break;
        }
        const req = await crypto.requestOwnUserVerification();
        setVerification(req);
        break;
      }
      case "mute":
      case "unmute": {
        if (!selectedRoomId) return setFlash("no room selected");
        const mute = cmd === "mute";
        if (mute === isRoomMuted(client, selectedRoomId)) {
          return setFlash(mute ? "room is already muted" : "room is not muted");
        }
        await setRoomMuted(client, selectedRoomId, mute);
        setFlash(mute ? "room muted — no more notifications or badges" : "room unmuted");
        break;
      }
      case "settings":
        setShowSettings(true);
        break;
      case "msg":
      case "query": {
        const [target, ...rest] = arg.split(" ");
        if (!target || !target.startsWith("@") || !target.includes(":")) {
          return setFlash("usage: /msg @user:server [text]");
        }
        const roomId = await openDirectMessage(client, target);
        setSelectedRoomId(roomId);
        setSidebarOpen(false);
        const text = rest.join(" ").trim();
        if (text) await client.sendTextMessage(roomId, text);
        break;
      }
      case "names":
      case "users":
        toggleMembers();
        break;
      case "info":
        if (!selectedRoomId) return setFlash("no room selected");
        setShowRoomInfo(true);
        break;
      case "space":
      case "spaces": {
        const spaces = client
          .getRooms()
          .filter((r) => r.isSpaceRoom() && r.getMyMembership() === "join");
        if (spaces.length === 0) return setFlash("you are not in any space — join one with /join #space:server");
        if (!arg) {
          if (spaces.length === 1) return setBrowseSpace(spaces[0]);
          return setFlash(`spaces: ${spaces.map((s) => s.name).join(", ")} — open with /space <name>`);
        }
        const match = spaces.find(
          (s) =>
            s.roomId === arg ||
            s.getCanonicalAlias() === arg ||
            s.name.toLowerCase().includes(arg.toLowerCase()),
        );
        if (!match) return setFlash(`no joined space matching "${arg}"`);
        setBrowseSpace(match);
        break;
      }
      case "help":
        setFlash("commands: /join /leave /msg /me /topic /nick /space /names /info /mute /unmute /verify /settings /shrug /help");
        break;
      default:
        setFlash(`unknown command: /${cmd} (try /help)`);
    }
  };

  const handleFiles = async (files: File[]) => {
    if (!client || !selectedRoomId) return;
    const room = client.getRoom(selectedRoomId);
    if (!room) return;
    for (const file of files) {
      try {
        setFlash(`uploading ${file.name || "file"} …`);
        await sendFile(client, room, file);
        setFlash(null);
      } catch (e) {
        setFlash(`upload failed: ${errorMessage(e)}`);
      }
    }
  };

  const handleSend = async (raw: string) => {
    if (!client) return;
    const text = raw.trimEnd();
    if (!text) return;
    try {
      if (text.startsWith("//")) {
        // IRC-Konvention: "//foo" schickt "/foo" als normalen Text
        if (selectedRoomId) await client.sendTextMessage(selectedRoomId, text.slice(1));
      } else if (text.startsWith("/")) {
        await runCommand(text.slice(1));
      } else if (selectedRoomId && replyTo) {
        // Rich Reply (m.in_reply_to) mit dem üblichen Zitat-Fallback im body
        await client.sendMessage(selectedRoomId, {
          msgtype: MsgType.Text,
          body: `> <${replyTo.senderId}> ${replyTo.excerpt}\n\n${text}`,
          "m.relates_to": { "m.in_reply_to": { event_id: replyTo.eventId } },
        });
        setReplyTo(null);
      } else if (selectedRoomId) {
        await client.sendTextMessage(selectedRoomId, text);
      }
    } catch (e) {
      setFlash(errorMessage(e));
    }
  };

  if (phase === "boot" || phase === "connecting") {
    return (
      <div className="app centered">
        <div className="boot">
          <div className="logintitle">*** raute chat ***</div>
          <p className="dim">
            {phase === "boot" ? "loading configuration …" : "connecting & syncing …"}
          </p>
        </div>
      </div>
    );
  }

  if (phase === "login" || !client) {
    return <LoginScreen config={config} error={loginError} onLogin={handleLogin} />;
  }

  const rooms = client.getRooms();
  const selectedRoom = selectedRoomId ? client.getRoom(selectedRoomId) : null;
  const me = client.getUserId() ?? "";
  const typingNames = (selectedRoom?.getMembers() ?? [])
    .filter((m) => m.typing && m.userId !== me)
    .map((m) => m.name);
  const nick =
    selectedRoom?.getMember(me)?.name ??
    client.getUser(me)?.displayName ??
    me.split(":")[0].replace("@", "");
  const topic = selectedRoom?.currentState
    .getStateEvents(EventType.RoomTopic, "")
    ?.getContent().topic as string | undefined;

  return (
    <div className="app">
      <header className="statusbar">
        <button className="linkbtn menubtn" onClick={() => setSidebarOpen((o) => !o)} title="channel list">
          [#]
        </button>
        <span className="chunk ident">[{new URL(client.baseUrl).host}]</span>
        <span className="chunk ident">[{me}]</span>
        {syncState !== "syncing" && syncState !== "prepared" && (
          <span className="chunk warn">[sync: {syncState}]</span>
        )}
        {updateVersion && (
          <span className="chunk warn">
            -!- update available (v{updateVersion}) —{" "}
            <button className="linkbtn" onClick={() => location.reload()}>
              [reload]
            </button>
          </span>
        )}
        {flash && <span className="chunk flash">-!- {flash}</span>}
        <span className="spacer" />
        <button className="linkbtn" onClick={() => setShowSettings(true)}>
          settings
        </button>
        <button className="linkbtn" onClick={handleLogout}>
          logout
        </button>
      </header>
      {verification && (
        <VerificationPanel
          request={verification}
          onDone={handleVerified}
          onClose={() => setVerification(null)}
        />
      )}
      <div className={sidebarOpen ? "main sidebar-open" : "main"}>
        <div className="drawer-backdrop" onClick={() => setSidebarOpen(false)} />
        <RoomList
          client={client}
          rooms={rooms}
          selectedRoomId={selectedRoomId}
          grouping={settings.roomGrouping}
          onGroupingChange={(roomGrouping) => updateSettings({ ...settings, roomGrouping })}
          onSelect={(roomId) => {
            setSelectedRoomId(roomId);
            setSidebarOpen(false);
          }}
          onBrowseSpace={setBrowseSpace}
          onAcceptInvite={async (roomId) => {
            try {
              await client.joinRoom(roomId);
              setSelectedRoomId(roomId);
              setSidebarOpen(false);
            } catch (e) {
              setFlash(errorMessage(e));
            }
          }}
        />
        <div className="resizer" title="Breite ziehen" onMouseDown={(e) => startResize(e, "roomlist")} />
        <section
          className="chat"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const files = Array.from(e.dataTransfer.files);
            if (files.length > 0) void handleFiles(files);
          }}
        >
          <div className="topicbar">
            {selectedRoom ? (
              <>
                <span className="roomname">{roomLabel(selectedRoom)}</span>
                {(() => {
                  const net = roomNetwork(client, selectedRoom);
                  return net ? (
                    <span className={`nettag ${net.key}`} title={net.label}>
                      {net.tag}
                    </span>
                  ) : null;
                })()}
                {selectedRoom.hasEncryptionStateEvent() && <span className="mode"> [+e]</span>}
                {topic && <span className="topic"> | {topic}</span>}
                <span className="spacer" />
                <button className="linkbtn" title="room info (/info)" onClick={() => setShowRoomInfo(true)}>
                  [i]
                </button>
                <button className="linkbtn" title="toggle member list (/names)" onClick={toggleMembers}>
                  [{selectedRoom.getJoinedMemberCount()}]
                </button>
              </>
            ) : (
              <span className="dim">no room selected</span>
            )}
          </div>
          <div className="chatbody">
            {selectedRoom ? (
              <MessageLog
                client={client}
                room={selectedRoom}
                settings={settings}
                onUserClick={setUserInfo}
                onReply={setReplyTo}
              />
            ) : (
              <div className="log">
                <div className="line system dim">
                  *** Welcome to Raute Chat. Join a room with /join #room:server
                </div>
              </div>
            )}
            {showMembers && selectedRoom && (
              <>
                <div className="resizer" title="Breite ziehen" onMouseDown={(e) => startResize(e, "members")} />
                <MemberList room={selectedRoom} onUserClick={setUserInfo} />
              </>
            )}
          </div>
          {replyTo && (
            <div className="replybar">
              ↳ replying to <span className="nick">{replyTo.nick}</span>: {replyTo.excerpt}
              <button className="linkbtn" onClick={() => setReplyTo(null)}>
                [x]
              </button>
            </div>
          )}
          {/* immer gerendert (feste Höhe) — sonst verdeckt das Erscheinen
              der Tipp-Zeile die unterste Chat-Zeile */}
          <div className="typingbar">
            {typingNames.length > 0
              ? `* ${typingNames.join(", ")} ${typingNames.length === 1 ? "is" : "are"} typing …`
              : " "}
          </div>
          <InputBar
            nick={nick}
            roomLabel={selectedRoom ? roomLabel(selectedRoom) : null}
            onSend={handleSend}
            onTyping={handleTyping}
            onFiles={(files) => void handleFiles(files)}
          />
        </section>
      </div>
      {showRoomInfo && selectedRoom && (
        <RoomInfo client={client} room={selectedRoom} onChange={bump} onClose={() => setShowRoomInfo(false)} />
      )}
      {userInfo && (
        <UserInfo
          client={client}
          userId={userInfo}
          room={selectedRoom}
          onClose={() => setUserInfo(null)}
          onOpenDM={(id) => void handleOpenDM(id)}
        />
      )}
      {browseSpace && (
        <SpaceBrowser
          client={client}
          space={browseSpace}
          onSelectRoom={(roomId) => {
            setSelectedRoomId(roomId);
            setBrowseSpace(null);
          }}
          onClose={() => setBrowseSpace(null)}
        />
      )}
      {showSettings && (
        <SettingsPanel
          client={client}
          settings={settings}
          onChange={updateSettings}
          onVerify={(req) => {
            // Panel schließen, damit das Verifikations-Banner sichtbar wird
            setVerification(req);
            setShowSettings(false);
          }}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
