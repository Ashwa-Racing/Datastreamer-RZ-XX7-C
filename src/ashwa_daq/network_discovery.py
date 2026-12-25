"""Local network discovery (mDNS + LLMNR), LAN IP helpers, and offline SVG QR generator.

Python standard library only — zero external dependencies.
"""
import socket
import struct
import threading
import time

# ---------------------------------------------------------------------------
# Smart LAN IP detection
# ---------------------------------------------------------------------------

def _is_usable_ipv4(ip):
    return bool(ip) and not ip.startswith(("127.", "0.", "169.254."))


def get_lan_ip(preferred_peer_ip=None):
    """Return this laptop's best LAN IPv4 address (preferring the subnet facing the Pi)."""
    targets = ([preferred_peer_ip] if preferred_peer_ip else []) + ["10.255.255.255", "8.8.8.8"]
    for target in targets:
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
                s.connect((target, 80))
                ip = s.getsockname()[0]
                if _is_usable_ipv4(ip):
                    return ip
        except OSError:
            continue

    try:
        candidates = []
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if _is_usable_ipv4(ip):
                candidates.append(ip)
        for prefix in ("192.168.", "10.", "172."):
            for ip in candidates:
                if ip.startswith(prefix):
                    return ip
        if candidates:
            return candidates[0]
    except OSError:
        pass
    return "127.0.0.1"


def get_ip_for_peer(peer_ip, preferred_peer_ip=None):
    """Return the local IPv4 interface on the same route/subnet as `peer_ip`."""
    if not peer_ip or peer_ip.startswith("127."):
        return get_lan_ip(preferred_peer_ip)
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect((peer_ip, 9))
            ip = s.getsockname()[0]
            if _is_usable_ipv4(ip):
                return ip
    except OSError:
        pass
    return get_lan_ip(preferred_peer_ip)


def get_all_local_ipv4(preferred_peer_ip=None):
    """Return all usable non-loopback local IPv4 addresses on this machine."""
    ips = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if _is_usable_ipv4(ip):
                ips.add(ip)
    except OSError:
        pass
    primary = get_lan_ip(preferred_peer_ip)
    if _is_usable_ipv4(primary):
        ips.add(primary)
    return sorted(ips)


def is_local_client(ip, preferred_peer_ip=None):
    """True when `ip` belongs to the host laptop itself (loopback or own LAN adapter)."""
    return ip in ("127.0.0.1", "::1") or ip in get_all_local_ipv4(preferred_peer_ip)


# ---------------------------------------------------------------------------
# Minimal RFC-compliant DNS wire codec (shared by mDNS and LLMNR)
# ---------------------------------------------------------------------------

def dns_encode_name(name):
    out = bytearray()
    for label in name.strip(".").split("."):
        if label:
            raw = label.encode("utf-8")[:63]
            out.append(len(raw))
            out.extend(raw)
    out.append(0)
    return bytes(out)


def dns_decode_name(data, offset):
    labels = []
    seen = set()
    pos = offset
    end_pos = None

    while pos < len(data):
        if pos in seen:
            return "", len(data)
        seen.add(pos)
        length = data[pos]
        if length == 0:
            pos += 1
            break
        if (length & 0xC0) == 0xC0:
            if pos + 1 >= len(data):
                return "", len(data)
            ptr = ((length & 0x3F) << 8) | data[pos + 1]
            if end_pos is None:
                end_pos = pos + 2
            pos = ptr
            continue
        pos += 1
        if pos + length > len(data):
            return "", len(data)
        labels.append(data[pos:pos + length].decode("utf-8", errors="ignore"))
        pos += length

    return ".".join(labels).lower(), (end_pos if end_pos is not None else pos)


def dns_parse_questions(data):
    """Parse a DNS query packet; returns (tx_id, flags, [(qname, qtype, qclass)]) or None."""
    if len(data) < 12:
        return None
    tx_id, flags, qdcount, _, _, _ = struct.unpack("!HHHHHH", data[:12])
    if flags & 0x8000:
        return None  # Ignore response packets

    pos = 12
    questions = []
    for _ in range(min(qdcount, 32)):
        qname, pos = dns_decode_name(data, pos)
        if pos + 4 > len(data):
            break
        qtype, qclass = struct.unpack("!HH", data[pos:pos + 4])
        pos += 4
        questions.append((qname, qtype, qclass))
    return tx_id, flags, questions


