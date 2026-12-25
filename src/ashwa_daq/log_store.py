"""Telemetry signal normalization, CSV recording, binary log engine, and Pi helpers."""
import array
import csv
import gzip
import json
import math
import re
import socket
import struct
import sys
import threading
import time
from datetime import datetime
from pathlib import Path
from urllib.request import urlopen

# ---------------------------------------------------------------------------
# Canonical telemetry signals & alias mapping
# ---------------------------------------------------------------------------

SIGNALS = (
    "gear", "rpm", "batt", "engine_temp", "brake_pressure", "throttle_driver",
    "throttle_pos", "ecu_temp", "damp_fl", "damp_fr", "damp_rl", "damp_rr",
    "ld_spd", "lg_spd", "rd_spd", "rg_spd",
    "gnd_spd", "drv_spd", "slip_err", "fuel_used", "fuel_left",
    "accel_ms2", "dist_km", "kmpl", "km_left",
    "acc_x", "acc_y", "acc_z", "pitch", "roll", "yaw",
)

SIGNAL_ALIASES = {
    "gear": ("gear",),
    "rpm": ("rpm",),
    "batt": ("batt", "battery_v", "battery_voltage", "battery_voltage_bat_v", "bat_v"),
    "engine_temp": ("engine_temp", "eng_temp", "engine_temp_et", "et", "coolant"),
    "brake_pressure": ("brake_pressure", "brk_press", "brake_pressure_bps", "bps", "brkp"),
    "throttle_driver": ("throttle_pos_driver", "throttle_pos_driver_tpd", "tpd", "aps"),
    "throttle_pos": ("throttle_position", "throttle_position_tp", "tp", "tps"),
    "ecu_temp": ("ecu_temp", "ecu_internal_temp", "ecu_internal_temp_ecu_t", "ecu_t"),
    "damp_fl": ("damp_fl", "damper_travel_fl_pot_fl", "pot_fl"),
    "damp_fr": ("damp_fr", "damper_travel_fr_pot_fr", "pot_fr"),
    "damp_rl": ("damp_rl", "damper_travel_rl_pot_rl", "pot_rl"),
    "damp_rr": ("damp_rr", "damper_travel_rr_pot_rr", "pot_rr"),
    "ld_spd": ("ld_spd", "left_drive_speed", "left_drive_speed_ld_spd"),
    "lg_spd": ("lg_spd", "left_ground_speed", "left_ground_speed_lg_spd"),
    "rd_spd": ("rd_spd", "right_drive_speed", "right_drive_speed_rd_spd"),
    "rg_spd": ("rg_spd", "right_ground_speed", "right_ground_speed_rg_spd"),
    "gnd_spd": ("gnd_spd", "ground_speed"),
    "drv_spd": ("drv_spd", "drive_speed"),
    "slip_err": ("slip_err", "tc_slip_aim_error"),
    "fuel_used": ("fuel_used",),
    "fuel_left": ("fuel_left",),
    "accel_ms2": ("accel_ms2",),
    "dist_km": ("dist_km",),
    "kmpl": ("kmpl",),
    "km_left": ("km_left",),
    "acc_x": ("acc_x",),
    "acc_y": ("acc_y",),
    "acc_z": ("acc_z",),
    "pitch": ("pitch",),
    "roll": ("roll",),
    "yaw": ("yaw",),
}


def canonical_key(value):
    return re.sub(r"[^a-z0-9]", "", str(value).lower())


_ALIAS_LOOKUP = {
    canonical_key(alias): key
    for key, aliases in SIGNAL_ALIASES.items()
    for alias in (key, *aliases)
}
_KEY_CACHE = {}


def resolve_signal_key(raw_key):
    """Map a raw CSV/JSON field name to its canonical signal key with O(1) caching."""
    target = _KEY_CACHE.get(raw_key)
    if target is None and raw_key not in _KEY_CACHE:
        target = _ALIAS_LOOKUP.get(canonical_key(raw_key))
        _KEY_CACHE[raw_key] = target
    return target


def normalise_sample(source):
    """Return a dict containing all canonical SIGNALS populated from `source`."""
    result = {key: None for key in SIGNALS}
    if isinstance(source, dict):
        for key, value in source.items():
            target = resolve_signal_key(key)
            if target:
                result[target] = value
    return result


def compact_history_entry(clean, time_ms, seq):
    """Strip None fields so live delta polling stays tiny over hotspot Wi-Fi."""
    entry = {"__time_ms": time_ms, "__seq": seq}
    for key, value in clean.items():
        if value is not None:
            entry[key] = value
    return entry


