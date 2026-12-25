#!/usr/bin/env python3
"""Subset ZPLab fonts to WOFF1 for small Web main PCK (D-088).

Outputs:
  assets/fonts/NotoSansSC-VF.woff  (keeps variable `wght` axis, SIL OFL 1.1)
  assets/fonts/DejaVuSans.woff     (symbol fallback, Bitstream Vera / DejaVu license)

Godot 4.8 supports TTF / OTF / WOFF1 (not WOFF2). WOFF1 + dropping CJK vertical
OpenType features cuts Noto subset ~17% vs TTF and DejaVu ~81%.

Usage:
    python tools/subset_font.py --src /path/to/NotoSansSC-VF-original.ttf
    # Re-subset from existing WOFF files when only adding new project strings:
    python tools/subset_font.py
"""
import argparse
import os

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCAN_DIRS = ("app", "core", "lab", "modules", "ui", "tools")
SCAN_EXT = (".gd", ".tscn", ".tres", ".cfg", ".json")

LAYOUT_FEATURES = ["ccmp", "kern", "locl", "liga", "clig", "mark", "mkmk"]
SYMBOL_RANGES = [
    (0x20, 0xFF),
    (0x370, 0x3FF),
    (0x2000, 0x206F),
    (0x2070, 0x209F),
    (0x20A0, 0x20CF),
    (0x2190, 0x21FF),
    (0x2200, 0x22FF),
    (0x25A0, 0x25FF),
]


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
    for a, b in SYMBOL_RANGES:
        for cp in range(a, b + 1):
            chars.add(chr(cp))
    # GB2312 Level-1 common Han characters (3755 most frequent characters)
    for hi in range(0xB0, 0xD8):
        for lo in range(0xA1, 0xFF):
            try:
                chars.add(bytes([hi, lo]).decode("gb2312"))
            except UnicodeDecodeError:
                pass
    return "".join(sorted(c for c in chars if ord(c) >= 0x20 and c not in "\x7f"))


def build_dejavu_charset(cmap: dict) -> str:
    chars = set(chr(cp) for a, b in SYMBOL_RANGES for cp in range(a, b + 1))
    chars |= collect_text_chars()
    return "".join(sorted(c for c in chars if ord(c) in cmap))


def _subset_font(src: str, text: str, out: str) -> None:
    opts = subset.Options()
    opts.layout_features = LAYOUT_FEATURES
    opts.name_IDs = ["*"]
    opts.name_languages = ["*"]
    opts.notdef_outline = True
    opts.recalc_bounds = True
    opts.drop_tables += ["DSIG"]

    font = subset.load_font(src, opts)
    sub = subset.Subsetter(options=opts)
    sub.populate(text=text)
    sub.subset(font)
    font.flavor = "woff"
    font.save(out)


def main() -> None:
    parser = argparse.ArgumentParser(description="Subset Noto Sans SC and DejaVu Sans to WOFF1 for ZPLab Web.")
    parser.add_argument("--src", help="Path to original NotoSansSC-VF.ttf (defaults to existing WOFF if omitted)")
    parser.add_argument("--dejavu-src", help="Path to DejaVuSans.ttf (defaults to project font)")
    args = parser.parse_args()

    fonts_dir = os.path.join(ROOT, "assets", "fonts")
    noto_out = os.path.join(fonts_dir, "NotoSansSC-VF.woff")
    dejavu_out = os.path.join(fonts_dir, "DejaVuSans.woff")

    noto_src = args.src or noto_out
    noto_chars = build_charset()
    _subset_font(noto_src, noto_chars, noto_out)

    dejavu_src = args.dejavu_src or (
        os.path.join(fonts_dir, "DejaVuSans.ttf") if os.path.exists(os.path.join(fonts_dir, "DejaVuSans.ttf")) else dejavu_out
    )
    dchars = build_dejavu_charset(TTFont(dejavu_src).getBestCmap())
    _subset_font(dejavu_src, dchars, dejavu_out)

    for p, label, n_chars in ((noto_out, "NotoSansSC-VF.woff", len(noto_chars)), (dejavu_out, "DejaVuSans.woff", len(dchars))):
        print(f"{label}: {os.path.getsize(p) / 1024.0:.1f} KB ({n_chars} chars requested)")


if __name__ == "__main__":
    main()
