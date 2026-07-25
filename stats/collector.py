#!/usr/bin/env python3
"""
Winziger, cookieloser Nutzungs-Collector für Raute Chat.

Endpunkte:
  POST /api/hit           App-Start zählen. Kein Cookie, keine PII.
                          Eindeutigkeit über hash(Tages-Salt + IP + UA);
                          gespeichert wird NUR der Hash, der Salt rotiert
                          täglich und wird nie abgelegt → keine
                          Re-Identifizierung. Simple request (sendBeacon) →
                          kein CORS-Preflight.
  GET  /api/stats?token=  Aggregat als JSON (token-geschützt).
  GET  /?token=           kleine HTML-Statistikseite (token-geschützt).

Nur Python-Stdlib, Speicher: SQLite. Läuft hinter nginx (X-Forwarded-For).
"""
import os
import json
import sqlite3
import hashlib
import datetime
import html
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

DB = os.environ.get("STATS_DB", "/data/stats.db")
SECRET = os.environ.get("STATS_SECRET", "")
TOKEN = os.environ.get("STATS_TOKEN", "")
PORT = int(os.environ.get("STATS_PORT", "8000"))


def _conn():
    c = sqlite3.connect(DB)
    c.execute(
        "CREATE TABLE IF NOT EXISTS hits ("
        "ts INTEGER NOT NULL, day TEXT NOT NULL, event TEXT NOT NULL, visitor TEXT NOT NULL)"
    )
    c.execute("CREATE INDEX IF NOT EXISTS hits_day ON hits(day)")
    return c


def _today():
    return datetime.date.today().isoformat()


def _visitor(ip, ua):
    # Tages-Salt aus Secret + Datum: rotiert täglich, wird nie gespeichert.
    salt = hashlib.sha256(f"{SECRET}:{_today()}".encode()).hexdigest()
    return hashlib.sha256(f"{salt}:{ip}:{ua}".encode()).hexdigest()[:32]


def _client_ip(handler):
    xff = handler.headers.get("X-Forwarded-For")
    if xff:
        return xff.split(",")[0].strip()
    return handler.client_address[0]


def record(handler, event):
    v = _visitor(_client_ip(handler), handler.headers.get("User-Agent", ""))
    now = int(datetime.datetime.now().timestamp())
    c = _conn()
    c.execute("INSERT INTO hits (ts, day, event, visitor) VALUES (?,?,?,?)", (now, _today(), event, v))
    c.commit()
    c.close()


def stats():
    c = _conn()

    def scalar(q, *a):
        return c.execute(q, a).fetchone()[0] or 0

    day = _today()
    d7 = (datetime.date.today() - datetime.timedelta(days=6)).isoformat()
    d30 = (datetime.date.today() - datetime.timedelta(days=29)).isoformat()
    out = {
        "unique_today": scalar("SELECT COUNT(DISTINCT visitor) FROM hits WHERE day=?", day),
        # Summe der Tages-Uniques (privacy: kein geräteübergreifendes Dedup).
        "unique_7d": scalar("SELECT COUNT(DISTINCT day || visitor) FROM hits WHERE day>=?", d7),
        "unique_30d": scalar("SELECT COUNT(DISTINCT day || visitor) FROM hits WHERE day>=?", d30),
        "starts_today": scalar("SELECT COUNT(*) FROM hits WHERE day=? AND event='app_open'", day),
        "starts_7d": scalar("SELECT COUNT(*) FROM hits WHERE day>=? AND event='app_open'", d7),
        "starts_30d": scalar("SELECT COUNT(*) FROM hits WHERE day>=? AND event='app_open'", d30),
        "starts_total": scalar("SELECT COUNT(*) FROM hits WHERE event='app_open'"),
    }
    rows = c.execute(
        "SELECT day, COUNT(DISTINCT visitor), COUNT(*) FROM hits WHERE day>=? GROUP BY day ORDER BY day",
        (d30,),
    ).fetchall()
    out["series"] = [{"day": r[0], "unique": r[1], "starts": r[2]} for r in rows]
    c.close()
    return out


