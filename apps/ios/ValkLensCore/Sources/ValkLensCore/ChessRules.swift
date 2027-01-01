import Foundation

public enum SideColor: String, Codable, Sendable, CaseIterable {
    case white = "w"
    case black = "b"

    public var opposite: SideColor { self == .white ? .black : .white }
    public var label: String { self == .white ? "White" : "Black" }
}

public enum PieceRole: String, Codable, Sendable, CaseIterable {
    case king = "k"
    case queen = "q"
    case rook = "r"
    case bishop = "b"
    case knight = "n"
    case pawn = "p"

    public var uppercaseSymbol: Character {
        Character(rawValue.uppercased())
    }
}

public struct BoardPiece: Equatable, Hashable, Codable, Sendable {
    public let color: SideColor
    public let role: PieceRole

    public init(color: SideColor, role: PieceRole) {
        self.color = color
        self.role = role
    }

    public var fenChar: Character {
        let base = role.rawValue
        return color == .white ? Character(base.uppercased()) : Character(base)
    }

    public init?(fenChar: Character) {
        let lower = String(fenChar).lowercased()
        guard let role = PieceRole(rawValue: lower) else { return nil }
        let color: SideColor = fenChar.isUppercase ? .white : .black
        self.init(color: color, role: role)
    }
}

public struct Square: Equatable, Hashable, Codable, Sendable {
    /// 0 = a .. 7 = h
    public let file: Int
    /// 0 = rank 1 .. 7 = rank 8
    public let rank: Int

    public init?(file: Int, rank: Int) {
        guard (0..<8).contains(file), (0..<8).contains(rank) else { return nil }
        self.file = file
        self.rank = rank
    }

    public init?(algebraic: String) {
        let chars = Array(algebraic.lowercased())
        guard chars.count == 2,
              let fAscii = chars[0].asciiValue,
              let rAscii = chars[1].asciiValue else { return nil }
        let f = Int(fAscii) - Int(Character("a").asciiValue!)
        let r = Int(rAscii) - Int(Character("1").asciiValue!)
        self.init(file: f, rank: r)
    }

    public var algebraic: String {
        let f = UnicodeScalar(Int(Character("a").asciiValue!) + file)!
        let r = UnicodeScalar(Int(Character("1").asciiValue!) + rank)!
        return "\(Character(f))\(Character(r))"
    }

    public var index: Int { rank * 8 + file }
    public var isLight: Bool { (file + rank) % 2 == 1 }
}

public struct ChessMove: Equatable, Hashable, Sendable {
    public let from: Square
    public let to: Square
    public let promotion: PieceRole?

    public init(from: Square, to: Square, promotion: PieceRole? = nil) {
        self.from = from
        self.to = to
        self.promotion = promotion
    }

    public var uci: String {
        "\(from.algebraic)\(to.algebraic)\(promotion?.rawValue ?? "")"
    }

    public init?(uci: String) {
        let s = uci.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard s.count >= 4 else { return nil }
        let fromStr = String(s.prefix(2))
        let toStr = String(s.dropFirst(2).prefix(2))
        guard let from = Square(algebraic: fromStr), let to = Square(algebraic: toStr) else {
            return nil
        }
        var promo: PieceRole? = nil
        if s.count >= 5 {
            let pChar = String(s.dropFirst(4).prefix(1))
            promo = PieceRole(rawValue: pChar)
        }
        self.init(from: from, to: to, promotion: promo)
    }
}

public struct MoveRecord: Equatable, Hashable, Sendable, Identifiable {
    public let id: Int
    public let san: String
    public let uci: String
    public let from: Square
    public let to: Square
    public let fen: String

    public init(id: Int, san: String, uci: String, from: Square, to: Square, fen: String) {
        self.id = id
        self.san = san
        self.uci = uci
        self.from = from
        self.to = to
        self.fen = fen
    }
}

public struct ChessPosition: Equatable, Sendable {
    public static let startFEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
    public static let emptyFEN = "8/8/8/8/8/8/8/8 w - - 0 1"

    /// 64 squares indexed by rank*8 + file (0 = a1, 63 = h8)
    public var board: [BoardPiece?]
    public var turn: SideColor
    public var castling: String
    public var enPassant: Square?
    public var halfmoveClock: Int
    public var fullmoveNumber: Int

