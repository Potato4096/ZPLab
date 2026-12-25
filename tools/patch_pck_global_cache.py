#!/usr/bin/env python3
"""Inject the full project global class cache into an exported main PCK (v0.34.0, D-088).

Godot's exporter writes a filtered `global_script_class_cache.cfg` containing only classes whose
scripts live inside that PCK. Since pages (home/library/lab) and the 6 subject module PCKs are
mounted later at runtime via `ProjectSettings.load_resource_pack()`, `ScriptServer` would never
learn their `class_name` identifiers (HeroBanner, ChemIon, LabCanvas, ...), causing parse errors
like `Identifier "HeroBanner" not declared`.

This script rebuilds a PCK v4 archive replacing only that entry with the project's full
global class cache (excluding `res://addons/` editor-only plugin classes). Run after exporting
the main Web preset (before publishing `index.pck`).

Usage:
    python tools/patch_pck_global_cache.py build/web/index.pck
"""
import hashlib
import os
import struct
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE_REL = ".godot/global_script_class_cache.cfg"
TARGET_PATH = ".godot/global_script_class_cache.cfg"
ALIGN = 16


def load_full_cache_bytes() -> bytes:
    src = os.path.join(ROOT, ".godot", "global_script_class_cache.cfg")
    if not os.path.isfile(src):
        raise FileNotFoundError("Missing .godot/global_script_class_cache.cfg; run --import first")
    with open(src, "r", encoding="utf-8") as f:
        text = f.read().strip()
    if not text.startswith("list=[") or not text.endswith("]"):
        raise ValueError("Unexpected global_script_class_cache.cfg format")
    inner = text[len("list=["):-1]
    if not inner.startswith("{"):
        raise ValueError("Empty class cache list")
    # inner starts with "{" and ends with "}"; strip outer braces for splitting
    blocks = inner[1:-1].split("}, {")
    kept = [b for b in blocks if '"path": "res://addons/' not in b]
    out = "list=[{" + "}, {".join(kept) + "}]\n"
    data = out.encode("utf-8")
    print(f"Full global class cache: {len(blocks)} total classes -> {len(kept)} non-addon classes ({len(data)} bytes)")
    return data


def align16(n: int) -> int:
    return (n + ALIGN - 1) & ~(ALIGN - 1)


def patch_pck(pck_path: str, cache_bytes: bytes) -> None:
    with open(pck_path, "rb") as f:
        data = f.read()
    magic, ver = struct.unpack_from("<II", data, 0)
    if magic != 0x43504447 or ver != 4:
        raise ValueError(f"{pck_path}: expected Godot PCK v4, got magic={hex(magic)} ver={ver}")
    flags = struct.unpack_from("<I", data, 20)[0]
    file_base, dir_off = struct.unpack_from("<QQ", data, 24)
    pos = dir_off
    (fcount,) = struct.unpack_from("<I", data, pos)
    pos += 4
    records = []
    found = False
    for _ in range(fcount):
        (plen,) = struct.unpack_from("<I", data, pos)
        pos += 4
        p_raw = data[pos:pos + plen]
        pos += plen
        off, size = struct.unpack_from("<QQ", data, pos)
        pos += 16
        md5 = data[pos:pos + 16]
        pos += 16
        eflags = struct.unpack_from("<I", data, pos)[0]
        pos += 4
        name = p_raw.rstrip(b"\x00").decode("utf-8")
        if name == CACHE_REL or name == "res://" + CACHE_REL:
            found = True
        records.append([p_raw, plen, off, size, md5, eflags, name])
    if not found:
        raise ValueError(f"{pck_path}: {CACHE_REL} entry not found in PCK directory")

    # Pack physical file data in original physical order, 16-byte aligned, relative to file_base.
    new_payload = bytearray()
    for r in sorted(records, key=lambda x: x[2]):
        off, size = r[2], r[3]
        content = cache_bytes if (r[6] == CACHE_REL or r[6] == "res://" + CACHE_REL) else data[file_base + off:file_base + off + size]
        pad = align16(len(new_payload)) - len(new_payload)
        new_payload.extend(b"\x00" * pad)
        r[2] = len(new_payload)
        r[3] = len(content)
        r[4] = hashlib.md5(content).digest()
        new_payload.extend(content)

    pad = align16(len(new_payload)) - len(new_payload)
    new_payload.extend(b"\x00" * pad)
    new_dir_off = file_base + len(new_payload)

    header = bytearray(data[:file_base])
    struct.pack_into("<Q", header, 32, new_dir_off)
    # Header length == file_base (already aligned to 16 by Godot exporter); assert to avoid overlap.
    if len(header) > file_base:
        raise ValueError(f"{pck_path}: unexpected file_base={file_base} < header size {len(header)}")

    dir_buf = bytearray(struct.pack("<I", fcount))
    for p_raw, plen, off, size, md5, eflags, _name in records:
        dir_buf.extend(struct.pack("<I", plen))
        dir_buf.extend(p_raw)
        dir_buf.extend(struct.pack("<QQ", off, size))
        dir_buf.extend(md5)
        dir_buf.extend(struct.pack("<I", eflags))

    tmp_path = pck_path + ".tmp"
    with open(tmp_path, "wb") as f:
        f.write(header)
        f.write(new_payload)
        f.write(dir_buf)
    os.replace(tmp_path, pck_path)
    print(f"Patched {pck_path}: dir_off={new_dir_off}, size={os.path.getsize(pck_path)} bytes")


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python tools/patch_pck_global_cache.py <index.pck> [...]")
    cache_bytes = load_full_cache_bytes()
    for p in sys.argv[1:]:
        patch_pck(p, cache_bytes)


if __name__ == "__main__":
    main()
