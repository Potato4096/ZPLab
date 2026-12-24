#!/usr/bin/env python3
"""Subset NotoSansSC-VF.ttf to project glyphs + common Chinese (GB2312 Level 1) + symbols.

Keeps the `wght` variable axis and OFL copyright/name records.
Usage:
    python tools/subset_font.py --src /path/to/NotoSansSC-VF-original.ttf
"""
import argparse
import os

from fontTools import subset

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCAN_DIRS = ("app", "core", "lab", "modules", "ui", "tools")
SCAN_EXT = (".gd", ".tscn", ".tres", ".cfg", ".json")


def collect_text_chars() -> set[str]:
    chars: set[str] = set()
    for d in SCAN_DIRS:
        base = os.path.join(ROOT, d)
        for dp, _, files in os.walk(base):
            for fn in files:
                if fn.endswith(SCAN_EXT):
                    with open(os.path.join(dp, fn), "rb") as f:
                        chars.update(f.read().decode("utf-8", "ignore"))
    with open(os.path.join(ROOT, "project.godot"), "rb") as f:
        chars.update(f.read().decode("utf-8", "ignore"))
    return chars


def build_charset() -> str:
    chars = collect_text_chars()
    # ASCII printable + Latin-1 + Greek + punctuation + superscripts/subscripts + arrows + math + geometric shapes
    ranges = [
        (0x20, 0xFF),
        (0x370, 0x3FF),
        (0x2000, 0x206F),
        (0x2070, 0x209F),
        (0x20A0, 0x20CF),
        (0x2190, 0x21FF),
        (0x2200, 0x22FF),
        (0x25A0, 0x25FF),
    ]
    for a, b in ranges:
        for cp in range(a, b + 1):
            chars.add(chr(cp))
    # GB2312 Level-1 common Han characters (3755 most frequent characters, sorted by pinyin)
    for hi in range(0xB0, 0xD8):
        for lo in range(0xA1, 0xFF):
            try:
                chars.add(bytes([hi, lo]).decode("gb2312"))
            except UnicodeDecodeError:
                pass
    # Full CJK unified ideographs appearing in source files are already in `chars`.
    return "".join(sorted(c for c in chars if ord(c) >= 0x20 and c not in "\x7f"))


def main() -> None:
    parser = argparse.ArgumentParser(description="Subset Noto Sans SC variable font for ZPLab Web.")
    parser.add_argument("--src", required=True, help="Path to original full NotoSansSC-VF.ttf")
    parser.add_argument("--out", default=os.path.join(ROOT, "assets/fonts/NotoSansSC-VF.ttf"))
    args = parser.parse_args()

    text = build_charset()
    opts = subset.Options()
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.notdef_outline = True
    opts.recalc_bounds = True
    opts.drop_tables += ["DSIG"]

    font = subset.load_font(args.src, opts)
    sub = subset.Subsetter(options=opts)
    sub.populate(text=text)
    sub.subset(font)
    subset.save_font(font, args.out, opts)

    src_mb = os.path.getsize(args.src) / 1048576.0
    out_mb = os.path.getsize(args.out) / 1048576.0
    print(f"Subset glyphs requested: {len(text)} unique chars")
    print(f"Font size: {src_mb:.2f} MB -> {out_mb:.2f} MB")


if __name__ == "__main__":
    main()