def page(s, token):
    peak = max([d["unique"] for d in s["series"]], default=1) or 1
    bars = "".join(
        "<div class=row><span class=d>{day}</span>"
        "<span class=bar style='width:{w}%'></span>"
        "<span class=n>{u} / {st}</span></div>".format(
            day=html.escape(d["day"]), w=round(100 * d["unique"] / peak), u=d["unique"], st=d["starts"]
        )
        for d in reversed(s["series"])
    )
    tok = html.escape(token)
    return f"""<!doctype html><html lang=de><head><meta charset=utf-8>
<meta name=viewport content="width=device-width, initial-scale=1">
<title>Raute Chat — Nutzung</title>
<style>
:root{{--bg:#0f0f13;--alt:#14141a;--fg:#c9c9c2;--dim:#6b6b74;--accent:#98c379;--border:#26262e}}
*{{box-sizing:border-box}}
body{{margin:0;background:var(--bg);color:var(--fg);font:14px ui-monospace,Menlo,monospace;padding:24px;max-width:760px;margin:0 auto}}
h1{{font-size:18px;color:var(--accent);margin:0 0 2px}}
.sub{{color:var(--dim);margin:0 0 20px}}
.kpis{{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:24px}}
.kpi{{background:var(--alt);border:1px solid var(--border);border-radius:8px;padding:12px 14px}}
.kpi .v{{font-size:26px;color:var(--accent)}}
.kpi .l{{color:var(--dim);font-size:12px}}
h2{{font-size:13px;color:var(--dim);text-transform:lowercase;margin:20px 0 8px}}
.row{{display:flex;align-items:center;gap:8px;padding:2px 0}}
.d{{width:88px;color:var(--dim);flex-shrink:0}}
.bar{{height:12px;background:var(--accent);border-radius:2px;min-width:2px;opacity:.85}}
.n{{color:var(--fg);flex-shrink:0;margin-left:auto}}
.foot{{color:var(--dim);font-size:12px;margin-top:24px;line-height:1.5}}
</style></head><body>
<h1>*** Raute Chat — Nutzung ***</h1>
<p class=sub>cookielos · anonym · self-hosted</p>
<div class=kpis>
  <div class=kpi><div class=v>{s['unique_today']}</div><div class=l>unique heute</div></div>
  <div class=kpi><div class=v>{s['unique_7d']}</div><div class=l>unique 7 Tage*</div></div>
  <div class=kpi><div class=v>{s['unique_30d']}</div><div class=l>unique 30 Tage*</div></div>
  <div class=kpi><div class=v>{s['starts_today']}</div><div class=l>App-Starts heute</div></div>
  <div class=kpi><div class=v>{s['starts_30d']}</div><div class=l>App-Starts 30 Tage</div></div>
  <div class=kpi><div class=v>{s['starts_total']}</div><div class=l>App-Starts gesamt</div></div>
</div>
<h2>letzte 30 tage — unique / starts pro tag</h2>
{bars or '<p class=sub>noch keine Daten</p>'}
<p class=foot>* „unique 7/30 Tage" = Summe der Tages-Uniques (ein wiederkehrender
Nutzer zählt pro Tag einmal). Bewusst kein geräteübergreifendes Dedup — der
Besucher-Hash ist tages-gesalzen und nicht re-identifizierbar.<br>
Aktualisieren: Seite neu laden. Zugriff nur mit <code>?token={tok}</code>.</p>
</body></html>"""


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, body=b"", ctype="text/plain; charset=utf-8", extra=None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if body:
            self.wfile.write(body)

    def do_OPTIONS(self):
        self._send(
            204,
            extra={
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "POST, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type",
            },
        )

    def do_POST(self):
        if urlparse(self.path).path == "/api/hit":
            length = int(self.headers.get("Content-Length") or 0)
            if length:
                self.rfile.read(min(length, 2048))  # Body verwerfen, wir zählen nur
            try:
                record(self, "app_open")
            except Exception:
                pass
            return self._send(204, extra={"Access-Control-Allow-Origin": "*"})
        self._send(404)

    def do_GET(self):
        u = urlparse(self.path)
        token = (parse_qs(u.query).get("token") or [""])[0]
        if u.path in ("/", "/api/stats"):
            if not TOKEN or token != TOKEN:
                return self._send(403, b"forbidden - ?token=...\n")
            if u.path == "/api/stats":
                return self._send(200, json.dumps(stats()).encode(), "application/json")
            return self._send(200, page(stats(), token).encode(), "text/html; charset=utf-8")
        if u.path == "/healthz":
            return self._send(200, b"ok\n")
        self._send(404)

    def log_message(self, *a):
        pass  # keine Zugriffslogs (Privacy)


if __name__ == "__main__":
    if not SECRET:
        raise SystemExit("STATS_SECRET fehlt")
    os.makedirs(os.path.dirname(DB) or ".", exist_ok=True)
    _conn().close()
    print(f"stats collector on :{PORT}, db={DB}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
