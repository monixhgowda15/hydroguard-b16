"""Standalone print-ready QR code PNG generator for HydroGuard B16.

Uses pure Python stdlib ISO/IEC 18004-2015 QR encoding (Byte mode, ERROR_CORRECT_H,
Versions 1-6 with interleaved Reed-Solomon blocks & optimal mask selection) plus
Pillow to render a crisp 1024x1024 px PNG with a clean white quiet zone.

Does NOT modify production requirements.txt (Pillow is only used locally here).

Usage:
    python scripts/generate_qr.py
    python scripts/generate_qr.py --url "https://hydroguard-b16.onrender.com/#/water-guide" --out "../hydroguard_qr.png"
"""

from __future__ import annotations

import argparse
from pathlib import Path
from typing import Iterable

from PIL import Image

DEFAULT_URL = "https://hydroguard-b16.onrender.com/#/water-guide"
DEFAULT_SIZE = 1024
QUIET_ZONE_MODULES = 4

# ISO/IEC 18004-2015 Error Correction Level H (30% recovery), Versions 1-6
# (ver, size, total_data_cw, ec_per_block, g1_blocks, g1_data, g2_blocks, g2_data, align_coords, rem_bits)
QR_SPECS_H = [
    (1, 21, 9, 17, 1, 9, 0, 0, (), 0),
    (2, 25, 16, 28, 1, 16, 0, 0, (6, 18), 7),
    (3, 29, 26, 22, 2, 13, 0, 0, (6, 22), 7),
    (4, 33, 36, 16, 4, 9, 0, 0, (6, 26), 7),
    (5, 37, 46, 22, 2, 11, 2, 12, (6, 30), 7),
    (6, 41, 60, 28, 4, 15, 0, 0, (6, 34), 7),
]

# GF(256) with primitive polynomial 0x11D
_GF_EXP = [0] * 512
_GF_LOG = [0] * 256
_x = 1
for _i in range(255):
    _GF_EXP[_i] = _x
    _GF_LOG[_x] = _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    _GF_EXP[_i] = _GF_EXP[_i - 255]


def _gf_mul(a: int, b: int) -> int:
    if a == 0 or b == 0:
        return 0
    return _GF_EXP[_GF_LOG[a] + _GF_LOG[b]]


def _rs_generator(degree: int) -> list[int]:
    poly = [1]
    for i in range(degree):
        nxt = [0] * (len(poly) + 1)
        root = _GF_EXP[i]
        for j, coef in enumerate(poly):
            nxt[j] ^= coef
            nxt[j + 1] ^= _gf_mul(coef, root)
        poly = nxt
    return poly


def _rs_encode(data: list[int], ec_len: int) -> list[int]:
    gen = _rs_generator(ec_len)
    rem = [0] * ec_len
    for byte in data:
        factor = byte ^ rem.pop(0)
        rem.append(0)
        for i in range(ec_len):
            rem[i] ^= _gf_mul(gen[i + 1], factor)
    return rem


def _format_bits_ec_h(mask_id: int) -> int:
    """Compute 15-bit BCH(15,5) format string for EC Level H (0b10) and mask 0-7."""
    data = (0b10 << 3) | mask_id
    val = data << 10
    gen = 0b10100110111
    for shift in range(4, -1, -1):
        if val & (1 << (shift + 10)):
            val ^= gen << shift
    return ((data << 10) | val) ^ 0b101010000010010