def dns_rr(name, rtype, rclass, ttl, rdata):
    return dns_encode_name(name) + struct.pack("!HHIH", rtype, rclass, ttl, len(rdata)) + rdata


# ---------------------------------------------------------------------------
# Zero-dependency mDNS (.local) & LLMNR responders
# ---------------------------------------------------------------------------

def _disable_udp_connreset(sock):
    """Prevent Windows ICMP Port Unreachable from turning UDP recvfrom() into WinError 10054."""
    if hasattr(socket, "SIO_UDP_CONNRESET"):
        try:
            sock.ioctl(socket.SIO_UDP_CONNRESET, False)
        except OSError:
            pass


class LocalNameService:
    """Advertises `<host_alias>.local` via mDNS and `<host_alias>` via Windows LLMNR."""

    MDNS_GROUP = "224.0.0.251"
    MDNS_PORT = 5353
    LLMNR_GROUP = "224.0.0.252"
    LLMNR_PORT = 5355

    def __init__(self, host_alias, service_title, get_http_port, get_pi_ip=None):
        self.host_alias = host_alias
        self.fqdn = f"{host_alias}.local"
        self.svc_type = "_http._tcp.local"
        self.svc_inst = f"{service_title}.{self.svc_type}"
        self.sd_meta = "_services._dns-sd._udp.local"
        self._get_http_port = get_http_port
        self._get_pi_ip = get_pi_ip or (lambda: None)
        self.mdns_active = False
        self.llmnr_active = False

    def start(self):
        threading.Thread(target=self._run_mdns, daemon=True, name="mdns-responder").start()
        threading.Thread(target=self._run_llmnr, daemon=True, name="llmnr-responder").start()

    def _join_multicast_all(self, sock, group, joined):
        explicit_ips = get_all_local_ipv4(self._get_pi_ip())
        # Drop stale IPs so a reconnected adapter with the same IP gets re-joined.
        stale = [ip for ip in joined if ip != "0.0.0.0" and ip not in explicit_ips]
        for ip in stale:
            joined.discard(ip)
            try:
                mreq = struct.pack("4s4s", socket.inet_aton(group), socket.inet_aton(ip))
                sock.setsockopt(socket.IPPROTO_IP, socket.IP_DROP_MEMBERSHIP, mreq)
            except OSError:
                pass

        for ip in explicit_ips:
            if ip in joined:
                continue
            try:
                mreq = struct.pack("4s4s", socket.inet_aton(group), socket.inet_aton(ip))
                sock.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, mreq)
                joined.add(ip)
            except OSError:
                pass

        if not joined:
            try:
                mreq = struct.pack("4s4s", socket.inet_aton(group), socket.inet_aton("0.0.0.0"))
                sock.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, mreq)
                joined.add("0.0.0.0")
            except OSError:
                pass

    def _send_mdns_announcement(self, sock):
        port = self._get_http_port()
        for ip in get_all_local_ipv4(self._get_pi_ip()):
            try:
                a_rec = dns_rr(self.fqdn, 1, 0x8001, 120, socket.inet_aton(ip))
                ptr_rec = dns_rr(self.svc_type, 12, 0x0001, 120, dns_encode_name(self.svc_inst))
                srv_rdata = struct.pack("!HHH", 0, 0, port) + dns_encode_name(self.fqdn)
                srv_rec = dns_rr(self.svc_inst, 33, 0x8001, 120, srv_rdata)
                txt_rec = dns_rr(self.svc_inst, 16, 0x8001, 120, b"\x06path=/")
                pkt = struct.pack("!HHHHHH", 0, 0x8400, 0, 4, 0, 0) + a_rec + ptr_rec + srv_rec + txt_rec
                sock.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_IF, socket.inet_aton(ip))
                sock.sendto(pkt, (self.MDNS_GROUP, self.MDNS_PORT))
            except OSError:
                pass

    def _build_mdns_records(self, questions, reply_ip, port, legacy_unicast=False):
        rclass_unique = 0x0001 if legacy_unicast else 0x8001
        ttl = 10 if legacy_unicast else 120
        a_rec = dns_rr(self.fqdn, 1, rclass_unique, ttl, socket.inet_aton(reply_ip))
        srv_rec = dns_rr(
            self.svc_inst, 33, rclass_unique, ttl,
            struct.pack("!HHH", 0, 0, port) + dns_encode_name(self.fqdn),
        )
        txt_rec = dns_rr(self.svc_inst, 16, rclass_unique, ttl, b"\x06path=/")

        answers = []
        additionals = []
        matched_q = []
        want_unicast = legacy_unicast

        for qname, qtype, qclass in questions:
            if qclass & 0x8000:
                want_unicast = True
            if qname == self.fqdn and qtype in (1, 255):
                answers.append(a_rec)
                matched_q.append((qname, qtype, qclass & 0x7FFF))
            elif qname == self.sd_meta and qtype in (12, 255):
                answers.append(dns_rr(self.sd_meta, 12, 0x0001, ttl, dns_encode_name(self.svc_type)))
                matched_q.append((qname, qtype, qclass & 0x7FFF))
            elif qname == self.svc_type and qtype in (12, 255):
                answers.append(dns_rr(self.svc_type, 12, 0x0001, ttl, dns_encode_name(self.svc_inst)))
                additionals.extend((srv_rec, txt_rec, a_rec))
                matched_q.append((qname, qtype, qclass & 0x7FFF))
            elif qname == self.svc_inst and qtype in (16, 33, 255):
                if qtype in (33, 255):
                    answers.append(srv_rec)
                if qtype in (16, 255):
                    answers.append(txt_rec)
                additionals.append(a_rec)
                matched_q.append((qname, qtype, qclass & 0x7FFF))

        return answers, additionals, matched_q, want_unicast

    def _run_mdns(self):
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        if hasattr(socket, "SO_REUSEPORT"):
            try:
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
            except OSError:
                pass
        _disable_udp_connreset(sock)
        try:
            sock.bind(("", self.MDNS_PORT))
            sock.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 255)
            sock.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_LOOP, 1)
            joined = set()
            self._join_multicast_all(sock, self.MDNS_GROUP, joined)
            sock.settimeout(5.0)
            self.mdns_active = True
        except OSError as exc:
            print(f"mDNS unavailable ({exc}) — use direct IP instead.")
            sock.close()
            return

        # RFC 6762 startup burst announcements (spaced slightly apart for lossy Wi-Fi).
        self._send_mdns_announcement(sock)
        threading.Timer(1.0, self._send_mdns_announcement, args=(sock,)).start()
        threading.Timer(2.5, self._send_mdns_announcement, args=(sock,)).start()

        last_ips = tuple(get_all_local_ipv4(self._get_pi_ip()))
        last_refresh = time.monotonic()
        last_announce = last_refresh

        try:
            while True:
                try:
                    data, (peer_ip, peer_port) = sock.recvfrom(65535)
                except socket.timeout:
                    now_m = time.monotonic()
                    self._join_multicast_all(sock, self.MDNS_GROUP, joined)
                    cur_ips = tuple(get_all_local_ipv4(self._get_pi_ip()))
                    if cur_ips != last_ips or (now_m - last_announce) >= 60.0:
                        last_ips = cur_ips
                        last_announce = now_m
                        self._send_mdns_announcement(sock)
                    last_refresh = now_m
                    continue
                except (ConnectionResetError, InterruptedError):
                    continue
                except OSError as exc:
                    # Ignore transient socket/buffer errors; only exit if socket itself is dead.
                    if getattr(exc, "winerror", None) in (10054, 10040, 10051, 10065):
                        continue
                    if getattr(exc, "errno", None) in (9, 10038):
                        break
                    time.sleep(0.1)
                    continue

                now_m = time.monotonic()
                if now_m - last_refresh > 15.0:
                    last_refresh = now_m
                    self._join_multicast_all(sock, self.MDNS_GROUP, joined)
                    cur_ips = tuple(get_all_local_ipv4(self._get_pi_ip()))
                    if cur_ips != last_ips or (now_m - last_announce) >= 60.0:
                        last_ips = cur_ips
                        last_announce = now_m
                        self._send_mdns_announcement(sock)

                parsed = dns_parse_questions(data)
                if not parsed:
                    continue
                tx_id, _, questions = parsed

                reply_ip = get_ip_for_peer(peer_ip, self._get_pi_ip())
                if not _is_usable_ipv4(reply_ip):
                    continue

                port = self._get_http_port()
                legacy_unicast = (peer_port != self.MDNS_PORT)
                answers, additionals, matched_q, want_unicast = self._build_mdns_records(
                    questions, reply_ip, port, legacy_unicast=False
                )
                if not answers:
                    continue

                mcast_pkt = (
                    struct.pack("!HHHHHH", 0, 0x8400, 0, len(answers), 0, len(additionals))
                    + b"".join(answers)
                    + b"".join(additionals)
                )
                try:
                    sock.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_IF, socket.inet_aton(reply_ip))
                    sock.sendto(mcast_pkt, (self.MDNS_GROUP, self.MDNS_PORT))
                except OSError:
                    pass

                if want_unicast:
                    if legacy_unicast:
                        # RFC 6762 §6.7: legacy unicast replies MUST clear cache-flush bit and use short TTL.
                        u_ans, u_add, u_mq, _ = self._build_mdns_records(
                            questions, reply_ip, port, legacy_unicast=True
                        )
                        q_bytes = b"".join(dns_encode_name(qn) + struct.pack("!HH", qt, qc) for qn, qt, qc in u_mq)
                        ucast_pkt = (
                            struct.pack("!HHHHHH", tx_id, 0x8400, len(u_mq), len(u_ans), 0, len(u_add))
                            + q_bytes
                            + b"".join(u_ans)
                            + b"".join(u_add)
                        )
                    else:
                        ucast_pkt = mcast_pkt
                    try:
                        sock.sendto(ucast_pkt, (peer_ip, peer_port))
                    except OSError:
                        pass
        finally:
            self.mdns_active = False
            try:
                sock.close()
            except OSError:
                pass

    def _run_llmnr(self):
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        if hasattr(socket, "SO_REUSEPORT"):
            try:
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEPORT, 1)
            except OSError:
                pass
        _disable_udp_connreset(sock)
        try:
            sock.bind(("", self.LLMNR_PORT))
            joined = set()
            self._join_multicast_all(sock, self.LLMNR_GROUP, joined)
            sock.settimeout(15.0)
            self.llmnr_active = True
        except OSError:
            sock.close()
            return

        try:
            while True:
                try:
                    data, (peer_ip, peer_port) = sock.recvfrom(65535)
                except socket.timeout:
                    self._join_multicast_all(sock, self.LLMNR_GROUP, joined)
                    continue
                except (ConnectionResetError, InterruptedError):
                    continue
                except OSError as exc:
                    if getattr(exc, "winerror", None) in (10054, 10040, 10051, 10065):
                        continue
                    if getattr(exc, "errno", None) in (9, 10038):
                        break
                    time.sleep(0.1)
                    continue

                parsed = dns_parse_questions(data)
                if not parsed:
                    continue
                tx_id, _, questions = parsed
                reply_ip = get_ip_for_peer(peer_ip, self._get_pi_ip())
                if not _is_usable_ipv4(reply_ip):
                    continue

                for qname, qtype, qclass in questions:
                    if qname == self.host_alias and qtype in (1, 255):
                        q_raw = dns_encode_name(self.host_alias) + struct.pack("!HH", qtype, qclass & 0x7FFF)
                        ans = dns_rr(self.host_alias, 1, 0x0001, 30, socket.inet_aton(reply_ip))
                        pkt = struct.pack("!HHHHHH", tx_id, 0x8000, 1, 1, 0, 0) + q_raw + ans
                        try:
                            sock.sendto(pkt, (peer_ip, peer_port))
                        except OSError:
                            pass
                        break
        finally:
            self.llmnr_active = False
            try:
                sock.close()
            except OSError:
                pass