    public init(
        board: [BoardPiece?],
        turn: SideColor = .white,
        castling: String = "-",
        enPassant: Square? = nil,
        halfmoveClock: Int = 0,
        fullmoveNumber: Int = 1
    ) {
        self.board = board
        self.turn = turn
        self.castling = castling.isEmpty ? "-" : castling
        self.enPassant = enPassant
        self.halfmoveClock = max(0, halfmoveClock)
        self.fullmoveNumber = max(1, fullmoveNumber)
    }

    public subscript(square: Square) -> BoardPiece? {
        get { board[square.index] }
        set { board[square.index] = newValue }
    }

    public var hasBothKings: Bool {
        var wk = 0
        var bk = 0
        for p in board {
            if let p, p.role == .king {
                if p.color == .white { wk += 1 } else { bk += 1 }
            }
        }
        return wk == 1 && bk == 1
    }

    public var hasPawnsOnBackRanks: Bool {
        for f in 0..<8 {
            if board[f]?.role == .pawn || board[56 + f]?.role == .pawn {
                return true
            }
        }
        return false
    }

    /// Returns a human-readable error if the position is illegal for Stockfish
    /// (missing/extra kings, pawns on rank 1 or 8, or the non-moving side's king in check).
    public var engineValidationError: String? {
        guard hasBothKings else {
            return "Both kings must be on the board to run Stockfish."
        }
        if hasPawnsOnBackRanks {
            return "Illegal position: pawns cannot be on rank 1 or 8."
        }
        let usInCheck = isInCheck(turn)
        let themInCheck = isInCheck(turn.opposite)
        if themInCheck {
            if usInCheck {
                return "Illegal position: both kings are in check."
            }
            return "\(turn.opposite.label)'s king is in check — switch turn to \(turn.opposite.label) to run Stockfish."
        }
        return nil
    }

    /// If the non-moving side's king is in check while the moving side's king is not,
    /// flips side-to-move to the side in check (used right after scanning a board).
    public func resolvingCheckTurn() -> ChessPosition {
        guard hasBothKings else { return self }
        if isInCheck(turn.opposite) && !isInCheck(turn) {
            return withTurn(turn.opposite)
        }
        return self
    }

    public var placementFEN: String {
        var ranks: [String] = []
        for r in stride(from: 7, through: 0, by: -1) {
            var row = ""
            var empty = 0
            for f in 0..<8 {
                if let piece = board[r * 8 + f] {
                    if empty > 0 {
                        row += "\(empty)"
                        empty = 0
                    }
                    row.append(piece.fenChar)
                } else {
                    empty += 1
                }
            }
            if empty > 0 { row += "\(empty)" }
            ranks.append(row)
        }
        return ranks.joined(separator: "/")
    }

    public var fen: String {
        let epStr = enPassant?.algebraic ?? "-"
        return "\(placementFEN) \(turn.rawValue) \(castling) \(epStr) \(halfmoveClock) \(fullmoveNumber)"
    }

    public static func inferCastling(board: [BoardPiece?]) -> String {
        var rights = ""
        if board[4] == BoardPiece(color: .white, role: .king) {
            if board[7] == BoardPiece(color: .white, role: .rook) { rights.append("K") }
            if board[0] == BoardPiece(color: .white, role: .rook) { rights.append("Q") }
        }
        if board[60] == BoardPiece(color: .black, role: .king) {
            if board[63] == BoardPiece(color: .black, role: .rook) { rights.append("k") }
            if board[56] == BoardPiece(color: .black, role: .rook) { rights.append("q") }
        }
        return rights.isEmpty ? "-" : rights
    }

