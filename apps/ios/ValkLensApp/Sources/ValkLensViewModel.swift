import AVFoundation
import Foundation
import Observation
import PhotosUI
import SwiftUI
import UIKit
import ValkLensCore

public enum MoveSoundKind {
    case move
    case capture
    case check

    static func from(san: String?) -> MoveSoundKind {
        guard let san else { return .move }
        if san.contains("+") || san.contains("#") { return .check }
        if san.contains("x") { return .capture }
        return .move
    }
}

/// Offline synthesized wood-piece click player using AVAudioPlayer (.ambient respects mute switch).
@MainActor
final class MoveSoundPlayer {
    private var players: [MoveSoundKind: AVAudioPlayer] = [:]
    private var configuredSession = false

    func play(_ kind: MoveSoundKind) {
        if !configuredSession {
            configuredSession = true
            try? AVAudioSession.sharedInstance().setCategory(.ambient, options: [.mixWithOthers])
        }
        let player: AVAudioPlayer
        if let existing = players[kind] {
            player = existing
        } else {
            let wav = Self.makeWav(for: kind)
            guard let created = try? AVAudioPlayer(data: wav) else { return }
            created.volume = 0.85
            created.prepareToPlay()
            players[kind] = created
            player = created
        }
        player.currentTime = 0
        player.play()
    }

    private static func makeWav(for kind: MoveSoundKind) -> Data {
        let sampleRate = 44_100
        let duration: Double = kind == .check ? 0.15 : 0.095
        let count = Int(Double(sampleRate) * duration)
        var samples = [Float](repeating: 0, count: count)

        func addWoodTap(startSec: Double, startFreq: Double, peak: Float, durSec: Double) {
            let startIdx = Int(startSec * Double(sampleRate))
            let len = Int(durSec * Double(sampleRate))
            let endFreq = max(55.0, startFreq * 0.42)
            var phase = 0.0
            for i in 0..<len {
                let idx = startIdx + i
                guard idx >= 0 && idx < count else { continue }
                let t = Double(i) / Double(sampleRate)
                let progress = t / durSec
                let freq = startFreq * pow(endFreq / startFreq, progress)
                phase += (2.0 * .pi * freq) / Double(sampleRate)
                // Triangle wave
                let norm = (phase / (2.0 * .pi)).truncatingRemainder(dividingBy: 1.0)
                let tri = Float(4.0 * abs(norm - 0.5) - 1.0)
                let env: Float
                if t < 0.004 {
                    env = Float(t / 0.004)
                } else {
                    env = Float(exp(-7.5 * (t - 0.004) / durSec))
                }
                samples[idx] += tri * peak * env
            }
        }

        switch kind {
        case .move:
            addWoodTap(startSec: 0.0, startFreq: 260, peak: 0.24, durSec: 0.055)
        case .capture:
            addWoodTap(startSec: 0.0, startFreq: 210, peak: 0.28, durSec: 0.05)
            addWoodTap(startSec: 0.032, startFreq: 340, peak: 0.20, durSec: 0.05)
        case .check:
            addWoodTap(startSec: 0.0, startFreq: 280, peak: 0.25, durSec: 0.055)
            addWoodTap(startSec: 0.045, startFreq: 580, peak: 0.17, durSec: 0.09)
        }

        var pcm = Data(capacity: 44 + count * 2)
        let dataSize = UInt32(count * 2)
        let chunkSize = UInt32(36 + dataSize)
        func appendLE<T: FixedWidthInteger>(_ v: T) {
            var le = v.littleEndian
            withUnsafeBytes(of: &le) { pcm.append(contentsOf: $0) }
        }
        pcm.append(contentsOf: "RIFF".utf8)
        appendLE(chunkSize)
        pcm.append(contentsOf: "WAVE".utf8)
        pcm.append(contentsOf: "fmt ".utf8)
        appendLE(UInt32(16))
        appendLE(UInt16(1)) // PCM
        appendLE(UInt16(1)) // Mono
        appendLE(UInt32(sampleRate))
        appendLE(UInt32(sampleRate * 2))
        appendLE(UInt16(2))
        appendLE(UInt16(16))
        pcm.append(contentsOf: "data".utf8)
        appendLE(dataSize)

        for s in samples {
            let clamped = max(-1.0, min(1.0, s))
            appendLE(Int16(clamped * 32_767))
        }
        return pcm
    }
}

