#!/usr/bin/env python3
"""生成 ZPLab 自绘视觉资源（UI 线性图标、品牌 Logo、Hero 插画、器材插画）。

所有 SVG 均以 2x 光栅尺寸导出（width/height = 2 × viewBox），保证放大清晰。
运行： python tools/gen_svg_assets.py
"""
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def write(rel: str, content: str) -> None:
    path = ROOT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes((content.strip() + "\n").encode("utf-8"))


# --------------------------------------------------------------------------
# 1. UI 线性图标（24 网格 / 白描边 / 48px 输出，运行时 modulate 着色）
# --------------------------------------------------------------------------
GEAR = (
    '<path d="M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z"/>'
    '<path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06'
    'a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09'
    'a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83'
    'l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09'
    'a1.65 1.65 0 0 0 1.51-1.08 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83'
    'l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09'
    'a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83'
    'l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4'
    'h-.09a1.65 1.65 0 0 0-1.51 1z"/>'
)

ICONS = {
    "home": '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    "library": (
        '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/>'
        '<rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/>'
        '<rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/>'
        '<rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>'
    ),
    "atom": (
        '<circle cx="12" cy="12" r="1.6" fill="#FFFFFF" stroke="none"/>'
        '<ellipse cx="12" cy="12" rx="10" ry="4.2"/>'
        '<ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(60 12 12)"/>'
        '<ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(-60 12 12)"/>'
    ),
    "circuit": (
        '<rect x="3" y="5" width="18" height="14" rx="3.2"/>'
        '<path d="M7 12h1.6M8.8 9.4v5.2M10.6 12h1.2"/>'
        '<circle cx="15.6" cy="12" r="2.2"/>'
        '<path d="M15.6 8.4v1.2M15.6 14.4v1.2"/>'
    ),
    "flask": (
        '<path d="M9 3h6M10 3v5.6L4.7 18.2A2 2 0 0 0 6.5 21h11a2 2 0 0 0 1.8-2.8L14 8.6V3"/>'
        '<path d="M7.3 15h9.4"/>'
    ),
    "sparkles": (
        '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>'
        '<path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>'
    ),
    "compass": (
        '<circle cx="12" cy="12" r="9"/>'
        '<path d="M15.5 8.5l-2 5-5 2 2-5z"/>'
    ),
    "arrow_left": '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    "chevron_right": '<path d="M9 5l7 7-7 7"/>',
    "chevron_down": '<path d="M5 9l7 7 7-7"/>',
    "undo": '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    "redo": '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
    "save": (
        '<path d="M5 3h11l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/>'
        '<path d="M8 3v5h7V3"/><path d="M7 21v-7h10v7"/>'
    ),
    "folder": (
        '<path d="M3 7a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4'
        'a1 1 0 0 1-1-1z"/>'
    ),
    "play": '<path d="M7 4.5v15l12-7.5z" fill="#FFFFFF" stroke="none"/>',
    "pause": (
        '<rect x="6.5" y="5" width="4" height="14" rx="1" fill="#FFFFFF" stroke="none"/>'
        '<rect x="13.5" y="5" width="4" height="14" rx="1" fill="#FFFFFF" stroke="none"/>'
    ),
    "reset": (
        '<path d="M3 10V4"/><path d="M3 10h6"/>'
        '<path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/>'
    ),
    "fullscreen": (
        '<path d="M4 9V5a1 1 0 0 1 1-1h4M20 9V5a1 1 0 0 0-1-1h-4'
        'M4 15v4a1 1 0 0 0 1 1h4M20 15v4a1 1 0 0 1-1 1h-4"/>'
    ),
    "settings": GEAR,
    "search": '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    "close": '<path d="M6 6l12 12M18 6L6 18"/>',
    "trash": '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
    "info": (
        '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/>'
        '<circle cx="12" cy="7.5" r="1" fill="#FFFFFF" stroke="none"/>'
    ),
    "check": '<path d="M5 12.5l4.5 4.5L19 7"/>',
    "plus": '<path d="M12 5v14M5 12h14"/>',
    "minus": '<path d="M5 12h14"/>',
    "zoom_in": '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M8 11h6M11 8v6"/>',
    "zoom_out": '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M8 11h6"/>',
    "fit": (
        '<path d="M4 9V5a1 1 0 0 1 1-1h4M20 9V5a1 1 0 0 0-1-1h-4'
        'M4 15v4a1 1 0 0 0 1 1h4M20 15v4a1 1 0 0 1-1 1h-4"/>'
        '<rect x="9" y="9" width="6" height="6" rx="1"/>'
    ),
    "grid": (
        '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/>'
        '<path d="M3.5 9.5h17M3.5 15h17M9.5 3.5v17M15 3.5v17"/>'
    ),
    "sliders": (
        '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/>'
        '<circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'
    ),
    "steps": (
        '<path d="M8 6h12M8 12h12M8 18h12"/>'
        '<circle cx="4" cy="6" r="1" fill="#FFFFFF" stroke="none"/>'
        '<circle cx="4" cy="12" r="1" fill="#FFFFFF" stroke="none"/>'
        '<circle cx="4" cy="18" r="1" fill="#FFFFFF" stroke="none"/>'
    ),
    "records": (
        '<path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1z"/>'
        '<path d="M8 6H6a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-2"/>'
        '<path d="M9 11h6M9 15h4"/>'
    ),
    "move": (
        '<path d="M12 3v18M3 12h18"/>'
        '<path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>'
    ),
    "cursor": '<path d="M4 4l7.07 17 2.51-7.39L21 11.07z"/>',
    "copy": (
        '<rect x="8" y="8" width="12" height="12" rx="2"/>'
        '<path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'
    ),
    "book": (
        '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/>'
        '<path d="M6 20h13"/>'
    ),
    "clock": '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    "star": '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
    "lightbulb": (
        '<path d="M9 18h6M10 21h4"/>'
        '<path d="M12 3a6 6 0 0 0-4 10.5c.7.6 1 1.4 1 2.5h6c0-1.1.3-1.9 1-2.5A6 6 0 0 0 12 3z"/>'
    ),
    "layers": '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    "download": '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',
    "image": (
        '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/>'
        '<circle cx="9" cy="10" r="1.6"/>'
        '<path d="M4 17l5-5 4 4 3-3 4.5 4.5"/>'
    ),
    "wire": (
        '<circle cx="5" cy="17" r="2.2"/><circle cx="19" cy="7" r="2.2"/>'
        '<path d="M6.6 15.4c3.2-1.2 3.4-6.8 6.4-6.8 2.6 0 2.6 4.4 4.6 4.4"/>'
    ),
    "optics": (
        '<ellipse cx="12" cy="12" rx="3.1" ry="8.6"/>'
        '<path d="M2 7.5h6.9M15.1 7.5L20 12M2 16.5h6.9M15.1 16.5L20 12"/>'
    ),
    "wave": '<path d="M2 12h2.2l2.3-7 3 14 3-11 2.2 7 1.4-3H22"/>',
    "heat": (
        '<path d="M12 3c.8 3 3.4 4.4 4.7 6.8.9-1 .9-2.2.7-3.2 1.9 1.9 2.9 4.1 2.9 6.4'
        'A8.3 8.3 0 0 1 12 21.3a8.3 8.3 0 0 1-8.3-8.3c0-3.3 2-5.9 4.6-8-.1 1.9.5 3.2 1.5 4.1'
        'C10.2 6.9 11 4.9 12 3z"/>'
    ),
}

ICON_TPL = (
    '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" '
    'fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" '
    'stroke-linejoin="round">{}</svg>'
)


def gen_icons() -> None:
    for name, inner in ICONS.items():
        write(f"assets/icons/{name}.svg", ICON_TPL.format(inner))
    # 滑块手柄（18 逻辑像素 / 36 输出）
    write(
        "assets/icons/slider_grabber.svg",
        '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 18 18">'
        '<circle cx="9" cy="9" r="7.5" fill="#FFFFFF" stroke="#F59E0B" stroke-width="2.5"/></svg>',
    )
    write(
        "assets/icons/slider_grabber_hl.svg",
        '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 18 18">'
        '<circle cx="9" cy="9" r="7.5" fill="#FFFFFF" stroke="#D97706" stroke-width="2.5"/></svg>',
    )


# --------------------------------------------------------------------------
# 2. 品牌 Logo 与 Hero 插画
# --------------------------------------------------------------------------
def gen_brand() -> None:
    write(
        "assets/brand/logo.svg",
        """
<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#243C61"/><stop offset="1" stop-color="#0F1B2D"/>
    </linearGradient>
    <linearGradient id="liq" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FDE047"/><stop offset="1" stop-color="#F59E0B"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#FBBF24" stop-opacity="0.45"/>
      <stop offset="1" stop-color="#FBBF24" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#bg)"/>
  <circle cx="32" cy="38" r="24" fill="url(#glow)"/>
  <path d="M25 13h14v4h-3v10l10.6 17.6A4.8 4.8 0 0 1 42.4 52H21.6a4.8 4.8 0 0 1-4.2-7.4L28 27V17h-3z"
        fill="#FFFFFF" fill-opacity="0.10" stroke="#F1F5F9" stroke-width="2.2"
        stroke-linejoin="round" stroke-linecap="round"/>
  <path d="M20.6 35h22.8l4.4 9.4a3.6 3.6 0 0 1-3.2 4.6H19.4a3.6 3.6 0 0 1-3.2-4.6z"
        fill="url(#liq)"/>
  <ellipse cx="32" cy="35" rx="11.4" ry="2" fill="#FEF08A"/>
  <circle cx="26" cy="41" r="2.1" fill="#FFFFFF" fill-opacity="0.65"/>
  <circle cx="37" cy="43" r="1.4" fill="#FFFFFF" fill-opacity="0.55"/>
  <circle cx="32" cy="39" r="1" fill="#FFFFFF" fill-opacity="0.7"/>
  <path d="M25.4 19.5v8" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="2" stroke-linecap="round"/>
</svg>
""",
    )
    write(
        "assets/brand/hero.svg",
        """
<svg xmlns="http://www.w3.org/2000/svg" width="1040" height="600" viewBox="0 0 520 300">
  <defs>
    <linearGradient id="liq" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FDE047"/><stop offset="1" stop-color="#F59E0B"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#FBBF24" stop-opacity="0.5"/>
      <stop offset="1" stop-color="#FBBF24" stop-opacity="0"/>
    </radialGradient>
    <pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.4" fill="#FFFFFF" fill-opacity="0.22"/>
    </pattern>
  </defs>
  <rect x="250" y="26" width="250" height="230" fill="url(#dots)" opacity="0.55"/>
  <circle cx="346" cy="146" r="112" fill="url(#glow)"/>
  <circle cx="346" cy="146" r="140" fill="none" stroke="#FFFFFF" stroke-opacity="0.14" stroke-width="1.6"/>
  <circle cx="346" cy="146" r="106" fill="none" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1.6" stroke-dasharray="3 9"/>
  <ellipse cx="346" cy="146" rx="150" ry="44" fill="none" stroke="#FFFFFF" stroke-opacity="0.16"
           stroke-width="1.6" transform="rotate(-18 346 146)"/>
  <circle cx="474" cy="96" r="7" fill="#FBBF24" fill-opacity="0.95"/>
  <circle cx="238" cy="196" r="4.5" fill="#93C5FD" fill-opacity="0.9"/>

  <!-- 主烧瓶 -->
  <path d="M330 74h32v4.5h-5.5v29l27 53.5a15.5 15.5 0 0 1-13.8 22.5h-47.4a15.5 15.5 0 0 1-13.8-22.5l27-53.5v-29H330z"
        fill="#FFFFFF" fill-opacity="0.10" stroke="#FFFFFF" stroke-opacity="0.85"
        stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
  <path d="M313 166h66l19.5 35.5a11 11 0 0 1-9.8 16H303.3a11 11 0 0 1-9.8-16z"
        fill="url(#liq)" fill-opacity="0.95"/>
  <ellipse cx="346" cy="166" rx="33" ry="6" fill="#FEF08A" fill-opacity="0.9"/>
  <circle cx="326" cy="188" r="7" fill="#FFFFFF" fill-opacity="0.55"/>
  <circle cx="356" cy="200" r="5" fill="#FFFFFF" fill-opacity="0.5"/>
  <circle cx="372" cy="184" r="3.5" fill="#FFFFFF" fill-opacity="0.6"/>
  <circle cx="342" cy="181" r="3" fill="#FFFFFF" fill-opacity="0.7"/>
  <path d="M338 88v31" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="2.6" stroke-linecap="round"/>

  <!-- 漂浮的试管 -->
  <g transform="rotate(24 132 112)">
    <rect x="112" y="62" width="38" height="108" rx="19" fill="#FFFFFF" fill-opacity="0.08"
          stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="2.6"/>
    <rect x="116" y="116" width="30" height="50" rx="15" fill="#34D399" fill-opacity="0.85"/>
    <rect x="104" y="56" width="54" height="12" rx="6" fill="#FFFFFF" fill-opacity="0.2"
          stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="2.4"/>
    <circle cx="128" cy="128" r="4" fill="#FFFFFF" fill-opacity="0.6"/>
    <circle cx="136" cy="144" r="2.6" fill="#FFFFFF" fill-opacity="0.55"/>
  </g>

  <!-- 原子轨道 -->
  <g transform="translate(462 214) scale(0.86)" fill="none" stroke="#93C5FD" stroke-opacity="0.85" stroke-width="2.4">
    <circle cx="0" cy="0" r="4" fill="#BFDBFE" stroke="none"/>
    <ellipse cx="0" cy="0" rx="42" ry="17" transform="rotate(30)"/>
    <ellipse cx="0" cy="0" rx="42" ry="17" transform="rotate(-30)"/>
    <ellipse cx="0" cy="0" rx="42" ry="17" transform="rotate(90)"/>
  </g>

  <!-- 烧杯小图 -->
  <g transform="translate(196 214)" opacity="0.9">
    <path d="M0 0h62v41a13 13 0 0 1-13 13H13A13 13 0 0 1 0 41z"
          fill="#FFFFFF" fill-opacity="0.08" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M3 26h56v15a10 10 0 0 1-10 10H13A10 10 0 0 1 3 41z" fill="#60A5FA" fill-opacity="0.75"/>
    <path d="M-4 1h70" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="3" stroke-linecap="round"/>
    <circle cx="20" cy="37" r="3.4" fill="#FFFFFF" fill-opacity="0.55"/>
    <circle cx="40" cy="43" r="2.6" fill="#FFFFFF" fill-opacity="0.5"/>
  </g>

  <!-- 星芒与气泡 -->
  <g fill="#FDE68A">
    <path d="M448 44l3.4 9.4 9.4 3.4-9.4 3.4L448 69.6l-3.4-9.4-9.4-3.4 9.4-3.4z"/>
    <path d="M96 62l2.4 6.6 6.6 2.4-6.6 2.4-2.4 6.6-2.4-6.6-6.6-2.4 6.6-2.4z" fill-opacity="0.85"/>
    <path d="M420 236l2 5.4 5.4 2-5.4 2-2 5.4-2-5.4-5.4-2 5.4-2z" fill-opacity="0.7"/>
  </g>
  <g fill="#FFFFFF" fill-opacity="0.4">
    <circle cx="414" cy="126" r="4"/><circle cx="270" cy="86" r="3"/>
    <circle cx="430" cy="170" r="2.6"/><circle cx="284" cy="248" r="3.4"/>
  </g>
</svg>
""",
    )


