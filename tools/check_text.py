#!/usr/bin/env python3
"""扫描源码与文档中的异常字符（其它语种字母、控制字符），用于自检。"""
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXTS = {".gd", ".md", ".py", ".tscn", ".godot", ".cfg", ".json", ".txt"}
SKIP = {".godot", ".git", ".workbuddy", "addons"}
LETTER_OK = ("LATIN", "CJK", "IDEOGRAPHIC", "GREEK", "MODIFIER", "SUPERSCRIPT", "VULGAR")


def check(path: Path):
    bad = {}
    for no, line in enumerate(path.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
        for ch in line:
            if ch == chr(9):
                continue
            cat = unicodedata.category(ch)
            if cat.startswith("C"):
                bad.setdefault(ch, []).append(no)
            elif cat.startswith("L"):
                name = unicodedata.name(ch, "?")
                if not name.startswith(LETTER_OK):
                    bad.setdefault(ch, []).append(no)
    return bad


def main():
    hits = 0
    for f in sorted(ROOT.rglob("*")):
        if not f.is_file() or f.suffix not in EXTS:
            continue
        if any(part in SKIP for part in f.relative_to(ROOT).parts):
            continue
        bad = check(f)
        if bad:
            hits += 1
            for ch, lines in bad.items():
                print(f"{f.relative_to(ROOT)}:{lines[0]} U+{ord(ch):04X} {unicodedata.name(ch, '?')} x{len(lines)}")
    print("check_text:", "OK" if hits == 0 else f"{hits} file(s) with suspicious chars")
    return 0 if hits == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
