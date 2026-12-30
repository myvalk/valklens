# ValkLens

**ValkLens** is a local-first chessboard scanner & analysis suite built with the **Valk** editorial Atelier design language (Chrome Side Panel extension first, structured in a monorepo ready for an upcoming native iOS app).

All computer vision, ONNX piece recognition, and Stockfish 19 WASM engine analysis run **100% locally in your browser**—no server, no API key, and no images leave your machine.

## Features (Chrome Extension v0.2.0)
- **Native Chrome Side Panel** — docks cleanly beside any webpage, YouTube video, PDF, or `chrome://` tab without covering the chessboard
- **4 Capture & Input Modes**:
  - **Auto scan tab** — instant 1-click capture of the active browser tab
  - **Select area** — drag a selection rectangle directly on the active tab
  - **Capture screen** — OS screen/window/tab capture (`getDisplayMedia`) for desktop apps, PDFs, or other monitors, with an integrated cropper
  - **Upload / Drag-and-Drop / Clipboard Paste (`⌘V` / `Ctrl+V`)** for screenshots and book diagrams
- **Valk Editorial Design System** — warm Atelier stone light theme (`#F7F6F3`) & dark charcoal theme (`#141311`) with automatic OS theme detection + manual toggle, and bundled offline **Fraunces**, **Plus Jakarta Sans**, and **JetBrains Mono** typography
- **Local ONNX Recognition** (`chess-tiles-v2.onnx`, ~1.3 MB, MIT) via `onnxruntime-web`
- **Built-in Stockfish 19 WASM** (lite single-threaded) with toggle switch, vertical eval bar, depth, clickable SAN PV lines, and best-move arrows
- **Interactive Board & Editor** — play legal moves, edit pieces, flip orientation, rotate 180°, toggle side-to-move, copy/set FEN & PGN, and open directly in **Lichess** or **Chess.com**

## Development & Build

```bash
npm install
npm test
npm run typecheck
npm run build
```

## Load in Chrome
1. Run `npm run build` (or `npm run package:zip -w @valklens/chrome-extension` for a Chrome Web Store zip).
2. Open `chrome://extensions` in Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select `apps/chrome-extension/dist`.
4. Click the **ValkLens** toolbar icon to open the Chrome Side Panel on any tab.

## License & Privacy
- **License:** GNU General Public License v3.0 ([LICENSE](LICENSE)). Third-party notices and font licenses are listed in [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
- **Privacy:** 100% local on-device processing — see [PRIVACY.md](PRIVACY.md).