# --------------------------------------------------------------------------
# 3. 器材插画（160 逻辑网格 / 320px 输出，扁平写实风）
# --------------------------------------------------------------------------
def svg_art(body: str, defs: str = "") -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 160 160">\n'
        f"  <defs>{defs}</defs>\n{body}\n</svg>"
    )


SHADOW = '<ellipse cx="80" cy="140" rx="56" ry="6" fill="#0F1B2D" fill-opacity="0.10"/>'

APPARATUS = {}

APPARATUS["inclined_plane"] = svg_art(
    f"""
  {SHADOW}
  <path d="M18 132 L140 132 L140 52 Z" fill="url(#wood)" stroke="#9A6430" stroke-width="2.6" stroke-linejoin="round"/>
  <path d="M18 132 L140 52" stroke="#F6D5A6" stroke-width="2.2" stroke-opacity="0.8" stroke-linecap="round"/>
  <path d="M124 132 L124 66" stroke="#8A5A2B" stroke-width="2" stroke-opacity="0.35"/>
  <path d="M40 132 A24 24 0 0 0 32.5 113.5" fill="none" stroke="#2563EB" stroke-width="3" stroke-linecap="round"/>
  <circle cx="28" cy="127" r="2.6" fill="#2563EB"/>
  <rect x="130" y="124" width="22" height="12" rx="3" fill="#64748B"/>
  <path d="M9 136h142" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/>
""",
    '<linearGradient id="wood" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#E2B277"/><stop offset="1" stop-color="#BC7C3F"/></linearGradient>',
)

APPARATUS["cart"] = svg_art(
    f"""
  {SHADOW}
  <rect x="34" y="50" width="92" height="13" rx="5" fill="url(#steel)" stroke="#64748B" stroke-width="2"/>
  <rect x="22" y="60" width="116" height="44" rx="11" fill="url(#blue)" stroke="#1D4ED8" stroke-width="2.4"/>
  <rect x="30" y="66" width="100" height="7" rx="3.5" fill="#FFFFFF" fill-opacity="0.22"/>
  <circle cx="47" cy="112" r="16" fill="#1E293B"/>
  <circle cx="47" cy="112" r="8" fill="#CBD5E1"/>
  <circle cx="47" cy="112" r="3.2" fill="#64748B"/>
  <circle cx="113" cy="112" r="16" fill="#1E293B"/>
  <circle cx="113" cy="112" r="8" fill="#CBD5E1"/>
  <circle cx="113" cy="112" r="3.2" fill="#64748B"/>
  <rect x="60" y="104" width="40" height="7" rx="3.5" fill="#475569"/>
  <rect x="48" y="74" width="64" height="18" rx="6" fill="#FFFFFF" fill-opacity="0.14"/>
  <path d="M54 83h24" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="3" stroke-linecap="round"/>
""",
    '<linearGradient id="blue" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#60A5FA"/><stop offset="1" stop-color="#2563EB"/></linearGradient>'
    '<linearGradient id="steel" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#F1F5F9"/><stop offset="1" stop-color="#CBD5E1"/></linearGradient>',
)

APPARATUS["spring_scale"] = svg_art(
    """
  <circle cx="80" cy="16" r="8" fill="none" stroke="#475569" stroke-width="4.5"/>
  <rect x="56" y="21" width="48" height="104" rx="13" fill="url(#body)" stroke="#64748B" stroke-width="2.6"/>
  <rect x="63" y="30" width="14" height="86" rx="4" fill="#FFFFFF"/>
  <path d="M64 36h8M64 44h12M64 52h8M64 60h12M64 68h8M64 76h12M64 84h8M64 92h12M64 100h8M64 108h12"
        stroke="#475569" stroke-width="2" stroke-linecap="round"/>
  <rect x="72" y="66" width="24" height="9" rx="4.5" fill="#F59E0B"/>
  <rect x="90" y="68.5" width="4" height="4" rx="2" fill="#FFFFFF"/>
  <path d="M80 125v8c0 9-14 9-14 0" fill="none" stroke="#475569" stroke-width="4.2" stroke-linecap="round"/>
  <rect x="66" y="24" width="28" height="7" rx="3.5" fill="#475569"/>
  <path d="M62 40v30" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="2" stroke-linecap="round"/>
""",
    '<linearGradient id="body" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#F8FAFC"/><stop offset="1" stop-color="#E2E8F0"/></linearGradient>',
)

def _battery_cell(x0: int) -> str:
    cx = x0 + 21
    return f"""
  <rect x="{x0}" y="44" width="42" height="90" rx="10" fill="url(#cell)" stroke="#B45309" stroke-width="2.4"/>
  <rect x="{x0}" y="58" width="42" height="11" fill="#FEF3C7"/>
  <rect x="{x0}" y="58" width="42" height="2" fill="#F59E0B" fill-opacity="0.5"/>
  <rect x="{x0 + 13}" y="33" width="16" height="14" rx="3.5" fill="#475569"/>
  <path d="M{cx - 6} 86h12M{cx} 80v12" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.9"/>
  <path d="M{x0 + 7} 46v74" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="2.4" stroke-linecap="round"/>
"""


APPARATUS["battery"] = svg_art(
    f"""
  {SHADOW}
{_battery_cell(26)}
{_battery_cell(86)}
  <path d="M60 96h26" stroke="#92400E" stroke-width="3" stroke-linecap="round" stroke-opacity="0.55"/>
""",
    '<linearGradient id="cell" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#FCD34D"/><stop offset="1" stop-color="#F59E0B"/></linearGradient>',
)

APPARATUS["bulb"] = svg_art(
    f"""
  {SHADOW}
  <circle cx="80" cy="64" r="44" fill="#FDE68A" fill-opacity="0.28"/>
  <circle cx="80" cy="64" r="35" fill="url(#glass)" stroke="#475569" stroke-width="2.8"/>
  <path d="M67 86 L67 88M93 86v2" stroke="#475569" stroke-width="2.8" stroke-linecap="round"/>
  <path d="M63 66 L71 84 L80 68 L89 84 L97 66" fill="none" stroke="#F59E0B" stroke-width="3.4"
        stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M60 60 A24 24 0 0 1 74 42" fill="none" stroke="#FFFFFF" stroke-opacity="0.8" stroke-width="3.4" stroke-linecap="round"/>
  <rect x="62" y="96" width="36" height="28" rx="5" fill="url(#metal)" stroke="#64748B" stroke-width="2.2"/>
  <path d="M64 104h32M64 112h32" stroke="#64748B" stroke-width="2" stroke-opacity="0.7"/>
  <rect x="68" y="122" width="24" height="10" rx="5" fill="#475569"/>
""",
    '<radialGradient id="glass" cx="0.4" cy="0.35" r="0.8">'
    '<stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#BAE6FD"/></radialGradient>'
    '<linearGradient id="metal" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#E2E8F0"/><stop offset="1" stop-color="#94A3B8"/></linearGradient>',
)

APPARATUS["switch"] = svg_art(
    f"""
  {SHADOW}
  <rect x="16" y="96" width="128" height="30" rx="9" fill="url(#base)" stroke="#64748B" stroke-width="2.4"/>
  <rect x="22" y="100" width="116" height="5" rx="2.5" fill="#FFFFFF" fill-opacity="0.55"/>
  <circle cx="42" cy="104" r="9" fill="#475569"/>
  <circle cx="42" cy="104" r="3.5" fill="#CBD5E1"/>
  <circle cx="118" cy="104" r="9" fill="#475569"/>
  <circle cx="118" cy="104" r="3.5" fill="#CBD5E1"/>
  <path d="M46 98 L110 48" stroke="#F59E0B" stroke-width="8" stroke-linecap="round"/>
  <circle cx="112" cy="46" r="8.5" fill="#1E293B" stroke="#F59E0B" stroke-width="3.4"/>
  <rect x="104" y="96" width="28" height="10" rx="4" fill="#94A3B8"/>
  <path d="M62 74 L92 62" stroke="#FFFFFF" stroke-opacity="0.4" stroke-width="2" stroke-linecap="round"/>
""",
    '<linearGradient id="base" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#F1F5F9"/><stop offset="1" stop-color="#CBD5E1"/></linearGradient>',
)

APPARATUS["beaker"] = svg_art(
    f"""
  {SHADOW}
  <path d="M40 34h80v86a16 16 0 0 1-16 16H56a16 16 0 0 1-16-16z" fill="#E0F2FE" fill-opacity="0.35"
        stroke="#475569" stroke-width="3" stroke-linejoin="round"/>
  <path d="M34 34h92" stroke="#475569" stroke-width="4.2" stroke-linecap="round"/>
  <path d="M34 34h92" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M50 46v70" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="4" stroke-linecap="round"/>
  <path d="M96 52h14M96 64h10M96 88h14M96 100h10" stroke="#475569" stroke-opacity="0.45"
        stroke-width="2" stroke-linecap="round"/>
""",
)

APPARATUS["test_tube"] = svg_art(
    f"""
  {SHADOW}
  <g transform="rotate(-16 80 90)">
    <path d="M64 30h32v82a16 16 0 0 1-32 0z" fill="#E0F2FE" fill-opacity="0.45"
          stroke="#475569" stroke-width="3" stroke-linejoin="round"/>
    <rect x="58" y="22" width="44" height="11" rx="5.5" fill="#CBD5E1" stroke="#475569" stroke-width="2.4"/>
    <path d="M69 40v26" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="3" stroke-linecap="round"/>
  </g>
""",
)

def svg_portrait(body: str, w: int = 64, h: int = 160, scale: int = 2, defs: str = "") -> str:
    """竖长器材插画（如滴定管）：窄高 viewBox，输出 width/height = scale × 逻辑尺寸。"""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w * scale}" height="{h * scale}" '
        f'viewBox="0 0 {w} {h}">\n  <defs>{defs}</defs>\n{body}\n</svg>'
    )


# --------------------------------------------------------------------------
# 化学扩展（v0.17.0）：滴定管（竖长）与 pH 计
# --------------------------------------------------------------------------
APPARATUS["burette"] = svg_portrait(
    """
  <ellipse cx="32" cy="155" rx="14" ry="2.6" fill="#0F1B2D" fill-opacity="0.10"/>
  <rect x="22" y="5" width="20" height="105" rx="4" fill="#E0F2FE" fill-opacity="0.5" stroke="#475569" stroke-width="2.4"/>
  <rect x="24" y="58" width="16" height="49" rx="2" fill="#93C5FD" fill-opacity="0.78"/>
  <path d="M24 58h16" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M26.6 12v38" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="2" stroke-linecap="round"/>
  <path d="M35 20h6M35 27h4M35 34h6M35 41h4M35 48h6M35 55h4M35 62h6M35 69h4M35 76h6M35 83h4M35 90h6M35 97h4"
        stroke="#475569" stroke-opacity="0.55" stroke-width="1.4" stroke-linecap="round"/>
  <rect x="12" y="108" width="40" height="11" rx="4.5" fill="#CBD5E1" stroke="#475569" stroke-width="2.2"/>
  <circle cx="32" cy="113.5" r="6.4" fill="#F1F5F9" stroke="#475569" stroke-width="1.8"/>
  <path d="M26 113.5h12" stroke="#475569" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M23.5 119h17l-2.2 12.5-3 21.5h-6.6l-3-21.5z" fill="#E0F2FE" fill-opacity="0.55" stroke="#475569" stroke-width="2.2" stroke-linejoin="round"/>
  <path d="M32 148.5c2.3 2.8 2.3 5 0 6.4-2.3-1.4-2.3-3.6 0-6.4z" fill="#93C5FD"/>
""",
)