    public static func parse(fen input: String, defaultTurn: SideColor = .white) -> ChessPosition? {
        let parts = input.trimmingCharacters(in: .whitespacesAndNewlines)
            .split(whereSeparator: { $0.isWhitespace })
            .map(String.init)
        guard let placement = parts.first, !placement.isEmpty else { return nil }

        let rankStrings = placement.split(separator: "/")
        guard rankStrings.count == 8 else { return nil }

        var board = Array<BoardPiece?>(repeating: nil, count: 64)
        for (idx, rankStr) in rankStrings.enumerated() {
            let r = 7 - idx
            var f = 0
            for ch in rankStr {
                if let digit = ch.wholeNumberValue, (1...8).contains(digit) {
                    f += digit
                } else if let piece = BoardPiece(fenChar: ch) {
                    guard f < 8 else { return nil }
                    board[r * 8 + f] = piece
                    f += 1
                } else {
                    return nil
                }
            }
            guard f == 8 else { return nil }
        }

        let turn: SideColor
        if parts.count >= 2 {
            if parts[1] == "w" { turn = .white }
            else if parts[1] == "b" { turn = .black }
            else { return nil }
        } else {
            turn = defaultTurn
        }

        let inferred = inferCastling(board: board)
        let castling: String
        if parts.count >= 3 {
            let raw = parts[2]
            if raw == "-" {
                castling = "-"
            } else {
                let validChars = Set("KQkq")
                guard raw.allSatisfy({ validChars.contains($0) }) else { return nil }
                let filtered = raw.filter { inferred.contains($0) }
                castling = filtered.isEmpty ? "-" : filtered
            }
        } else {
            castling = inferred
        }

        let ep: Square?
        if parts.count >= 4, parts[3] != "-" {
            ep = Square(algebraic: parts[3])
        } else {
            ep = nil
        }

        let halfmove = parts.count >= 5 ? (Int(parts[4]) ?? 0) : 0
        let fullmove = parts.count >= 6 ? max(1, Int(parts[5]) ?? 1) : 1

        return ChessPosition(
            board: board,
            turn: turn,
            castling: castling,
            enPassant: ep,
            halfmoveClock: halfmove,
            fullmoveNumber: fullmove
        )
    }

    public func withTurn(_ nextTurn: SideColor) -> ChessPosition {
        var copy = self
        copy.turn = nextTurn
        copy.enPassant = nil
        return copy
    }

    public func rotated180() -> ChessPosition {
        var rotated = Array<BoardPiece?>(repeating: nil, count: 64)
        for r in 0..<8 {
            for f in 0..<8 {
                rotated[(7 - r) * 8 + (7 - f)] = board[r * 8 + f]
            }
        }
        return ChessPosition(
            board: rotated,
            turn: turn,
            castling: ChessPosition.inferCastling(board: rotated),
            enPassant: nil,
            halfmoveClock: 0,
            fullmoveNumber: fullmoveNumber
        )
    }

    public func sanitizedCastling() -> String {
        let inferred = ChessPosition.inferCastling(board: board)
        if castling == "-" { return "-" }
        let kept = castling.filter { inferred.contains($0) }
        return kept.isEmpty ? "-" : kept
    }

    public var availableCastlingRights: String {
        ChessPosition.inferCastling(board: board)
    }

    public func togglingCastlingRight(_ right: Character) -> ChessPosition {
        var copy = self
        let available = copy.availableCastlingRights
        var set = Set(copy.castling == "-" ? [] : Array(copy.castling))
        if set.contains(right) {
            set.remove(right)
        } else if available.contains(right) {
            set.insert(right)
        }
        let ordered = Array("KQkq").filter { set.contains($0) && available.contains($0) }
        copy.castling = ordered.isEmpty ? "-" : String(ordered)
        return copy
    }

    public var validEnPassantSquares: [Square] {
        var out: [Square] = []
        for f in 0..<8 {
            if turn == .white {
                // Black pawn on rank 5 (index 4), ranks 6 & 7 (indices 5 & 6) empty
                if let pSq = Square(file: f, rank: 4),
                   let epSq = Square(file: f, rank: 5),
                   let startSq = Square(file: f, rank: 6),
                   board[pSq.index] == BoardPiece(color: .black, role: .pawn),
                   board[epSq.index] == nil,
                   board[startSq.index] == nil {
                    out.append(epSq)
                }
            } else {
                // White pawn on rank 4 (index 3), ranks 3 & 2 (indices 2 & 1) empty
                if let pSq = Square(file: f, rank: 3),
                   let epSq = Square(file: f, rank: 2),
                   let startSq = Square(file: f, rank: 1),
                   board[pSq.index] == BoardPiece(color: .white, role: .pawn),
                   board[epSq.index] == nil,
                   board[startSq.index] == nil {
                    out.append(epSq)
                }
            }
        }
        return out
    }

