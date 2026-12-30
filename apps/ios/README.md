# ValkLens iOS App (Planned)

This directory is reserved for the native Swift / SwiftUI iOS companion app.

## Shared Assets & Architecture
- **Vision Model:** Reuses the same `chess-tiles-v2.onnx` model via `onnxruntime-objc` / `onnxruntime-swift` (or converted to `.mlpackage` via `coremltools`).
- **Recognition Pipeline:** Mirrors the `BoardRecognizer` contract in `packages/core/src/recognizer.ts` (2D gradient-peak grid detector + 64-tile CNN classifier, with a future extension point for Vision rectangle detection + perspective warp for 3D over-the-board photos).
- **Engine:** Native Stockfish C++ / Swift bridge for offline analysis.
- **Exports:** Shared FEN/PGN conventions and Lichess / Chess.com analysis deep links matching `@valklens/core`.
