import Foundation
import Observation
import ChessKitEngine
import ValkLensCore

public struct EngineLine: Identifiable, Equatable, Sendable {
    public var id: Int { multipv }
    public let multipv: Int
    public let depth: Int
    public let isMate: Bool
    /// Normalized to White's perspective (+ = White better, - = Black better)
    public let scoreValue: Int
    public let pv: [String]

    public var formattedScore: String {
        if isMate {
            let sign = scoreValue >= 0 ? "+" : "-"
            return "\(sign)M\(abs(scoreValue))"
        }
        let pawns = Double(scoreValue) / 100.0
        let sign = pawns > 0 ? "+" : ""
        return String(format: "%@%.1f", sign, pawns)
    }

    public var whiteBarPercent: Double {
        if isMate {
            return scoreValue > 0 ? 0.97 : 0.03
        }
        let cp = Double(max(-1200, min(1200, scoreValue)))
        let pct = 0.5 + 0.5 * (2.0 / (1.0 + exp(-0.0038 * cp)) - 1.0)
        return max(0.04, min(0.96, pct))
    }
}

@MainActor
@Observable
public final class StockfishEngineService {
    public private(set) var isReady = false
    public private(set) var isRunning = false
    public private(set) var depth = 0
    public private(set) var lines: [EngineLine] = []
    public private(set) var error: String?

    private var engine: Engine?
    private var isStarting = false
    private var listenTask: Task<Void, Never>?
    private var dispatchTask: Task<Void, Never>?

    /// True whenever the user wants active analysis (independent of whether a search finished depth).
    private var analysisActive = false
    /// True once `position` + `go` has been sent for `activePosition`.
    private var acceptingInfo = false
    private var activeFEN: String?
    private var activePosition: ChessPosition?
    private var activeLegalUCIs: Set<String> = []

    private var multiPV: Int = 2
    private var appliedMultiPV: Int?
    private var targetDepth: Int = 16
    private var infinite: Bool = false
    private var hashMB: Int = 32
    private var appliedHashMB: Int?

    public init() {}

    public func configure(multiPV: Int, depth: Int, infinite: Bool, hashMB: Int) {
        let clampedPV = max(1, min(5, multiPV))
        let clampedDepth = max(10, min(24, depth))
        let clampedHash = max(16, min(128, hashMB))

        let changed =
            clampedPV != self.multiPV ||
            clampedDepth != self.targetDepth ||
            infinite != self.infinite ||
            clampedHash != self.hashMB

        self.multiPV = clampedPV
        self.targetDepth = clampedDepth
        self.infinite = infinite
        self.hashMB = clampedHash

        if changed, analysisActive, let fen = activeFEN {
            scheduleSearch(fen: fen)
        }
    }

    public func analyze(fen: String) {
        guard let pos = ChessPosition.parse(fen: fen) else {
            stop()
            lines = []
            depth = 0
            error = "Invalid FEN position."
            return
        }

        if let validationError = pos.engineValidationError {
            stop()
            lines = []
            depth = 0
            error = validationError
            return
        }

        guard Bundle.main.url(forResource: "nn-1111cefa1111", withExtension: "nnue") != nil,
              Bundle.main.url(forResource: "nn-37f18f62d772", withExtension: "nnue") != nil else {
            stop()
            error = "Stockfish NNUE network files are missing from the app bundle."
            return
        }

        error = nil
        analysisActive = true
        activeFEN = fen
        activePosition = pos
        activeLegalUCIs = Set(pos.legalMoves().map(\.uci))
        depth = 0
        lines = []

        if activeLegalUCIs.isEmpty {
            // Checkmate or stalemate — no moves to search
            isRunning = false
            acceptingInfo = false
            return
        }

        isRunning = true

        if isReady {
            scheduleSearch(fen: fen)
        } else {
            startEngineIfNeeded()
        }
    }

    public func stop() {
        analysisActive = false
        acceptingInfo = false
        isRunning = false
        activeFEN = nil
        activePosition = nil
        activeLegalUCIs = []
        dispatchTask?.cancel()
        dispatchTask = nil
        guard let engine, isReady else { return }
        Task {
            await engine.send(command: .stop)
        }
    }

