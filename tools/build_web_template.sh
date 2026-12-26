#!/usr/bin/env bash
# Build ZPLab custom Godot Web export template (non-threaded release, 2D UI + custom solvers only).
# Strips 3D, 2D physics, audio decoders, multiplayer/net, video, unused image/texture codecs,
# mesh/VR/IK/XR and ZIP modules. Uses Emscripten (>= 6.0.1, official CI uses 6.0.12).
# NOTE: keep the `webp` module — Godot 4.8 stores lossless .ctex textures as WebP (RIFF....WEBP);
# disabling it makes every texture fail to load on the web (observed in CI build v0.34.0).
#
# Usage (with emcc, python3, scons installed and in PATH):
#   bash tools/build_web_template.sh
# Env overrides:
#   GODOT_TAG=4.8-stable  SRC_DIR=...  OUT_DIR=...  JOBS=4
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GODOT_TAG="${GODOT_TAG:-4.8-stable}"
SRC_DIR="${SRC_DIR:-$ROOT/.godot-src-build}"
OUT_DIR="${OUT_DIR:-$ROOT/custom_template}"
JOBS="${JOBS:-$(command -v nproc >/dev/null 2>&1 && nproc || echo 4)}"

if ! command -v emcc >/dev/null 2>&1; then
  echo "Error: emcc (Emscripten >= 6.0.1) is required in PATH. Run emsdk activate first." >&2
  exit 1
fi
emcc --version | head -1

if [ ! -f "$SRC_DIR/SConstruct" ]; then
  mkdir -p "$SRC_DIR"
  TMP_TGZ="$(mktemp /tmp/godot-src-XXXXXX.tar.gz)"
  echo "Downloading Godot source $GODOT_TAG..."
  curl -fL --retry 3 --connect-timeout 20 \
    "https://github.com/godotengine/godot/archive/refs/tags/${GODOT_TAG}.tar.gz" -o "$TMP_TGZ"
  tar -xzf "$TMP_TGZ" -C "$SRC_DIR" --strip-components=1
  rm -f "$TMP_TGZ"
fi

# Modules verified unused by ZPLab source (pure Control/Node 2D canvas + custom RefCounted solvers + HTTPRequest):
# - 3D / VR / mesh / CSG / physics 3D / XR
# - 2D physics / navigation / tilemap
# - Audio decoders (ogg/vorbis/mp3/interactive_music) — project synthesizes visuals without AudioStream playback
# - Networking multiplayer (enet/webrtc/websocket/upnp/multiplayer/jsonrpc)
# - Video & unused image/texture compression codecs (keep built-in PNG loader + webp for lossless .ctex,
#   svg, freetype, text_server_adv)
# - zip (ProjectSettings.load_resource_pack is core PCK reader, not ZIPReader)
DISABLE_MODULES=(
  astcenc basis_universal bcdec betsy bmp camera csg cvtt dds enet etcpak fbx
  glslang gltf godot_physics_2d godot_physics_3d gridmap hdr interactive_music jolt_physics jpg jsonrpc ktx
  lightmapper_rd meshoptimizer mobile_vr mp3 msdfgen multiplayer navigation_2d navigation_3d noise
  objectdb_profiler ogg openxr raycast texture_streaming tga theora tilemap tinyexr upnp vhacd visionos_xr
  visual_shader vorbis webrtc websocket webxr xatlas_unwrap zip
)

FLAGS=(
  platform=web
  target=template_release
  threads=no
  arch=wasm32
  disable_3d=yes
  disable_physics_2d=yes
  optimize=size
  lto=thin
  dev_build=no
  debug_symbols=no
  use_assertions=no
  use_closure_compiler=yes
  dlink_enabled=no
  javascript_eval=yes
)
for mod in "${DISABLE_MODULES[@]}"; do
  FLAGS+=("module_${mod}_enabled=no")
done

cd "$SRC_DIR"
echo "Running scons with ${#FLAGS[@]} flags, -j$JOBS..."
python3 -m SCons "${FLAGS[@]}" -j"$JOBS"

ZIP_FILE="$(ls -t bin/*template_release*.zip 2>/dev/null | head -1 || true)"
if [ -z "$ZIP_FILE" ]; then
  ZIP_FILE="$(ls -t bin/*.zip | head -1 || true)"
fi
if [ -z "$ZIP_FILE" ] || [ ! -f "$ZIP_FILE" ]; then
  echo "Error: built template zip not found in $SRC_DIR/bin" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
cp "$ZIP_FILE" "$OUT_DIR/web_nothreads_release.zip"

python3 - "$OUT_DIR/web_nothreads_release.zip" <<'PYEOF'
import os, sys, zipfile
p = sys.argv[1]
with zipfile.ZipFile(p) as z:
    names = z.namelist()
    required = ["godot.js", "godot.wasm", "godot.audio.worklet.js", "godot.audio.position.worklet.js"]
    for r in required:
        assert r in names, f"missing {r} in template zip: {names}"
    wasm = z.getinfo("godot.wasm").file_size
    js = z.getinfo("godot.js").file_size
print(f"Custom template OK: {p}")
print(f"  zip size   = {os.path.getsize(p) / 1048576:.2f} MiB")
print(f"  wasm raw   = {wasm / 1048576:.2f} MiB, js raw = {js / 1024:.1f} KiB")
PYEOF
