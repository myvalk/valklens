import Foundation
import Observation
import PhotosUI
import SwiftUI
import UIKit
import ValkLensCore

public struct ScanBanner: Equatable {
    public enum Kind { case info, warn, error }
    public let kind: Kind
    public let text: String
    public let monoDetail: String?
    public let showEditAction: Bool
    public let showCropAction: Bool
}

public struct DetectedBoardItem: Identifiable {
    public let id: Int
    public let output: BoardRecognitionOutput
    public let thumbnail: UIImage?
}

@MainActor
@Observable
public final class ValkLensViewModel {
    public var timeline: GameTimeline?
    public var scannedBaseFEN: String?
    public var detectedBoards: [DetectedBoardItem] = []
    public var selectedBoardIndex: Int = 0
    public var lowConfidenceSquares: Set<Square> = []
    public var orientation: SideColor = .white
    public var preferredTurn: SideColor = .white
    public var editMode = false
    public var isScanning = false
    public var engineEnabled = false
    public var threatMode = false
    public var copiedFEN = false
    public var copiedPGN = false
    public var banner: ScanBanner?

    public var fenDraft = ""
    public var pgnDraft = ""
    public var ioError: String?

    public var lastSourceImage: UIImage?
    public var cropSheetImage: UIImage?
    public var cropSheetSubtitle = "Drag the corners to frame the chessboard."

    // Preferences
    public var themePreference: ThemePreference {
        didSet { UserDefaults.standard.set(themePreference.rawValue, forKey: "vl_theme") }
    }
    public var autoRunEngine: Bool {
        didSet { UserDefaults.standard.set(autoRunEngine, forKey: "vl_auto_engine") }
    }
    public var showBestMoveArrows: Bool {
        didSet { UserDefaults.standard.set(showBestMoveArrows, forKey: "vl_arrows") }
    }
    public var multiPV: Int {
        didSet {
            UserDefaults.standard.set(multiPV, forKey: "vl_multipv")
            syncEngine()
        }
    }
    public var engineDepth: Int {
        didSet {
            UserDefaults.standard.set(engineDepth, forKey: "vl_depth")
            syncEngine()
        }
    }
    public var infiniteAnalysis: Bool {
        didSet {
            UserDefaults.standard.set(infiniteAnalysis, forKey: "vl_infinite")
            syncEngine()
        }
    }
    public var hashMB: Int {
        didSet {
            UserDefaults.standard.set(hashMB, forKey: "vl_hash_mb")
            syncEngine()
        }
    }

    public let stockfish = StockfishEngineService()
    private let recognizer = ChessTileRecognizer()

    public init() {
        let d = UserDefaults.standard
        self.themePreference = ThemePreference(rawValue: d.string(forKey: "vl_theme") ?? "") ?? .system
        self.autoRunEngine = d.object(forKey: "vl_auto_engine") as? Bool ?? false
        self.showBestMoveArrows = d.object(forKey: "vl_arrows") as? Bool ?? true
        self.multiPV = d.object(forKey: "vl_multipv") as? Int ?? 2
        self.engineDepth = d.object(forKey: "vl_depth") as? Int ?? 16
        self.infiniteAnalysis = d.object(forKey: "vl_infinite") as? Bool ?? false
        self.hashMB = d.object(forKey: "vl_hash_mb") as? Int ?? 32
        self.recognizer.warmUp()
    }

    public var currentPosition: ChessPosition? {
        timeline?.currentPosition
    }

    public var currentFEN: String? {
        timeline?.currentFEN
    }

    public var currentTurn: SideColor {
        currentPosition?.turn ?? preferredTurn
    }

    public var currentOpening: OpeningInfo? {
        timeline.flatMap { ECOOpenings.lookup(timeline: $0) }
    }

    public var threatFEN: String? {
        currentPosition?.threatPosition?.fen
    }

    public var threatAvailable: Bool {
        threatFEN != nil
    }

    public var activeThreatMode: Bool {
        engineEnabled && threatMode && threatAvailable
    }

    public var engineTargetFEN: String? {
        activeThreatMode ? threatFEN : currentFEN
    }

    public func syncEngine() {
        stockfish.configure(
            multiPV: multiPV,
            depth: engineDepth,
            infinite: infiniteAnalysis,
            hashMB: hashMB
        )
        if engineEnabled, !editMode {
            if threatMode && threatFEN == nil {
                stockfish.stop()
            } else if let fen = engineTargetFEN {
                stockfish.analyze(fen: fen)
            } else {
                stockfish.stop()
            }
        } else {
            stockfish.stop()
        }
    }

    public func setEngineEnabled(_ next: Bool) {
        if next && editMode { editMode = false }
        if !next { threatMode = false }
        engineEnabled = next
        syncEngine()
    }

