import { useState, type FormEvent } from "react";
import type { AppConfig } from "../config";

interface Props {
  config: AppConfig;
  error: string | null;
  onLogin: (homeserver: string, user: string, password: string) => Promise<void>;
}

export function LoginScreen({ config, error, onLogin }: Props) {
  const [homeserver, setHomeserver] = useState(config.homeserverUrl ?? "");
  const [user, setUser] = useState(config.userId ?? "");
  const [password, setPassword] = useState(config.password ?? "");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await onLogin(homeserver.trim(), user.trim(), password);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app centered">
      <form className="loginbox" onSubmit={submit}>
        <div className="logintitle">*** MatrixClient — connect ***</div>
        <label>
          <span>server</span>
          <input
            value={homeserver}
            onChange={(e) => setHomeserver(e.target.value)}
            placeholder="https://matrix.example.org"
            autoFocus={!homeserver}
            required
          />
        </label>
        <label>
          <span>user</span>
          <input
            value={user}
            onChange={(e) => setUser(e.target.value)}
            placeholder="@user:example.org"
            autoFocus={!!homeserver && !user}
            required
          />
        </label>
        <label>
          <span>password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus={!!homeserver && !!user}
            required
          />
        </label>
        {error && <div className="loginerror">-!- {error}</div>}
        <button type="submit" disabled={busy}>
          {busy ? "connecting …" : "connect"}
        </button>
      </form>
    </div>
  );
}