# ---------------------------------------------------------------------------
# Pure-stdlib offline QR Code SVG generator (ISO/IEC 18004, V1-V4, EC Level L)
# ---------------------------------------------------------------------------

_QR_SPECS = (
    # (version, size, data_codewords, ec_codewords, align_pos)
    (1, 21, 19, 7, None),
    (2, 25, 34, 10, 18),
    (3, 29, 55, 15, 22),
    (4, 33, 80, 20, 26),
)


def _gf_mul(a, b):
    res = 0
    while b:
        if b & 1:
            res ^= a
        a <<= 1
        if a & 0x100:
            a ^= 0x11D
        b >>= 1
    return res


def _rs_encode(data, n_ec):
    gen = [1]
    for i in range(n_ec):
        nxt = [0] * (len(gen) + 1)
        root = 1
        for _ in range(i):
            root = _gf_mul(root, 2)
        for j, coef in enumerate(gen):
            nxt[j] ^= coef
            nxt[j + 1] ^= _gf_mul(coef, root)
        gen = nxt

    rem = list(data) + [0] * n_ec
    for i in range(len(data)):
        coef = rem[i]
        if coef:
            for j in range(1, len(gen)):
                rem[i + j] ^= _gf_mul(gen[j], coef)
    return rem[len(data):]


