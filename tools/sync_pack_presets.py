#!/usr/bin/env python3
"""Sync export_presets.cfg page + module pack lists and slim main Web exclude_filter (v0.34.0, D-088).

Main Web PCK (`index.pck`) = minimal boot shell + framework + fonts + shared icons/apparatus art.
Independent on-demand PCKs:
  - 3 page packs: home.pck, library.pck, lab.pck
  - 6 subject module packs: physics / circuits / chemistry / optics / thermal / acoustics .pck

Run after adding/removing scripts; CI also runs it before exporting.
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

PAGE_PACKS = (
    ("home", "PagePackHome", (
        "res://ui/pages/home_page.gd",
        "res://ui/components/hero_banner.gd",
        "res://assets/brand/hero.svg",
    )),
    ("library", "PagePackLibrary", (
        "res://ui/pages/library_page.gd",
        "res://ui/components/textbook_row.gd",
    )),
    ("lab", "PagePackLab", (
        "res://core/report_writer.gd",
        "res://ui/components/apparatus_card.gd",
        "res://ui/components/line_chart.gd",
        "res://ui/components/reagent_card.gd",
        "res://ui/pages/lab_page.gd",
    )),
)

MAIN_EXCLUDE = [
    *(f"modules/{m}/*" for m, _ in MODULES),
    "addons/*", "tools/*", "build/*", "web/*", "custom_template/*",
    "lab/*",
    "core/report_writer.gd",
    "ui/pages/home_page.gd", "ui/pages/library_page.gd", "ui/pages/lab_page.gd",
    "ui/components/hero_banner.gd", "ui/components/textbook_row.gd", "ui/components/line_chart.gd",
    "ui/components/apparatus_card.gd", "ui/components/reagent_card.gd",
    "assets/brand/hero.svg",
]


def set_opt(block: str, key: str, value: str) -> str:
    pattern = rf'(?m)^{re.escape(key)}=.*$'
    if re.search(pattern, block):
        return re.sub(pattern, f"{key}={value}", block)
    return block.rstrip("\n") + f"\n{key}={value}\n"


def main() -> None:
    with open(PRESET, "rb") as f:
        text = f.read().decode("utf-8").replace("\r\n", "\n")

    pack_ids = {pid: ("module", pn) for pid, pn in MODULES}
    pack_ids.update({pid: ("page", pn) for pid, pn, _ in PAGE_PACKS})
    pack_names = {pn for _, pn in MODULES} | {pn for _, pn, _ in PAGE_PACKS}
    page_file_map = {pid: list(files) for pid, _, files in PAGE_PACKS}

    out = [text.split("[preset.")[0]]
    for b in text.split("[preset.")[1:]:
        m_name = re.search(r'(?m)^name="([^"]+)"', b)
        name = m_name.group(1) if m_name else ""
        if name in pack_names:
            pack_id = next(pid for pid, (_, pn) in pack_ids.items() if pn == name)
            if pack_ids[pack_id][0] == "module":
                files = sorted(
                    f"res://modules/{pack_id}/{fn}"
                    for fn in os.listdir(os.path.join(ROOT, "modules", pack_id))
                    if fn.endswith(".gd")
                )
            else:
                files = set(page_file_map[pack_id])
                if pack_id == "lab":
                    lab_dir = os.path.join(ROOT, "lab")
                    files.update(f"res://lab/{fn}" for fn in os.listdir(lab_dir) if fn.endswith(".gd"))
                files = sorted(files)
            arr = ", ".join(f'"{x}"' for x in files)
            b = set_opt(b, "export_filter", '"resources"')
            b = set_opt(b, "export_files", f"PackedStringArray({arr})")
            b = set_opt(b, "exclude_filter", '"addons/*,tools/*,build/*"')
            b = set_opt(b, "export_path", f'"build/web/packs/{pack_id}.pck"')
            b = set_opt(b, "script_export_mode", "1")
            b = set_opt(b, "variant/thread_support", "false")
        elif name == "Web":
            b = set_opt(b, "export_filter", '"all_resources"')
            b = set_opt(b, "exclude_filter", f'"{",".join(MAIN_EXCLUDE)}"')
            b = set_opt(b, "export_path", '"build/web/index.html"')
            b = set_opt(b, "script_export_mode", "2")
            b = set_opt(b, "variant/thread_support", "false")
            b = set_opt(b, "progressive_web_app/enabled", "true")
            b = set_opt(b, "progressive_web_app/ensure_cross_origin_isolation_headers", "false")
        out.append(b)
    new_text = "[preset.".join(out)
    # html/custom_html_shell 位于 [preset.0.options] 段内（不在 [preset.0] 头段）
    new_text = re.sub(
        r'(\[preset\.0\.options\][\s\S]*?)^html/custom_html_shell=.*$',
        r'\1html/custom_html_shell="res://web/custom_shell.html"',
        new_text, count=1, flags=re.M,
    )
    with open(PRESET, "wb") as f:
        f.write(new_text.encode("utf-8"))
    print("Synced page + module pack presets and slim main Web preset in export_presets.cfg")


if __name__ == "__main__":
    main()