    public func shutdown() {
        stop()
        listenTask?.cancel()
        listenTask = nil
        let old = engine
        engine = nil
        isReady = false
        isStarting = false
        appliedHashMB = nil
        appliedMultiPV = nil
        Task {
            await old?.stop()
        }
    }

    private func startEngineIfNeeded() {
        guard !isStarting && !isReady else { return }
        isStarting = true
        acceptingInfo = false

        let sf = Engine(type: .stockfish)
        self.engine = sf

        listenTask?.cancel()
        listenTask = Task { [weak self] in
            await sf.start(multipv: self?.multiPV ?? 2)

            guard let stream = await sf.responseStream else {
                await MainActor.run {
                    self?.isStarting = false
                    self?.isRunning = false
                    self?.error = "Failed to open Stockfish response stream."
                }
                return
            }

            for await response in stream {
                guard let self, !Task.isCancelled else { break }
                self.handle(response, engine: sf)
            }
        }
    }

    /// Cancels any previous search, waits briefly for ChessKitEngine's async response tasks
    /// to flush stale output, then sends the new position and `go` command.
    private func scheduleSearch(fen: String) {
        dispatchTask?.cancel()
        acceptingInfo = false
        depth = 0
        lines = []
        isRunning = true

        guard let engine, isReady else { return }

        dispatchTask = Task { [weak self] in
            guard await engine.isRunning else { return }
            await engine.send(command: .stop)

            // Allow Stockfish and ChessKitEngine's per-line Tasks to drain any trailing
            // `info` / `bestmove` from the cancelled search before launching the new one.
            try? await Task.sleep(for: .milliseconds(70))
            guard let self, !Task.isCancelled, self.analysisActive, self.activeFEN == fen else {
                return
            }

            if self.appliedHashMB != self.hashMB {
                self.appliedHashMB = self.hashMB
                await engine.send(command: .setoption(id: "Hash", value: "\(self.hashMB)"))
            }
            if self.appliedMultiPV != self.multiPV {
                self.appliedMultiPV = self.multiPV
                await engine.send(command: .setoption(id: "MultiPV", value: "\(self.multiPV)"))
            }

            self.lines = []
            self.depth = 0
            self.isRunning = true
            self.acceptingInfo = true

            await engine.send(command: .position(.fen(fen)))
            if self.infinite {
                await engine.send(command: .go(infinite: true))
            } else {
                await engine.send(command: .go(depth: self.targetDepth))
            }
        }
    }

    private func handle(_ response: EngineResponse, engine: Engine) {
        switch response {
        case .readyok:
            if !isReady {
                isReady = true
                isStarting = false
                if analysisActive, let fen = activeFEN {
                    scheduleSearch(fen: fen)
                }
            }

        case .info(let info):
            guard analysisActive, acceptingInfo else { return }
            guard let pos = activePosition,
                  let score = info.score,
                  let pv = info.pv,
                  let firstUCI = pv.first?.lowercased(),
                  activeLegalUCIs.contains(firstUCI) else {
                // Drops any stale info packet from a previous position whose first move
                // is not legal in the current position.
                return
            }

            let d = info.depth ?? depth
            let mpv = info.multipv ?? 1
            let sign = pos.turn == .white ? 1 : -1

            let isMate: Bool
            let rawVal: Int
            if let mate = score.mate {
                isMate = true
                rawVal = mate * sign
            } else if let cp = score.cp {
                isMate = false
                rawVal = Int(cp.rounded()) * sign
            } else {
                return
            }

            let entry = EngineLine(
                multipv: mpv,
                depth: d,
                isMate: isMate,
                scoreValue: rawVal,
                pv: pv
            )

            var next = lines.filter { $0.multipv != mpv }
            next.append(entry)
            next.sort { $0.multipv < $1.multipv }
            lines = next
            depth = max(depth, d)

        case .bestmove(let move, _):
            // Only mark search done if this bestmove actually belongs to the current position
            guard acceptingInfo else { return }
            let normalized = move.lowercased()
            if normalized == "(none)" || activeLegalUCIs.contains(normalized) {
                isRunning = false
            }

        default:
            break
        }
    }
}
