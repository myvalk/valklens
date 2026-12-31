import Foundation

public enum BroadcastProviderID: String, Codable, Sendable {
    case livechesscloud
}

public struct BroadcastPlayer: Equatable, Hashable, Codable, Sendable {
    public let name: String
    public let shortName: String
    public let title: String?
    public let federation: String?
    public let fideId: String?

    public init(
        name: String,
        shortName: String,
        title: String? = nil,
        federation: String? = nil,
        fideId: String? = nil
    ) {
        self.name = name
        self.shortName = shortName
        self.title = title
        self.federation = federation
        self.fideId = fideId
    }
}

public struct BroadcastRoundSummary: Equatable, Hashable, Codable, Sendable, Identifiable {
    public var id: Int { roundNumber }
    public let roundNumber: Int
    public let gameCount: Int
    public let liveCount: Int

    public init(roundNumber: Int, gameCount: Int, liveCount: Int) {
        self.roundNumber = roundNumber
        self.gameCount = gameCount
        self.liveCount = liveCount
    }
}

public struct BroadcastTournament: Equatable, Hashable, Codable, Sendable, Identifiable {
    public let provider: BroadcastProviderID
    public let id: String
    public let name: String
    public let location: String?
    public let country: String?
    public let timeControl: String?
    public let rounds: [BroadcastRoundSummary]

    public init(
        provider: BroadcastProviderID = .livechesscloud,
        id: String,
        name: String,
        location: String? = nil,
        country: String? = nil,
        timeControl: String? = nil,
        rounds: [BroadcastRoundSummary]
    ) {
        self.provider = provider
        self.id = id
        self.name = name
        self.location = location
        self.country = country
        self.timeControl = timeControl
        self.rounds = rounds
    }
}

public struct BroadcastPairing: Equatable, Hashable, Codable, Sendable, Identifiable {
    public var id: Int { boardNumber }
    public let boardNumber: Int
    public let white: BroadcastPlayer
    public let black: BroadcastPlayer
    public let result: String?
    public let live: Bool

    public init(
        boardNumber: Int,
        white: BroadcastPlayer,
        black: BroadcastPlayer,
        result: String? = nil,
        live: Bool
    ) {
        self.boardNumber = boardNumber
        self.white = white
        self.black = black
        self.result = result
        self.live = live
    }

    public var shortPairingLabel: String {
        let w = white.title.map { "\($0) \(white.shortName)" } ?? white.shortName
        let b = black.title.map { "\($0) \(black.shortName)" } ?? black.shortName
        return "\(w) – \(b)"
    }

    public var fullPairingLabel: String {
        "\(white.name) – \(black.name)"
    }
}

public struct BroadcastGameSnapshot: Equatable, Sendable {
    public let live: Bool
    public let result: String?
    public let timeline: GameTimeline
    public let whiteClockSec: Int?
    public let blackClockSec: Int?
    public let clockRunning: SideColor?
    public let moveCount: Int
    public let etag: String?

    public init(
        live: Bool,
        result: String? = nil,
        timeline: GameTimeline,
        whiteClockSec: Int? = nil,
        blackClockSec: Int? = nil,
        clockRunning: SideColor? = nil,
        moveCount: Int,
        etag: String? = nil
    ) {
        self.live = live
        self.result = result
        self.timeline = timeline
        self.whiteClockSec = whiteClockSec
        self.blackClockSec = blackClockSec
        self.clockRunning = clockRunning
        self.moveCount = moveCount
        self.etag = etag
    }
}

public struct BroadcastPollResult: Equatable, Sendable {
    public let notModified: Bool
    public let snapshot: BroadcastGameSnapshot?

    public init(notModified: Bool, snapshot: BroadcastGameSnapshot? = nil) {
        self.notModified = notModified
        self.snapshot = snapshot
    }
}

public struct ParsedBroadcastTarget: Equatable, Sendable {
    public let provider: BroadcastProviderID
    public let id: String
    public let roundNumber: Int?
    public let boardNumber: Int?

    public init(
        provider: BroadcastProviderID = .livechesscloud,
        id: String,
        roundNumber: Int? = nil,
        boardNumber: Int? = nil
    ) {
        self.provider = provider
        self.id = id
        self.roundNumber = roundNumber
        self.boardNumber = boardNumber
    }
}

public struct ParsedLiveMoveToken: Equatable, Sendable {
    public let san: String
    public let remainingSec: Int?
    public let spentSec: Int?

    public init(san: String, remainingSec: Int? = nil, spentSec: Int? = nil) {
        self.san = san
        self.remainingSec = remainingSec
        self.spentSec = spentSec
    }
}

