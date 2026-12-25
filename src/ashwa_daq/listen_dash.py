#!/usr/bin/env python3
"""Ashwa Racing live telemetry dashboard & local host server.

Python standard library only — zero external dependencies.
"""
import csv
import gzip
import hashlib
import json
import math
import os
import re
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from .log_store import (
    TelemetryLogger,
    compact_history_entry,
    download_pi_log,
    list_local_logs,
    list_pi_logs,
    normalise_sample,
    open_local_logs_binary,
    send_pi_cmd,
)
from .network_discovery import (
    LocalNameService,
    get_lan_ip,
    is_local_client,
    make_qr_svg,
)

# ---------------------------------------------------------------------------
# Configuration & paths (PyInstaller-aware)
# ---------------------------------------------------------------------------

UDP_HOST = "0.0.0.0"
UDP_PORT = 5555
UDP_CMD_PORT = 5557

HTTP_HOST = "0.0.0.0"
HTTP_PORT = 80
HTTP_FALLBACK_PORT = 8080

HOST_ALIAS = re.sub(
    r"[^a-z0-9-]", "", os.environ.get("DAQ_HOST", "daqstreamer").strip().lower()
) or "daqstreamer"
AUTO_LOG_RPM_THRESHOLD = 1000.0
TEAM_NAME = "Ashwa Racing"
CAR_NAME = "RZ-XX7-C"

PROJECT_DIR = Path(__file__).resolve().parents[2]

if getattr(sys, "frozen", False):
    APP_DIR = Path(sys.executable).resolve().parent
    RES_DIR = Path(getattr(sys, "_MEIPASS", APP_DIR))
else:
    APP_DIR = PROJECT_DIR
    RES_DIR = APP_DIR

LOG_DIR = APP_DIR / "telemetry_logs"
BRAND_DIR = RES_DIR / "assets" / "brand"
WEB_DIR = RES_DIR / "assets" / "web"

# ---------------------------------------------------------------------------
# Shared runtime state
# ---------------------------------------------------------------------------

state_lock = threading.Lock()
latest = {"connected": False, "received_at": None, "sender": None, "packet_count": 0}
history = deque(maxlen=6000)
history_seq = 0
packet_times = deque(maxlen=100)

active_http_port = HTTP_FALLBACK_PORT
active_servers = []
quit_requested = threading.Event()
logger = TelemetryLogger(LOG_DIR, auto_rpm_threshold=AUTO_LOG_RPM_THRESHOLD)


def _current_pi_ip():
    with state_lock:
        return latest.get("sender") or ""


name_service = LocalNameService(
    host_alias=HOST_ALIAS,
    service_title="Ashwa DAQ Streamer",
    get_http_port=lambda: active_http_port,
    get_pi_ip=_current_pi_ip,
)

# ---------------------------------------------------------------------------
# Static asset & PWA cache
# ---------------------------------------------------------------------------

_ASSET_CACHE = {}

PWA_MANIFEST = json.dumps({
    "name": f"{TEAM_NAME} DAQ Telemetry",
    "short_name": "Ashwa DAQ",
    "description": f"{TEAM_NAME} {CAR_NAME} live telemetry & log viewer",
    "start_url": "/",
    "scope": "/",
    "display": "standalone",
    "orientation": "any",
    "background_color": "#111412",
    "theme_color": "#111412",
    "icons": [
        {"src": "/brand/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any maskable"},
        {"src": "/brand/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable"},
    ],
}, separators=(",", ":")).encode("utf-8")

PWA_SW_JS = (
    b"const C='ashwa-daq-v2';"
    b"const SHELL=['/','/static/app.css','/static/app.js','/brand/car.png','/brand/logo','/brand/icon-192.png','/brand/icon-512.png','/manifest.json'];"
    b"self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL).catch(()=>{})).then(()=>self.skipWaiting()))});"
    b"self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});"
    b"self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.pathname.startsWith('/api/'))return;"
    b"e.respondWith(fetch(e.request).then(r=>{if(r.ok){const cl=r.clone();caches.open(C).then(c=>c.put(e.request,cl)).catch(()=>{})}return r}).catch(()=>caches.match(e.request)))});"
)