def _mask_bit(mask_id: int, r: int, c: int) -> bool:
    if mask_id == 0:
        return (r + c) % 2 == 0
    if mask_id == 1:
        return r % 2 == 0
    if mask_id == 2:
        return c % 3 == 0
    if mask_id == 3:
        return (r + c) % 3 == 0
    if mask_id == 4:
        return ((r // 2) + (c // 3)) % 2 == 0
    if mask_id == 5:
        return ((r * c) % 2) + ((r * c) % 3) == 0
    if mask_id == 6:
        return (((r * c) % 2) + ((r * c) % 3)) % 2 == 0
    return (((r + c) % 2) + ((r * c) % 3)) % 2 == 0


def _line_penalty(line: Iterable[bool]) -> int:
    score = 0
    prev = None
    run = 0
    for cell in line:
        if cell == prev:
            run += 1
        else:
            if run >= 5:
                score += 3 + (run - 5)
            prev = cell
            run = 1
    if run >= 5:
        score += 3 + (run - 5)
    return score


def _finder_penalty(line: list[bool]) -> int:
    p1 = [True, False, True, True, True, False, True, False, False, False, False]
    p2 = [False, False, False, False, True, False, True, True, True, False, True]
    score = 0
    for i in range(len(line) - 10):
        seg = line[i : i + 11]
        if seg == p1 or seg == p2:
            score += 40
    return score


def _penalty_score(mat: list[list[bool]]) -> int:
    n = len(mat)
    score = 0
    # Rule 1 & Rule 3 (rows & cols)
    for r in range(n):
        row = mat[r]
        score += _line_penalty(row) + _finder_penalty(row)
    for c in range(n):
        col = [mat[r][c] for r in range(n)]
        score += _line_penalty(col) + _finder_penalty(col)
    # Rule 2 (2x2 blocks)
    for r in range(n - 1):
        for c in range(n - 1):
            v = mat[r][c]
            if mat[r][c + 1] == v and mat[r + 1][c] == v and mat[r + 1][c + 1] == v:
                score += 3
    # Rule 4 (dark balance)
    dark = sum(cell for row in mat for cell in row)
    pct = (dark * 100) / (n * n)
    prev5 = abs(int(pct // 5) * 5 - 50) // 5
    next5 = abs(int(pct // 5 + 1) * 5 - 50) // 5
    score += min(prev5, next5) * 10
    return score


def encode_qr_matrix_h(text: str) -> tuple[list[list[bool]], int]:
    """Encode UTF-8 text into a QR boolean matrix at ERROR_CORRECT_H."""
    payload = text.encode("utf-8")
    spec = None
    for candidate in QR_SPECS_H:
        if len(payload) + 2 <= candidate[2]:
            spec = candidate
            break
    if spec is None:
        raise ValueError(
            f"URL length ({len(payload)} bytes) exceeds Version 6 EC-H capacity (58 bytes)."
        )

    ver, n, total_data_cw, ec_per_block, g1_blocks, g1_data, g2_blocks, g2_data, align, rem_bits = spec

    # Build Byte-mode bitstream: mode 0100 + 8-bit length + bytes + terminator + pad
    bits: list[int] = []

    def push_bits(val: int, count: int) -> None:
        for i in range(count - 1, -1, -1):
            bits.append((val >> i) & 1)

    push_bits(0b0100, 4)
    push_bits(len(payload), 8)
    for b in payload:
        push_bits(b, 8)
    for _ in range(min(4, total_data_cw * 8 - len(bits))):
        bits.append(0)
    while len(bits) % 8 != 0:
        bits.append(0)

    data_cw: list[int] = []
    for i in range(0, len(bits), 8):
        cw = 0
        for j in range(8):
            cw = (cw << 1) | bits[i + j]
        data_cw.append(cw)

    pad_bytes = (0xEC, 0x11)
    pad_idx = 0
    while len(data_cw) < total_data_cw:
        data_cw.append(pad_bytes[pad_idx % 2])
        pad_idx += 1

    # Split into RS blocks & compute EC codewords
    data_blocks: list[list[int]] = []
    ec_blocks: list[list[int]] = []
    pos = 0
    for _ in range(g1_blocks):
        blk = data_cw[pos : pos + g1_data]
        pos += g1_data
        data_blocks.append(blk)
        ec_blocks.append(_rs_encode(blk, ec_per_block))
    for _ in range(g2_blocks):
        blk = data_cw[pos : pos + g2_data]
        pos += g2_data
        data_blocks.append(blk)
        ec_blocks.append(_rs_encode(blk, ec_per_block))

    # Interleave data & EC codewords per ISO/IEC 18004
    interleaved: list[int] = []
    max_data_len = max(len(b) for b in data_blocks)
    for i in range(max_data_len):
        for blk in data_blocks:
            if i < len(blk):
                interleaved.append(blk[i])
    for i in range(ec_per_block):
        for blk in ec_blocks:
            interleaved.append(blk[i])

    bitstream: list[int] = []
    for cw in interleaved:
        for i in range(7, -1, -1):
            bitstream.append((cw >> i) & 1)
    bitstream.extend([0] * rem_bits)

    # Function pattern setup
    base = [[False] * n for _ in range(n)]
    is_func = [[False] * n for _ in range(n)]

    def set_func(r: int, c: int, val: bool) -> None:
        if 0 <= r < n and 0 <= c < n:
            base[r][c] = val
            is_func[r][c] = True

    def draw_finder(r0: int, c0: int) -> None:
        for dr in range(-1, 8):
            for dc in range(-1, 8):
                inside = 0 <= dr <= 6 and 0 <= dc <= 6
                dark = inside and (
                    dr in (0, 6) or dc in (0, 6) or (2 <= dr <= 4 and 2 <= dc <= 4)
                )
                set_func(r0 + dr, c0 + dc, dark)

    draw_finder(0, 0)
    draw_finder(0, n - 7)
    draw_finder(n - 7, 0)

    # Timing patterns
    for i in range(8, n - 8):
        set_func(6, i, i % 2 == 0)
        set_func(i, 6, i % 2 == 0)

    # Alignment patterns (skip corners overlapping finder patterns)
    for ar in align:
        for ac in align:
            if is_func[ar][ac]:
                continue
            for dr in range(-2, 3):
                for dc in range(-2, 3):
                    set_func(ar + dr, ac + dc, max(abs(dr), abs(dc)) != 1)

    # Dark module & reserve format info strips
    set_func(n - 8, 8, True)
    for i in range(9):
        if i != 6:
            is_func[8][i] = True
            is_func[i][8] = True
    for i in range(8):
        is_func[8][n - 1 - i] = True
        is_func[n - 1 - i][8] = True

    # Zigzag data bit placement
    bit_idx = 0
    upward = True
    col = n - 1
    while col >= 1:
        if col == 6:
            col -= 1
        for step in range(n):
            r = (n - 1 - step) if upward else step
            for dx in (0, 1):
                c = col - dx
                if not is_func[r][c]:
                    base[r][c] = bit_idx < len(bitstream) and bitstream[bit_idx] == 1
                    bit_idx += 1
        upward = not upward
        col -= 2

    # Choose optimal mask pattern (0-7) minimizing ISO penalty score
    best_mat = None
    best_score = None
    for mask_id in range(8):
        candidate = [row[:] for row in base]
        for r in range(n):
            for c in range(n):
                if not is_func[r][c] and _mask_bit(mask_id, r, c):
                    candidate[r][c] = not candidate[r][c]
        fmt = _format_bits_ec_h(mask_id)

        def fbit(i: int) -> bool:
            return ((fmt >> i) & 1) == 1

        # Top-left copy
        for i in range(6):
            candidate[8][i] = fbit(14 - i)
        candidate[8][7] = fbit(8)
        candidate[8][8] = fbit(7)
        candidate[7][8] = fbit(6)
        for i in range(6):
            candidate[5 - i][8] = fbit(5 - i)
        # Bottom-left & top-right copy
        for i in range(7):
            candidate[n - 1 - i][8] = fbit(14 - i)
        for i in range(8):
            candidate[8][n - 8 + i] = fbit(7 - i)

        score = _penalty_score(candidate)
        if best_score is None or score < best_score:
            best_score = score
            best_mat = candidate

    assert best_mat is not None
    return best_mat, ver


def normalize_target_url(base_url: str, route: str = "/#/water-guide") -> str:
    clean_base = base_url.strip().rstrip("/")
    clean_route = route if route.startswith("/") else "/" + route
    return f"{clean_base}{clean_route}"


def render_qr_png(matrix: list[list[bool]], out_path: Path, size_px: int = DEFAULT_SIZE) -> Path:
    n = len(matrix)
    total_modules = n + QUIET_ZONE_MODULES * 2
    # Render 1 px per module, then upscale with nearest-neighbor to exact crisp size_px
    grid_img = Image.new("RGB", (total_modules, total_modules), (255, 255, 255))
    pixels = grid_img.load()
    for r in range(n):
        for c in range(n):
            if matrix[r][c]:
                pixels[c + QUIET_ZONE_MODULES, r + QUIET_ZONE_MODULES] = (0, 0, 0)

    # Integer module scale centered cleanly on exact size_px white canvas for razor-sharp print edges
    mod_px = max(1, size_px // total_modules)
    qr_px = mod_px * total_modules
    sharp = grid_img.resize((qr_px, qr_px), Image.Resampling.NEAREST)
    canvas = Image.new("RGB", (size_px, size_px), (255, 255, 255))
    offset = (size_px - qr_px) // 2
    canvas.paste(sharp, (offset, offset))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, format="PNG", optimize=True)
    return out_path


def verify_png_decode(png_path: Path, expected_url: str) -> str:
    try:
        import cv2  # type: ignore[import-untyped]
    except ImportError:
        return "SKIPPED (cv2 not installed)"
    img = cv2.imread(str(png_path))
    if img is None:
        raise RuntimeError(f"Failed to read PNG: {png_path}")
    detector = cv2.QRCodeDetector()
    decoded, _points, _ = detector.detectAndDecode(img)
    if decoded != expected_url:
        raise AssertionError(
            f"QR decode mismatch for {png_path}: got {decoded!r}, expected {expected_url!r}"
        )
    return decoded


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate print-ready HydroGuard B16 QR PNG.")
    parser.add_argument("--url", default=DEFAULT_URL, help="Target URL encoded in the QR code.")
    parser.add_argument("--size", type=int, default=DEFAULT_SIZE, help="Output PNG width/height in pixels.")
    parser.add_argument(
        "--out",
        action="append",
        dest="outputs",
        help="Output PNG path (can be passed multiple times).",
    )
    args = parser.parse_args()

    url = args.url.strip()
    matrix, ver = encode_qr_matrix_h(url)
    repo_root = Path(__file__).resolve().parent.parent
    outputs = (
        [Path(p) for p in args.outputs]
        if args.outputs
        else [
            repo_root / "hydroguard_qr.png",
            repo_root.parent / "hydroguard_qr.png",
        ]
    )

    for target in outputs:
        saved = render_qr_png(matrix, target, size_px=args.size)
        decoded = verify_png_decode(saved, url)
        print(
            f"OK  {saved} | {args.size}x{args.size}px | V{ver}-H | "
            f"{saved.stat().st_size} bytes | decoded={decoded}"
        )


if __name__ == "__main__":
    main()
