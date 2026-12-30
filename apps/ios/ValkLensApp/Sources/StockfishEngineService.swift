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
    private var pendingFEN: String?
    private var activeTurn: SideColor = .white
    private var multiPV: Int = 2
    private var targetDepth: Int = 16
    private var infinite: Bool = false
    private var hashMB: Int = 32

    public init() {}

    public func configure(multiPV: Int, depth: Int, infinite: Bool, hashMB: Int) {
        let clampedPV = max(1, min(5, multiPV))
        let clampedDepth = max(10, min(24, depth))
        let clampedHash = max(16, min(128, hashMB))

        let pvChanged = clampedPV != self.multiPV
        let hashChanged = clampedHash != self.hashMB
        let limitChanged = clampedDepth != self.targetDepth || infinite != self.infinite

        self.multiPV = clampedPV
        self.targetDepth = clampedDepth
        self.infinite = infinite
        self.hashMB = clampedHash

        if (pvChanged || hashChanged || limitChanged), let engine, isReady {
            Task {
                await engine.send(command: .stop)
                if hashChanged {
                    await engine.send(command: .setoption(id: "Hash", value: "\(clampedHash)"))
                }
                if pvChanged {
                    await engine.send(command: .setoption(id: "MultiPV", value: "\(clampedPV)"))
                }
                if let fen = self.pendingFEN, self.isRunning {
                    self.lines = []
                    self.depth = 0
                    await self.dispatchSearch(engine: engine, fen: fen)
                }
            }
        }
    }

    public func analyze(fen: String) {
        guard let pos = ChessPosition.parse(fen: fen), pos.hasBothKings else {
            stop()
            lines = []
            depth = 0
            error = "Both kings must be on the board to run Stockfish."
            return
        }

        guard Bundle.main.url(forResource: "nn-1111cefa1111", withExtension: "nnue") != nil,
              Bundle.main.url(forResource: "nn-37f18f62d772", withExtension: "nnue") != nil else {
            stop()
            error = "Stockfish NNUE network files are missing from the app bundle."
            return
        }

        error = nil
        pendingFEN = fen
        activeTurn = pos.turn
        depth = 0
        lines = []
        isRunning = true

        if let engine, isReady {
            Task {
                await dispatchSearch(engine: engine, fen: fen)
            }
        } else {
            startEngineIfNeeded()
        }
    }

    public func stop() {
        pendingFEN = nil
        isRunning = false
        guard let engine, isReady else { return }
        Task {
            await engine.send(command: .stop)
        }
    }

    public func shutdown() {
        pendingFEN = nil
        listenTask?.cancel()
        listenTask = nil
        let old = engine
        engine = nil
        isReady = false
        isStarting = false
        isRunning = false
        Task {
            await old?.stop()
        }
    }

    private func startEngineIfNeeded() {
        guard !isStarting && !isReady else { return }
        isStarting = true

        let sf = Engine(type: .stockfish)
        self.engine = sf

        listenTask?.cancel()
        listenTask = Task { [weak self] in
            // Start the engine setup handshake; performInitialSetup runs inside ChessKitEngine
            // right before `.readyok` is yielded on `responseStream`.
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

    private func dispatchSearch(engine: Engine, fen: String) async {
        guard await engine.isRunning else { return }
        await engine.send(command: .stop)
        await engine.send(command: .setoption(id: "Hash", value: "\(hashMB)"))
        await engine.send(command: .setoption(id: "MultiPV", value: "\(multiPV)"))
        await engine.send(command: .position(.fen(fen)))
        if infinite {
            await engine.send(command: .go(infinite: true))
        } else {
            await engine.send(command: .go(depth: targetDepth))
        }
    }

    private func handle(_ response: EngineResponse, engine: Engine) {
        switch response {
        case .readyok:
            // ChessKitEngine runs performInitialSetup (setting isRunning = true, EvalFile, Threads, MultiPV)
            // immediately before yielding `.readyok`.
            if !isReady {
                isReady = true
                isStarting = false
                if let fen = pendingFEN {
                    Task {
                        await dispatchSearch(engine: engine, fen: fen)
                    }
                }
            }

        case .info(let info):
            guard isRunning, let score = info.score, let pv = info.pv, !pv.isEmpty else { return }
            let d = info.depth ?? depth
            let mpv = info.multipv ?? 1
            let sign = activeTurn == .white ? 1 : -1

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

        case .bestmove:
            isRunning = false

        default:
            break
        }
    }
}