public enum LiveBroadcastError: LocalizedError, Equatable {
    case invalidBroadcastID
    case httpError(statusCode: Int, context: String)
    case invalidResponse

    public var errorDescription: String? {
        switch self {
        case .invalidBroadcastID:
            return "Enter a valid LiveChessCloud URL (view.livechesscloud.com/#…) or broadcast UUID."
        case .httpError(let status, let context):
            return "\(context) (HTTP \(status))."
        case .invalidResponse:
            return "Unexpected response from LiveChessCloud."
        }
    }
}

public enum LiveChessCloud {
    private static let baseURL = "https://1.pool.livechesscloud.com/get"
    private static let uuidRegex = try! NSRegularExpression(
        pattern: "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",
        options: [.caseInsensitive]
    )
    private static let roundRegex = try! NSRegularExpression(
        pattern: "round-(\\d+)",
        options: [.caseInsensitive]
    )
    private static let gameRegex = try! NSRegularExpression(
        pattern: "game-(\\d+)",
        options: [.caseInsensitive]
    )

    // MARK: - Pure Parsers & Formatters

    public static func parseID(_ input: String) -> String? {
        let trimmed = input.trimmingCharacters(in: .whitespacesAndNewlines)
        let ns = trimmed as NSString
        let range = NSRange(location: 0, length: ns.length)
        guard let match = uuidRegex.firstMatch(in: trimmed, options: [], range: range) else {
            return nil
        }
        return ns.substring(with: match.range).lowercased()
    }

    public static func parseTarget(_ input: String) -> ParsedBroadcastTarget? {
        guard let id = parseID(input) else { return nil }
        let ns = input as NSString
        let range = NSRange(location: 0, length: ns.length)

        var roundNumber: Int?
        if let m = roundRegex.firstMatch(in: input, options: [], range: range), m.numberOfRanges > 1 {
            roundNumber = Int(ns.substring(with: m.range(at: 1)))
        }
        var boardNumber: Int?
        if let m = gameRegex.firstMatch(in: input, options: [], range: range), m.numberOfRanges > 1 {
            boardNumber = Int(ns.substring(with: m.range(at: 1)))
        }
        return ParsedBroadcastTarget(
            provider: .livechesscloud,
            id: id,
            roundNumber: roundNumber,
            boardNumber: boardNumber
        )
    }

    public static func pickDefaultRound(_ rounds: [BroadcastRoundSummary]) -> Int {
        for r in rounds.reversed() where r.liveCount > 0 {
            return r.roundNumber
        }
        for r in rounds.reversed() where r.gameCount > 0 {
            return r.roundNumber
        }
        return 1
    }