    public func toggleThreatMode() {
        let next = !threatMode
        if next {
            if editMode { editMode = false }
            if !engineEnabled { engineEnabled = true }
        }
        threatMode = next
        syncEngine()
    }

    public func openBoardEditor() {
        let tl = GameTimeline(initialFEN: ChessPosition.startFEN)
        detectedBoards = []
        selectedBoardIndex = 0
        lowConfidenceSquares = []
        timeline = tl
        scannedBaseFEN = ChessPosition.startFEN
        orientation = .white
        editMode = true
        banner = nil
        syncDrafts()
        syncEngine()
    }

    public func handlePhotoSelection(_ item: PhotosPickerItem?) {
        guard let item else { return }
        isScanning = true
        banner = nil
        Task {
            do {
                if let data = try await item.loadTransferable(type: Data.self),
                   let image = UIImage(data: data) {
                    await scanImage(image, preCropped: false, offerCropOnMiss: true)
                } else {
                    isScanning = false
                    banner = ScanBanner(
                        kind: .error,
                        text: "Could not load selected image.",
                        monoDetail: nil,
                        showEditAction: false,
                        showCropAction: false
                    )
                }
            } catch {
                isScanning = false
                banner = ScanBanner(
                    kind: .error,
                    text: "Failed to read photo: \(error.localizedDescription)",
                    monoDetail: nil,
                    showEditAction: false,
                    showCropAction: false
                )
            }
        }
    }

    public func pasteFromClipboard() {
        if let img = UIPasteboard.general.image {
            Task {
                await scanImage(img, preCropped: false, offerCropOnMiss: true)
            }
        } else if let str = UIPasteboard.general.string,
                  let parsed = ChessPosition.parse(fen: str) {
            lowConfidenceSquares = []
            timeline = GameTimeline(initialFEN: parsed.fen)
            scannedBaseFEN = parsed.fen
            editMode = false
            banner = ScanBanner(
                kind: .info,
                text: "Loaded FEN from clipboard",
                monoDetail: nil,
                showEditAction: false,
                showCropAction: false
            )
            syncDrafts()
            syncEngine()
        } else {
            banner = ScanBanner(
                kind: .warn,
                text: "No chessboard image or FEN found on clipboard.",
                monoDetail: nil,
                showEditAction: false,
                showCropAction: false
            )
        }
    }

    public func scanImage(_ image: UIImage, preCropped: Bool, offerCropOnMiss: Bool) async {
        isScanning = true
        banner = nil
        if !preCropped {
            lastSourceImage = image
        } else if lastSourceImage == nil {
            lastSourceImage = image
        }

        let upright = normalizeOrientation(image)
        guard let cg = upright.cgImage else {
            isScanning = false
            banner = ScanBanner(
                kind: .error,
                text: "Could not decode image pixels.",
                monoDetail: nil,
                showEditAction: false,
                showCropAction: false
            )
            return
        }

        let turn = preferredTurn
        let rec = recognizer

        do {
            let results = try await Task.detached(priority: .userInitiated) {
                try rec.recognizeAll(cgImage: cg, preCropped: preCropped, defaultTurn: turn)
            }.value

            isScanning = false

            guard !results.isEmpty else {
                detectedBoards = []
                selectedBoardIndex = 0
                if offerCropOnMiss {
                    cropSheetSubtitle = "No board detected automatically — frame the chessboard."
                    cropSheetImage = upright
                } else {
                    banner = ScanBanner(
                        kind: .error,
                        text: "No chessboard found in selection.",
                        monoDetail: nil,
                        showEditAction: false,
                        showCropAction: lastSourceImage != nil
                    )
                }
                return
            }

            let items: [DetectedBoardItem] = results.enumerated().map { idx, output in
                DetectedBoardItem(
                    id: idx,
                    output: output,
                    thumbnail: makeBoardThumbnail(from: cg, normalizedRect: output.normalizedRect)
                )
            }
            detectedBoards = items
            selectedBoardIndex = 0
            applyScanOutput(items[0].output)
        } catch {
            isScanning = false
            banner = ScanBanner(
                kind: .error,
                text: "Scan error: \(error.localizedDescription)",
                monoDetail: nil,
                showEditAction: false,
                showCropAction: lastSourceImage != nil
            )
        }
    }

    public func selectDetectedBoard(at index: Int) {
        guard detectedBoards.indices.contains(index) else { return }
        selectedBoardIndex = index
        applyScanOutput(detectedBoards[index].output)
    }