APPARATUS["ph_meter"] = svg_art(
    f"""
  {SHADOW}
  <path d="M44 46c0-14 26-17 46-9" fill="none" stroke="#475569" stroke-width="3.2" stroke-linecap="round"/>
  <rect x="38" y="40" width="12" height="13" rx="3.4" fill="#94A3B8" stroke="#475569" stroke-width="2"/>
  <rect x="39" y="53" width="10" height="62" rx="5" fill="#E0F2FE" fill-opacity="0.55" stroke="#475569" stroke-width="2.2"/>
  <path d="M41.6 60v36" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="1.8" stroke-linecap="round"/>
  <circle cx="44" cy="121" r="7.6" fill="#93C5FD" fill-opacity="0.82" stroke="#475569" stroke-width="2.2"/>
  <circle cx="42" cy="118.6" r="2.1" fill="#FFFFFF" fill-opacity="0.55"/>
  <rect x="82" y="33" width="62" height="90" rx="13" fill="url(#phBody)" stroke="#475569" stroke-width="2.6"/>
  <rect x="90" y="42" width="46" height="31" rx="6" fill="#0F1B2D"/>
  <path d="M97 65v-12h5a3.6 3.6 0 0 1 0 7.2h-5M109 53v12M109 59h7M116 53v12"
        fill="none" stroke="#34D399" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M123 53v12" stroke="#34D399" stroke-opacity="0.35" stroke-width="2.4" stroke-linecap="round"/>
  <circle cx="98" cy="88" r="5" fill="#CBD5E1" stroke="#64748B" stroke-width="1.6"/>
  <circle cx="116" cy="88" r="5" fill="#CBD5E1" stroke="#64748B" stroke-width="1.6"/>
  <circle cx="134" cy="88" r="5" fill="#F59E0B" stroke="#B45309" stroke-width="1.6"/>
  <rect x="92" y="101" width="42" height="8" rx="4" fill="#E2E8F0" stroke="#CBD5E1" stroke-width="1.2"/>
  <path d="M98 105h12M114 105h8" stroke="#94A3B8" stroke-width="1.4" stroke-linecap="round"/>
  <circle cx="136" cy="39.5" r="2.4" fill="#F59E0B"/>
  <path d="M88 40v74" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="2.4" stroke-linecap="round"/>
""",
    '<linearGradient id="phBody" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#F8FAFC"/><stop offset="1" stop-color="#CBD5E1"/></linearGradient>',
)

APPARATUS["alcohol_lamp"] = svg_art(
    f"""
  {SHADOW}
  <rect x="76" y="28" width="8" height="14" rx="3" fill="#78350F"/>
  <rect x="63" y="36" width="34" height="15" rx="5" fill="#475569"/>
  <rect x="68" y="50" width="24" height="24" rx="4" fill="#CBD5E1" stroke="#475569" stroke-width="2.4"/>
  <path d="M50 74h60l8 42a10 10 0 0 1-10 12H52a10 10 0 0 1-10-12z" fill="url(#jar)" stroke="#475569" stroke-width="2.8" stroke-linejoin="round"/>
  <path d="M46 96h68l4 20a8 8 0 0 1-8 9H50a8 8 0 0 1-8-9z" fill="#93C5FD" fill-opacity="0.8"/>
  <path d="M58 84v34" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M52 80h56" stroke="#64748B" stroke-opacity="0.4" stroke-width="2" stroke-linecap="round"/>
""",
    '<linearGradient id="jar" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#E0F2FE"/><stop offset="1" stop-color="#93C5FD"/></linearGradient>',
)

APPARATUS["iron_stand"] = svg_art(
    f"""
  {SHADOW}
  <rect x="28" y="118" width="104" height="20" rx="7" fill="url(#iron)" stroke="#1E293B" stroke-width="2.4"/>
  <rect x="34" y="122" width="92" height="4" rx="2" fill="#FFFFFF" fill-opacity="0.22"/>
  <rect x="75" y="20" width="10" height="100" rx="5" fill="url(#rod)" stroke="#475569" stroke-width="2"/>
  <rect x="80" y="42" width="44" height="9" rx="4.5" fill="#94A3B8" stroke="#64748B" stroke-width="1.8"/>
  <circle cx="128" cy="46.5" r="13" fill="none" stroke="#475569" stroke-width="5.5"/>
  <circle cx="128" cy="46.5" r="13" fill="none" stroke="#CBD5E1" stroke-width="1.6"/>
  <rect x="80" y="88" width="30" height="8" rx="4" fill="#94A3B8" stroke="#64748B" stroke-width="1.8"/>
  <path d="M110 84a10 10 0 1 1 0 16" fill="none" stroke="#475569" stroke-width="4.6" stroke-linecap="round"/>
  <circle cx="84" cy="60" r="5.5" fill="#F59E0B" stroke="#B45309" stroke-width="2"/>
  <circle cx="84" cy="100" r="4.5" fill="#F59E0B" stroke="#B45309" stroke-width="2"/>
""",
    '<linearGradient id="iron" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#64748B"/><stop offset="1" stop-color="#1E293B"/></linearGradient>'
    '<linearGradient id="rod" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#E2E8F0"/><stop offset="0.5" stop-color="#CBD5E1"/>'
    '<stop offset="1" stop-color="#94A3B8"/></linearGradient>',
)

APPARATUS["thermometer"] = svg_art(
    f"""
  {SHADOW}
  <rect x="68" y="12" width="24" height="112" rx="12" fill="#F8FAFC" stroke="#475569" stroke-width="3"/>
  <rect x="73" y="58" width="14" height="66" rx="7" fill="#EF4444"/>
  <circle cx="80" cy="124" r="17" fill="#EF4444" stroke="#475569" stroke-width="3"/>
  <circle cx="75" cy="119" r="4" fill="#FFFFFF" fill-opacity="0.35"/>
  <path d="M94 26h12M94 40h8M94 54h12M94 68h8M94 82h12M94 96h8M94 110h12"
        stroke="#475569" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M73 20v26" stroke="#FFFFFF" stroke-opacity="0.8" stroke-width="3" stroke-linecap="round"/>
""",
)

APPARATUS["balance"] = svg_art(
    f"""
  {SHADOW}
  <rect x="34" y="114" width="92" height="18" rx="8" fill="url(#base)" stroke="#64748B" stroke-width="2.4"/>
  <rect x="52" y="44" width="56" height="72" rx="10" fill="#F1F5F9" stroke="#64748B" stroke-width="2.4"/>
  <rect x="60" y="52" width="40" height="26" rx="6" fill="#0F1B2D"/>
  <path d="M66 65h10l4-7 4 12 4-8 4 3h8" fill="none" stroke="#FBBF24" stroke-width="2.6"
        stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="72" cy="92" r="5" fill="#CBD5E1" stroke="#64748B" stroke-width="2"/>
  <circle cx="88" cy="92" r="5" fill="#CBD5E1" stroke="#64748B" stroke-width="2"/>
  <rect x="76" y="30" width="8" height="16" rx="3" fill="#94A3B8"/>
  <rect x="44" y="24" width="72" height="9" rx="4.5" fill="url(#beam)" stroke="#64748B" stroke-width="2"/>
  <path d="M46 32l-10 10h22zM114 32l10 10h-22z" fill="#94A3B8" stroke="#64748B" stroke-width="2" stroke-linejoin="round"/>
""",
    '<linearGradient id="base" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#E2E8F0"/><stop offset="1" stop-color="#94A3B8"/></linearGradient>'
    '<linearGradient id="beam" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#F1F5F9"/><stop offset="1" stop-color="#94A3B8"/></linearGradient>',
)


def _meter_art(badge: str, letter: str) -> str:
    return svg_art(
        f"""
  {SHADOW}
  <rect x="26" y="16" width="108" height="100" rx="16" fill="url(#meterBody)" stroke="#64748B" stroke-width="2.8"/>
  <rect x="34" y="24" width="92" height="62" rx="10" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="2"/>
  <path d="M46 72 A 36 36 0 0 1 114 72" fill="none" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/>
  <path d="M56 62l4 3M80 50v5M104 62l-4 3" stroke="#64748B" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M80 78 L98 48" stroke="#DC2626" stroke-width="3.4" stroke-linecap="round"/>
  <circle cx="80" cy="78" r="5" fill="#475569"/>
  <rect x="62" y="90" width="36" height="20" rx="6" fill="{badge}"/>
  <path d="{letter}" fill="none" stroke="#FFFFFF" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="56" cy="122" r="8" fill="#1E293B" stroke="#475569" stroke-width="2"/>
  <circle cx="56" cy="122" r="3" fill="#94A3B8"/>
  <circle cx="104" cy="122" r="8" fill="#DC2626" stroke="#991B1B" stroke-width="2"/>
  <circle cx="104" cy="122" r="3" fill="#FECACA"/>
  <path d="M36 28v20" stroke="#FFFFFF" stroke-opacity="0.8" stroke-width="2.6" stroke-linecap="round"/>
""",
        '<linearGradient id="meterBody" x1="0" y1="0" x2="0" y2="1">'
        '<stop offset="0" stop-color="#F1F5F9"/><stop offset="1" stop-color="#CBD5E1"/></linearGradient>',
    )


# 电流表：蓝色 A 徽标；电压表：紫色 V 徽标
APPARATUS["ammeter"] = _meter_art("#2563EB", "M73 103l7-10 7 10M75.5 99.5h9")
APPARATUS["voltmeter"] = _meter_art("#7C3AED", "M73 93l7 10 7-10")


# --------------------------------------------------------------------------
# 光学器材（v0.5.0）：光源 / 凸透镜 / 光屏 / 光具座
# 光源与凸透镜的光学中心 / 物体箭头底端对齐在器材中心（局部 y = 0），
# 以便 OpticsSolver 以器材中心为光轴原点叠加光线与像箭头。
# --------------------------------------------------------------------------
APPARATUS["light_source"] = svg_art(
    """
  <ellipse cx="80" cy="156" rx="42" ry="4.5" fill="#0F1B2D" fill-opacity="0.12"/>
  <rect x="75" y="98" width="10" height="46" rx="3" fill="url(#lsSteel)"/>
  <rect x="42" y="138" width="76" height="18" rx="9" fill="#1E293B" stroke="#0F172A" stroke-width="2.2"/>
  <rect x="48" y="141.5" width="64" height="3.6" rx="1.8" fill="#FFFFFF" fill-opacity="0.16"/>
  <rect x="42" y="14" width="76" height="86" rx="13" fill="#1E293B" stroke="#0F172A" stroke-width="2.6"/>
  <rect x="48" y="20" width="64" height="74" rx="8" fill="#0B1220"/>
  <circle cx="80" cy="58" r="31" fill="#F59E0B" fill-opacity="0.20"/>
  <circle cx="80" cy="58" r="20" fill="#FCD34D" fill-opacity="0.28"/>
  <path d="M80 26l13 19h-7.5v35h-11V45H67z" fill="url(#lsWarm)" stroke="#FDE68A" stroke-width="1.4" stroke-linejoin="round"/>
  <path d="M47 20v22" stroke="#FFFFFF" stroke-opacity="0.16" stroke-width="3" stroke-linecap="round"/>
  <circle cx="104" cy="28" r="2.4" fill="#34D399"/>
""",
    '<linearGradient id="lsSteel" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#94A3B8"/><stop offset="1" stop-color="#475569"/></linearGradient>'
    '<linearGradient id="lsWarm" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#FEF3C7"/><stop offset="1" stop-color="#F59E0B"/></linearGradient>',
)

APPARATUS["convex_lens"] = svg_art(
    """
  <ellipse cx="80" cy="152" rx="38" ry="4.5" fill="#0F1B2D" fill-opacity="0.12"/>
  <rect x="75" y="112" width="10" height="34" rx="3" fill="url(#lensSteel)"/>
  <rect x="44" y="142" width="72" height="13" rx="6.5" fill="#1E293B" stroke="#0F172A" stroke-width="2.2"/>
  <rect x="50" y="144.5" width="60" height="3" rx="1.5" fill="#FFFFFF" fill-opacity="0.16"/>
  <path d="M80 34 C 108 50, 108 110, 80 126 C 52 110, 52 50, 80 34 Z" fill="url(#lensGlass)" stroke="#2563EB" stroke-width="2.6" stroke-linejoin="round"/>
  <path d="M80 44 C 94 58, 94 102, 80 116 C 66 102, 66 58, 80 44 Z" fill="#FFFFFF" fill-opacity="0.30"/>
  <path d="M66 50 C 60 66, 60 94, 66 110" fill="none" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="2.8" stroke-linecap="round"/>
  <path d="M97 56 C 101 70, 100 90, 95 104" fill="none" stroke="#93C5FD" stroke-opacity="0.85" stroke-width="2.2" stroke-linecap="round"/>
  <ellipse cx="80" cy="80" rx="30" ry="48" fill="none" stroke="#475569" stroke-width="4.4" stroke-opacity="0.92"/>
  <path d="M56 118 C 62 128, 70 133, 80 136 C 90 133, 98 128, 104 118" fill="none" stroke="#475569" stroke-width="4.4" stroke-linecap="round"/>
  <circle cx="80" cy="80" r="2.4" fill="#1D4ED8"/>
""",
    '<linearGradient id="lensSteel" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#94A3B8"/><stop offset="1" stop-color="#475569"/></linearGradient>'
    '<linearGradient id="lensGlass" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#DBEAFE"/><stop offset="0.5" stop-color="#93C5FD"/><stop offset="1" stop-color="#BFDBFE"/></linearGradient>',
)

