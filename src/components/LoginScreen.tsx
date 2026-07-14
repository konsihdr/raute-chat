import { useState, type FormEvent } from "react";
import type { AppConfig } from "../config";

interface Props {
  config: AppConfig;
  error: string | null;
  onLogin: (user: string, password: string, remember: boolean) => Promise<void>;
}

/**
 * Login nur mit user:server + Passwort — der Homeserver wird aus dem
 * Domain-Teil abgeleitet (Discovery in resolveLogin), ein eigenes
 * Server-Feld braucht es nicht.
 */
export function LoginScreen({ config, error, onLogin }: Props) {
  const [user, setUser] = useState(config.userId ?? "");
  const [password, setPassword] = useState(config.password ?? "");
  // Default an: verhält sich wie bisher (Login bleibt) und ist das, was die
  // meisten erwarten. Aus → Login endet mit dem Browserfenster.
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await onLogin(user.trim(), password, remember);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app centered">
      <form className="loginbox" onSubmit={submit}>
        <div className="logintitle">*** raute chat — connect ***</div>
        <label>
          <span>user</span>
          <input
            value={user}
            onChange={(e) => setUser(e.target.value)}
            placeholder="user:example.org"
            autoFocus={!user}
            required
          />
        </label>
        <label>
          <span>password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus={!!user}
            required
          />
        </label>
        <label className="remember">
          <input
            type="checkbox"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
          keep me logged in
        </label>
        {error && <div className="loginerror">-!- {error}</div>}
        <button type="submit" disabled={busy}>
          {busy ? "connecting …" : "connect"}
        </button>
      </form>
    </div>
  );
}
