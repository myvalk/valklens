# ValkLens Privacy Policy

**Effective Date:** December 30, 2026

ValkLens is a local-first chessboard scanner and analysis browser extension developed by **Valk** (`https://github.com/myvalk/valklens`).

## 1. No Data Collection or Remote Transmission
- **100% On-Device Processing:** All chessboard detection, ONNX neural network inference (`chess-tiles-v2.onnx`), FEN/PGN generation, and Stockfish chess engine analysis execute strictly locally inside your browser.
- **No Servers or Accounts:** ValkLens does not operate a backend server, does not require sign-in, and **never uploads screenshots, screen captures, webpage contents, chess positions, or browsing history** off your device.
- **No Analytics or Tracking:** ValkLens contains no telemetry, crash reporting, advertising SDKs, or third-party trackers.

## 2. How Permissions Are Used
ValkLens requests only the browser permissions required for its core functionality:
- **`sidePanel`**: Displays the ValkLens scanner and analysis interface in Chrome's native Side Panel.
- **`activeTab` & host permissions (`<all_urls>`)**: Used **only when you explicitly click Auto scan tab or Select area** to capture the visible portion of your active tab so ValkLens can detect a chessboard locally. No page data is read or captured in the background.
- **`scripting`**: Injects the temporary area-selection overlay onto the active tab only when you click **Select area**, and removes it immediately after selection or cancellation.
- **`storage`**: Saves your local UI preferences (light/dark appearance, default scan mode, and Stockfish depth/line settings) in `chrome.storage.local` on your device.

## 3. Optional External Links
Clicking **Open in Lichess** or **Open in Chess.com** opens a new browser tab to those third-party websites with the current FEN string in the URL. Those sites are governed by their own privacy policies.

## 4. Contact
Questions or privacy inquiries can be opened at: https://github.com/myvalk/valklens/issues
