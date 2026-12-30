#!/usr/bin/env bash
set -euo pipefail

DEST_DIR="$(cd "$(dirname "$0")/.." && pwd)/ValkLensApp/Resources/Engine"
mkdir -p "$DEST_DIR"

download_if_missing() {
  local filename="$1"
  local target="${DEST_DIR}/${filename}"
  if [ -f "$target" ] && [ -s "$target" ]; then
    echo "[download-nnue] Already present: ${filename}"
    return
  fi
  echo "[download-nnue] Downloading ${filename}..."
  curl -fL "https://data.stockfishchess.org/nn/${filename}" -o "$target"
}

download_if_missing "nn-1111cefa1111.nnue"
download_if_missing "nn-37f18f62d772.nnue"
echo "[download-nnue] Done."