# 凹透镜（v0.14.0）：中间薄、边缘厚，光学中心位于 (80, 80)。
APPARATUS["concave_lens"] = svg_art(
    """
  <ellipse cx="80" cy="152" rx="38" ry="4.5" fill="#0F1B2D" fill-opacity="0.12"/>
  <rect x="75" y="112" width="10" height="34" rx="3" fill="url(#cavSteel)"/>
  <rect x="44" y="142" width="72" height="13" rx="6.5" fill="#1E293B" stroke="#0F172A" stroke-width="2.2"/>
  <rect x="50" y="144.5" width="60" height="3" rx="1.5" fill="#FFFFFF" fill-opacity="0.16"/>
  <path d="M62 34 L98 34 C83 54 83 106 98 126 L62 126 C77 106 77 54 62 34 Z" fill="url(#cavGlass)" stroke="#2563EB" stroke-width="2.6" stroke-linejoin="round"/>
  <path d="M69 48 C76 62 76 98 69 112" fill="none" stroke="#FFFFFF" stroke-opacity="0.82" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M92 50 C86 62 86 98 92 110" fill="none" stroke="#93C5FD" stroke-opacity="0.85" stroke-width="1.9" stroke-linecap="round"/>
  <circle cx="80" cy="80" r="2.4" fill="#1D4ED8"/>
  <path d="M40 132h80" stroke="#475569" stroke-width="3.2" stroke-linecap="round" stroke-opacity="0.55"/>
""",
    '<linearGradient id="cavSteel" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#94A3B8"/><stop offset="1" stop-color="#475569"/></linearGradient>'
    '<linearGradient id="cavGlass" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#E0F2FE"/><stop offset="0.5" stop-color="#BAE6FD"/><stop offset="1" stop-color="#7DD3FC"/></linearGradient>',
)

# 平面镜（v0.14.0）：竖直镜面位于 x = 80（节点局部 x = 0），镜面后方（右）成虚像。
APPARATUS["plane_mirror"] = svg_art(
    """
  <ellipse cx="80" cy="154" rx="40" ry="4.5" fill="#0F1B2D" fill-opacity="0.12"/>
  <rect x="76" y="124" width="8" height="22" rx="2.5" fill="url(#pmSteel)"/>
  <rect x="40" y="142" width="80" height="13" rx="6.5" fill="#1E293B" stroke="#0F172A" stroke-width="2.2"/>
  <rect x="46" y="144.5" width="68" height="3" rx="1.5" fill="#FFFFFF" fill-opacity="0.16"/>
  <rect x="66" y="12" width="28" height="122" rx="7" fill="#334155" stroke="#0F172A" stroke-width="2.4"/>
  <rect x="71" y="18" width="18" height="110" rx="3" fill="url(#pmGlass)" stroke="#94A3B8" stroke-width="1.2"/>
  <path d="M74 26h12L74 60Z" fill="#FFFFFF" fill-opacity="0.55"/>
  <path d="M74 72h12L74 106Z" fill="#FFFFFF" fill-opacity="0.28"/>
  <path d="M86 118H74l12-32Z" fill="#BFDBFE" fill-opacity="0.35"/>
  <rect x="71" y="18" width="18" height="110" rx="3" fill="none" stroke="#E2E8F0" stroke-opacity="0.55" stroke-width="1"/>
""",
    '<linearGradient id="pmSteel" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#94A3B8"/><stop offset="1" stop-color="#475569"/></linearGradient>'
    '<linearGradient id="pmGlass" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#F8FAFC"/><stop offset="0.5" stop-color="#CBD5E1"/><stop offset="1" stop-color="#94A3B8"/></linearGradient>',
)


APPARATUS["screen"] = svg_art(
    """
  <ellipse cx="80" cy="154" rx="46" ry="4.5" fill="#0F1B2D" fill-opacity="0.12"/>
  <rect x="74" y="134" width="12" height="12" rx="2" fill="url(#scrSteel)"/>
  <rect x="58" y="144" width="44" height="11" rx="5.5" fill="#1E293B" stroke="#0F172A" stroke-width="2"/>
  <rect x="8" y="8" width="144" height="128" rx="11" fill="#FFFFFF" stroke="#94A3B8" stroke-width="3.2"/>
  <rect x="15" y="15" width="130" height="114" rx="5" fill="url(#scrFace)" stroke="#E2E8F0" stroke-width="1.6"/>
  <path d="M15 52h130M15 92h130M58 15v114M102 15v114" stroke="#EEF2F7" stroke-width="1.2"/>
  <path d="M22 22h22" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-opacity="0.9"/>
""",
    '<linearGradient id="scrSteel" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#94A3B8"/><stop offset="1" stop-color="#475569"/></linearGradient>'
    '<linearGradient id="scrFace" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#F1F5F9"/></linearGradient>',
)


def svg_wide(body: str, w: int = 160, h: int = 32, scale: int = 4, defs: str = "") -> str:
    """宽幅器材插画（如光具座）：非正方形 viewBox，输出 width/height = scale × 逻辑尺寸。"""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{w * scale}" height="{h * scale}" '
        f'viewBox="0 0 {w} {h}">\n  <defs>{defs}</defs>\n{body}\n</svg>'
    )


def _bench_ticks() -> str:
    out = []
    for x in range(2, 159, 2):  # 1 cm = 2 art units
        cm = x // 2
        if cm % 5 == 0:
            out.append(f'<path d="M{x} 11.5v9" stroke="#F8FAFC" stroke-width="1" stroke-opacity="0.95"/>')
            out.append(f'<circle cx="{x}" cy="21.5" r="0.75" fill="#F59E0B"/>')
        else:
            out.append(f'<path d="M{x} 11.5v5" stroke="#CBD5E1" stroke-width="0.6" stroke-opacity="0.75"/>')
    return "".join(out)


APPARATUS["optical_bench"] = svg_wide(
    f"""
  <rect x="4" y="25" width="152" height="4.5" rx="2.2" fill="#0F1B2D" fill-opacity="0.12"/>
  <rect x="0.5" y="7" width="4" height="20" rx="2" fill="#334155"/>
  <rect x="155.5" y="7" width="4" height="20" rx="2" fill="#334155"/>
  <rect x="2" y="8" width="156" height="17" rx="4.5" fill="url(#rail)" stroke="#475569" stroke-width="1.3"/>
  <rect x="5" y="9.6" width="150" height="3" rx="1.5" fill="#FFFFFF" fill-opacity="0.28"/>
  <path d="M12 25v4M148 25v4" stroke="#475569" stroke-width="2.4" stroke-linecap="round"/>
  {_bench_ticks()}
""",
    defs='<linearGradient id="rail" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#64748B"/><stop offset="1" stop-color="#334155"/></linearGradient>',
)


# --------------------------------------------------------------------------
# 热学器材（v0.7.0）：电加热器（浸入式加热棒，功率可调）
# --------------------------------------------------------------------------
APPARATUS["heater"] = svg_art(
    f"""
  <ellipse cx="80" cy="140" rx="34" ry="5" fill="#0F1B2D" fill-opacity="0.10"/>
  <path d="M86 24c16-8 30 1 28 14" fill="none" stroke="#475569" stroke-width="5.2" stroke-linecap="round"/>
  <path d="M88 25c12-5 22 1 21 10" fill="none" stroke="#CBD5E1" stroke-width="1.8" stroke-linecap="round"/>
  <rect x="44" y="40" width="72" height="25" rx="10" fill="url(#htBody)" stroke="#334155" stroke-width="2.8"/>
  <rect x="52" y="45.5" width="38" height="4" rx="2" fill="#FFFFFF" fill-opacity="0.4"/>
  <circle cx="102" cy="52.5" r="4.8" fill="#F97316" stroke="#B45309" stroke-width="1.8"/>
  <circle cx="100.5" cy="51" r="1.5" fill="#FFFFFF" fill-opacity="0.7"/>
  <rect x="71" y="63" width="18" height="16" rx="4" fill="#94A3B8" stroke="#475569" stroke-width="2.2"/>
  <rect x="72" y="76" width="16" height="60" rx="8" fill="url(#htTube)" stroke="#334155" stroke-width="2.6"/>
  <path d="M77 88h6M77 98h6M77 108h6M77 118h6M77 128h6" stroke="#F97316" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M75.5 84v46" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="2" stroke-linecap="round"/>
""",
    '<linearGradient id="htBody" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#F1F5F9"/><stop offset="1" stop-color="#94A3B8"/></linearGradient>'
    '<linearGradient id="htTube" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#E2E8F0"/><stop offset="0.5" stop-color="#CBD5E1"/>'
    '<stop offset="1" stop-color="#64748B"/></linearGradient>',
)


# --------------------------------------------------------------------------
# 声学器材（v0.10.0）：音叉（柱形共鸣箱）、示波器（波形屏幕）、真空罩（内置闹钟）、抽气机
# --------------------------------------------------------------------------
APPARATUS["tuning_fork"] = svg_art(
    """
  <ellipse cx="80" cy="146" rx="40" ry="5" fill="#0F1B2D" fill-opacity="0.10"/>
  <path d="M63 38V92c0 12 7 20 17 20s17-8 17-20V38" fill="none" stroke="#64748B" stroke-width="19" stroke-linecap="round"/>
  <path d="M63 38V92c0 12 7 20 17 20s17-8 17-20V38" fill="none" stroke="#CBD5E1" stroke-width="14" stroke-linecap="round"/>
  <path d="M59 40V90" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M101 40V90" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="2.2" stroke-linecap="round"/>
  <rect x="72" y="110" width="16" height="22" rx="6" fill="#94A3B8" stroke="#475569" stroke-width="2.2"/>
  <rect x="60" y="130" width="40" height="12" rx="4" fill="url(#tfBase)" stroke="#7C4A1E" stroke-width="2"/>
  <path d="M64 133h32" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="2" stroke-linecap="round"/>
  <path d="M47 20c-5 7-5 13 0 20M113 20c5 7 5 13 0 20" fill="none" stroke="#0891B2" stroke-opacity="0.55" stroke-width="2.4" stroke-linecap="round"/>
""",
    '<linearGradient id="tfBase" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#D9A066"/><stop offset="1" stop-color="#A9713B"/></linearGradient>',
)

APPARATUS["oscilloscope"] = svg_art(
    """
  <ellipse cx="80" cy="146" rx="54" ry="6" fill="#0F1B2D" fill-opacity="0.10"/>
  <rect x="12" y="14" width="136" height="126" rx="16" fill="url(#oscBody)" stroke="#334155" stroke-width="2.8"/>
  <path d="M24 20h112" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="2.4" stroke-linecap="round"/>
  <rect x="24" y="26" width="112" height="66" rx="8" fill="#0B1B2B" stroke="#1E293B" stroke-width="2.6"/>
  <path d="M38 28v62M52 28v62M66 28v62M80 28v62M94 28v62M108 28v62M122 28v62"
        stroke="#1E3A5F" stroke-width="0.8" stroke-opacity="0.9"/>
  <path d="M26 37h108M26 48h108M26 59h108M26 70h108M26 81h108"
        stroke="#1E3A5F" stroke-width="0.8" stroke-opacity="0.9"/>
  <path d="M26 59h108" stroke="#3B82F6" stroke-opacity="0.45" stroke-width="1"/>
  <circle cx="42" cy="113" r="9.5" fill="url(#oscKnob)" stroke="#334155" stroke-width="2.2"/>
  <path d="M42 113l4-5" stroke="#F59E0B" stroke-width="2.4" stroke-linecap="round"/>
  <circle cx="72" cy="113" r="9.5" fill="url(#oscKnob)" stroke="#334155" stroke-width="2.2"/>
  <path d="M72 113l-4-5" stroke="#F59E0B" stroke-width="2.4" stroke-linecap="round"/>
  <circle cx="102" cy="108" r="4.2" fill="#22C55E" stroke="#15803D" stroke-width="1.6"/>
  <rect x="94" y="116" width="32" height="6" rx="3" fill="#64748B"/>
""",
    '<linearGradient id="oscBody" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#F1F5F9"/><stop offset="1" stop-color="#94A3B8"/></linearGradient>'
    '<linearGradient id="oscKnob" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#64748B"/><stop offset="1" stop-color="#1E293B"/></linearGradient>',
)

APPARATUS["bell_jar"] = svg_art(
    """
  <ellipse cx="80" cy="146" rx="58" ry="6" fill="#0F1B2D" fill-opacity="0.10"/>
  <circle cx="80" cy="20" r="7" fill="#CBD5E1" stroke="#475569" stroke-width="2.2"/>
  <path d="M80 27v10" stroke="#64748B" stroke-width="4" stroke-linecap="round"/>
  <path d="M42 76v-8" stroke="#475569" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M118 76v-8" stroke="#475569" stroke-width="3.4" stroke-linecap="round"/>
  <circle cx="65" cy="62" r="8" fill="#F59E0B" stroke="#B45309" stroke-width="2"/>
  <circle cx="95" cy="62" r="8" fill="#F59E0B" stroke="#B45309" stroke-width="2"/>
  <circle cx="80" cy="92" r="25" fill="#FDE68A" stroke="#B45309" stroke-width="2.6"/>
  <circle cx="80" cy="92" r="19" fill="#FFFBEB" stroke="#F59E0B" stroke-width="1.8"/>
  <path d="M80 92V79M80 92l9 5" stroke="#78350F" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="80" cy="92" r="2.4" fill="#78350F"/>
  <rect x="44" y="116" width="72" height="12" rx="4" fill="#94A3B8" stroke="#475569" stroke-width="2"/>
  <path d="M36 130C36 68 52 34 80 34s44 34 44 96z" fill="url(#jarGlass)" stroke="#64748B" stroke-width="2.8" stroke-linejoin="round"/>
  <path d="M48 118C46 78 56 48 72 40" fill="none" stroke="#FFFFFF" stroke-opacity="0.75" stroke-width="3.2" stroke-linecap="round"/>
  <rect x="26" y="128" width="108" height="15" rx="5" fill="url(#jarBase)" stroke="#334155" stroke-width="2.4"/>
  <path d="M34 132h92" stroke="#FFFFFF" stroke-opacity="0.3" stroke-width="2" stroke-linecap="round"/>
""",
    '<linearGradient id="jarGlass" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#E0F2FE" stop-opacity="0.55"/><stop offset="0.5" stop-color="#BAE6FD" stop-opacity="0.25"/>'
    '<stop offset="1" stop-color="#7DD3FC" stop-opacity="0.4"/></linearGradient>'
    '<linearGradient id="jarBase" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#64748B"/><stop offset="1" stop-color="#334155"/></linearGradient>',
)

