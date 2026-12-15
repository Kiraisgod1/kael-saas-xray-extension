import json
import os
import struct
import zipfile
import zlib

ROOT = os.path.dirname(os.path.abspath(__file__))
EXT_DIR = os.path.join(ROOT, "extension")
ICONS_DIR = os.path.join(EXT_DIR, "icons")
DIST_DIR = os.path.join(ROOT, "dist")


def _make_png(size: int, bg_rgb=(122, 90, 30), inner_rgb=(246, 241, 231)) -> bytes:
    rows = []
    pad = max(2, size // 5)
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            in_box = pad <= x < (size - pad) and pad <= y < (size - pad)
            is_x = in_box and (abs(x - y) <= max(1, size // 14) or abs((size - 1 - x) - y) <= max(1, size // 14))
            r, g, b = inner_rgb if is_x else bg_rgb
            row.extend([r, g, b, 255])
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def build() -> None:
    os.makedirs(ICONS_DIR, exist_ok=True)
    os.makedirs(DIST_DIR, exist_ok=True)
    for sz in (16, 48, 128):
        with open(os.path.join(ICONS_DIR, f"icon{sz}.png"), "wb") as f:
            f.write(_make_png(sz))

    edge_zip = os.path.join(DIST_DIR, "kael-saas-xray-edge.zip")
    with zipfile.ZipFile(edge_zip, "w", zipfile.ZIP_DEFLATED) as zf:
        for dp, _, fn in os.walk(EXT_DIR):
            for name in fn:
                fp = os.path.join(dp, name)
                zf.write(fp, os.path.relpath(fp, EXT_DIR))

    # Firefox MV3 zip with browser_specific_settings.gecko
    manifest_base = json.load(open(os.path.join(EXT_DIR, "manifest.json"), encoding="utf-8"))
    manifest_ff = dict(manifest_base)
    manifest_ff["browser_specific_settings"] = {
        "gecko": {
            "id": "kael-saas-xray@tecnoemprende.dev",
            "strict_min_version": "140.0",
            "data_collection_permissions": {"required": ["none"]},
        }
    }
    ff_zip = os.path.join(DIST_DIR, "kael-saas-xray-firefox.zip")
    with zipfile.ZipFile(ff_zip, "w", zipfile.ZIP_DEFLATED) as zf:
        for dp, _, fn in os.walk(EXT_DIR):
            for name in fn:
                fp = os.path.join(dp, name)
                rel = os.path.relpath(fp, EXT_DIR)
                if rel == "manifest.json":
                    zf.writestr("manifest.json", json.dumps(manifest_ff, indent=2))
                else:
                    zf.write(fp, rel)

    for zp in (edge_zip, ff_zip):
        with zipfile.ZipFile(zp, "r") as zf:
            assert zf.testzip() is None, f"Corrupt zip: {zp}"
        print(f"ZIP_OK: {zp} ({os.path.getsize(zp)} bytes)")


if __name__ == "__main__":
    build()
