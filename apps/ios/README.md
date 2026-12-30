# ValkLens iOS App (iPhone & iPad)

Native **SwiftUI (iOS 17+)** companion app for **ValkLens** built with the **Valk Editorial Atelier** design system (Light `#F7F6F3` & Dark `#141311`), on-device **Core ML**, and local **Stockfish C++**.

## Architecture
- **`ValkLensCore/`** (Local Swift Package):
  - `ChessRules.swift`: Complete Swift chess rules engine (legal moves, castling, en passant, promotion, SAN/PGN round-trip, UCI-to-SAN, FEN normalization, 180° rotation, Lichess & Chess.com export URLs).
  - `ChessboardDetector.swift`: Swift port of `@scoriiu/fenshot` / `tensorflow_chessbot` MIT gradient-peak board detector, checkerboard grid-snap, blurred-candidate second look, 64-tile extractor, and pawn-advance orientation resolver.
  - `ChessTileRecognizer.swift`: Native Core ML runner powered by `ChessTilesV2.mlmodelc` (648 KB, converted from `chess-tiles-v2.onnx`, running on Apple Neural Engine).
- **`ValkLensApp/`** (SwiftUI App Target, iPhone & iPad):
  - **Capture Workflows:** Photos & Screenshots picker (`PhotosPicker`), Clipboard paste (image or FEN), Camera scanner (`UIImagePickerController`), and interactive 4-corner **Crop chessboard** sheet.
  - **Interactive Board & Editor:** Original Valk Staunton SVG/Canvas pieces, drag-and-drop + tap-to-move, legal move dots/capture rings, Stockfish best-move arrows, vertical eval bar, and full Board Editor palette.
  - **Local Stockfish C++:** Integrated via Swift Package Manager (`ChessKitEngine`) with configurable MultiPV (1–3), depth (12–20), clickable SAN PV lines, and toggle switch.
  - **Valk Design System:** Bundled offline **Fraunces**, **Plus Jakarta Sans**, and **JetBrains Mono** TTF fonts, adaptive Light/Dark Atelier themes, and iPhone/iPad responsive layout.

## Build & Run in Xcode
1. Download the Stockfish 17 NNUE neural networks once (excluded from git due to size):
   ```bash
   ./apps/ios/scripts/download-nnue.sh
   ```
2. Open `apps/ios/ValkLens.xcodeproj` in **Xcode 16 / 26+**.
3. Wait ~10 seconds for Swift Package Manager to resolve `ChessKitEngine`.
4. Select an iPhone or iPad Simulator (or your connected device with your Team under **Signing & Capabilities**) and press **Run (`⌘R`)**.

## Run Core & Core ML Unit Tests
```bash
cd apps/ios/ValkLensCore
swift test
```