APPARATUS["air_pump"] = svg_art(
    """
  <ellipse cx="80" cy="140" rx="50" ry="6" fill="#0F1B2D" fill-opacity="0.10"/>
  <path d="M30 76C16 62 16 44 28 32" fill="none" stroke="#334155" stroke-width="7" stroke-linecap="round"/>
  <path d="M30 76C16 62 16 44 28 32" fill="none" stroke="#64748B" stroke-width="3" stroke-linecap="round"/>
  <rect x="26" y="30" width="12" height="8" rx="3" fill="#475569"/>
  <path d="M54 68V50h44v18" fill="none" stroke="#475569" stroke-width="6" stroke-linecap="round"/>
  <rect x="22" y="64" width="116" height="56" rx="12" fill="url(#pumpBody)" stroke="#334155" stroke-width="2.6"/>
  <path d="M32 70h70" stroke="#FFFFFF" stroke-opacity="0.4" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M32 98h22M32 106h22M32 114h16" stroke="#334155" stroke-opacity="0.45" stroke-width="2.4" stroke-linecap="round"/>
  <circle cx="96" cy="92" r="15" fill="#FFFFFF" stroke="#334155" stroke-width="2.4"/>
  <path d="M96 92l8-8" stroke="#DC2626" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="96" cy="92" r="2.6" fill="#334155"/>
  <circle cx="122" cy="114" r="4.4" fill="#F59E0B" stroke="#B45309" stroke-width="1.6"/>
  <rect x="32" y="118" width="18" height="6" rx="3" fill="#1E293B"/>
  <rect x="110" y="118" width="18" height="6" rx="3" fill="#1E293B"/>
""",
    '<linearGradient id="pumpBody" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#94A3B8"/><stop offset="1" stop-color="#475569"/></linearGradient>',
)


# --------------------------------------------------------------------------
# 声学二期（v0.15.0）：回声墙（山崖）、声级计、噪声源（电铃）、隔音板
# --------------------------------------------------------------------------
APPARATUS["echo_wall"] = svg_art(
    """
  <ellipse cx="86" cy="140" rx="52" ry="6" fill="#0F1B2D" fill-opacity="0.10"/>
  <path d="M52 138L58 46 70 22 96 16 120 34 130 138z" fill="url(#ewRock)" stroke="#57534E" stroke-width="2.8" stroke-linejoin="round"/>
  <path d="M58 46l24 12 10-28 14 8 12 22-8 36-22 10-20-16z" fill="#D6D3D1" fill-opacity="0.38"/>
  <path d="M74 58l12 8M100 46l10 16M80 92l16 8M110 74l8 18M64 112l20 6M104 112l14 6" stroke="#78716C" stroke-width="2.2" stroke-linecap="round" opacity="0.65"/>
  <path d="M68 22c4-7 9-8 14-4 4-5 9-5 12 0l16 14" fill="#65A30D" fill-opacity="0.92" stroke="#4D7C0F" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M58 138l6-22 14-4 6 26z" fill="#78716C" fill-opacity="0.5"/>
  <path d="M28 74c-7 7-7 20 0 27" fill="none" stroke="#0891B2" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M18 64c-11 11-11 36 0 47" fill="none" stroke="#0891B2" stroke-opacity="0.58" stroke-width="2.8" stroke-linecap="round"/>
  <path d="M38 82c-3 3-3 9 0 12" fill="none" stroke="#0891B2" stroke-opacity="0.8" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M40 112c6 2 10 6 12 12" fill="none" stroke="#0891B2" stroke-opacity="0.45" stroke-width="2.2" stroke-linecap="round"/>
""",
    '<linearGradient id="ewRock" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#D6D3D1"/><stop offset="0.55" stop-color="#A8A29E"/>'
    '<stop offset="1" stop-color="#78716C"/></linearGradient>',
)

APPARATUS["sound_meter"] = svg_art(
    """
  <ellipse cx="80" cy="144" rx="40" ry="6" fill="#0F1B2D" fill-opacity="0.10"/>
  <circle cx="80" cy="26" r="12" fill="url(#smMic)" stroke="#334155" stroke-width="2.6"/>
  <path d="M74 20h12M74 25h12M74 30h12" stroke="#475569" stroke-width="1.4" opacity="0.6"/>
  <path d="M34 12c-5 6-5 16 0 22M126 12c5 6 5 16 0 22" fill="none" stroke="#0891B2" stroke-width="2.6" stroke-linecap="round" opacity="0.75"/>
  <rect x="74" y="36" width="12" height="12" fill="#64748B"/>
  <rect x="42" y="46" width="76" height="96" rx="14" fill="url(#smBody)" stroke="#334155" stroke-width="2.8"/>
  <path d="M52 52h42" stroke="#FFFFFF" stroke-opacity="0.5" stroke-width="2.4" stroke-linecap="round"/>
  <rect x="51" y="58" width="58" height="36" rx="6" fill="#123524" stroke="#0F172A" stroke-width="2.2"/>
  <rect x="58" y="78" width="6" height="10" rx="1.5" fill="#34D399"/>
  <rect x="67" y="70" width="6" height="18" rx="1.5" fill="#4ADE80"/>
  <rect x="76" y="64" width="6" height="24" rx="1.5" fill="#FACC15"/>
  <rect x="85" y="66" width="6" height="22" rx="1.5" fill="#FB923C"/>
  <rect x="94" y="74" width="6" height="14" rx="1.5" fill="#F87171"/>
  <circle cx="62" cy="112" r="7.5" fill="url(#smBtn)" stroke="#334155" stroke-width="2"/>
  <circle cx="82" cy="112" r="7.5" fill="url(#smBtn)" stroke="#334155" stroke-width="2"/>
  <circle cx="102" cy="112" r="7.5" fill="#EF4444" stroke="#991B1B" stroke-width="2"/>
  <rect x="56" y="128" width="48" height="5" rx="2.5" fill="#334155" opacity="0.35"/>
""",
    '<linearGradient id="smBody" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#F8FAFC"/><stop offset="1" stop-color="#94A3B8"/></linearGradient>'
    '<linearGradient id="smMic" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#CBD5E1"/><stop offset="1" stop-color="#475569"/></linearGradient>'
    '<linearGradient id="smBtn" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#64748B"/><stop offset="1" stop-color="#1E293B"/></linearGradient>',
)

APPARATUS["noise_source"] = svg_art(
    """
  <ellipse cx="82" cy="140" rx="48" ry="6" fill="#0F1B2D" fill-opacity="0.10"/>
  <rect x="38" y="118" width="88" height="18" rx="6" fill="url(#nsBase)" stroke="#7C4A1E" stroke-width="2.4"/>
  <path d="M46 122h72" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="2" stroke-linecap="round"/>
  <rect x="52" y="84" width="28" height="28" rx="5" fill="url(#nsCoil)" stroke="#B45309" stroke-width="2.2"/>
  <path d="M56 90h20M56 97h20M56 104h20" stroke="#FDE68A" stroke-width="1.8" opacity="0.7"/>
  <path d="M58 112h16" stroke="#475569" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M84 90c0-24 9-38 23-38s23 14 23 38z" fill="url(#nsBell)" stroke="#B45309" stroke-width="2.6" stroke-linejoin="round"/>
  <path d="M93 82c1-13 6-21 14-21" fill="none" stroke="#FFFFFF" stroke-opacity="0.65" stroke-width="2.8" stroke-linecap="round"/>
  <circle cx="107" cy="52" r="4.6" fill="#F59E0B" stroke="#B45309" stroke-width="1.8"/>
  <path d="M72 102l-12-16" stroke="#475569" stroke-width="4.2" stroke-linecap="round"/>
  <circle cx="58" cy="83" r="6.2" fill="#CBD5E1" stroke="#475569" stroke-width="2"/>
  <path d="M28 62c-6 9-6 22 0 31" fill="none" stroke="#F59E0B" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M19 50c-11 15-11 40 0 55" fill="none" stroke="#F59E0B" stroke-opacity="0.55" stroke-width="2.8" stroke-linecap="round"/>
""",
    '<linearGradient id="nsBase" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#D9A066"/><stop offset="1" stop-color="#A9713B"/></linearGradient>'
    '<linearGradient id="nsCoil" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#F59E0B"/><stop offset="1" stop-color="#B45309"/></linearGradient>'
    '<linearGradient id="nsBell" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#FDE68A"/><stop offset="0.5" stop-color="#F59E0B"/>'
    '<stop offset="1" stop-color="#B45309"/></linearGradient>',
)

_BARRIER_ZIGZAG = "".join(
    f'  <path d="M44 {y}l10-8 10 8 10-8 10 8 10-8 10 8 12-8" fill="none" stroke="#0F172A" stroke-opacity="0.22" '
    'stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>\n'
    for y in (50, 66, 82, 98, 114)
)
APPARATUS["sound_barrier"] = svg_art(
    """
  <ellipse cx="80" cy="144" rx="48" ry="6" fill="#0F1B2D" fill-opacity="0.10"/>
  <rect x="56" y="122" width="48" height="10" rx="4" fill="#475569" stroke="#334155" stroke-width="2"/>
  <rect x="34" y="128" width="16" height="8" rx="3" fill="#334155"/>
  <rect x="110" y="128" width="16" height="8" rx="3" fill="#334155"/>
  <rect x="28" y="24" width="104" height="102" rx="10" fill="url(#sbPanel)" stroke="#334155" stroke-width="2.8"/>
  <rect x="36" y="32" width="88" height="86" rx="6" fill="#0F172A" fill-opacity="0.12"/>
""" + _BARRIER_ZIGZAG + """
  <rect x="36" y="32" width="88" height="86" rx="6" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="2"/>
  <path d="M20 66c8 5 8 13 0 18" fill="none" stroke="#0891B2" stroke-width="3" stroke-linecap="round"/>
  <path d="M140 66c8 5 8 13 0 18" fill="none" stroke="#0891B2" stroke-opacity="0.5" stroke-width="2.6" stroke-linecap="round"/>
""",
    '<linearGradient id="sbPanel" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#7DD3FC"/><stop offset="0.5" stop-color="#38BDF8"/>'
    '<stop offset="1" stop-color="#0284C7"/></linearGradient>',
)


# --------------------------------------------------------------------------
# 光学三期（v0.16.0）：量角器（左半圆 180° 刻度盘，圆心在 (80, 80)，直边贴平面镜）、激光笔
# --------------------------------------------------------------------------
def _protractor_ticks() -> str:
    out = []
    for deg in range(0, 91, 5):
        rad = math.radians(deg)
        major = deg % 15 == 0
        for sgn in (-1, 1):
            dx, dy = -math.cos(rad), sgn * math.sin(rad)
            r0, r1 = 70.0, 70.0 - (13.0 if major else 6.5)
            x0, y0 = 80 + dx * r0, 80 + dy * r0
            x1, y1 = 80 + dx * r1, 80 + dy * r1
            w = "1.7" if major else "1.0"
            op = "0.9" if major else "0.55"
            out.append(
                f'  <path d="M{x0:.1f} {y0:.1f}L{x1:.1f} {y1:.1f}" stroke="#334155" '
                f'stroke-width="{w}" stroke-linecap="round" stroke-opacity="{op}"/>\n'
            )
    return "".join(out)


APPARATUS["protractor"] = svg_art(
    """
  <path d="M80 10 A70 70 0 0 0 80 150 Z" fill="url(#prGlass)" fill-opacity="0.9"
        stroke="#475569" stroke-width="2.6" stroke-linejoin="round"/>
  <path d="M80 22 A58 58 0 0 0 80 138" fill="none" stroke="#94A3B8" stroke-width="1" stroke-opacity="0.55"/>
""" + _protractor_ticks() + """
  <path d="M56 44 A44 44 0 0 0 44 80" fill="none" stroke="#FFFFFF" stroke-opacity="0.75"
        stroke-width="2.4" stroke-linecap="round"/>
  <rect x="76" y="4" width="8" height="152" rx="4" fill="url(#prRule)" stroke="#475569" stroke-width="1.8"/>
  <circle cx="80" cy="80" r="4.2" fill="#F59E0B" stroke="#92400E" stroke-width="1.6"/>
  <circle cx="80" cy="80" r="1.4" fill="#FFFFFF"/>
""",
    '<linearGradient id="prGlass" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#F8FBFF"/><stop offset="1" stop-color="#DBEAFE"/></linearGradient>'
    '<linearGradient id="prRule" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#94A3B8"/><stop offset="0.5" stop-color="#E2E8F0"/>'
    '<stop offset="1" stop-color="#94A3B8"/></linearGradient>',
)

APPARATUS["laser_pen"] = svg_art(
    """
  <ellipse cx="80" cy="126" rx="52" ry="6" fill="#0F1B2D" fill-opacity="0.10"/>
  <rect x="16" y="58" width="98" height="42" rx="13" fill="url(#lpBody)" stroke="#0F172A" stroke-width="2.6"/>
  <rect x="26" y="63" width="78" height="6" rx="3" fill="#FFFFFF" fill-opacity="0.22"/>
  <rect x="112" y="64" width="18" height="30" rx="5" fill="#334155" stroke="#0F172A" stroke-width="2.2"/>
  <rect x="128" y="70" width="12" height="18" rx="4" fill="#475569" stroke="#0F172A" stroke-width="2"/>
  <circle cx="141" cy="79" r="13" fill="#EF4444" fill-opacity="0.22"/>
  <circle cx="141" cy="79" r="5.4" fill="#EF4444" stroke="#991B1B" stroke-width="1.4"/>
  <circle cx="139.4" cy="77.4" r="1.6" fill="#FEE2E2"/>
  <circle cx="50" cy="79" r="9" fill="#F59E0B" stroke="#92400E" stroke-width="2"/>
  <circle cx="50" cy="79" r="3.2" fill="#FEF3C7"/>
  <rect x="68" y="70" width="32" height="8" rx="4" fill="#1E293B"/>
  <circle cx="74" cy="89" r="2.2" fill="#94A3B8"/>
  <circle cx="84" cy="89" r="2.2" fill="#94A3B8"/>
  <circle cx="94" cy="89" r="2.2" fill="#94A3B8"/>
""",
    '<linearGradient id="lpBody" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#64748B"/><stop offset="0.45" stop-color="#334155"/>'
    '<stop offset="1" stop-color="#0F172A"/></linearGradient>',
)