    public func withEnPassant(_ square: Square?) -> ChessPosition {
        var copy = self
        if let sq = square {
            let expectedRank = turn == .black ? 2 : 5
            copy.enPassant = (sq.rank == expectedRank) ? sq : nil
        } else {
            copy.enPassant = nil
        }
        return copy
    }

    // MARK: - Attack & Legal Move Generation

    public func kingSquare(for color: SideColor) -> Square? {
        for idx in 0..<64 {
            if board[idx] == BoardPiece(color: color, role: .king) {
                return Square(file: idx % 8, rank: idx / 8)
            }
        }
        return nil
    }

    public func isSquareAttacked(_ target: Square, by attacker: SideColor) -> Bool {
        // Pawn attacks
        let pawnRank = attacker == .white ? target.rank - 1 : target.rank + 1
        for df in [-1, 1] {
            if let sq = Square(file: target.file + df, rank: pawnRank),
               board[sq.index] == BoardPiece(color: attacker, role: .pawn) {
                return true
            }
        }

        // Knight attacks
        let knightOffsets = [(-2, -1), (-2, 1), (-1, -2), (-1, 2), (1, -2), (1, 2), (2, -1), (2, 1)]
        for (df, dr) in knightOffsets {
            if let sq = Square(file: target.file + df, rank: target.rank + dr),
               board[sq.index] == BoardPiece(color: attacker, role: .knight) {
                return true
            }
        }

        // King attacks
        for df in -1...1 {
            for dr in -1...1 where !(df == 0 && dr == 0) {
                if let sq = Square(file: target.file + df, rank: target.rank + dr),
                   board[sq.index] == BoardPiece(color: attacker, role: .king) {
                    return true
                }
            }
        }

        // Sliding orthogonal (rook / queen)
        let ortho = [(1, 0), (-1, 0), (0, 1), (0, -1)]
        for (df, dr) in ortho {
            var f = target.file + df
            var r = target.rank + dr
            while let sq = Square(file: f, rank: r) {
                if let p = board[sq.index] {
                    if p.color == attacker && (p.role == .rook || p.role == .queen) { return true }
                    break
                }
                f += df
                r += dr
            }
        }

        // Sliding diagonal (bishop / queen)
        let diag = [(1, 1), (1, -1), (-1, 1), (-1, -1)]
        for (df, dr) in diag {
            var f = target.file + df
            var r = target.rank + dr
            while let sq = Square(file: f, rank: r) {
                if let p = board[sq.index] {
                    if p.color == attacker && (p.role == .bishop || p.role == .queen) { return true }
                    break
                }
                f += df
                r += dr
            }
        }

        return false
    }

    public func isInCheck(_ color: SideColor) -> Bool {
        guard let kingSq = kingSquare(for: color) else { return false }
        return isSquareAttacked(kingSq, by: color.opposite)
    }