def _load_static_asset(path, compress=True, template_vars=None):
    """Read & cache (raw_bytes, gz_bytes, etag) invalidated automatically when file mtime changes."""
    st = path.stat()
    key = (str(path), st.st_size, st.st_mtime_ns)
    cached = _ASSET_CACHE.get(key)
    if cached is not None:
        return cached

    raw = path.read_bytes()
    if template_vars:
        text = raw.decode("utf-8")
        for token, value in template_vars.items():
            text = text.replace(token, value)
        raw = text.encode("utf-8")

    gz = gzip.compress(raw, compresslevel=6) if (compress and len(raw) > 512) else None
    etag = '"' + hashlib.sha1(raw).hexdigest()[:16] + '"'
    result = (raw, gz, etag)
    if len(_ASSET_CACHE) > 32:
        _ASSET_CACHE.clear()
    _ASSET_CACHE[key] = result
    return result


def server_join_info(client_ip=None):
    pi_ip = _current_pi_ip()
    lan_ip = get_lan_ip(pi_ip)
    port_suffix = "" if active_http_port == 80 else f":{active_http_port}"
    return {
        "host_alias": HOST_ALIAS,
        "port": active_http_port,
        "lan_ip": lan_ip,
        "mdns_ok": name_service.mdns_active,
        "llmnr_ok": name_service.llmnr_active,
        "mdns_url": f"http://{HOST_ALIAS}.local{port_suffix}",
        "llmnr_url": f"http://{HOST_ALIAS}{port_suffix}/",
        "ip_url": f"http://{lan_ip}{port_suffix}",
        "is_local": is_local_client(client_ip, pi_ip) if client_ip else False,
    }


def _shutdown_all_servers():
    for srv in list(active_servers):
        try:
            srv.shutdown()
        except OSError:
            pass


# ---------------------------------------------------------------------------
# HTTP request handler
# ---------------------------------------------------------------------------