# v0.22.0 自由沙盘道具：点火器 / 灯帽 / 胶头滴管 / 玻璃棒
APPARATUS["igniter"] = svg_art(
    """
  <ellipse cx="80" cy="142" rx="44" ry="5" fill="#0F1B2D" fill-opacity="0.10"/>
  <path d="M80 44 C73 36 77 29 84 19 C88 28 93 32 88 41 Z" fill="#FB923C" stroke="#C2410C" stroke-width="1.6"/>
  <path d="M80 41 C77 37 80 33 83 28 C85 33 86 37 83 41 Z" fill="#FDE047"/>
  <rect x="70" y="40" width="20" height="12" rx="4" fill="#94A3B8" stroke="#475569" stroke-width="2"/>
  <rect x="56" y="50" width="48" height="84" rx="14" fill="url(#igBody)" stroke="#1E40AF" stroke-width="2.6"/>
  <rect x="64" y="57" width="8" height="66" rx="4" fill="#FFFFFF" fill-opacity="0.25"/>
  <circle cx="84" cy="72" r="6" fill="#F59E0B" stroke="#92400E" stroke-width="2"/>
  <rect x="72" y="88" width="18" height="24" rx="7" fill="#0F172A" fill-opacity="0.28"/>
  <rect x="75" y="95" width="12" height="11" rx="4" fill="#E2E8F0"/>
  <rect x="58" y="126" width="44" height="9" rx="4.5" fill="#334155"/>
""",
    '<linearGradient id="igBody" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#60A5FA"/><stop offset="0.5" stop-color="#3B82F6"/>'
    '<stop offset="1" stop-color="#2563EB"/></linearGradient>',
)

APPARATUS["lamp_cap"] = svg_art(
    """
  <ellipse cx="80" cy="140" rx="42" ry="5" fill="#0F1B2D" fill-opacity="0.10"/>
  <ellipse cx="80" cy="24" rx="15" ry="9" fill="#CBD5E1" stroke="#64748B" stroke-width="2.4"/>
  <path d="M52 124 L56 54 C56 38 70 29 80 29 C90 29 104 38 104 54 L108 124 Z"
        fill="url(#capBody)" stroke="#64748B" stroke-width="2.6" stroke-linejoin="round"/>
  <path d="M62 56 C62 45 70 40 77 39" fill="none" stroke="#FFFFFF" stroke-opacity="0.8" stroke-width="4" stroke-linecap="round"/>
  <rect x="61" y="66" width="6" height="44" rx="3" fill="#FFFFFF" fill-opacity="0.35"/>
  <rect x="48" y="122" width="64" height="11" rx="5.5" fill="#94A3B8" stroke="#64748B" stroke-width="2"/>
""",
    '<linearGradient id="capBody" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#F1F5F9"/><stop offset="0.5" stop-color="#E2E8F0"/>'
    '<stop offset="1" stop-color="#CBD5E1"/></linearGradient>',
)

APPARATUS["dropper"] = svg_art(
    """
  <ellipse cx="80" cy="146" rx="28" ry="4.5" fill="#0F1B2D" fill-opacity="0.10"/>
  <path d="M66 40 C66 28 66 20 70 14 C73 10 76 8 80 8 C84 8 87 10 90 14 C94 20 94 28 94 40 Z"
        fill="url(#drRubber)" stroke="#991B1B" stroke-width="2.4"/>
  <path d="M72 22 C72 16 75 14 78 13" fill="none" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="3" stroke-linecap="round"/>
  <rect x="67" y="40" width="26" height="9" rx="3.5" fill="#64748B" stroke="#334155" stroke-width="2"/>
  <rect x="73" y="49" width="14" height="74" fill="url(#drGlass)" stroke="#475569" stroke-width="2"/>
  <rect x="76" y="92" width="8" height="29" fill="#93C5FD" fill-opacity="0.85"/>
  <path d="M73 123 L80 144 L87 123 Z" fill="url(#drGlass)" stroke="#475569" stroke-width="2" stroke-linejoin="round"/>
  <rect x="75.5" y="55" width="3" height="32" rx="1.5" fill="#FFFFFF" fill-opacity="0.85"/>
""",
    '<linearGradient id="drRubber" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#F87171"/><stop offset="0.5" stop-color="#EF4444"/>'
    '<stop offset="1" stop-color="#DC2626"/></linearGradient>'
    '<linearGradient id="drGlass" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#F8FAFC"/><stop offset="0.5" stop-color="#E2E8F0"/>'
    '<stop offset="1" stop-color="#CBD5E1"/></linearGradient>',
)

APPARATUS["glass_rod"] = svg_art(
    """
  <ellipse cx="58" cy="142" rx="34" ry="5" fill="#0F1B2D" fill-opacity="0.08"/>
  <path d="M46 138 L114 18" stroke="#475569" stroke-width="11" stroke-linecap="round"/>
  <path d="M46 138 L114 18" stroke="#DBEAFE" stroke-width="7.5" stroke-linecap="round"/>
  <path d="M41 132 L108 22" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round" stroke-opacity="0.9"/>
""",
)


# v0.32.0 自由沙盘道具：药匙（瓷勺 + 白色药粉）/ 镊子（不锈钢尖头镊，夹取块状金属）
APPARATUS["scoop"] = svg_art(
    """
  <ellipse cx="78" cy="142" rx="40" ry="5" fill="#0F1B2D" fill-opacity="0.10"/>
  <path d="M124 20 L78 96" stroke="#64748B" stroke-width="13" stroke-linecap="round"/>
  <path d="M124 20 L78 96" stroke="#F1F5F9" stroke-width="9" stroke-linecap="round"/>
  <path d="M121 22 L77 92" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-opacity="0.95"/>
  <ellipse cx="122" cy="20" rx="7" ry="7" fill="#E2E8F0" stroke="#64748B" stroke-width="2.2"/>
  <path d="M50 96 C36 104 28 120 36 132 C46 144 76 142 90 126 C98 114 94 104 82 98 Z"
        fill="url(#scBowl)" stroke="#64748B" stroke-width="2.6" stroke-linejoin="round"/>
  <path d="M42 116 C42 108 48 102 56 99" fill="none" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M46 104 C54 92 72 90 82 100 C74 106 56 108 46 104 Z" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.6"/>
  <circle cx="58" cy="97" r="2.4" fill="#FFFFFF"/>
  <circle cx="68" cy="99" r="2" fill="#FFFFFF"/>
""",
    '<linearGradient id="scBowl" x1="0" y1="0" x2="1" y2="1">'
    '<stop offset="0" stop-color="#FFFFFF"/><stop offset="0.55" stop-color="#EEF2F7"/>'
    '<stop offset="1" stop-color="#CBD5E1"/></linearGradient>',
)

APPARATUS["tweezers"] = svg_art(
    """
  <ellipse cx="80" cy="146" rx="32" ry="5" fill="#0F1B2D" fill-opacity="0.10"/>
  <path d="M80 16 C70 30 66 54 62 86 L53 136" fill="none" stroke="#475569" stroke-width="11" stroke-linecap="round"/>
  <path d="M80 16 C90 30 94 54 98 86 L107 136" fill="none" stroke="#475569" stroke-width="11" stroke-linecap="round"/>
  <path d="M79.2 18 C70.4 31.5 67 54 63 86 L55.5 132" fill="none" stroke="#E2E8F0" stroke-width="6.5" stroke-linecap="round"/>
  <path d="M80.8 18 C89.6 31.5 93 54 97 86 L104.5 132" fill="none" stroke="#E2E8F0" stroke-width="6.5" stroke-linecap="round"/>
  <path d="M76.5 24 C70 38 67.5 58 64.5 78" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-opacity="0.9"/>
  <path d="M83.5 24 C90 38 92.5 58 95.5 78" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-opacity="0.9"/>
  <rect x="73" y="8" width="14" height="14" rx="6" fill="#64748B" stroke="#334155" stroke-width="2"/>
  <path d="M64 58 h11 M96 58 h11" stroke="#94A3B8" stroke-width="2.2" stroke-linecap="round" stroke-opacity="0.85"/>
""",
)


# v0.22.0 自由沙盘：试剂瓶（细口瓶，瓶身标签 + 少量液体示意）
APPARATUS["reagent_bottle"] = svg_art(
    """
  <ellipse cx="80" cy="142" rx="42" ry="5" fill="#0F1B2D" fill-opacity="0.10"/>
  <rect x="64" y="14" width="32" height="16" rx="4" fill="#CBD5E1" stroke="#64748B" stroke-width="2.2"/>
  <rect x="60" y="26" width="40" height="12" rx="4" fill="#E2E8F0" stroke="#64748B" stroke-width="2.2"/>
  <path d="M66 38 L66 48 C48 56 40 68 40 84 L40 124 C40 132 46 136 54 136 L106 136 C114 136 120 132 120 124 L120 84 C120 68 112 56 94 48 L94 38 Z"
        fill="url(#rbGlass)" stroke="#475569" stroke-width="2.6" stroke-linejoin="round"/>
  <rect x="46" y="118" width="68" height="14" rx="5" fill="#93C5FD" fill-opacity="0.35"/>
  <rect x="46" y="72" width="68" height="42" rx="6" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.6"/>
  <path d="M56 84h36M56 94h46M56 104h28" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/>
  <rect x="46" y="82" width="7" height="44" rx="3.5" fill="#FFFFFF" fill-opacity="0.6"/>
""",
    '<linearGradient id="rbGlass" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#F8FBFF"/><stop offset="0.5" stop-color="#E2E8F0"/>'
    '<stop offset="1" stop-color="#CBD5E1"/></linearGradient>',
)


# --------------------------------------------------------------------------
# 电路板块常见元件（v0.24.0 B2）：定值电阻 / 滑动变阻器 / 单刀双掷开关 /
# 学生电源 / 发光二极管 / 电铃 / 电动机 / 保险丝 / 小灯泡（小功率）
# 统一使用 viewBox = 器材 size（1 逻辑单位 = 1 px），接线柱局部坐标 = viewBox 坐标 − 中心。
# --------------------------------------------------------------------------
APPARATUS["resistor"] = svg_wide(
    """
  <line x1="14" y1="30" x2="50" y2="30" stroke="#64748B" stroke-width="3.6" stroke-linecap="round"/>
  <line x1="110" y1="30" x2="146" y2="30" stroke="#64748B" stroke-width="3.6" stroke-linecap="round"/>
  <rect x="46" y="11" width="68" height="38" rx="9" fill="url(#resBody)" stroke="#92400E" stroke-width="2.6"/>
  <path d="M54 16h40" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="3" stroke-linecap="round"/>
  <rect x="58" y="12" width="7" height="36" fill="#7C2D12" fill-opacity="0.9"/>
  <rect x="70" y="12" width="5" height="36" fill="#1E293B" fill-opacity="0.9"/>
  <rect x="80" y="12" width="7" height="36" fill="#DC2626" fill-opacity="0.9"/>
  <rect x="96" y="12" width="5" height="36" fill="#F59E0B" fill-opacity="0.95"/>
  <rect x="46" y="11" width="68" height="6" rx="3" fill="#FFFFFF" fill-opacity="0.28"/>
""",
    w=160, h=60, scale=2,
    defs='<linearGradient id="resBody" x1="0" y1="0" x2="0" y2="1">'
         '<stop offset="0" stop-color="#F5E3BE"/><stop offset="1" stop-color="#D9BC86"/></linearGradient>',
)

APPARATUS["rheostat"] = svg_wide(
    """
  <ellipse cx="80" cy="94" rx="54" ry="4.5" fill="#0F1B2D" fill-opacity="0.10"/>
  <rect x="30" y="56" width="100" height="22" rx="11" fill="url(#rhTube)" stroke="#64748B" stroke-width="2.4"/>
  <path d="M36 67 L44 60 M44 67 L52 60 M52 67 L60 60 M60 67 L68 60 M68 67 L76 60 M76 67 L84 60 M84 67 L92 60 M92 67 L100 60 M100 67 L108 60 M108 67 L116 60 M116 67 L124 60"
        stroke="#B45309" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M36 62h88" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M34 76 C 30 82, 26 84, 22 88" fill="none" stroke="#64748B" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M126 76 C 130 82, 134 84, 138 88" fill="none" stroke="#64748B" stroke-width="3.4" stroke-linecap="round"/>
  <rect x="28" y="12" width="104" height="9" rx="4.5" fill="url(#rhBar)" stroke="#475569" stroke-width="2.2"/>
  <rect x="69" y="4" width="22" height="22" rx="5" fill="#F59E0B" stroke="#92400E" stroke-width="2.2"/>
  <circle cx="80" cy="15" r="4.2" fill="#FEF3C7" stroke="#92400E" stroke-width="1.4"/>
  <path d="M80 26v28" stroke="#92400E" stroke-width="3.2" stroke-linecap="round"/>
  <circle cx="80" cy="57" r="4" fill="#FBBF24" stroke="#92400E" stroke-width="1.6"/>
  <circle cx="44" cy="18" r="5" fill="#475569"/><circle cx="44" cy="18" r="2" fill="#CBD5E1"/>
  <circle cx="116" cy="18" r="5" fill="#475569"/><circle cx="116" cy="18" r="2" fill="#CBD5E1"/>
  <circle cx="22" cy="88" r="5" fill="#475569"/><circle cx="22" cy="88" r="2" fill="#CBD5E1"/>
  <circle cx="138" cy="88" r="5" fill="#475569"/><circle cx="138" cy="88" r="2" fill="#CBD5E1"/>
""",
    w=160, h=100, scale=2,
    defs='<linearGradient id="rhTube" x1="0" y1="0" x2="0" y2="1">'
         '<stop offset="0" stop-color="#F8FAFC"/><stop offset="1" stop-color="#CBD5E1"/></linearGradient>'
         '<linearGradient id="rhBar" x1="0" y1="0" x2="0" y2="1">'
         '<stop offset="0" stop-color="#E2E8F0"/><stop offset="1" stop-color="#94A3B8"/></linearGradient>',
)