def safe_log_name(name):
    return (
        bool(name)
        and name == Path(name).name
        and re.fullmatch(r"[A-Za-z0-9_.-]{1,180}", name) is not None
        and not name.startswith(".")
    )


# ---------------------------------------------------------------------------
# Thread-safe CSV recorder with 1-time RPM auto-logging latch
# ---------------------------------------------------------------------------

class TelemetryLogger:
    """Manages active CSV recording and the one-time >1000 RPM auto-start latch."""

    def __init__(self, log_dir, auto_rpm_threshold=1000.0):
        self.log_dir = Path(log_dir)
        self.auto_rpm_threshold = float(auto_rpm_threshold)
        self._lock = threading.Lock()
        self._file = None
        self._writer = None
        self._path = None
        self._started_at = None
        self.auto_latched = False
        self._auto_started = False
        self._last_discarded = None

    def _status_unlocked(self):
        return {
            "active": self._file is not None,
            "rows": getattr(self._writer, "rows", 0) if self._writer else 0,
            "file": self._path.name if self._file is not None and self._path else None,
            "path": str(self._path) if self._file is not None and self._path else None,
            "last_file": self._path.name if self._file is None and self._path else None,
            "last_path": str(self._path) if self._path else None,
            "last_discarded": self._last_discarded if self._file is None and self._path is None else None,
            "auto_latched": self.auto_latched,
            "auto_started": self._auto_started,
        }

    def status(self):
        with self._lock:
            return self._status_unlocked()

    def _start_unlocked(self, auto=False):
        if self._file is not None:
            return self._status_unlocked()
        self.log_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        path = self.log_dir / f"ashwa_telemetry_{stamp}.csv"
        handle = path.open("w", newline="", encoding="utf-8")
        fields = ["timestamp_local", "timestamp_unix", "sender"] + list(SIGNALS)
        writer = csv.DictWriter(handle, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.rows = 0
        self._file = handle
        self._writer = writer
        self._path = path
        self._started_at = time.time()
        self._auto_started = bool(auto)
        self._last_discarded = None
        return self._status_unlocked()

    def start(self, auto=False):
        with self._lock:
            return self._start_unlocked(auto=auto)

    def stop(self, discard=False):
        with self._lock:
            if self._file is not None:
                self._file.flush()
                self._file.close()
                closed_path = self._path
                self._file = None
                self._writer = None
                self._started_at = None
                self._auto_started = False
                if discard and closed_path is not None:
                    try:
                        closed_path.unlink(missing_ok=True)
                    except OSError:
                        pass
                    self._last_discarded = closed_path.name
                    self._path = None
            return self._status_unlocked()

    def record_sample(self, obj, now, rpm_val):
        """Evaluate 1-time >1000 RPM latch and append row if recording is active."""
        with self._lock:
            if not self.auto_latched and rpm_val is not None and rpm_val > self.auto_rpm_threshold:
                self.auto_latched = True
                if self._file is None:
                    try:
                        self._start_unlocked(auto=True)
                        print(f"Auto-logging started (RPM {rpm_val:.0f} > {self.auto_rpm_threshold:.0f}): {self._path.name}")
                    except OSError as exc:
                        print(f"Auto-logging failed: {exc}")

            if self._file is not None and self._writer is not None:
                row = {k: v for k, v in obj.items() if k not in ("received_at", "packet_count")}
                row["timestamp_unix"] = f"{now:.6f}"
                row["timestamp_local"] = datetime.fromtimestamp(now).astimezone().isoformat(timespec="milliseconds")
                self._writer.writerow(row)
                self._writer.rows += 1
                if self._writer.rows % 25 == 0:
                    self._file.flush()


# ---------------------------------------------------------------------------
# Fast local CSV discovery & ADQ1 binary columnar loader
# ---------------------------------------------------------------------------

_LOG_BOUNDS_CACHE = {}
_LOG_BIN_CACHE = {}
_LOG_BIN_LOCK = threading.Lock()


def _csv_time_bounds(path, stat_key=None):
    """Peek first and last timestamp (ms) without reading the whole file."""
    if stat_key is not None and stat_key in _LOG_BOUNDS_CACHE:
        return _LOG_BOUNDS_CACHE[stat_key]

    first_t = last_t = None
    try:
        with path.open("rb") as f:
            header = f.readline().decode("utf-8-sig", errors="ignore").strip().split(",")
            idx = next((i for i, h in enumerate(header) if h in ("t_ms", "time_ms", "timestamp_unix", "t")), None)
            if idx is None:
                return None, None
            scale = 1000.0 if header[idx] == "timestamp_unix" else 1.0

            first_line = f.readline().decode("utf-8", errors="ignore").strip()
            if first_line:
                parts = first_line.split(",")
                if len(parts) > idx and parts[idx]:
                    first_t = float(parts[idx]) * scale

            f.seek(0, 2)
            size = f.tell()
            f.seek(max(0, size - 4096))
            for line in reversed(f.read().decode("utf-8", errors="ignore").splitlines()):
                parts = line.strip().split(",")
                if len(parts) > idx and parts[idx]:
                    try:
                        last_t = float(parts[idx]) * scale
                        break
                    except ValueError:
                        continue
    except (OSError, ValueError):
        pass

    if stat_key is not None:
        if len(_LOG_BOUNDS_CACHE) > 256:
            _LOG_BOUNDS_CACHE.clear()
        _LOG_BOUNDS_CACHE[stat_key] = (first_t, last_t)
    return first_t, last_t


def list_local_logs(log_dir):
    """Return local CSV sessions stitched when consecutive files are <=15s apart."""
    log_dir = Path(log_dir)
    log_dir.mkdir(parents=True, exist_ok=True)
    raw = []
    for path in log_dir.glob("*.csv"):
        try:
            st = path.stat()
        except OSError:
            continue
        t0, t1 = _csv_time_bounds(path, (path.name, st.st_size, st.st_mtime_ns))
        raw.append({"name": path.name, "size": st.st_size, "mtime": st.st_mtime, "t0": t0, "t1": t1})

    raw.sort(key=lambda x: x["name"])
    sessions = []
    for item in raw:
        if (
            sessions
            and item["t0"] is not None
            and sessions[-1]["t1"] is not None
            and 0 <= (item["t0"] - sessions[-1]["t1"]) <= 15000
        ):
            s = sessions[-1]
            s["files"].append(item["name"])
            s["size"] += item["size"]
            s["mtime"] = max(s["mtime"], item["mtime"])
            s["t1"] = item["t1"] if item["t1"] is not None else s["t1"]
        else:
            sessions.append({
                "name": item["name"],
                "files": [item["name"]],
                "size": item["size"],
                "mtime": item["mtime"],
                "t0": item["t0"],
                "t1": item["t1"],
                "source": "laptop" if item["name"].startswith("ashwa_telemetry_") else "pi",
            })

    for s in sessions:
        t0 = s.pop("t0", None)
        t1 = s.pop("t1", None)
        s["duration_ms"] = max(0, round(t1 - t0)) if (t0 is not None and t1 is not None and t1 >= t0) else None
    sessions.reverse()
    return sessions


def _estimate_total_rows(paths):
    est = 0
    for p in paths:
        sz = p.stat().st_size
        if sz <= 0:
            continue
        with p.open("rb") as f:
            f.readline()  # Skip header
            sample_bytes = 0
            sample_lines = 0
            for _ in range(64):
                line = f.readline()
                if not line:
                    break
                sample_bytes += len(line)
                sample_lines += 1
        if sample_lines > 0 and sample_bytes > 0:
            est += max(sample_lines, int(sz / (sample_bytes / sample_lines)))
    return est


def _detect_timestamp_col(header):
    ts_idx = None
    ts_mode = 0  # 1=unix_s, 2=ms, 3=auto_t
    for i, col in enumerate(header):
        name = col.strip()
        if name == "timestamp_unix":
            return i, 1
        if name in ("time_ms", "t_ms"):
            return i, 2
        if name == "t" and ts_idx is None:
            ts_idx, ts_mode = i, 3
    return ts_idx, ts_mode


# Threshold above which byte-offset seek sampling kicks in (scales effortlessly to 1 GB+ CSVs)
BYTE_SEEK_THRESHOLD_BYTES = 20 * 1024 * 1024
MAX_LOG_FILE_BYTES = 1024 * 1024 * 1024  # 1 GB nominal ceiling per file (supported with O(1) RAM)


def _iter_byte_sampled_rows(path, target_rows):
    """Yield decoded CSV row lists sampled evenly by byte offset across huge (up to 1 GB+) files."""
    sz = path.stat().st_size
    if sz <= 0:
        return [], 0
    with path.open("rb") as f:
        raw_hdr = f.readline()
        if not raw_hdr:
            return [], 0
        header = next(csv.reader([raw_hdr.decode("utf-8-sig", errors="replace")]), [])
        data_start = f.tell()
        data_bytes = sz - data_start
        if data_bytes <= 0:
            return header, []

        rows = []
        last_pos = -1

        def push_line(raw_line):
            if not raw_line:
                return
            txt = raw_line.decode("utf-8", errors="replace").strip()
            if txt:
                parsed = next(csv.reader([txt]), None)
                if parsed:
                    rows.append(parsed)

        # Always include first data row
        push_line(f.readline())
        last_pos = f.tell()

        n_mid = max(0, target_rows - 2)
        for k in range(1, n_mid + 1):
            offset = data_start + int(data_bytes * k / (n_mid + 1))
            if offset <= last_pos:
                continue
            f.seek(offset)
            f.readline()  # Discard partial line at seek point
            if f.tell() >= sz:
                break
            line = f.readline()
            cur_pos = f.tell()
            if cur_pos > last_pos and line:
                push_line(line)
                last_pos = cur_pos

        # Always include the final data row for exact session duration
        f.seek(max(data_start, sz - 4096))
        tail_lines = f.read().decode("utf-8", errors="replace").splitlines()
        for line in reversed(tail_lines):
            stripped = line.strip()
            if stripped:
                parsed = next(csv.reader([stripped]), None)
                if parsed and (not rows or parsed != rows[-1]):
                    rows.append(parsed)
                break

        return header, rows


def open_local_logs_binary(log_dir, names, max_rows=60000):
    """Parse local CSV session(s) up to 1 GB+ into a cached (raw, gzip) ADQ1 columnar binary payload."""
    log_dir = Path(log_dir)
    clean_names = sorted(n.strip() for n in names if n.strip())
    if not clean_names:
        raise ValueError("No log files selected")

    paths = []
    cache_sig = []
    total_bytes = 0
    for name in clean_names:
        if not safe_log_name(name):
            raise ValueError(f"Invalid filename: {name}")
        path = log_dir / name
        if not path.is_file():
            raise FileNotFoundError(f"Log file not found: {name}")
        st = path.stat()
        paths.append(path)
        cache_sig.append((name, st.st_size, st.st_mtime_ns))
        total_bytes += st.st_size

    cache_key = (tuple(cache_sig), max_rows)
    with _LOG_BIN_LOCK:
        cached = _LOG_BIN_CACHE.get(cache_key)
        if cached is not None:
            return cached

    est_rows = _estimate_total_rows(paths)
    use_byte_seek = total_bytes > BYTE_SEEK_THRESHOLD_BYTES and max_rows > 0 and est_rows > max_rows
    stride = max(1, est_rows // max_rows) if max_rows > 0 and est_rows > max_rows else 1

    sig_index = {s: i for i, s in enumerate(SIGNALS)}
    n_sigs = len(SIGNALS)
    times = array.array("d")
    cols = [array.array("f") for _ in range(n_sigs)]
    col_has_data = [False] * n_sigs

    base = None
    time_offset = 0.0
    last_stamp = None
    total_rows = 0

    nan = float("nan")
    float_ = float
    isfinite_ = math.isfinite
    t_append = times.append
    c_appends = [c.append for c in cols]

    def ingest_row(row, row_idx, ts_idx, ts_mode, col_map):
        nonlocal base, time_offset, last_stamp
        rlen = len(row)
        stamp = None
        if ts_idx is not None and ts_idx < rlen and row[ts_idx]:
            try:
                val = float_(row[ts_idx])
                if ts_mode == 1:
                    stamp = val * 1000.0
                elif ts_mode == 2:
                    stamp = val
                else:
                    stamp = val if val > 1e11 else val * 1000.0
            except ValueError:
                pass
        if stamp is None:
            stamp = (last_stamp + 10.0 * stride) if last_stamp is not None else row_idx * 10.0

        if last_stamp is not None and (stamp + time_offset) < last_stamp:
            time_offset = (last_stamp - stamp) + 10.0

        adj = stamp + time_offset
        last_stamp = adj
        if base is None:
            base = adj
        t_append(max(0.0, adj - base))

        vals = [nan] * n_sigs
        for ci, si in col_map:
            if ci < rlen and row[ci]:
                try:
                    fv = float_(row[ci])
                    if isfinite_(fv):
                        vals[si] = fv
                        col_has_data[si] = True
                except ValueError:
                    pass
        for si in range(n_sigs):
            c_appends[si](vals[si])

    for path in paths:
        if use_byte_seek:
            file_sz = path.stat().st_size
            file_quota = max(4, int(max_rows * (file_sz / max(1, total_bytes))))
            header, sampled_rows = _iter_byte_sampled_rows(path, file_quota)
            if not header:
                continue
            ts_idx, ts_mode = _detect_timestamp_col(header)
            col_map = []
            seen_sigs = set()
            for i, col in enumerate(header):
                target = resolve_signal_key(col)
                if target and target not in seen_sigs:
                    seen_sigs.add(target)
                    col_map.append((i, sig_index[target]))
            for idx, row in enumerate(sampled_rows):
                ingest_row(row, idx, ts_idx, ts_mode, col_map)
        else:
            with path.open("r", newline="", encoding="utf-8-sig", errors="replace") as f:
                reader = csv.reader(f)
                header = next(reader, None)
                if not header:
                    continue
                ts_idx, ts_mode = _detect_timestamp_col(header)
                col_map = []
                seen_sigs = set()
                for i, col in enumerate(header):
                    target = resolve_signal_key(col)
                    if target and target not in seen_sigs:
                        seen_sigs.add(target)
                        col_map.append((i, sig_index[target]))
                for row in reader:
                    row_idx = total_rows
                    total_rows += 1
                    if stride > 1 and (row_idx % stride) != 0:
                        continue
                    ingest_row(row, row_idx, ts_idx, ts_mode, col_map)

    n_rows = len(times)
    reported_total = max(n_rows, est_rows if use_byte_seek else total_rows)
    reported_stride = max(1, reported_total // max(1, n_rows)) if n_rows else 1
    active_sigs = [i for i in range(n_sigs) if col_has_data[i]]
    names_raw = "\x00".join(SIGNALS[i] for i in active_sigs).encode("ascii")

    # 8-byte align header+names so JS can map Float64Array directly with zero copy
    header_size = 20
    pad_len = (8 - ((header_size + len(names_raw)) % 8)) % 8
    names_padded = names_raw + (b"\x00" * pad_len)

    buf = bytearray()
    buf.extend(struct.pack("<4sIIHHI", b"ADQ1", n_rows, reported_total, len(active_sigs), reported_stride, len(names_padded)))
    buf.extend(names_padded)
    if sys.byteorder != "little":
        times.byteswap()
    buf.extend(times.tobytes())
    for si in active_sigs:
        arr = cols[si]
        if sys.byteorder != "little":
            arr.byteswap()
        buf.extend(arr.tobytes())

    raw_bytes = bytes(buf)
    gz_bytes = gzip.compress(raw_bytes, compresslevel=4)
    result = (raw_bytes, gz_bytes)
    with _LOG_BIN_LOCK:
        if len(_LOG_BIN_CACHE) >= 2:
            _LOG_BIN_CACHE.clear()
        _LOG_BIN_CACHE[cache_key] = result
    return result


# ---------------------------------------------------------------------------
# Raspberry Pi HTTP log download & UDP command helpers
# ---------------------------------------------------------------------------

def list_pi_logs(query, fallback_host=""):
    host = query.get("host", "").strip() or fallback_host
    if not host:
        raise ValueError("Enter Pi IP or wait for telemetry")
    with urlopen(f"http://{host}:5556/logs", timeout=5) as resp:
        files = json.loads(resp.read().decode("utf-8"))
    files.sort(key=lambda item: item["name"], reverse=True)
    return files


def download_pi_log(log_dir, query, fallback_host=""):
    """Stream Pi log download in 256 KB chunks so 1 GB+ files download with <1 MB RAM."""
    host = query.get("host", "").strip() or fallback_host
    if not host:
        raise ValueError("Enter Pi IP or wait for telemetry")
    name = query.get("name", "")
    if not safe_log_name(name):
        raise ValueError("Invalid log filename")
    log_dir = Path(log_dir)
    log_dir.mkdir(parents=True, exist_ok=True)
    dest = log_dir / name
    tmp_dest = log_dir / (name + ".part")
    try:
        with urlopen(f"http://{host}:5556/logs/{name}", timeout=60) as resp, tmp_dest.open("wb") as out:
            while True:
                chunk = resp.read(262144)
                if not chunk:
                    break
                out.write(chunk)
        tmp_dest.replace(dest)
    except Exception:
        tmp_dest.unlink(missing_ok=True)
        raise
    return {"name": name, "size": dest.stat().st_size, "path": str(dest)}


def send_pi_cmd(query, udp_cmd_port, fallback_host=""):
    cmd = query.get("cmd", "").strip()
    if not cmd or len(cmd) > 64 or not re.fullmatch(r"[A-Za-z0-9 _.+!?:,-]+", cmd):
        raise ValueError("Invalid command")
    host = query.get("host", "").strip() or fallback_host
    if not host:
        raise ValueError("Pi IP unknown — wait for telemetry or enter Pi IP")
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.sendto(cmd.encode("utf-8"), (host, udp_cmd_port))
    return {"ok": True, "cmd": cmd, "target": f"{host}:{udp_cmd_port}"}