    public func legalMoves() -> [ChessMove] {
        guard hasBothKings else { return [] }
        var pseudo: [ChessMove] = []

        for idx in 0..<64 {
            guard let piece = board[idx], piece.color == turn else { continue }
            guard let from = Square(file: idx % 8, rank: idx / 8) else { continue }

            switch piece.role {
            case .pawn:
                let dir = turn == .white ? 1 : -1
                let startRank = turn == .white ? 1 : 6
                let promoRank = turn == .white ? 7 : 0

                if let oneStep = Square(file: from.file, rank: from.rank + dir),
                   board[oneStep.index] == nil {
                    if oneStep.rank == promoRank {
                        for p in [PieceRole.queen, .rook, .bishop, .knight] {
                            pseudo.append(ChessMove(from: from, to: oneStep, promotion: p))
                        }
                    } else {
                        pseudo.append(ChessMove(from: from, to: oneStep))
                        if from.rank == startRank,
                           let twoStep = Square(file: from.file, rank: from.rank + 2 * dir),
                           board[twoStep.index] == nil {
                            pseudo.append(ChessMove(from: from, to: twoStep))
                        }
                    }
                }

                for df in [-1, 1] {
                    guard let capSq = Square(file: from.file + df, rank: from.rank + dir) else { continue }
                    let isEnemy = board[capSq.index]?.color == turn.opposite
                    let isEP = (capSq == enPassant)
                    if isEnemy || isEP {
                        if capSq.rank == promoRank {
                            for p in [PieceRole.queen, .rook, .bishop, .knight] {
                                pseudo.append(ChessMove(from: from, to: capSq, promotion: p))
                            }
                        } else {
                            pseudo.append(ChessMove(from: from, to: capSq))
                        }
                    }
                }

            case .knight:
                for (df, dr) in [(-2, -1), (-2, 1), (-1, -2), (-1, 2), (1, -2), (1, 2), (2, -1), (2, 1)] {
                    guard let to = Square(file: from.file + df, rank: from.rank + dr) else { continue }
                    if board[to.index]?.color != turn {
                        pseudo.append(ChessMove(from: from, to: to))
                    }
                }

            case .bishop, .rook, .queen:
                var dirs: [(Int, Int)] = []
                if piece.role == .bishop || piece.role == .queen {
                    dirs.append(contentsOf: [(1, 1), (1, -1), (-1, 1), (-1, -1)])
                }
                if piece.role == .rook || piece.role == .queen {
                    dirs.append(contentsOf: [(1, 0), (-1, 0), (0, 1), (0, -1)])
                }
                for (df, dr) in dirs {
                    var f = from.file + df
                    var r = from.rank + dr
                    while let to = Square(file: f, rank: r) {
                        if let occupant = board[to.index] {
                            if occupant.color != turn {
                                pseudo.append(ChessMove(from: from, to: to))
                            }
                            break
                        }
                        pseudo.append(ChessMove(from: from, to: to))
                        f += df
                        r += dr
                    }
                }

            case .king:
                for df in -1...1 {
                    for dr in -1...1 where !(df == 0 && dr == 0) {
                        guard let to = Square(file: from.file + df, rank: from.rank + dr) else { continue }
                        if board[to.index]?.color != turn {
                            pseudo.append(ChessMove(from: from, to: to))
                        }
                    }
                }
                // Castling
                let homeRank = turn == .white ? 0 : 7
                if from.file == 4 && from.rank == homeRank && !isInCheck(turn) {
                    let ksChar: Character = turn == .white ? "K" : "k"
                    let qsChar: Character = turn == .white ? "Q" : "q"
                    if castling.contains(ksChar),
                       let fSq = Square(file: 5, rank: homeRank),
                       let gSq = Square(file: 6, rank: homeRank),
                       let hSq = Square(file: 7, rank: homeRank),
                       board[fSq.index] == nil,
                       board[gSq.index] == nil,
                       board[hSq.index] == BoardPiece(color: turn, role: .rook),
                       !isSquareAttacked(fSq, by: turn.opposite),
                       !isSquareAttacked(gSq, by: turn.opposite) {
                        pseudo.append(ChessMove(from: from, to: gSq))
                    }
                    if castling.contains(qsChar),
                       let dSq = Square(file: 3, rank: homeRank),
                       let cSq = Square(file: 2, rank: homeRank),
                       let bSq = Square(file: 1, rank: homeRank),
                       let aSq = Square(file: 0, rank: homeRank),
                       board[dSq.index] == nil,
                       board[cSq.index] == nil,
                       board[bSq.index] == nil,
                       board[aSq.index] == BoardPiece(color: turn, role: .rook),
                       !isSquareAttacked(dSq, by: turn.opposite),
                       !isSquareAttacked(cSq, by: turn.opposite) {
                        pseudo.append(ChessMove(from: from, to: cSq))
                    }
                }
            }
        }

        return pseudo.filter { move in
            let next = applyUnchecked(move)
            return !next.isInCheck(turn)
        }
    }

    public func legalDestinations(from square: Square) -> Set<Square> {
        Set(legalMoves().filter { $0.from == square }.map(\.to))
    }

    public func isPromotionMove(from: Square, to: Square) -> Bool {
        legalMoves().contains { $0.from == from && $0.to == to && $0.promotion != nil }
    }

    public var checkedKingSquare: Square? {
        guard hasBothKings, isInCheck(turn) else { return nil }
        return kingSquare(for: turn)
    }