public struct ScanBanner: Equatable {
    public enum Kind { case info, warn, error }
    public let kind: Kind
    public let text: String
    public let monoDetail: String?
    public let showEditAction: Bool
    public let showCropAction: Bool
}

public enum MultiBoardViewMode: String, CaseIterable, Identifiable {
    case stepper
    case dropdown
    case strip
    case feed
    case wall

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .stepper: return "Stepper (‹ ›)"
        case .dropdown: return "Dropdown"
        case .strip: return "Horizontal strip"
        case .feed: return "Vertical feed"
        case .wall: return "2-column wall"
        }
    }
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

    // Live Broadcast Follow Mode (LiveChessCloud)
    public var broadcastTournament: BroadcastTournament?
    public var broadcastRound: Int = 1
    public var broadcastPairings: [BroadcastPairing] = []
    public var broadcastBoard: Int = 1
    public var liveGame: BroadcastGameSnapshot?
    public var broadcastPreviews: [Int: BroadcastGameSnapshot] = [:]
    public var wallFocused: Bool = false
    public var isFollowingLive: Bool = true
    public var unseenLiveMoves: Int = 0
    public var broadcastLoading: Bool = false
    public var broadcastModalOpen: Bool = false
    public var broadcastModalError: String?
    public var lastBroadcastInput: String {
        didSet { UserDefaults.standard.set(lastBroadcastInput, forKey: "vl_last_broadcast_url") }
    }

    // Preferences
    public var themePreference: ThemePreference {
        didSet { UserDefaults.standard.set(themePreference.rawValue, forKey: "vl_theme") }
    }
    public var multiBoardView: MultiBoardViewMode {
        didSet {
            UserDefaults.standard.set(multiBoardView.rawValue, forKey: "vl_multi_board_view")
            if multiBoardView == .wall {
                wallFocused = false
            }
        }
    }
    public var autoRunEngine: Bool {
        didSet { UserDefaults.standard.set(autoRunEngine, forKey: "vl_auto_engine") }
    }
    public var showBestMoveArrows: Bool {
        didSet { UserDefaults.standard.set(showBestMoveArrows, forKey: "vl_arrows") }
    }
    public var moveSounds: Bool {
        didSet { UserDefaults.standard.set(moveSounds, forKey: "vl_move_sounds") }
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
    private let soundPlayer = MoveSoundPlayer()
    private var broadcastEtag: String?
    private var broadcastPollTask: Task<Void, Never>?
    private var previewInFlight: Set<String> = []
    private var isSceneActive = true

    public init() {
        let d = UserDefaults.standard
        self.themePreference = ThemePreference(rawValue: d.string(forKey: "vl_theme") ?? "") ?? .system
        self.multiBoardView = MultiBoardViewMode(rawValue: d.string(forKey: "vl_multi_board_view") ?? "") ?? .stepper
        self.autoRunEngine = d.object(forKey: "vl_auto_engine") as? Bool ?? false
        self.showBestMoveArrows = d.object(forKey: "vl_arrows") as? Bool ?? true
        self.moveSounds = d.object(forKey: "vl_move_sounds") as? Bool ?? false
        self.multiPV = d.object(forKey: "vl_multipv") as? Int ?? 2
        self.engineDepth = d.object(forKey: "vl_depth") as? Int ?? 16
        self.infiniteAnalysis = d.object(forKey: "vl_infinite") as? Bool ?? false
        self.hashMB = d.object(forKey: "vl_hash_mb") as? Int ?? 32
        self.lastBroadcastInput = d.string(forKey: "vl_last_broadcast_url") ?? ""
        self.recognizer.warmUp()
    }

    public var activeBroadcastPairing: BroadcastPairing? {
        broadcastPairings.first(where: { $0.boardNumber == broadcastBoard }) ?? broadcastPairings.first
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
        exitBroadcast()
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

    // MARK: - Live Broadcast Follow Mode

    public func openBroadcastSheet() {
        broadcastModalError = nil
        broadcastModalOpen = true
    }

    public func setSceneActive(_ active: Bool) {
        guard isSceneActive != active else { return }
        isSceneActive = active
        if active {
            restartBroadcastPollingIfNeeded(immediatePoll: true)
        } else {
            broadcastPollTask?.cancel()
            broadcastPollTask = nil
        }
    }

    public func exitBroadcast() {
        broadcastPollTask?.cancel()
        broadcastPollTask = nil
        previewInFlight.removeAll()
        broadcastTournament = nil
        broadcastPairings = []
        liveGame = nil
        broadcastPreviews = [:]
        wallFocused = false
        broadcastEtag = nil
        isFollowingLive = true
        unseenLiveMoves = 0
        broadcastLoading = false
        broadcastModalError = nil
    }

    public func connectToBroadcast(input: String) {
        guard let target = LiveChessCloud.parseTarget(input) else {
            broadcastModalError = LiveBroadcastError.invalidBroadcastID.localizedDescription
            return
        }

        broadcastPollTask?.cancel()
        broadcastPollTask = nil
        broadcastLoading = true
        broadcastModalError = nil

        Task {
            do {
                let tournament = try await LiveChessCloud.fetchTournament(broadcastID: target.id)
                let chosenRound = target.roundNumber
                    ?? LiveChessCloud.pickDefaultRound(tournament.rounds)
                let pairings = try await LiveChessCloud.fetchRound(
                    broadcastID: tournament.id,
                    roundNumber: chosenRound
                )
                let defaultBoard: Int
                if let explicitBoard = target.boardNumber,
                   pairings.contains(where: { $0.boardNumber == explicitBoard }) {
                    defaultBoard = explicitBoard
                } else {
                    defaultBoard = pairings.first(where: { $0.live })?.boardNumber
                        ?? pairings.first?.boardNumber
                        ?? 1
                }

                let pollResult = try await LiveChessCloud.pollGame(
                    broadcastID: tournament.id,
                    roundNumber: chosenRound,
                    boardNumber: defaultBoard
                )

                broadcastTournament = tournament
                broadcastRound = chosenRound
                broadcastPairings = pairings
                broadcastBoard = defaultBoard
                previewInFlight.removeAll()
                broadcastPreviews = [:]
                wallFocused = false
                lastBroadcastInput = "https://view.livechesscloud.com/#\(tournament.id)"
                detectedBoards = []
                selectedBoardIndex = 0
                lowConfidenceSquares = []
                lastSourceImage = nil
                editMode = false
                orientation = .white
                banner = nil
                broadcastModalOpen = false
                broadcastModalError = nil
                isFollowingLive = true
                unseenLiveMoves = 0

                if let snap = pollResult.snapshot {
                    applyInitialLiveSnapshot(snap)
                } else {
                    liveGame = nil
                    broadcastEtag = nil
                    timeline = GameTimeline(initialFEN: ChessPosition.startFEN)
                    scannedBaseFEN = ChessPosition.startFEN
                    syncDrafts()
                    syncEngine()
                }
                broadcastLoading = false
                restartBroadcastPollingIfNeeded(immediatePoll: false)
            } catch {
                broadcastLoading = false
                broadcastModalError = error.localizedDescription
            }
        }
    }

    public func selectBroadcastRound(_ roundNumber: Int) {
        guard let tournament = broadcastTournament, roundNumber != broadcastRound else { return }
        broadcastPollTask?.cancel()
        broadcastPollTask = nil
        broadcastLoading = true
        banner = nil

        Task {
            do {
                let pairings = try await LiveChessCloud.fetchRound(
                    broadcastID: tournament.id,
                    roundNumber: roundNumber
                )
                let nextBoard = pairings.first(where: { $0.live })?.boardNumber
                    ?? pairings.first?.boardNumber
                    ?? 1
                let pollResult = try await LiveChessCloud.pollGame(
                    broadcastID: tournament.id,
                    roundNumber: roundNumber,
                    boardNumber: nextBoard
                )

                broadcastRound = roundNumber
                broadcastPairings = pairings
                broadcastBoard = nextBoard
                previewInFlight.removeAll()
                broadcastPreviews = [:]
                wallFocused = false
                editMode = false
                isFollowingLive = true
                unseenLiveMoves = 0

                if let snap = pollResult.snapshot {
                    applyInitialLiveSnapshot(snap)
                }
                broadcastLoading = false
                restartBroadcastPollingIfNeeded(immediatePoll: false)
            } catch {
                broadcastLoading = false
                banner = ScanBanner(
                    kind: .error,
                    text: error.localizedDescription,
                    monoDetail: nil,
                    showEditAction: false,
                    showCropAction: false
                )
            }
        }
    }

    public func selectBroadcastBoard(_ boardNumber: Int) {
        guard let tournament = broadcastTournament, boardNumber != broadcastBoard else { return }
        broadcastPollTask?.cancel()
        broadcastPollTask = nil
        broadcastLoading = true
        banner = nil

        Task {
            do {
                let pollResult = try await LiveChessCloud.pollGame(
                    broadcastID: tournament.id,
                    roundNumber: broadcastRound,
                    boardNumber: boardNumber
                )

                broadcastBoard = boardNumber
                editMode = false
                isFollowingLive = true
                unseenLiveMoves = 0

                if let snap = pollResult.snapshot {
                    applyInitialLiveSnapshot(snap)
                }
                broadcastLoading = false
                restartBroadcastPollingIfNeeded(immediatePoll: false)
            } catch {
                broadcastLoading = false
                banner = ScanBanner(
                    kind: .error,
                    text: error.localizedDescription,
                    monoDetail: nil,
                    showEditAction: false,
                    showCropAction: false
                )
            }
        }
    }

    public func jumpToLive() {
        guard let snap = liveGame else { return }
        editMode = false
        isFollowingLive = true
        unseenLiveMoves = 0
        timeline = snap.timeline
        syncDrafts()
        syncEngine()
    }

    public func requestBroadcastPreview(boardNumber: Int) {
        guard let tournament = broadcastTournament else { return }
        guard broadcastPreviews[boardNumber] == nil else { return }
        let key = "\(tournament.id):\(broadcastRound):\(boardNumber)"
        guard !previewInFlight.contains(key) else { return }
        previewInFlight.insert(key)

        let tournamentID = tournament.id
        let roundNum = broadcastRound

        Task {
            do {
                let res = try await LiveChessCloud.pollGame(
                    broadcastID: tournamentID,
                    roundNumber: roundNum,
                    boardNumber: boardNumber
                )
                guard broadcastTournament?.id == tournamentID, broadcastRound == roundNum else {
                    return
                }
                if let snap = res.snapshot {
                    broadcastPreviews[boardNumber] = snap
                }
            } catch {
                previewInFlight.remove(key)
            }
        }
    }

    private func applyInitialLiveSnapshot(_ snap: BroadcastGameSnapshot) {
        liveGame = snap
        broadcastPreviews[broadcastBoard] = snap
        broadcastEtag = snap.etag
        timeline = snap.timeline
        scannedBaseFEN = ChessPosition.startFEN
        syncDrafts()
        if autoRunEngine {
            engineEnabled = true
        }
        syncEngine()
    }

    private func restartBroadcastPollingIfNeeded(immediatePoll: Bool) {
        broadcastPollTask?.cancel()
        broadcastPollTask = nil

        guard isSceneActive,
              let tournament = broadcastTournament,
              liveGame?.live == true else {
            return
        }

        let tournamentID = tournament.id
        let round = broadcastRound
        let board = broadcastBoard

        broadcastPollTask = Task { [weak self] in
            if !immediatePoll {
                try? await Task.sleep(for: .seconds(3.5))
            }
            while !Task.isCancelled {
                guard let self else { return }
                guard self.isSceneActive,
                      self.broadcastTournament?.id == tournamentID,
                      self.broadcastRound == round,
                      self.broadcastBoard == board,
                      self.liveGame?.live == true else {
                    return
                }

                do {
                    let res = try await LiveChessCloud.pollGame(
                        broadcastID: tournamentID,
                        roundNumber: round,
                        boardNumber: board,
                        etag: self.broadcastEtag
                    )
                    if Task.isCancelled { return }
                    guard self.broadcastTournament?.id == tournamentID,
                          self.broadcastRound == round,
                          self.broadcastBoard == board else {
                        return
                    }

                    if !res.notModified, let snap = res.snapshot {
                        let prevMoves = self.liveGame?.moveCount ?? 0
                        let delta = max(0, snap.moveCount - prevMoves)
                        self.liveGame = snap
                        self.broadcastPreviews[board] = snap
                        self.broadcastEtag = snap.etag

                        // Keep the pairing row's live/result status fresh
                        if let idx = self.broadcastPairings.firstIndex(where: { $0.boardNumber == board }) {
                            let existing = self.broadcastPairings[idx]
                            self.broadcastPairings[idx] = BroadcastPairing(
                                boardNumber: existing.boardNumber,
                                white: existing.white,
                                black: existing.black,
                                result: snap.result ?? existing.result,
                                live: snap.live
                            )
                        }

                        if self.isFollowingLive && !self.editMode {
                            self.timeline = snap.timeline
                            if delta > 0 && self.moveSounds {
                                self.soundPlayer.play(.from(san: snap.timeline.moves.last?.san))
                            }
                            self.syncDrafts()
                            self.syncEngine()
                        } else if delta > 0 {
                            self.unseenLiveMoves += delta
                        }

                        if !snap.live {
                            return
                        }
                    }
                } catch {
                    // Transient network hiccup — retry on next poll tick
                }

                try? await Task.sleep(for: .seconds(3.5))
            }
        }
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
                  str.lowercased().contains("livechesscloud.com"),
                  LiveChessCloud.parseTarget(str) != nil {
            connectToBroadcast(input: str)
        } else if let str = UIPasteboard.general.string,
                  let parsed = ChessPosition.parse(fen: str) {
            exitBroadcast()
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
                text: "No chessboard image, FEN, or broadcast URL found on clipboard.",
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
            wallFocused = false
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
        exitBroadcast()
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
        if broadcastTournament != nil {
            isFollowingLive = false
        }
        lowConfidenceSquares = []
        timeline = next
        if moveSounds {
            soundPlayer.play(.from(san: next.moves.last?.san))
        }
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
        if broadcastTournament != nil {
            isFollowingLive = false
        }
        lowConfidenceSquares = []
        timeline = next
        if moveSounds {
            soundPlayer.play(.from(san: next.moves.last?.san))
        }
        syncDrafts()
        syncEngine()
    }

    public func applyEditedPosition(_ pos: ChessPosition) {
        if broadcastTournament != nil {
            isFollowingLive = false
        }
        lowConfidenceSquares = []
        timeline = GameTimeline(initialFEN: pos.fen)
        syncDrafts()
        syncEngine()
    }

    public func navigate(to index: Int) {
        guard var tl = timeline else { return }
        let clamped = min(max(0, index), tl.moves.count)
        guard clamped != tl.currentIndex else { return }
        let steppingForward = clamped > tl.currentIndex
        tl.currentIndex = clamped
        timeline = tl
        if broadcastTournament != nil, let live = liveGame {
            if clamped == live.moveCount && tl.moves == live.timeline.moves {
                isFollowingLive = true
                unseenLiveMoves = 0
            } else {
                isFollowingLive = false
            }
        }
        if moveSounds {
            if steppingForward && clamped > 0 {
                soundPlayer.play(.from(san: tl.moves[clamped - 1].san))
            } else {
                soundPlayer.play(.move)
            }
        }
        syncDrafts()
        syncEngine()
    }

    public func resetToScanned() {
        editMode = false
        if broadcastTournament != nil, let live = liveGame {
            isFollowingLive = false
            var rewound = live.timeline
            rewound.currentIndex = 0
            timeline = rewound
            syncDrafts()
            syncEngine()
            return
        }
        let base = scannedBaseFEN ?? timeline?.initialFEN ?? ChessPosition.startFEN
        if var tl = timeline, !tl.moves.isEmpty, tl.initialFEN == base {
            tl.currentIndex = 0
            timeline = tl
        } else {
            timeline = GameTimeline(initialFEN: base)
        }
        syncDrafts()
        syncEngine()
    }

    public func applyFENDraft() {
        guard let parsed = ChessPosition.parse(fen: fenDraft, defaultTurn: preferredTurn) else {
            ioError = "Invalid FEN string."
            return
        }
        exitBroadcast()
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
        exitBroadcast()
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
