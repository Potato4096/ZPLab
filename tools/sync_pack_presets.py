#!/usr/bin/env python3
"""Sync export_presets.cfg module-pack export_files lists and main Web exclude_filter.

Run locally after adding/removing module scripts; CI also runs it before exporting.
"""
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PRESET = os.path.join(ROOT, "export_presets.cfg")

MODULES = (
    ("physics", "ModulePackPhysics"),
    ("circuits", "ModulePackCircuits"),
    ("chemistry", "ModulePackChemistry"),
    ("optics", "ModulePackOptics"),
    ("thermal", "ModulePackThermal"),
    ("acoustics", "ModulePackAcoustics"),
)


def main() -> None:
    with open(PRESET, "rb") as f:
        text = f.read().decode("utf-8").replace("\r\n", "\n")

    exclude = ",".join(f"modules/{m}/*" for m, _ in MODULES) + ",tools/*"

    def set_opt(block: str, key: str, value: str) -> str:
        pattern = rf'(?m)^{re.escape(key)}=.*$'
        if re.search(pattern, block):
            return re.sub(pattern, f"{key}={value}", block)
        # insert before first section end (at end of options block)
        if block.endswith("\n"):
            return block + f"{key}={value}\n"
        return block + f"\n{key}={value}\n"

    blocks = text.split("[preset.")
    out = [blocks[0]]
    for b in blocks[1:]:
        m_name = re.search(r'(?m)^name="([^"]+)"', b)
        matched = next((m for m in MODULES if m_name and m_name.group(1) == m[1]), None)
        if matched:
            mod = matched[0]
            files = sorted(
                f"res://modules/{mod}/{fn}"
                for fn in os.listdir(os.path.join(ROOT, "modules", mod))
                if fn.endswith(".gd")
            )
            arr = ", ".join(f'"{x}"' for x in files)
            b = set_opt(b, "export_filter", '"resources"')
            b = set_opt(b, "export_files", f"PackedStringArray({arr})")
            b = set_opt(b, "export_path", f'"build/web/packs/{mod}.pck"')
            b = set_opt(b, "script_export_mode", "1")
            b = set_opt(b, "variant/thread_support", "false")
        elif m_name and m_name.group(1) == "Web":
            b = set_opt(b, "export_filter", '"all_resources"')
            b = set_opt(b, "exclude_filter", f'"{exclude}"')
            b = set_opt(b, "export_path", '"build/web/index.html"')
            b = set_opt(b, "script_export_mode", "2")
            b = set_opt(b, "variant/thread_support", "false")
            b = set_opt(b, "progressive_web_app/enabled", "true")
            b = set_opt(b, "progressive_web_app/ensure_cross_origin_isolation_headers", "false")
        out.append(b)
    new_text = "[preset.".join(out)
    with open(PRESET, "wb") as f:
        f.write(new_text.encode("utf-8"))
    print("Synced module pack preset file lists in export_presets.cfg")


if __name__ == "__main__":
    main()