APPARATUS["switch_dpdt"] = svg_wide(
    """
  <ellipse cx="80" cy="78" rx="62" ry="4" fill="#0F1B2D" fill-opacity="0.10"/>
  <rect x="10" y="48" width="140" height="24" rx="9" fill="url(#dpBase)" stroke="#64748B" stroke-width="2.4"/>
  <rect x="16" y="52" width="128" height="4" rx="2" fill="#FFFFFF" fill-opacity="0.55"/>
  <path d="M28 60 L82 30" stroke="#F59E0B" stroke-width="7" stroke-linecap="round"/>
  <circle cx="80" cy="31" r="5.5" fill="#FDE68A" stroke="#B45309" stroke-width="2"/>
  <path d="M84 62 L126 62" stroke="#94A3B8" stroke-width="2.4" stroke-dasharray="5 4" stroke-linecap="round"/>
  <circle cx="130" cy="60" r="5" fill="#CBD5E1" stroke="#64748B" stroke-width="1.8"/>
  <path d="M26 20l16 6-3 7-16-6z" fill="#DC2626" fill-opacity="0.85"/>
  <circle cx="28" cy="64" r="6" fill="#475569"/><circle cx="28" cy="64" r="2.4" fill="#CBD5E1"/>
  <circle cx="80" cy="64" r="6" fill="#475569"/><circle cx="80" cy="64" r="2.4" fill="#CBD5E1"/>
  <circle cx="132" cy="64" r="6" fill="#475569"/><circle cx="132" cy="64" r="2.4" fill="#CBD5E1"/>
""",
    w=160, h=80, scale=2,
    defs='<linearGradient id="dpBase" x1="0" y1="0" x2="0" y2="1">'
         '<stop offset="0" stop-color="#F1F5F9"/><stop offset="1" stop-color="#CBD5E1"/></linearGradient>',
)

APPARATUS["power_supply"] = svg_wide(
    """
  <ellipse cx="80" cy="104" rx="62" ry="5" fill="#0F1B2D" fill-opacity="0.12"/>
  <rect x="40" y="6" width="80" height="14" rx="7" fill="none" stroke="#475569" stroke-width="5"/>
  <rect x="16" y="12" width="128" height="80" rx="12" fill="url(#psBody)" stroke="#0F172A" stroke-width="2.6"/>
  <rect x="16" y="16" width="128" height="8" rx="4" fill="#FFFFFF" fill-opacity="0.12"/>
  <rect x="28" y="24" width="68" height="32" rx="5" fill="#0B1220" stroke="#1E293B" stroke-width="2"/>
  <rect x="34" y="30" width="10" height="20" rx="2" fill="#34D399" fill-opacity="0.35"/>
  <rect x="46" y="30" width="10" height="20" rx="2" fill="#34D399" fill-opacity="0.65"/>
  <rect x="58" y="30" width="10" height="20" rx="2" fill="#34D399" fill-opacity="0.35"/>
  <path d="M74 36h14M74 44h10" stroke="#34D399" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="116" cy="38" r="12" fill="#F59E0B" stroke="#92400E" stroke-width="2.4"/>
  <path d="M116 38 L123 31" stroke="#92400E" stroke-width="2.4" stroke-linecap="round"/>
  <circle cx="34" cy="70" r="4" fill="#EF4444"/>
  <path d="M46 70h44" stroke="#94A3B8" stroke-width="2.4" stroke-dasharray="4 4" stroke-linecap="round"/>
  <rect x="44" y="80" width="8" height="16" rx="3" fill="#94A3B8"/>
  <rect x="108" y="80" width="8" height="16" rx="3" fill="#94A3B8"/>
  <path d="M22 78h4M22 84h4M134 78h4M134 84h4" stroke="#0F172A" stroke-width="2" stroke-opacity="0.5" stroke-linecap="round"/>
""",
    w=160, h=110, scale=2,
    defs='<linearGradient id="psBody" x1="0" y1="0" x2="0" y2="1">'
         '<stop offset="0" stop-color="#475569"/><stop offset="1" stop-color="#1E293B"/></linearGradient>',
)

APPARATUS["led"] = svg_wide(
    """
  <line x1="24" y1="32" x2="58" y2="32" stroke="#64748B" stroke-width="3.4" stroke-linecap="round"/>
  <line x1="104" y1="32" x2="136" y2="32" stroke="#64748B" stroke-width="3.4" stroke-linecap="round"/>
  <circle cx="80" cy="32" r="24" fill="#EF4444" fill-opacity="0.18"/>
  <path d="M56 16 H92 A16 16 0 0 1 92 48 H56 Z" fill="url(#ledBody)" stroke="#991B1B" stroke-width="2.4" stroke-linejoin="round"/>
  <rect x="102" y="15" width="5" height="34" rx="2" fill="#991B1B"/>
  <rect x="66" y="25" width="18" height="14" rx="3" fill="#FEE2E2" fill-opacity="0.72"/>
  <path d="M62 20h22" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M72 10 L64 2 M84 10 L76 2" stroke="#F87171" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M64 2l6 1-2 5z M76 2l6 1-2 5z" fill="#F87171"/>
""",
    w=160, h=60, scale=2,
    defs='<radialGradient id="ledBody" cx="0.35" cy="0.3" r="0.9">'
         '<stop offset="0" stop-color="#FECACA"/><stop offset="0.55" stop-color="#EF4444"/><stop offset="1" stop-color="#B91C1C"/></radialGradient>',
)

APPARATUS["bell"] = svg_wide(
    """
  <ellipse cx="80" cy="92" rx="60" ry="4" fill="#0F1B2D" fill-opacity="0.10"/>
  <rect x="14" y="72" width="132" height="14" rx="5" fill="#B45309" stroke="#78350F" stroke-width="2.2"/>
  <rect x="18" y="74" width="124" height="3" rx="1.5" fill="#FDE68A" fill-opacity="0.4"/>
  <rect x="28" y="40" width="36" height="32" rx="7" fill="url(#bellCoil)" stroke="#78350F" stroke-width="2.2"/>
  <path d="M32 46h28M32 52h28M32 58h28M32 64h28" stroke="#F59E0B" stroke-width="2" stroke-opacity="0.75"/>
  <rect x="64" y="52" width="20" height="9" rx="3" fill="#94A3B8" stroke="#475569" stroke-width="1.6"/>
  <path d="M84 56 L104 46" stroke="#475569" stroke-width="4" stroke-linecap="round"/>
  <circle cx="106" cy="45" r="6" fill="#CBD5E1" stroke="#475569" stroke-width="2"/>
  <path d="M92 26 C 96 44, 118 48, 122 56 C 124 60, 124 62, 124 64 L 86 64 C 86 62, 87 60, 88 58 C 92 50, 90 42, 92 26 Z"
        fill="url(#bellGong)" stroke="#92400E" stroke-width="2.4" stroke-linejoin="round"/>
  <circle cx="104" cy="22" r="6" fill="#FBBF24" stroke="#92400E" stroke-width="2"/>
  <circle cx="42" cy="88" r="5" fill="#475569"/><circle cx="42" cy="88" r="2" fill="#CBD5E1"/>
  <circle cx="118" cy="88" r="5" fill="#475569"/><circle cx="118" cy="88" r="2" fill="#CBD5E1"/>
""",
    w=160, h=100, scale=2,
    defs='<linearGradient id="bellCoil" x1="0" y1="0" x2="0" y2="1">'
         '<stop offset="0" stop-color="#F97316"/><stop offset="1" stop-color="#9A3412"/></linearGradient>'
         '<radialGradient id="bellGong" cx="0.35" cy="0.3" r="0.9">'
         '<stop offset="0" stop-color="#FEF3C7"/><stop offset="0.6" stop-color="#F59E0B"/><stop offset="1" stop-color="#B45309"/></radialGradient>',
)

APPARATUS["motor"] = svg_wide(
    """
  <ellipse cx="80" cy="93" rx="58" ry="4" fill="#0F1B2D" fill-opacity="0.10"/>
  <rect x="20" y="72" width="120" height="13" rx="5" fill="#334155" stroke="#0F172A" stroke-width="2.2"/>
  <rect x="32" y="66" width="10" height="10" fill="#64748B"/>
  <rect x="98" y="66" width="10" height="10" fill="#64748B"/>
  <circle cx="74" cy="44" r="27" fill="url(#motorBody)" stroke="#475569" stroke-width="2.6"/>
  <circle cx="74" cy="44" r="18" fill="none" stroke="#94A3B8" stroke-width="2" stroke-dasharray="6 5"/>
  <circle cx="74" cy="44" r="8" fill="#F59E0B" stroke="#92400E" stroke-width="2"/>
  <path d="M74 36v16M66 44h16" stroke="#92400E" stroke-width="2" stroke-linecap="round"/>
  <rect x="100" y="41" width="26" height="6" rx="3" fill="#94A3B8" stroke="#475569" stroke-width="1.6"/>
  <path d="M126 44 L144 44" stroke="#475569" stroke-width="3.2" stroke-linecap="round"/>
  <path d="M134 30v28M120 36l28 16M120 52l28-16" stroke="#60A5FA" stroke-width="2.6" stroke-linecap="round" opacity="0.8"/>
  <circle cx="134" cy="44" r="4" fill="#3B82F6"/>
  <path d="M38 64 C 36 68, 36 70, 38 72" fill="none" stroke="#64748B" stroke-width="2.6"/>
  <path d="M110 64 C 112 68, 112 70, 110 72" fill="none" stroke="#64748B" stroke-width="2.6"/>
  <circle cx="38" cy="88" r="5" fill="#475569"/><circle cx="38" cy="88" r="2" fill="#CBD5E1"/>
  <circle cx="122" cy="88" r="5" fill="#475569"/><circle cx="122" cy="88" r="2" fill="#CBD5E1"/>
""",
    w=160, h=100, scale=2,
    defs='<radialGradient id="motorBody" cx="0.35" cy="0.3" r="0.9">'
         '<stop offset="0" stop-color="#F1F5F9"/><stop offset="0.7" stop-color="#CBD5E1"/><stop offset="1" stop-color="#94A3B8"/></radialGradient>',
)

APPARATUS["fuse"] = svg_wide(
    """
  <line x1="16" y1="25" x2="24" y2="25" stroke="#64748B" stroke-width="3.4" stroke-linecap="round"/>
  <line x1="136" y1="25" x2="144" y2="25" stroke="#64748B" stroke-width="3.4" stroke-linecap="round"/>
  <rect x="22" y="12" width="18" height="26" rx="5" fill="url(#fuseCap)" stroke="#64748B" stroke-width="2.2"/>
  <rect x="120" y="12" width="18" height="26" rx="5" fill="url(#fuseCap)" stroke="#64748B" stroke-width="2.2"/>
  <rect x="40" y="13" width="80" height="24" rx="10" fill="#E0F2FE" fill-opacity="0.55" stroke="#64748B" stroke-width="2.2"/>
  <path d="M40 25 C 58 34, 66 16, 80 25 C 94 34, 102 16, 120 25" fill="none" stroke="#94A3B8" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M46 28h66" stroke="#FDE68A" stroke-opacity="0.8" stroke-width="3" stroke-linecap="round"/>
  <path d="M46 17h22" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="30" cy="25" r="4" fill="#475569"/>
  <circle cx="130" cy="25" r="4" fill="#475569"/>
""",
    w=160, h=50, scale=2,
    defs='<linearGradient id="fuseCap" x1="0" y1="0" x2="0" y2="1">'
         '<stop offset="0" stop-color="#F1F5F9"/><stop offset="1" stop-color="#94A3B8"/></linearGradient>',
)


# --------------------------------------------------------------------------
# 化学板块常见容器与量取器材（v0.26.0 C1 批次 1）：广口瓶 / 锥形瓶 / 圆底烧瓶 /
# 量筒 / 集气瓶 / 水槽 / 蒸发皿 / 漏斗（含滤纸层）/ 陶土网。
# 玻璃轮廓与 lab/apparatus_node.gd 的 ChemLayer.VESSEL_PRESETS 坐标一一对应（160 网格，中心 80,80）。
# --------------------------------------------------------------------------
APPARATUS["wide_mouth_bottle"] = svg_art(
    f"""
  {SHADOW}
  <rect x="62" y="26" width="36" height="15" rx="4" fill="#CBD5E1" stroke="#475569" stroke-width="2.4"/>
  <path d="M66 41 L66 55 C52 61 48 72 48 84 L48 124 C48 132 54 136 62 136 L98 136 C106 136 112 132 112 124 L112 84 C112 72 108 61 94 55 L94 41 Z"
        fill="#E0F2FE" fill-opacity="0.35" stroke="#475569" stroke-width="2.6" stroke-linejoin="round"/>
  <path d="M60 46h40" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="2.4" stroke-linecap="round"/>
  <rect x="55" y="86" width="50" height="34" rx="5" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.6"/>
  <path d="M63 99h34M63 109h26" stroke="#94A3B8" stroke-width="3" stroke-linecap="round"/>
  <path d="M54 76v50" stroke="#FFFFFF" stroke-opacity="0.82" stroke-width="3" stroke-linecap="round"/>
""",
)