def qr_format_bits(mask):
    """Compute 15-bit BCH format string for EC Level L (0b01) and mask 0..7."""
    data = (0b01 << 3) | mask
    rem = data << 10
    for i in range(4, -1, -1):
        if rem & (1 << (i + 10)):
            rem ^= 0x537 << i
    return ((data << 10) | rem) ^ 0x5412


def make_qr_svg(text):
    """Render an ISO/IEC 18004 compliant QR code as a crisp inline SVG string."""
    raw = text.encode("utf-8")
    spec = next((s for s in _QR_SPECS if len(raw) + 2 <= s[2]), None)
    if spec is None:
        raw = raw[:78]
        spec = _QR_SPECS[-1]
    _, size, data_cw, ec_cw, align_pos = spec

    bits = []
    def push(val, width):
        for i in range(width - 1, -1, -1):
            bits.append((val >> i) & 1)

    push(0b0100, 4)      # Byte mode indicator
    push(len(raw), 8)    # Byte count (8 bits for V1-V9)
    for byte in raw:
        push(byte, 8)
    push(0, min(4, data_cw * 8 - len(bits)))
    while len(bits) % 8:
        bits.append(0)

    codewords = [sum(bits[i + j] << (7 - j) for j in range(8)) for i in range(0, len(bits), 8)]
    pad_bytes = (0xEC, 0x11)
    idx = 0
    while len(codewords) < data_cw:
        codewords.append(pad_bytes[idx & 1])
        idx += 1

    full_cw = codewords + _rs_encode(codewords, ec_cw)
    all_bits = [(cw >> i) & 1 for cw in full_cw for i in range(7, -1, -1)]

    grid = [[None] * size for _ in range(size)]
    reserved = [[False] * size for _ in range(size)]

    def put_fixed(r, c, on):
        if 0 <= r < size and 0 <= c < size:
            grid[r][c] = 1 if on else 0
            reserved[r][c] = True

    def place_finder(r0, c0):
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                r, c = r0 + dr, c0 + dc
                if 0 <= r < size and 0 <= c < size:
                    on = (0 <= dr <= 6 and 0 <= dc <= 6) and (
                        dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4)
                    )
                    put_fixed(r, c, on)

    place_finder(0, 0)
    place_finder(0, size - 7)
    place_finder(size - 7, 0)
    for i in range(8, size - 8):
        put_fixed(6, i, (i & 1) == 0)
        put_fixed(i, 6, (i & 1) == 0)
    if align_pos is not None:
        for dr in range(-2, 3):
            for dc in range(-2, 3):
                put_fixed(align_pos + dr, align_pos + dc, max(abs(dr), abs(dc)) != 1)
    put_fixed(size - 8, 8, True)

    for i in range(9):
        reserved[8][i] = True
        reserved[i][8] = True
    for i in range(8):
        reserved[8][size - 1 - i] = True
        reserved[size - 1 - i][8] = True

    bit_i = 0
    col = size - 1
    up = True
    while col > 0:
        if col == 6:
            col -= 1
        rows = range(size - 1, -1, -1) if up else range(size)
        for r in rows:
            for dc in (0, -1):
                c = col + dc
                if not reserved[r][c]:
                    grid[r][c] = all_bits[bit_i] if bit_i < len(all_bits) else 0
                    bit_i += 1
        up = not up
        col -= 2

    mask_fns = (
        lambda r, c: (r + c) % 2 == 0,
        lambda r, c: r % 2 == 0,
        lambda r, c: c % 3 == 0,
        lambda r, c: (r + c) % 3 == 0,
        lambda r, c: (r // 2 + c // 3) % 2 == 0,
        lambda r, c: (r * c) % 2 + (r * c) % 3 == 0,
        lambda r, c: ((r * c) % 2 + (r * c) % 3) % 2 == 0,
        lambda r, c: ((r + c) % 2 + (r * c) % 3) % 2 == 0,
    )

    coords1 = [
        (8, 0), (8, 1), (8, 2), (8, 3), (8, 4), (8, 5), (8, 7), (8, 8),
        (7, 8), (5, 8), (4, 8), (3, 8), (2, 8), (1, 8), (0, 8),
    ]
    coords2 = [
        (size - 1, 8), (size - 2, 8), (size - 3, 8), (size - 4, 8),
        (size - 5, 8), (size - 6, 8), (size - 7, 8),
        (8, size - 8), (8, size - 7), (8, size - 6), (8, size - 5),
        (8, size - 4), (8, size - 3), (8, size - 2), (8, size - 1),
    ]

    def apply_mask(mask_id):
        fn = mask_fns[mask_id]
        g = [row[:] for row in grid]
        for r in range(size):
            for c in range(size):
                if not reserved[r][c] and fn(r, c):
                    g[r][c] ^= 1
        fmt = qr_format_bits(mask_id)
        for i in range(15):
            bit = (fmt >> (14 - i)) & 1
            r1, c1 = coords1[i]
            r2, c2 = coords2[i]
            g[r1][c1] = bit
            g[r2][c2] = bit
        return g

    def penalty(g):
        score = 0
        for line in g:
            run = 1
            for i in range(1, size):
                if line[i] == line[i - 1]:
                    run += 1
                else:
                    if run >= 5:
                        score += run - 2
                    run = 1
            if run >= 5:
                score += run - 2
        for c in range(size):
            run = 1
            for r in range(1, size):
                if g[r][c] == g[r - 1][c]:
                    run += 1
                else:
                    if run >= 5:
                        score += run - 2
                    run = 1
            if run >= 5:
                score += run - 2
        for r in range(size - 1):
            for c in range(size - 1):
                if g[r][c] == g[r][c + 1] == g[r + 1][c] == g[r + 1][c + 1]:
                    score += 3
        dark = sum(sum(row) for row in g)
        score += abs(dark * 20 // (size * size) - 10) * 10
        return score

    best = min((apply_mask(m) for m in range(8)), key=penalty)
    quiet = 2
    vb = size + quiet * 2
    rects = "".join(
        f'<rect x="{c + quiet}" y="{r + quiet}" width="1" height="1"/>'
        for r in range(size) for c in range(size) if best[r][c]
    )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vb} {vb}" shape-rendering="crispEdges">'
        f'<rect width="100%" height="100%" fill="#fff"/>'
        f'<g fill="#000">{rects}</g></svg>'
    )