    /// Null-move (opponent-to-move) position for Dedicated Threat Mode; nil when in check or illegal.
    public var threatPosition: ChessPosition? {
        guard engineValidationError == nil, !isInCheck(turn) else { return nil }
        let flipped = withTurn(turn.opposite)
        guard flipped.engineValidationError == nil else { return nil }
        return flipped
    }

    public func applyUnchecked(_ move: ChessMove) -> ChessPosition {
        var next = self
        guard let moving = next.board[move.from.index] else { return next }
        let captured = next.board[move.to.index]

        next.board[move.from.index] = nil

        // En passant capture
        if moving.role == .pawn && move.to == enPassant && captured == nil {
            if let epCap = Square(file: move.to.file, rank: move.from.rank) {
                next.board[epCap.index] = nil
            }
        }

        // Castling rook shift
        if moving.role == .king && abs(move.to.file - move.from.file) == 2 {
            let rank = move.from.rank
            if move.to.file == 6 {
                let hSq = Square(file: 7, rank: rank)!
                let fSq = Square(file: 5, rank: rank)!
                next.board[fSq.index] = next.board[hSq.index]
                next.board[hSq.index] = nil
            } else if move.to.file == 2 {
                let aSq = Square(file: 0, rank: rank)!
                let dSq = Square(file: 3, rank: rank)!
                next.board[dSq.index] = next.board[aSq.index]
                next.board[aSq.index] = nil
            }
        }

        // Promotion
        if moving.role == .pawn, let promo = move.promotion {
            next.board[move.to.index] = BoardPiece(color: moving.color, role: promo)
        } else {
            next.board[move.to.index] = moving
        }

        // Update castling rights
        var rights = next.castling == "-" ? "" : next.castling
        if moving.role == .king {
            rights.removeAll { moving.color == .white ? ($0 == "K" || $0 == "Q") : ($0 == "k" || $0 == "q") }
        }
        if move.from == Square(file: 0, rank: 0) || move.to == Square(file: 0, rank: 0) { rights.removeAll { $0 == "Q" } }
        if move.from == Square(file: 7, rank: 0) || move.to == Square(file: 7, rank: 0) { rights.removeAll { $0 == "K" } }
        if move.from == Square(file: 0, rank: 7) || move.to == Square(file: 0, rank: 7) { rights.removeAll { $0 == "q" } }
        if move.from == Square(file: 7, rank: 7) || move.to == Square(file: 7, rank: 7) { rights.removeAll { $0 == "k" } }
        next.castling = rights.isEmpty ? "-" : rights

        // Update en passant square
        if moving.role == .pawn && abs(move.to.rank - move.from.rank) == 2 {
            next.enPassant = Square(file: move.from.file, rank: (move.from.rank + move.to.rank) / 2)
        } else {
            next.enPassant = nil
        }

        // Clocks & turn
        if moving.role == .pawn || captured != nil {
            next.halfmoveClock = 0
        } else {
            next.halfmoveClock += 1
        }
        if turn == .black {
            next.fullmoveNumber += 1
        }
        next.turn = turn.opposite
        return next
    }

    public func makeMove(_ move: ChessMove) -> (position: ChessPosition, san: String)? {
        let allLegal = legalMoves()
        let matched: ChessMove?
        if let promo = move.promotion {
            matched = allLegal.first { $0.from == move.from && $0.to == move.to && $0.promotion == promo }
        } else {
            matched = allLegal.first { $0.from == move.from && $0.to == move.to && ($0.promotion == nil || $0.promotion == .queen) }
        }
        guard let legal = matched else { return nil }
        let san = formatSAN(for: legal, allLegal: allLegal)
        let next = applyUnchecked(legal)
        return (next, san)
    }