    public static func normalizeResult(_ raw: String?) -> String? {
        guard let raw else { return nil }
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }
        switch trimmed.uppercased() {
        case "WHITEWIN", "1-0":
            return "1-0"
        case "BLACKWIN", "0-1":
            return "0-1"
        case "DRAW", "1/2-1/2", "½-½":
            return "½-½"
        case "ONGOING", "*", "NOTPLAYED", "UNKNOWN":
            return nil
        default:
            return trimmed
        }
    }

    public static func formatClockSeconds(_ seconds: Int?) -> String? {
        guard let seconds, seconds >= 0 else { return nil }
        let hrs = seconds / 3600
        let mins = (seconds % 3600) / 60
        let secs = seconds % 60
        if hrs > 0 {
            return String(format: "%d:%02d:%02d", hrs, mins, secs)
        }
        return String(format: "%d:%02d", mins, secs)
    }

    public static func parseMoveToken(_ raw: String) -> ParsedLiveMoveToken {
        let parts = raw.trimmingCharacters(in: .whitespacesAndNewlines)
            .split(whereSeparator: { $0.isWhitespace })
            .map(String.init)
        guard let first = parts.first, !first.isEmpty else {
            return ParsedLiveMoveToken(san: "")
        }

        var san: String
        if first == "0-0-0" {
            san = "O-O-O"
        } else if first == "0-0" {
            san = "O-O"
        } else {
            san = first
        }

        guard parts.count >= 2 else {
            return ParsedLiveMoveToken(san: san)
        }
        let timing = parts[1]
        if let plusIdx = timing.firstIndex(of: "+") {
            let left = String(timing[..<plusIdx])
            let right = String(timing[timing.index(after: plusIdx)...])
            let rem = left.isEmpty ? nil : Int(left)
            let spent = right.isEmpty ? nil : Int(right)
            if rem != nil || spent != nil {
                return ParsedLiveMoveToken(san: san, remainingSec: rem, spentSec: spent)
            }
        } else if let rem = Int(timing) {
            return ParsedLiveMoveToken(san: san, remainingSec: rem)
        }
        return ParsedLiveMoveToken(san: san)
    }

    public static func parseGameJSON(_ data: Data, etag: String? = nil) throws -> BroadcastGameSnapshot {
        let raw = try JSONDecoder().decode(RawLccGame.self, from: data)
        return buildGameSnapshot(from: raw, etag: etag)
    }

    // MARK: - Network Client

    public static func fetchTournament(
        broadcastID: String,
        session: URLSession = .shared
    ) async throws -> BroadcastTournament {
        guard let id = parseID(broadcastID) else {
            throw LiveBroadcastError.invalidBroadcastID
        }
        guard let url = URL(string: "\(baseURL)/\(id)/tournament.json") else {
            throw LiveBroadcastError.invalidBroadcastID
        }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.httpMethod = "GET"

        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw LiveBroadcastError.invalidResponse
        }
        guard (200..<300).contains(http.statusCode) else {
            throw LiveBroadcastError.httpError(statusCode: http.statusCode, context: "Broadcast not found")
        }

        let raw = try JSONDecoder().decode(RawLccTournament.self, from: data)
        let rounds: [BroadcastRoundSummary] = (raw.rounds ?? []).enumerated().map { idx, r in
            BroadcastRoundSummary(
                roundNumber: idx + 1,
                gameCount: r.count ?? 0,
                liveCount: r.live ?? 0
            )
        }
        let cleanedName = raw.name?.trimmingCharacters(in: .whitespacesAndNewlines)
        let fallbackName = raw.id?.trimmingCharacters(in: .whitespacesAndNewlines)
        let name = (cleanedName?.isEmpty == false ? cleanedName : nil)
            ?? (fallbackName?.isEmpty == false ? fallbackName : nil)
            ?? "LiveChessCloud Broadcast"

        return BroadcastTournament(
            provider: .livechesscloud,
            id: id,
            name: name,
            location: nonEmpty(raw.location),
            country: nonEmpty(raw.country),
            timeControl: nonEmpty(raw.timecontrol),
            rounds: rounds
        )
    }

    public static func fetchRound(
        broadcastID: String,
        roundNumber: Int,
        session: URLSession = .shared
    ) async throws -> [BroadcastPairing] {
        guard let id = parseID(broadcastID) else {
            throw LiveBroadcastError.invalidBroadcastID
        }
        guard let url = URL(string: "\(baseURL)/\(id)/round-\(roundNumber)/index.json") else {
            throw LiveBroadcastError.invalidBroadcastID
        }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.httpMethod = "GET"

        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw LiveBroadcastError.invalidResponse
        }
        guard (200..<300).contains(http.statusCode) else {
            throw LiveBroadcastError.httpError(
                statusCode: http.statusCode,
                context: "Round \(roundNumber) unavailable"
            )
        }

        let raw = try JSONDecoder().decode(RawLccRound.self, from: data)
        return (raw.pairings ?? []).enumerated().map { idx, p in
            BroadcastPairing(
                boardNumber: idx + 1,
                white: parsePlayer(p.white),
                black: parsePlayer(p.black),
                result: normalizeResult(p.result),
                live: p.live ?? false
            )
        }
    }

    public static func pollGame(
        broadcastID: String,
        roundNumber: Int,
        boardNumber: Int,
        etag: String? = nil,
        session: URLSession = .shared
    ) async throws -> BroadcastPollResult {
        guard let id = parseID(broadcastID) else {
            throw LiveBroadcastError.invalidBroadcastID
        }
        guard let url = URL(string: "\(baseURL)/\(id)/round-\(roundNumber)/game-\(boardNumber).json?poll") else {
            throw LiveBroadcastError.invalidBroadcastID
        }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.httpMethod = "GET"
        if let etag, !etag.isEmpty {
            request.setValue(etag, forHTTPHeaderField: "If-None-Match")
        }

        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw LiveBroadcastError.invalidResponse
        }
        if http.statusCode == 304 {
            return BroadcastPollResult(notModified: true, snapshot: nil)
        }
        guard (200..<300).contains(http.statusCode) else {
            throw LiveBroadcastError.httpError(
                statusCode: http.statusCode,
                context: "Board \(boardNumber) unavailable"
            )
        }
        let nextEtag = http.value(forHTTPHeaderField: "ETag")
        let snapshot = try parseGameJSON(data, etag: nextEtag)
        return BroadcastPollResult(notModified: false, snapshot: snapshot)
    }

    // MARK: - Helpers & Decodable Schemas

    private static func nonEmpty(_ s: String?) -> String? {
        guard let trimmed = s?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else {
            return nil
        }
        return trimmed
    }

    private static func parsePlayer(_ raw: RawLccPlayer?) -> BroadcastPlayer {
        let fname = nonEmpty(raw?.fname) ?? ""
        let mname = nonEmpty(raw?.mname) ?? ""
        let lname = nonEmpty(raw?.lname) ?? ""
        let parts = [fname, mname, lname].filter { !$0.isEmpty }
        let name = parts.isEmpty ? "Unknown" : parts.joined(separator: " ")
        let shortName: String
        if !fname.isEmpty && !lname.isEmpty, let firstChar = fname.first {
            shortName = "\(firstChar). \(lname)"
        } else if !lname.isEmpty {
            shortName = lname
        } else if !fname.isEmpty {
            shortName = fname
        } else {
            shortName = "Unknown"
        }
        return BroadcastPlayer(
            name: name,
            shortName: shortName,
            title: nonEmpty(raw?.title),
            federation: nonEmpty(raw?.federation),
            fideId: raw?.fideid?.stringValue
        )
    }

    private static func buildGameSnapshot(from raw: RawLccGame, etag: String?) -> BroadcastGameSnapshot {
        var pos = ChessPosition.parse(fen: ChessPosition.startFEN)!
        var records: [MoveRecord] = []
        var whiteClockSec: Int?
        var blackClockSec: Int?

        let rawMoves = raw.moves ?? []
        for (idx, tokenStr) in rawMoves.enumerated() {
            let parsed = parseMoveToken(tokenStr)
            guard !parsed.san.isEmpty else { continue }
            guard let step = pos.makeSANMove(parsed.san) else {
                break
            }
            pos = step.position

            if let rem = parsed.remainingSec {
                if idx % 2 == 0 {
                    whiteClockSec = rem
                } else {
                    blackClockSec = rem
                }
            }

            records.append(
                MoveRecord(
                    id: records.count + 1,
                    san: step.san,
                    uci: step.move.uci,
                    from: step.move.from,
                    to: step.move.to,
                    fen: pos.fen
                )
            )
        }

        if let wClock = raw.clock?.white {
            whiteClockSec = wClock
        }
        if let bClock = raw.clock?.black {
            blackClockSec = bClock
        }

        let live = raw.live ?? false
        let clockRunning: SideColor? = (live && !records.isEmpty)
            ? (records.count % 2 == 0 ? .white : .black)
            : nil

        return BroadcastGameSnapshot(
            live: live,
            result: normalizeResult(raw.result),
            timeline: GameTimeline(
                initialFEN: ChessPosition.startFEN,
                moves: records,
                currentIndex: records.count
            ),
            whiteClockSec: whiteClockSec,
            blackClockSec: blackClockSec,
            clockRunning: clockRunning,
            moveCount: records.count,
            etag: etag
        )
    }

    private struct FlexibleString: Decodable {
        let stringValue: String?

        init(from decoder: Decoder) throws {
            let container = try decoder.singleValueContainer()
            if container.decodeNil() {
                self.stringValue = nil
            } else if let s = try? container.decode(String.self) {
                let trimmed = s.trimmingCharacters(in: .whitespacesAndNewlines)
                self.stringValue = trimmed.isEmpty ? nil : trimmed
            } else if let i = try? container.decode(Int.self) {
                self.stringValue = String(i)
            } else if let d = try? container.decode(Double.self) {
                self.stringValue = String(Int(d))
            } else {
                self.stringValue = nil
            }
        }
    }

    private struct RawLccPlayer: Decodable {
        let fname: String?
        let mname: String?
        let lname: String?
        let title: String?
        let federation: String?
        let fideid: FlexibleString?
    }

    private struct RawLccRoundEntry: Decodable {
        let count: Int?
        let live: Int?
    }

    private struct RawLccTournament: Decodable {
        let id: String?
        let name: String?
        let location: String?
        let country: String?
        let timecontrol: String?
        let rounds: [RawLccRoundEntry]?
    }

    private struct RawLccPairing: Decodable {
        let white: RawLccPlayer?
        let black: RawLccPlayer?
        let result: String?
        let live: Bool?
    }

    private struct RawLccRound: Decodable {
        let pairings: [RawLccPairing]?
    }

    private struct RawLccClock: Decodable {
        let white: Int?
        let black: Int?
    }

    private struct RawLccGame: Decodable {
        let live: Bool?
        let result: String?
        let clock: RawLccClock?
        let moves: [String]?
    }
}