class Handler(BaseHTTPRequestHandler):
    def send_bytes(self, code, content_type, body, cache_control="no-store"):
        use_gzip = len(body) > 512 and "gzip" in (self.headers.get("Accept-Encoding") or "").lower()
        if use_gzip:
            body = gzip.compress(body, compresslevel=5)
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", cache_control)
        if use_gzip:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_precompressed(self, code, content_type, raw_body, gz_body, cache_control="no-store", etag=None):
        if etag and self.headers.get("If-None-Match") == etag:
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("Cache-Control", cache_control)
            self.end_headers()
            return
        use_gzip = gz_body is not None and "gzip" in (self.headers.get("Accept-Encoding") or "").lower()
        body = gz_body if use_gzip else raw_body
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", cache_control)
        if etag:
            self.send_header("ETag", etag)
        if use_gzip:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, code, obj):
        body = json.dumps(obj, separators=(",", ":")).encode("utf-8")
        self.send_bytes(code, "application/json", body)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path
        query = {k: v[0] for k, v in parse_qs(parsed.query).items()}

        if path == "/api/pi/download":
            try:
                self.send_json(200, download_pi_log(LOG_DIR, query, fallback_host=_current_pi_ip()))
            except (ValueError, RuntimeError, OSError) as exc:
                self.send_json(400, {"error": str(exc)})
            return

        if path == "/api/pi/cmd":
            try:
                self.send_json(200, send_pi_cmd(query, UDP_CMD_PORT, fallback_host=_current_pi_ip()))
            except (ValueError, OSError) as exc:
                self.send_json(400, {"error": str(exc)})
            return

        if path == "/api/log/start":
            try:
                self.send_json(200, logger.start(auto=False))
            except OSError as exc:
                self.send_json(500, {"error": str(exc)})
            return

        if path == "/api/log/stop":
            self.send_json(200, logger.stop(discard=False))
            return

        if path == "/api/quit":
            if not is_local_client(self.client_address[0], _current_pi_ip()):
                self.send_json(403, {"error": "Quit is only allowed from the host laptop"})
                return
            action = (query.get("action") or "save").strip().lower()
            discard = action == "discard"
            st = logger.stop(discard=discard)
            if discard and st.get("last_discarded"):
                print(f"\nQuit from dashboard — discarded log: {st['last_discarded']}")
            elif st.get("last_file"):
                print(f"\nQuit from dashboard — saved log: {st['last_path']}")
            else:
                print("\nQuit from dashboard.")
            self.send_json(200, {"ok": True, "action": action, "log": st})
            quit_requested.set()
            threading.Timer(0.15, _shutdown_all_servers).start()
            return

        self.send_error(404)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        query = {k: v[0] for k, v in parse_qs(parsed.query).items()}

        # --- Web UI & static assets ---
        if path == "/":
            raw, gz, etag = _load_static_asset(
                WEB_DIR / "index.html",
                compress=True,
                template_vars={"__TEAM__": TEAM_NAME, "__CAR__": CAR_NAME, "__HOST_ALIAS__": HOST_ALIAS},
            )
            self.send_precompressed(200, "text/html; charset=utf-8", raw, gz, cache_control="no-cache", etag=etag)
            return

        if path in ("/static/app.css", "/static/app.js"):
            fname = path.split("/")[-1]
            ctype = "text/css; charset=utf-8" if fname.endswith(".css") else "application/javascript; charset=utf-8"
            raw, gz, etag = _load_static_asset(WEB_DIR / fname, compress=True)
            self.send_precompressed(200, ctype, raw, gz, cache_control="no-cache", etag=etag)
            return

        if path == "/manifest.json":
            self.send_bytes(200, "application/manifest+json", PWA_MANIFEST, cache_control="public, max-age=3600")
            return

        if path == "/sw.js":
            self.send_bytes(200, "application/javascript", PWA_SW_JS, cache_control="no-cache")
            return

        if path in ("/brand/car.png", "/brand/icon-192.png", "/brand/icon-512.png", "/apple-touch-icon.png", "/brand/app.ico", "/favicon.ico"):
            asset_map = {
                "/brand/car.png": ("car.png", "image/png"),
                "/brand/icon-192.png": ("icon-192.png", "image/png"),
                "/apple-touch-icon.png": ("icon-192.png", "image/png"),
                "/brand/icon-512.png": ("icon-512.png", "image/png"),
                "/brand/app.ico": ("app.ico", "image/x-icon"),
                "/favicon.ico": ("app.ico", "image/x-icon"),
            }
            fname, ctype = asset_map[path]
            file_path = BRAND_DIR / fname
            if not file_path.is_file() and fname != "car.png":
                file_path = BRAND_DIR / "logo.png"
                ctype = "image/png"
            if file_path.is_file():
                raw, _, etag = _load_static_asset(file_path, compress=False)
                self.send_precompressed(200, ctype, raw, None, cache_control="public, max-age=86400", etag=etag)
                return
            self.send_error(404)
            return

        if path.startswith("/brand/logo"):
            for name, ctype in (("logo.svg", "image/svg+xml"), ("logo.png", "image/png"), ("logo.webp", "image/webp"), ("logo.jpg", "image/jpeg")):
                file_path = BRAND_DIR / name
                if file_path.is_file():
                    raw, _, etag = _load_static_asset(file_path, compress=False)
                    self.send_precompressed(200, ctype, raw, None, cache_control="public, max-age=86400", etag=etag)
                    return
            self.send_error(404)
            return

        # --- API endpoints ---
        if path == "/api/info":
            self.send_json(200, server_join_info(self.client_address[0]))
            return

        if path == "/api/qr.svg":
            target = (query.get("url") or "").strip() or server_join_info()["ip_url"]
            if len(target) > 120 or not target.startswith(("http://", "https://")):
                self.send_error(400)
                return
            self.send_bytes(200, "image/svg+xml", make_qr_svg(target).encode("utf-8"), cache_control="no-cache")
            return

        if path == "/api/log/status":
            self.send_json(200, logger.status())
            return

        if path == "/api/logs":
            self.send_json(200, {"files": list_local_logs(LOG_DIR)})
            return

        if path == "/api/log/open.bin":
            try:
                raw_names = query.get("names") or query.get("name", "")
                try:
                    max_rows = max(5000, min(200000, int(query.get("max_rows", "60000"))))
                except ValueError:
                    max_rows = 60000
                raw_b, gz_b = open_local_logs_binary(LOG_DIR, raw_names.split(","), max_rows=max_rows)
                self.send_precompressed(200, "application/octet-stream", raw_b, gz_b, cache_control="no-store")
            except (ValueError, FileNotFoundError, OSError, csv.Error) as exc:
                self.send_json(400, {"error": str(exc)})
            return

        if path == "/api/pi/logs":
            try:
                self.send_json(200, {"files": list_pi_logs(query, fallback_host=_current_pi_ip())})
            except (ValueError, RuntimeError, OSError) as exc:
                self.send_json(400, {"error": str(exc), "files": []})
            return

        if path == "/api/data":
            self._handle_data_poll(query)
            return

        self.send_error(404)

    def _handle_data_poll(self, query):
        now = time.time()
        brief = query.get("brief") == "1"
        try:
            since = int(query.get("since", "0"))
        except ValueError:
            since = 0

        with state_lock:
            sample = dict(latest)
            cur_seq = history_seq
            if brief:
                delta, full_hist, reset = None, None, False
            elif since > 0 and history and history[0]["__seq"] <= since <= cur_seq:
                need = cur_seq - since
                delta = list(history)[-need:] if need > 0 else []
                full_hist, reset = None, False
            else:
                delta, full_hist, reset = None, list(history), True

        if sample.get("received_at"):
            sample["age_ms"] = max(0, round((now - sample["received_at"]) * 1000))
            sample["connected"] = sample["age_ms"] < 1500
            sample["rate"] = f"{len([t for t in packet_times if now - t <= 1.0])} pkt/s"
        else:
            sample["age_ms"] = None
            sample["connected"] = False

        resp = {
            "sample": sample if sample.get("received_at") else None,
            "seq": cur_seq,
            "reset": reset,
        }
        if not brief:
            if reset:
                resp["history"] = full_hist
            else:
                resp["delta"] = delta
        self.send_json(200, resp)

    def log_message(self, *_):
        pass