    public func formatSAN(for move: ChessMove, allLegal: [ChessMove]) -> String {
        guard let moving = board[move.from.index] else { return move.uci }
        let isCapture = board[move.to.index] != nil || (moving.role == .pawn && move.to == enPassant)

        var san = ""
        if moving.role == .king && abs(move.to.file - move.from.file) == 2 {
            san = move.to.file == 6 ? "O-O" : "O-O-O"
        } else if moving.role == .pawn {
            if isCapture {
                san.append(move.from.algebraic.first!)
                san.append("x")
            }
            san += move.to.algebraic
            if let promo = move.promotion {
                san.append("=")
                san.append(promo.uppercaseSymbol)
            }
        } else {
            san.append(moving.role.uppercaseSymbol)
            let ambiguous = allLegal.filter {
                $0.from != move.from &&
                $0.to == move.to &&
                board[$0.from.index] == moving
            }
            if !ambiguous.isEmpty {
                let sameFile = ambiguous.contains { $0.from.file == move.from.file }
                let sameRank = ambiguous.contains { $0.from.rank == move.from.rank }
                if !sameFile {
                    san.append(move.from.algebraic.first!)
                } else if !sameRank {
                    san.append(move.from.algebraic.last!)
                } else {
                    san += move.from.algebraic
                }
            }
            if isCapture { san.append("x") }
            san += move.to.algebraic
        }

        let after = applyUnchecked(move)
        if after.isInCheck(after.turn) {
            san.append(after.legalMoves().isEmpty ? "#" : "+")
        }
        return san
    }

    public func makeSANMove(_ rawSan: String) -> (position: ChessPosition, move: ChessMove, san: String)? {
        let cleaned = rawSan
            .replacingOccurrences(of: "+", with: "")
            .replacingOccurrences(of: "#", with: "")
            .replacingOccurrences(of: "!", with: "")
            .replacingOccurrences(of: "?", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)

        let allLegal = legalMoves()
        for move in allLegal {
            let formatted = formatSAN(for: move, allLegal: allLegal)
            let normFormatted = formatted
                .replacingOccurrences(of: "+", with: "")
                .replacingOccurrences(of: "#", with: "")
            if normFormatted == cleaned {
                return (applyUnchecked(move), move, formatted)
            }
        }
        return nil
    }
}

// MARK: - Timeline, PGN & Exports

public struct GameTimeline: Equatable, Sendable {
    public let initialFEN: String
    public let moves: [MoveRecord]
    public var currentIndex: Int

    public init(initialFEN: String, moves: [MoveRecord] = [], currentIndex: Int = 0) {
        self.initialFEN = initialFEN
        self.moves = moves
        self.currentIndex = min(max(0, currentIndex), moves.count)
    }

    public var currentFEN: String {
        guard currentIndex > 0, currentIndex <= moves.count else { return initialFEN }
        return moves[currentIndex - 1].fen
    }

    public var currentPosition: ChessPosition {
        ChessPosition.parse(fen: currentFEN) ?? ChessPosition.parse(fen: ChessPosition.startFEN)!
    }

    public var lastMove: (Square, Square)? {
        guard currentIndex > 0, currentIndex <= moves.count else { return nil }
        let m = moves[currentIndex - 1]
        return (m.from, m.to)
    }

    public func playing(from: Square, to: Square, promotion: PieceRole? = nil) -> GameTimeline? {
        guard let pos = ChessPosition.parse(fen: currentFEN),
              let result = pos.makeMove(ChessMove(from: from, to: to, promotion: promotion)) else {
            return nil
        }
        let prefix = Array(moves.prefix(currentIndex))
        let record = MoveRecord(
            id: prefix.count + 1,
            san: result.san,
            uci: ChessMove(from: from, to: to, promotion: pos[from]?.role == .pawn && (to.rank == 0 || to.rank == 7) ? (promotion ?? .queen) : nil).uci,
            from: from,
            to: to,
            fen: result.position.fen
        )
        let nextMoves = prefix + [record]
        return GameTimeline(initialFEN: initialFEN, moves: nextMoves, currentIndex: nextMoves.count)
    }

    public func playingUCISequence(_ uciMoves: [String]) -> GameTimeline? {
        guard !uciMoves.isEmpty else { return nil }
        var next = self
        var moved = false
        for uci in uciMoves {
            guard let move = ChessMove(uci: uci),
                  let advanced = next.playing(from: move.from, to: move.to, promotion: move.promotion) else {
                break
            }
            next = advanced
            moved = true
        }
        return moved ? next : nil
    }

