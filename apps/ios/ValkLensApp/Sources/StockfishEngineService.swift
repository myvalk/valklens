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
    private var listenTask: Task<Void, Never>?
    private var activeTurn: SideColor = .white
    private var multiPV: Int = 2
    private var targetDepth: Int = 16

    public init() {}

    public func configure(multiPV: Int, depth: Int) {
        let clampedPV = max(1, min(3, multiPV))
        let clampedDepth = max(8, min(22, depth))
        let pvChanged = clampedPV != self.multiPV
        self.multiPV = clampedPV
        self.targetDepth = clampedDepth

        if pvChanged, let engine, isReady {
            Task {
                await engine.send(command: .stop)
                await engine.send(command: .setoption(id: "MultiPV", value: "\(clampedPV)"))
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

        error = nil
        activeTurn = pos.turn
        depth = 0
        lines = []
        isRunning = true

        Task {
            await ensureStarted()
            guard let engine else { return }
            await engine.send(command: .stop)
            await engine.send(command: .setoption(id: "MultiPV", value: "\(multiPV)"))
            await engine.send(command: .position(.fen(fen)))
            await engine.send(command: .go(depth: targetDepth))
        }
    }

    public func stop() {
        isRunning = false
        guard let engine else { return }
        Task {
            await engine.send(command: .stop)
        }
    }

    public func shutdown() {
        listenTask?.cancel()
        listenTask = nil
        let old = engine
        engine = nil
        isReady = false
        isRunning = false
        Task {
            await old?.stop()
        }
    }

    private func ensureStarted() async {
        if engine != nil && isReady { return }
        let sf = Engine(type: .stockfish)
        self.engine = sf

        await sf.start()
        isReady = true

        listenTask?.cancel()
        listenTask = Task { [weak self] in
            guard let stream = await sf.responseStream else { return }
            for await response in stream {
                guard let self, !Task.isCancelled else { break }
                self.handle(response)
            }
        }
    }

    private func handle(_ response: EngineResponse) {
        switch response {
        case .info(let info):
            guard let score = info.score, let pv = info.pv, !pv.isEmpty else { return }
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