# ---------------------------------------------------------------------------
# UDP telemetry ingestion
# ---------------------------------------------------------------------------

def process_udp_sample(obj, sender_ip, now=None):
    """Ingest one UDP telemetry packet, update ring buffer, and trigger auto-log latch."""
    global latest, history_seq
    if now is None:
        now = time.time()

    clean = normalise_sample(obj)
    rpm_val = None
    if clean.get("rpm") is not None:
        try:
            parsed_rpm = float(clean["rpm"])
            if math.isfinite(parsed_rpm):
                rpm_val = parsed_rpm
        except (TypeError, ValueError):
            rpm_val = None

    with state_lock:
        count = int(latest.get("packet_count", 0)) + 1
        obj.update(clean)
        obj["received_at"] = now
        obj["sender"] = sender_ip
        obj["packet_count"] = count
        packet_times.append(now)
        latest = obj
        history_seq += 1
        history.append(compact_history_entry(clean, round(now * 1000), history_seq))
        logger.record_sample(obj, now, rpm_val)


def udp_receiver():
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    if hasattr(socket, "SIO_UDP_CONNRESET"):
        try:
            sock.ioctl(socket.SIO_UDP_CONNRESET, False)
        except OSError:
            pass
    try:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 262144)
    except OSError:
        pass
    try:
        sock.bind((UDP_HOST, UDP_PORT))
    except OSError as exc:
        print(f"Could not bind UDP {UDP_PORT}: {exc}")
        return

    print(f"Listening for Pi telemetry on UDP {UDP_PORT}...")
    while True:
        try:
            packet, sender = sock.recvfrom(8192)
            try:
                obj = json.loads(packet.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                continue
            if isinstance(obj, dict):
                process_udp_sample(obj, sender[0])
        except (ConnectionResetError, InterruptedError):
            continue
        except OSError:
            break


# ---------------------------------------------------------------------------
# Server startup, quit prompts & native desktop app wrapper
# ---------------------------------------------------------------------------

def start_http_servers():
    global active_http_port
    servers = []
    try:
        primary = ThreadingHTTPServer((HTTP_HOST, HTTP_PORT), Handler)
        active_http_port = HTTP_PORT
        servers.append(primary)
        if HTTP_FALLBACK_PORT != HTTP_PORT:
            try:
                secondary = ThreadingHTTPServer((HTTP_HOST, HTTP_FALLBACK_PORT), Handler)
                threading.Thread(target=secondary.serve_forever, daemon=True, name="http-8080").start()
                servers.append(secondary)
            except OSError:
                pass
    except OSError as exc:
        print(f"Port {HTTP_PORT} unavailable ({exc}); falling back to port {HTTP_FALLBACK_PORT}.")
        primary = ThreadingHTTPServer((HTTP_HOST, HTTP_FALLBACK_PORT), Handler)
        active_http_port = HTTP_FALLBACK_PORT
        servers.append(primary)
    return servers


def confirm_terminal_quit():
    """Prompt before quitting from terminal when recording is active."""
    st = logger.status()
    if not st["active"]:
        print("\nStopping dashboard.")
        return True

    fname = st["file"] or "current log"
    print(f"\nLogging is active: {fname} ({st['rows']} rows).")
    if not sys.stdin or not sys.stdin.isatty():
        logger.stop(discard=False)
        print(f"Saved: {st['path']}")
        return True

    while True:
        try:
            ans = input(
                "Save logged data and quit? [Y]es (save & quit) / [N]o (discard & quit) / [C]ancel (keep running): "
            ).strip().lower()
        except (EOFError, KeyboardInterrupt):
            logger.stop(discard=False)
            print(f"\nSaved: {st['path']}")
            return True

        if ans in ("", "y", "yes"):
            logger.stop(discard=False)
            print(f"Saved: {st['path']}")
            return True
        if ans in ("n", "no", "d", "discard"):
            logger.stop(discard=True)
            print(f"Discarded log: {fname}")
            return True
        if ans in ("c", "cancel"):
            print("Quit cancelled — dashboard continuing.")
            return False
        print("Please enter Y (save & quit), N (discard & quit), or C (cancel).")


def find_app_browser():
    """Find Chrome, Edge, or Brave for standalone chromeless --app desktop mode."""
    candidates = []
    if sys.platform == "win32":
        for root in (os.environ.get("PROGRAMFILES", ""), os.environ.get("PROGRAMFILES(X86)", ""), os.environ.get("LOCALAPPDATA", "")):
            if not root:
                continue
            candidates.extend((
                Path(root) / "Google" / "Chrome" / "Application" / "chrome.exe",
                Path(root) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
                Path(root) / "BraveSoftware" / "Brave-Browser" / "Application" / "brave.exe",
            ))
    elif sys.platform == "darwin":
        candidates.extend((
            Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
            Path("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"),
        ))
    else:
        for binary in ("google-chrome", "chromium", "chromium-browser", "microsoft-edge"):
            for base in ("/usr/bin", "/usr/local/bin"):
                candidates.append(Path(base) / binary)

    for path in candidates:
        if path.is_file():
            return str(path)
    return None


def confirm_gui_quit():
    """Dark Ashwa-styled native tkinter dialog shown when closing the desktop app while recording."""
    st = logger.status()
    if not st["active"]:
        return "save"
    try:
        import tkinter as tk
    except ImportError:
        return "save"

    fname = st["file"] or "current log"
    rows = st["rows"] or 0
    choice = {"val": "cancel"}

    root = tk.Tk()
    root.title(f"{TEAM_NAME} DAQ — Save Recording?")
    root.configure(bg="#0f1114")
    root.resizable(False, False)
    root.attributes("-topmost", True)
    ico = BRAND_DIR / "app.ico"
    if ico.is_file():
        try:
            root.iconbitmap(str(ico))
        except Exception:
            pass

    def pick(val):
        choice["val"] = val
        root.destroy()

    root.protocol("WM_DELETE_WINDOW", lambda: pick("cancel"))
    tk.Frame(root, bg="#e11d24", height=3).pack(fill="x")
    body = tk.Frame(root, bg="#0f1114", padx=18, pady=14)
    body.pack(fill="both", expand=True)

    tk.Label(body, text="RECORDING ACTIVE", bg="#0f1114", fg="#f87171", font=("Segoe UI", 9, "bold")).pack(anchor="w")
    tk.Label(body, text=f"{fname}  ({rows:,} rows)", bg="#0f1114", fg="#ffffff", font=("Consolas", 11, "bold")).pack(anchor="w", pady=(3, 8))
    tk.Label(body, text="Save logged telemetry data before quitting?", bg="#0f1114", fg="#b8bfc9", font=("Segoe UI", 10)).pack(anchor="w")
    tk.Label(body, text="Save keeps the CSV in telemetry_logs/. Discard deletes this file.", bg="#0f1114", fg="#6b7280", font=("Segoe UI", 9)).pack(anchor="w", pady=(2, 14))

    btns = tk.Frame(body, bg="#0f1114")
    btns.pack(fill="x")
    style = {"font": ("Segoe UI", 9, "bold"), "bd": 1, "relief": "flat", "padx": 12, "pady": 6, "cursor": "hand2"}
    tk.Button(btns, text="Save & Quit", bg="#0c5c3e", fg="#fff", activebackground="#10b981", activeforeground="#fff", command=lambda: pick("save"), **style).pack(side="right", padx=(6, 0))
    tk.Button(btns, text="Discard & Quit", bg="#6e1317", fg="#fff", activebackground="#e11d24", activeforeground="#fff", command=lambda: pick("discard"), **style).pack(side="right", padx=(6, 0))
    tk.Button(btns, text="Cancel (Reopen)", bg="#1d222b", fg="#d1d5db", activebackground="#363d49", activeforeground="#fff", command=lambda: pick("cancel"), **style).pack(side="left")

    root.update_idletasks()
    w, h = root.winfo_width(), root.winfo_height()
    sw, sh = root.winfo_screenwidth(), root.winfo_screenheight()
    root.geometry(f"+{(sw - w) // 2}+{(sh - h) // 2}")
    root.mainloop()
    return choice["val"]


def run_desktop_app(local_url, servers):
    """Run in desktop window mode (pywebview if installed, else Chrome/Edge --app window)."""
    threading.Thread(target=servers[0].serve_forever, daemon=True, name="http-primary").start()

    try:
        import webview  # type: ignore
        window = webview.create_window(
            f"{TEAM_NAME} DAQ — {CAR_NAME}",
            local_url,
            width=1440,
            height=900,
            min_size=(1024, 680),
            background_color="#08090b",
        )

        def on_closing():
            if quit_requested.is_set():
                return True
            if logger.status()["active"]:
                ans = confirm_gui_quit()
                if ans == "cancel":
                    return False
                logger.stop(discard=(ans == "discard"))
            quit_requested.set()
            return True

        window.events.closing += on_closing
        webview.start()
        quit_requested.set()
        _shutdown_all_servers()
        return
    except ImportError:
        pass

    browser = find_app_browser()
    if not browser:
        webbrowser.open(local_url, new=2)
        while not quit_requested.is_set():
            try:
                time.sleep(0.3)
            except KeyboardInterrupt:
                if confirm_terminal_quit():
                    quit_requested.set()
                    break
        _shutdown_all_servers()
        return

    profile_dir = Path(os.environ.get("LOCALAPPDATA") or Path.home()) / "AshwaDAQ" / "app_profile"
    profile_dir.mkdir(parents=True, exist_ok=True)
    cmd = [
        browser,
        f"--app={local_url}",
        f"--user-data-dir={profile_dir}",
        "--window-size=1440,900",
        "--new-window",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-features=Translate",
    ]
    flags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if sys.platform == "win32" else 0

    while not quit_requested.is_set():
        proc = subprocess.Popen(cmd, creationflags=flags)
        try:
            while proc.poll() is None:
                if quit_requested.is_set():
                    try:
                        proc.terminate()
                    except OSError:
                        pass
                    break
                time.sleep(0.25)
        except KeyboardInterrupt:
            if confirm_terminal_quit():
                quit_requested.set()
                try:
                    proc.terminate()
                except OSError:
                    pass
                break
            continue

        if quit_requested.is_set():
            break

        if logger.status()["active"]:
            ans = confirm_gui_quit()
            if ans == "cancel":
                continue
            logger.stop(discard=(ans == "discard"))
        quit_requested.set()
        break

    _shutdown_all_servers()


def main(app_mode=None):
    global active_servers
    if app_mode is None:
        app_mode = ("--app" in sys.argv) or getattr(sys, "frozen", False)
    if "--console" in sys.argv:
        app_mode = False

    threading.Thread(target=udp_receiver, daemon=True, name="udp-receiver").start()
    servers = start_http_servers()
    active_servers = servers
    name_service.start()
    time.sleep(0.15)

    info = server_join_info()
    port_suffix = "" if active_http_port == 80 else f":{active_http_port}"
    local_url = f"http://127.0.0.1{port_suffix}"

    print(f"Team / Chrome URL : {info['mdns_url']}")
    print(f"Windows LAN URL   : {info['llmnr_url']}")
    print(f"Direct IP URL     : {info['ip_url']}")
    print(f"Local dashboard   : {local_url}")
    print(f"Auto-logging      : armed (1-time latch when RPM > {AUTO_LOG_RPM_THRESHOLD:.0f})")
    print("All teammates connect to THIS laptop (no extra load on the car's Pi).")

    try:
        if app_mode:
            run_desktop_app(local_url, servers)
        else:
            print("Leave this window open while viewing the dashboard. Press Ctrl+C or click Quit to stop.")
            threading.Timer(0.5, lambda: webbrowser.open(local_url, new=2)).start()
            while not quit_requested.is_set():
                try:
                    servers[0].serve_forever()
                except KeyboardInterrupt:
                    if confirm_terminal_quit():
                        quit_requested.set()
                        break
    finally:
        logger.stop(discard=False)
        for srv in servers:
            srv.server_close()


if __name__ == "__main__":
    main()