    public func toPGN() -> String {
        var headers: [String] = []
        if initialFEN != ChessPosition.startFEN {
            headers.append("[SetUp \"1\"]")
            headers.append("[FEN \"\(initialFEN)\"]")
        }

        let startPos = ChessPosition.parse(fen: initialFEN)
        var moveNumber = startPos?.fullmoveNumber ?? 1
        var turn = startPos?.turn ?? .white
        var tokens: [String] = []

        for (idx, m) in moves.enumerated() {
            if turn == .white {
                tokens.append("\(moveNumber). \(m.san)")
                turn = .black
            } else {
                if idx == 0 {
                    tokens.append("\(moveNumber)... \(m.san)")
                } else {
                    tokens.append(m.san)
                }
                moveNumber += 1
                turn = .white
            }
        }

        let body = tokens.isEmpty ? "*" : "\(tokens.joined(separator: " ")) *"
        return headers.isEmpty ? body : "\(headers.joined(separator: "\n"))\n\(body)"
    }

    public static func fromPGN(_ pgn: String) -> GameTimeline? {
        let trimmed = pgn.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        var initialFEN = ChessPosition.startFEN
        let lines = trimmed.components(separatedBy: .newlines)
        var bodyLines: [String] = []
        for line in lines {
            let l = line.trimmingCharacters(in: .whitespaces)
            if l.hasPrefix("[") && l.hasSuffix("]") {
                if l.hasPrefix("[FEN \"") {
                    let extracted = l.dropFirst(6).dropLast(2)
                    if let parsed = ChessPosition.parse(fen: String(extracted)) {
                        initialFEN = parsed.fen
                    } else {
                        return nil
                    }
                }
            } else {
                bodyLines.append(l)
            }
        }

        var body = bodyLines.joined(separator: " ")
        // Strip comments {...}
        while let start = body.firstIndex(of: "{"), let end = body.firstIndex(of: "}"), start < end {
            body.removeSubrange(start...end)
        }

        let rawTokens = body.split(whereSeparator: { $0.isWhitespace }).map(String.init)
        guard var pos = ChessPosition.parse(fen: initialFEN) else { return nil }
        var records: [MoveRecord] = []

        for token in rawTokens {
            if token == "*" || token == "1-0" || token == "0-1" || token == "1/2-1/2" { break }
            // Strip leading move numbers like "1." or "12..."
            let stripped: String
            if let dotIdx = token.lastIndex(of: ".") {
                stripped = String(token[token.index(after: dotIdx)...])
            } else {
                stripped = token
            }
            if stripped.isEmpty { continue }
            guard let res = pos.makeSANMove(stripped) else { return nil }
            pos = res.position
            records.append(MoveRecord(
                id: records.count + 1,
                san: res.san,
                uci: res.move.uci,
                from: res.move.from,
                to: res.move.to,
                fen: pos.fen
            ))
        }

        return GameTimeline(initialFEN: initialFEN, moves: records, currentIndex: records.count)
    }

    public static func uciLineToSAN(fen: String, uciMoves: [String], maxMoves: Int = 7) -> [String] {
        guard var pos = ChessPosition.parse(fen: fen), pos.hasBothKings else {
            return Array(uciMoves.prefix(maxMoves))
        }
        var out: [String] = []
        for uci in uciMoves.prefix(maxMoves) {
            guard let move = ChessMove(uci: uci),
                  let res = pos.makeMove(move) else { break }
            out.append(res.san)
            pos = res.position
        }
        return out
    }
}

public enum ExportLinks {
    public static func lichessAnalysisURL(fen: String, orientation: SideColor = .white) -> URL? {
        let encoded = fen.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: " ", with: "_")
        let color = orientation == .white ? "white" : "black"
        return URL(string: "https://lichess.org/analysis/standard/\(encoded)?color=\(color)")
    }

    public static func chessComAnalysisURL(fen: String, orientation: SideColor = .white) -> URL? {
        var comps = URLComponents(string: "https://www.chess.com/analysis")
        var items = [URLQueryItem(name: "fen", value: fen.trimmingCharacters(in: .whitespacesAndNewlines))]
        if orientation == .black {
            items.append(URLQueryItem(name: "flip", value: "true"))
        }
        comps?.queryItems = items
        return comps?.url
    }
}