APPARATUS["conical_flask"] = svg_art(
    f"""
  {SHADOW}
  <path d="M70 22 H90 V46 L120 126 C123 133 120 138 113 138 H47 C40 138 37 133 40 126 L70 46 Z"
        fill="#E0F2FE" fill-opacity="0.32" stroke="#475569" stroke-width="2.8" stroke-linejoin="round"/>
  <rect x="63" y="15" width="34" height="11" rx="5.5" fill="#CBD5E1" stroke="#475569" stroke-width="2.2"/>
  <path d="M84 52 L94 88" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="3" stroke-linecap="round"/>
  <path d="M58 124 h14 M72 108 h10 M78 86 h8" stroke="#475569" stroke-opacity="0.4" stroke-width="2" stroke-linecap="round"/>
  <path d="M56 132 h48" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="2" stroke-linecap="round"/>
""",
)

APPARATUS["round_flask"] = svg_art(
    f"""
  {SHADOW}
  <path d="M68 18 H92 V52 C105 58 120 74 120 96 C120 119 102 138 80 138 C58 138 40 119 40 96 C40 74 55 58 68 52 Z"
        fill="#E0F2FE" fill-opacity="0.32" stroke="#475569" stroke-width="2.8" stroke-linejoin="round"/>
  <rect x="61" y="12" width="38" height="11" rx="5.5" fill="#CBD5E1" stroke="#475569" stroke-width="2.2"/>
  <path d="M60 88 C58 74 64 64 72 58" fill="none" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="3" stroke-linecap="round"/>
  <path d="M70 40h20" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="2.2" stroke-linecap="round"/>
""",
)

APPARATUS["measuring_cylinder"] = svg_art(
    f"""
  <ellipse cx="80" cy="143" rx="38" ry="5" fill="#0F1B2D" fill-opacity="0.10"/>
  <path d="M66 24 L66 122 C60 126 52 130 52 136 C52 140 60 143 80 143 C100 143 108 140 108 136 C108 130 100 126 94 122 L94 24 Z"
        fill="#E0F2FE" fill-opacity="0.30" stroke="#475569" stroke-width="2.6" stroke-linejoin="round"/>
  <path d="M62 31 L57 37" stroke="#475569" stroke-width="2.8" stroke-linecap="round"/>
  <ellipse cx="80" cy="24" rx="14" ry="4.2" fill="#E2E8F0" stroke="#475569" stroke-width="2.2"/>
  <path d="M88 40h8M88 52h13M88 64h8M88 76h13M88 88h8M88 100h13M88 112h8" stroke="#475569" stroke-opacity="0.5"
        stroke-width="2" stroke-linecap="round"/>
  <path d="M68 34 v84" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="3" stroke-linecap="round"/>
  <rect x="50" y="132" width="60" height="10" rx="5" fill="#CBD5E1" stroke="#475569" stroke-width="2.2"/>
""",
)

APPARATUS["gas_jar"] = svg_art(
    f"""
  {SHADOW}
  <path d="M48 44 H112 V124 C112 132 106 136 98 136 H62 C54 136 48 132 48 124 Z"
        fill="#E0F2FE" fill-opacity="0.32" stroke="#475569" stroke-width="2.8" stroke-linejoin="round"/>
  <rect x="42" y="36" width="76" height="11" rx="5.5" fill="#CBD5E1" stroke="#475569" stroke-width="2.2"/>
  <path d="M56 54 v70" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="3" stroke-linecap="round"/>
  <path d="M100 62 h6 M100 76 h6 M100 104 h6" stroke="#475569" stroke-opacity="0.35" stroke-width="2" stroke-linecap="round"/>
""",
)

APPARATUS["water_trough"] = svg_art(
    """
  <ellipse cx="80" cy="146" rx="66" ry="5" fill="#0F1B2D" fill-opacity="0.10"/>
  <path d="M20 82 H140 V126 C140 136 132 140 122 140 H38 C28 140 20 136 20 126 Z"
        fill="#E0F2FE" fill-opacity="0.30" stroke="#475569" stroke-width="2.8" stroke-linejoin="round"/>
  <path d="M12 82 H148" stroke="#475569" stroke-width="4.2" stroke-linecap="round"/>
  <path d="M12 82 H148" stroke="#FFFFFF" stroke-opacity="0.4" stroke-width="1.4" stroke-linecap="round"/>
  <path d="M29 91 v42" stroke="#FFFFFF" stroke-opacity="0.8" stroke-width="3" stroke-linecap="round"/>
""",
)

APPARATUS["evaporating_dish"] = svg_art(
    """
  <ellipse cx="80" cy="143" rx="52" ry="5" fill="#0F1B2D" fill-opacity="0.10"/>
  <path d="M28 96 C36 122 56 136 80 136 C104 136 124 122 132 96 Z"
        fill="#E0F2FE" fill-opacity="0.32" stroke="#475569" stroke-width="2.8" stroke-linejoin="round"/>
  <path d="M26 96 H134" stroke="#475569" stroke-width="3.6" stroke-linecap="round"/>
  <path d="M26 96 H134" stroke="#FFFFFF" stroke-opacity="0.4" stroke-width="1.4" stroke-linecap="round"/>
  <path d="M38 103 C44 119 56 127 68 131" fill="none" stroke="#FFFFFF" stroke-opacity="0.8" stroke-width="2.8" stroke-linecap="round"/>
""",
)

APPARATUS["funnel"] = svg_art(
    """
  <ellipse cx="80" cy="149" rx="30" ry="4" fill="#0F1B2D" fill-opacity="0.08"/>
  <path d="M40 34 H120 L86 92 V142 C86 146 82 149 80 149 C78 149 74 146 74 142 V92 Z"
        fill="#E0F2FE" fill-opacity="0.30" stroke="#475569" stroke-width="2.8" stroke-linejoin="round"/>
  <path d="M32 34 H128" stroke="#475569" stroke-width="3.6" stroke-linecap="round"/>
  <path d="M32 34 H128" stroke="#FFFFFF" stroke-opacity="0.4" stroke-width="1.4" stroke-linecap="round"/>
  <path d="M46 42 L72 84" stroke="#FFFFFF" stroke-opacity="0.8" stroke-width="2.6" stroke-linecap="round"/>
""",
)

APPARATUS["wire_gauze"] = svg_art(
    """
  <ellipse cx="80" cy="139" rx="62" ry="6" fill="#0F1B2D" fill-opacity="0.10"/>
  <rect x="16" y="112" width="128" height="24" rx="4" fill="#CBD5E1" stroke="#64748B" stroke-width="2.6"/>
  <path d="M28 114 v20 M40 114 v20 M52 114 v20 M64 114 v20 M76 114 v20 M88 114 v20 M100 114 v20 M112 114 v20 M124 114 v20"
        stroke="#94A3B8" stroke-width="1.4" stroke-opacity="0.8"/>
  <path d="M18 119 h124 M18 129 h124" stroke="#94A3B8" stroke-width="1.4" stroke-opacity="0.8"/>
  <ellipse cx="80" cy="124" rx="34" ry="9" fill="#F8FAFC" stroke="#94A3B8" stroke-width="2.2"/>
  <ellipse cx="80" cy="122.5" rx="24" ry="4.4" fill="#FFFFFF" fill-opacity="0.6"/>
""",
)


# v0.27.0（C1 批次 2）：自由沙盘道具 pH 试纸（一叠试纸条 + 底部 pH 比色卡）
APPARATUS["ph_paper"] = svg_art(
    """
  <ellipse cx="80" cy="146" rx="46" ry="5" fill="#0F1B2D" fill-opacity="0.10"/>
  <g transform="rotate(-8 80 80)">
    <rect x="64" y="18" width="34" height="84" rx="4" fill="#FEF9C3" stroke="#CA8A04" stroke-width="2"/>
  </g>
  <rect x="56" y="14" width="40" height="88" rx="5" fill="url(#phStrip)" stroke="#A16207" stroke-width="2.6"/>
  <rect x="62" y="20" width="7" height="74" rx="3" fill="#FFFFFF" fill-opacity="0.55"/>
  <path d="M64 34 h24 M64 48 h24 M64 62 h24 M64 76 h24" stroke="#D97706" stroke-opacity="0.35" stroke-width="1.6" stroke-dasharray="3 4"/>
  <rect x="44" y="108" width="72" height="26" rx="5" fill="#F8FAFC" stroke="#475569" stroke-width="2.4"/>
  <rect x="48" y="113" width="10" height="16" rx="2" fill="#DC2626"/>
  <rect x="59" y="113" width="10" height="16" rx="2" fill="#F97316"/>
  <rect x="70" y="113" width="10" height="16" rx="2" fill="#FACC15"/>
  <rect x="81" y="113" width="10" height="16" rx="2" fill="#22C55E"/>
  <rect x="92" y="113" width="10" height="16" rx="2" fill="#2563EB"/>
  <rect x="103" y="113" width="10" height="16" rx="2" fill="#7C3AED"/>
""",
    '<linearGradient id="phStrip" x1="0" y1="0" x2="1" y2="0">'
    '<stop offset="0" stop-color="#FEF9C3"/><stop offset="0.5" stop-color="#FDE68A"/>'
    '<stop offset="1" stop-color="#FBBF24"/></linearGradient>',
)


# v0.31.0（C1 批次 3）：辅助小件 —— 点滴板（6 孔白瓷比色板）、表面皿、试管架
APPARATUS["spot_plate"] = svg_art(
    """
  <ellipse cx="80" cy="126" rx="64" ry="6" fill="#0F1B2D" fill-opacity="0.10"/>
  <rect x="14" y="40" width="132" height="78" rx="12" fill="url(#porcelain)" stroke="#94A3B8" stroke-width="2.8"/>
  <rect x="14" y="40" width="132" height="12" rx="6" fill="#FFFFFF" fill-opacity="0.55"/>
  <ellipse cx="38" cy="65" rx="13" ry="13" fill="#E2E8F4" stroke="#94A3B8" stroke-width="2"/>
  <ellipse cx="80" cy="65" rx="13" ry="13" fill="#E2E8F4" stroke="#94A3B8" stroke-width="2"/>
  <ellipse cx="122" cy="65" rx="13" ry="13" fill="#E2E8F4" stroke="#94A3B8" stroke-width="2"/>
  <ellipse cx="38" cy="97" rx="13" ry="13" fill="#E2E8F4" stroke="#94A3B8" stroke-width="2"/>
  <ellipse cx="80" cy="97" rx="13" ry="13" fill="#E2E8F4" stroke="#94A3B8" stroke-width="2"/>
  <ellipse cx="122" cy="97" rx="13" ry="13" fill="#E2E8F4" stroke="#94A3B8" stroke-width="2"/>
""",
    '<linearGradient id="porcelain" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#E2E8F0"/></linearGradient>',
)

APPARATUS["watch_glass"] = svg_art(
    """
  <ellipse cx="80" cy="122" rx="50" ry="5" fill="#0F1B2D" fill-opacity="0.10"/>
  <path d="M26 88 C34 104 54 114 80 114 C106 114 126 104 134 88 Z"
        fill="#E0F2FE" fill-opacity="0.34" stroke="#475569" stroke-width="2.8" stroke-linejoin="round"/>
  <path d="M24 88 H136" stroke="#475569" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M24 88 H136" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="1.4" stroke-linecap="round"/>
  <path d="M40 95 C48 105 60 110 72 111" fill="none" stroke="#FFFFFF" stroke-opacity="0.85" stroke-width="2.6" stroke-linecap="round"/>
""",
)

APPARATUS["test_tube_rack"] = svg_art(
    """
  <ellipse cx="80" cy="142" rx="64" ry="6" fill="#0F1B2D" fill-opacity="0.10"/>
  <rect x="18" y="118" width="124" height="18" rx="4" fill="url(#rackWood)" stroke="#9A6430" stroke-width="2.6"/>
  <rect x="26" y="60" width="10" height="62" rx="3" fill="url(#rackWood)" stroke="#9A6430" stroke-width="2.4"/>
  <rect x="124" y="60" width="10" height="62" rx="3" fill="url(#rackWood)" stroke="#9A6430" stroke-width="2.4"/>
  <rect x="20" y="58" width="120" height="14" rx="5" fill="url(#rackWood)" stroke="#9A6430" stroke-width="2.6"/>
  <ellipse cx="44" cy="65" rx="9" ry="4" fill="#3B2613" fill-opacity="0.75"/>
  <ellipse cx="68" cy="65" rx="9" ry="4" fill="#3B2613" fill-opacity="0.75"/>
  <ellipse cx="92" cy="65" rx="9" ry="4" fill="#3B2613" fill-opacity="0.75"/>
  <ellipse cx="116" cy="65" rx="9" ry="4" fill="#3B2613" fill-opacity="0.75"/>
  <path d="M24 62 H136" stroke="#F6D5A6" stroke-opacity="0.55" stroke-width="2" stroke-linecap="round"/>
""",
    '<linearGradient id="rackWood" x1="0" y1="0" x2="0" y2="1">'
    '<stop offset="0" stop-color="#E2B277"/><stop offset="1" stop-color="#BC7C3F"/></linearGradient>',
)


def gen_apparatus() -> None:
    for name, content in APPARATUS.items():
        write(f"assets/apparatus/{name}.svg", content)


if __name__ == "__main__":
    gen_icons()
    gen_brand()
    gen_apparatus()
    print(f"OK: {len(ICONS)} icons, {len(APPARATUS)} apparatus, brand assets")