    private func applyScanOutput(_ result: BoardRecognitionOutput) {
        timeline = GameTimeline(initialFEN: result.fen)
        scannedBaseFEN = result.fen
        orientation = result.orientation
        editMode = false
        syncDrafts()

        if !result.plausible || !result.reliable {
            lowConfidenceSquares = Set(result.lowConfidenceSquares)
            let confPct = Int(round(result.confidence * 100))
            banner = ScanBanner(
                kind: .warn,
                text: "Verify position",
                monoDetail: "\(confPct)%",
                showEditAction: true,
                showCropAction: lastSourceImage != nil
            )
        } else {
            lowConfidenceSquares = []
            banner = nil
        }

        if autoRunEngine {
            engineEnabled = true
        }
        syncEngine()
    }

    private func makeBoardThumbnail(from cgImage: CGImage, normalizedRect: CGRect) -> UIImage? {
        let w = CGFloat(cgImage.width)
        let h = CGFloat(cgImage.height)
        let pxRect = CGRect(
            x: max(0, normalizedRect.minX * w),
            y: max(0, normalizedRect.minY * h),
            width: max(1, normalizedRect.width * w),
            height: max(1, normalizedRect.height * h)
        ).integral.intersection(CGRect(x: 0, y: 0, width: w, height: h))
        guard !pxRect.isEmpty, let cropped = cgImage.cropping(to: pxRect) else { return nil }
        let thumbSize = CGSize(width: 96, height: 96)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: thumbSize, format: format).image { _ in
            UIImage(cgImage: cropped).draw(in: CGRect(origin: .zero, size: thumbSize))
        }
    }

    public func setTurn(_ nextTurn: SideColor) {
        preferredTurn = nextTurn
        guard let pos = currentPosition, pos.turn != nextTurn else { return }
        let updated = pos.withTurn(nextTurn)
        timeline = GameTimeline(initialFEN: updated.fen)
        syncDrafts()
        syncEngine()
    }

    public func playMove(from: Square, to: Square, promotion: PieceRole? = nil) {
        guard let tl = timeline, let next = tl.playing(from: from, to: to, promotion: promotion) else { return }
        lowConfidenceSquares = []
        timeline = next
        syncDrafts()
        syncEngine()
    }

    public func playUCIMove(_ uci: String) {
        playUCILine([uci])
    }

    public func playUCILine(_ uciMoves: [String]) {
        guard let tl = timeline, let next = tl.playingUCISequence(uciMoves) else {
            return
        }
        lowConfidenceSquares = []
        timeline = next
        syncDrafts()
        syncEngine()
    }

    public func applyEditedPosition(_ pos: ChessPosition) {
        lowConfidenceSquares = []
        timeline = GameTimeline(initialFEN: pos.fen)
        syncDrafts()
        syncEngine()
    }

    public func navigate(to index: Int) {
        guard var tl = timeline else { return }
        tl.currentIndex = min(max(0, index), tl.moves.count)
        timeline = tl
        syncDrafts()
        syncEngine()
    }

    public func resetToScanned() {
        let base = scannedBaseFEN ?? ChessPosition.startFEN
        timeline = GameTimeline(initialFEN: base)
        editMode = false
        syncDrafts()
        syncEngine()
    }

    public func applyFENDraft() {
        guard let parsed = ChessPosition.parse(fen: fenDraft, defaultTurn: preferredTurn) else {
            ioError = "Invalid FEN string."
            return
        }
        ioError = nil
        banner = nil
        detectedBoards = []
        selectedBoardIndex = 0
        lowConfidenceSquares = []
        timeline = GameTimeline(initialFEN: parsed.fen)
        syncDrafts()
        syncEngine()
    }

    public func applyPGNDraft() {
        guard let loaded = GameTimeline.fromPGN(pgnDraft) else {
            ioError = "Could not parse PGN."
            return
        }
        ioError = nil
        banner = nil
        detectedBoards = []
        selectedBoardIndex = 0
        lowConfidenceSquares = []
        timeline = loaded
        syncDrafts()
        syncEngine()
    }

    public func copyFENToClipboard() {
        guard let fen = currentFEN else { return }
        UIPasteboard.general.string = fen
        copiedFEN = true
        Task {
            try? await Task.sleep(for: .seconds(1.4))
            copiedFEN = false
        }
    }

    public func copyPGNToClipboard() {
        guard let pgn = timeline?.toPGN(), !pgn.isEmpty else { return }
        UIPasteboard.general.string = pgn
        copiedPGN = true
        Task {
            try? await Task.sleep(for: .seconds(1.4))
            copiedPGN = false
        }
    }

    private func syncDrafts() {
        fenDraft = currentFEN ?? ""
        pgnDraft = timeline?.toPGN() ?? ""
        ioError = nil
    }

    private func normalizeOrientation(_ image: UIImage) -> UIImage {
        if image.imageOrientation == .up { return image }
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        return UIGraphicsImageRenderer(size: image.size, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: image.size))
        }
    }
}
