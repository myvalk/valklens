import SwiftUI
import ValkLensCore

public enum BoardEditorTool: Equatable {
    case move
    case erase
    case piece(BoardPiece)
}

private struct PendingPromotion: Equatable {
    let from: Square
    let to: Square
    let color: SideColor
}

public struct ChessboardView: View {
    public let position: ChessPosition
    public let orientation: SideColor
    public let lastMove: (Square, Square)?
    public let lowConfidenceSquares: Set<Square>
    public let editMode: Bool
    public let showArrows: Bool
    public let threatMode: Bool
    public let engineLines: [EngineLine]
    public let palette: ValkPalette
    public let onPlayMove: (Square, Square, PieceRole?) -> Void
    public let onEditPosition: (ChessPosition) -> Void

    @State private var selectedSquare: Square?
    @State private var editorTool: BoardEditorTool = .move
    @State private var dragOrigin: Square?
    @State private var dragLocation: CGPoint?
    @State private var isDragging = false
    @State private var pendingPromotion: PendingPromotion?

    private let paletteRoles: [PieceRole] = [.king, .queen, .rook, .bishop, .knight, .pawn]
    private let promotionRoles: [PieceRole] = [.queen, .rook, .bishop, .knight]

    public init(
        position: ChessPosition,
        orientation: SideColor,
        lastMove: (Square, Square)?,
        lowConfidenceSquares: Set<Square> = [],
        editMode: Bool,
        showArrows: Bool,
        threatMode: Bool = false,
        engineLines: [EngineLine],
        palette: ValkPalette,
        onPlayMove: @escaping (Square, Square, PieceRole?) -> Void,
        onEditPosition: @escaping (ChessPosition) -> Void
    ) {
        self.position = position
        self.orientation = orientation
        self.lastMove = lastMove
        self.lowConfidenceSquares = lowConfidenceSquares
        self.editMode = editMode
        self.showArrows = showArrows
        self.threatMode = threatMode
        self.engineLines = engineLines
        self.palette = palette
        self.onPlayMove = onPlayMove
        self.onEditPosition = onEditPosition
    }

    private var activeDestinations: Set<Square> {
        guard !editMode, let origin = dragOrigin ?? selectedSquare else { return [] }
        return position.legalDestinations(from: origin)
    }

    public var body: some View {
        VStack(spacing: 0) {
            GeometryReader { geo in
                let boardSize = min(geo.size.width, geo.size.height)
                let sqSize = boardSize / 8.0

                ZStack(alignment: .topLeading) {
                    // 8x8 Squares & Pieces
                    VStack(spacing: 0) {
                        ForEach(0..<8, id: \.self) { row in
                            HStack(spacing: 0) {
                                ForEach(0..<8, id: \.self) { col in
                                    let sq = squareAt(row: row, col: col)
                                    squareCell(sq: sq, row: row, col: col, size: sqSize)
                                }
                            }
                        }
                    }

                    // Best-Move Arrows Overlay
                    if !editMode && showArrows && !engineLines.isEmpty {
                        arrowsCanvas(boardSize: boardSize, sqSize: sqSize)
                            .allowsHitTesting(false)
                    }

                    // Lifted Drag Piece Ghost
                    if isDragging,
                       let origin = dragOrigin,
                       let piece = position[origin],
                       let loc = dragLocation {
                        ChessPieceView(piece: piece)
                            .frame(width: sqSize * 1.12, height: sqSize * 1.12)
                            .position(loc)
                            .shadow(color: .black.opacity(0.32), radius: 5, y: 3)
                            .allowsHitTesting(false)
                    }

                    // Inline Pawn Promotion Picker (Q / R / B / N)
                    if let promo = pendingPromotion {
                        promotionOverlay(promo: promo, boardSize: boardSize, sqSize: sqSize)
                    }
                }
                .frame(width: boardSize, height: boardSize)
                .clipShape(RoundedRectangle(cornerRadius: 4))
                .overlay(
                    RoundedRectangle(cornerRadius: 4)
                        .stroke(palette.outlineVariant, lineWidth: 1)
                )
                .contentShape(Rectangle())
                .gesture(
                    DragGesture(minimumDistance: 0, coordinateSpace: .local)
                        .onChanged { value in
                            guard pendingPromotion == nil else { return }
                            handleGestureChange(value: value, boardSize: boardSize)
                        }
                        .onEnded { value in
                            guard pendingPromotion == nil else { return }
                            handleGestureEnd(value: value, boardSize: boardSize)
                        }
                )
            }
            .aspectRatio(1, contentMode: .fit)
            .onChange(of: position.fen) { _, _ in
                pendingPromotion = nil
            }
            .onChange(of: editMode) { _, _ in
                pendingPromotion = nil
            }

            if editMode {
                editorPalette
            }
        }
    }

    @ViewBuilder
    private func squareCell(sq: Square, row: Int, col: Int, size: CGFloat) -> some View {
        let isLight = sq.isLight
        let isLast = lastMove.map { $0.0 == sq || $0.1 == sq } ?? false
        let isSel = !editMode && selectedSquare == sq
        let isCheck = !editMode && position.checkedKingSquare == sq
        let isLowConf = !editMode && lowConfidenceSquares.contains(sq)
        let isDest = activeDestinations.contains(sq)
        let piece = position[sq]
        let isGhosted = isDragging && dragOrigin == sq

        ZStack {
            (isLight ? palette.boardLight : palette.boardDark)

            if isLast {
                Color(red: 155/255, green: 199/255, blue: 0/255, opacity: 0.41)
            }
            if isCheck {
                RadialGradient(
                    gradient: Gradient(colors: [
                        Color(red: 235/255, green: 30/255, blue: 30/255, opacity: 0.85),
                        Color(red: 200/255, green: 15/255, blue: 15/255, opacity: 0.45),
                        Color(red: 169/255, green: 0/255, blue: 0/255, opacity: 0.0),
                    ]),
                    center: .center,
                    startRadius: 0,
                    endRadius: size * 0.56
                )
            }
            if isSel {
                Color(red: 20/255, green: 85/255, blue: 30/255, opacity: 0.50)
            }

            if col == 0 {
                Text("\(sq.rank + 1)")
                    .font(ValkFont.mono(9))
                    .foregroundStyle(isLight ? Color(hex: 0x484848, opacity: 0.78) : Color(hex: 0xF0D9B5, opacity: 0.92))
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .padding(.top, 2)
                    .padding(.leading, 3)
            }

            if row == 7 {
                Text(String(sq.algebraic.prefix(1)))
                    .font(ValkFont.mono(9))
                    .foregroundStyle(isLight ? Color(hex: 0x484848, opacity: 0.78) : Color(hex: 0xF0D9B5, opacity: 0.92))
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
                    .padding(.bottom, 2)
                    .padding(.trailing, 3)
            }

            if isDest {
                if piece != nil {
                    Circle()
                        .stroke(Color(red: 20/255, green: 85/255, blue: 0/255, opacity: 0.35), lineWidth: max(2.5, size * 0.085))
                        .padding(size * 0.04)
                } else {
                    Circle()
                        .fill(Color(red: 20/255, green: 85/255, blue: 30/255, opacity: 0.45))
                        .frame(width: size * 0.28, height: size * 0.28)
                }
            }

            if let piece {
                ChessPieceView(piece: piece)
                    .padding(size * 0.02)
                    .opacity(isGhosted ? 0.28 : 1.0)
            }

            if isLowConf {
                Rectangle()
                    .fill(Color(hex: 0xD97706, opacity: 0.20))
                    .overlay(
                        Rectangle()
                            .strokeBorder(Color(hex: 0xD97706), lineWidth: 2.5)
                    )
                    .allowsHitTesting(false)
            }
        }
        .frame(width: size, height: size)
    }

    @ViewBuilder
    private func promotionOverlay(promo: PendingPromotion, boardSize: CGFloat, sqSize: CGFloat) -> some View {
        let col = orientation == .white ? promo.to.file : 7 - promo.to.file
        let anchorTop = (promo.color == .white && orientation == .white) ||
                        (promo.color == .black && orientation == .black)
        let roles = anchorTop ? promotionRoles : promotionRoles.reversed()
        let colHeight = sqSize * 4
        let originY: CGFloat = anchorTop ? 0 : (boardSize - colHeight)

        ZStack(alignment: .topLeading) {
            Color.black.opacity(0.36)
                .frame(width: boardSize, height: boardSize)
                .onTapGesture {
                    pendingPromotion = nil
                }

            VStack(spacing: 0) {
                ForEach(Array(roles.enumerated()), id: \.element) { idx, role in
                    Button {
                        pendingPromotion = nil
                        onPlayMove(promo.from, promo.to, role)
                    } label: {
                        ChessPieceView(piece: BoardPiece(color: promo.color, role: role))
                            .padding(sqSize * 0.08)
                            .frame(width: sqSize, height: sqSize)
                            .background(palette.surfaceLowest)
                            .overlay(alignment: .top) {
                                if idx > 0 {
                                    Rectangle().fill(palette.outlineVariant).frame(height: 1)
                                }
                            }
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Promote to \(role.rawValue)")
                }
            }
            .frame(width: sqSize, height: colHeight)
            .clipShape(RoundedRectangle(cornerRadius: 6))
            .overlay(
                RoundedRectangle(cornerRadius: 6)
                    .stroke(palette.tertiary, lineWidth: 1.5)
            )
            .shadow(color: .black.opacity(0.36), radius: 10, y: 4)
            .offset(x: CGFloat(col) * sqSize, y: originY)
        }
        .frame(width: boardSize, height: boardSize)
    }

    private func lineWinProbabilityForMover(_ line: EngineLine, turn: SideColor) -> Double {
        let sign = turn == .white ? 1.0 : -1.0
        let moverScore = Double(line.scoreValue) * sign
        if line.isMate {
            let plies = Double(min(20, abs(line.scoreValue)))
            return moverScore > 0 ? (0.999 - plies * 0.001) : (0.001 + plies * 0.001)
        }
        let cp = max(-1500.0, min(1500.0, moverScore))
        return 1.0 / (1.0 + exp(-0.0038 * cp))
    }

    private func arrowsCanvas(boardSize: CGFloat, sqSize: CGFloat) -> some View {
        Canvas { context, _ in
            let lines = Array(engineLines.prefix(5))
            guard !lines.isEmpty else { return }

            let evalTurn = threatMode ? position.turn.opposite : position.turn
            let probs = lines.map { lineWinProbabilityForMover($0, turn: evalTurn) }
            let bestProb = probs.max() ?? 0.5
            let arrowColor = threatMode ? Color(hex: 0xC93838) : Color(hex: 0x8B5E34)

            struct StyledArrow {
                let from: CGPoint
                let to: CGPoint
                let opacity: Double
                let strokeWidth: CGFloat
            }

            var styled: [StyledArrow] = []
            for (idx, line) in lines.enumerated() {
                guard let first = line.pv.first,
                      let move = ChessMove(uci: first) else { continue }
                let loss = max(0.0, bestProb - probs[idx])
                let evalFactor = exp(-loss * 4.5)
                let rankFactor: Double = idx == 0 ? 1.0 : max(0.25, 0.86 - Double(idx - 1) * 0.14)
                let weight: Double = idx == 0 ? 1.0 : max(0.0, min(0.92, evalFactor * rankFactor))
                let level = max(0, min(9, Int((weight * 9.0).rounded())))
                let t = Double(level) / 9.0

                let opacity = 0.28 + t * 0.58
                let strokeWidth = sqSize * CGFloat((7.5 + t * 8.0) / 64.0)
                styled.append(
                    StyledArrow(
                        from: centerOf(move.from, sqSize: sqSize),
                        to: centerOf(move.to, sqSize: sqSize),
                        opacity: opacity,
                        strokeWidth: strokeWidth
                    )
                )
            }

            // Draw weaker moves first so the darkest & boldest top move renders cleanly on top
            for arrow in styled.reversed() {
                drawArrow(
                    in: &context,
                    from: arrow.from,
                    to: arrow.to,
                    color: arrowColor,
                    opacity: arrow.opacity,
                    strokeWidth: arrow.strokeWidth
                )
            }
        }
        .frame(width: boardSize, height: boardSize)
    }

    private func drawArrow(
        in context: inout GraphicsContext,
        from: CGPoint,
        to: CGPoint,
        color: Color,
        opacity: Double,
        strokeWidth: CGFloat
    ) {
        let dx = to.x - from.x
        let dy = to.y - from.y
        let len = hypot(dx, dy)
        guard len > 1 else { return }

        let ux = dx / len
        let uy = dy / len
        // Match Chessground's bold arrowhead proportions (markerWidth 4x, length 3x strokeWidth)
        let tipInset = strokeWidth * 0.35
        let tip = CGPoint(x: to.x - ux * tipInset, y: to.y - uy * tipInset)
        let headLen = strokeWidth * 2.55
        let headHalfW = strokeWidth * 1.65
        let shaftEnd = CGPoint(x: tip.x - ux * headLen * 0.85, y: tip.y - uy * headLen * 0.85)

        var layer = context
        layer.opacity = opacity
        layer.drawLayer { ctx in
            var shaft = Path()
            shaft.move(to: from)
            shaft.addLine(to: shaftEnd)
            ctx.stroke(shaft, with: .color(color), style: StrokeStyle(lineWidth: strokeWidth, lineCap: .round))

            let base = CGPoint(x: tip.x - ux * headLen, y: tip.y - uy * headLen)
            let left = CGPoint(x: base.x - uy * headHalfW, y: base.y + ux * headHalfW)
            let right = CGPoint(x: base.x + uy * headHalfW, y: base.y - ux * headHalfW)
            var head = Path()
            head.move(to: tip)
            head.addLine(to: left)
            head.addLine(to: right)
            head.closeSubpath()
            ctx.fill(head, with: .color(color))
        }
    }

    private var editorPalette: some View {
        VStack(spacing: 6) {
            // White row + Hand move tool
            HStack(spacing: 5) {
                paletteButton(selected: editorTool == .move, darkBacking: false) {
                    Image(systemName: "hand.point.up.left")
                        .font(.system(size: 13, weight: .semibold))
                } action: {
                    editorTool = .move
                }

                ForEach(paletteRoles, id: \.self) { role in
                    let p = BoardPiece(color: .white, role: role)
                    paletteButton(selected: editorTool == .piece(p), darkBacking: false) {
                        ChessPieceView(piece: p).padding(3)
                    } action: {
                        editorTool = .piece(p)
                    }
                }
            }

            // Black row + Erase tool
            HStack(spacing: 5) {
                paletteButton(selected: editorTool == .erase, darkBacking: false) {
                    Image(systemName: "xmark")
                        .font(.system(size: 13, weight: .semibold))
                } action: {
                    editorTool = .erase
                }

                ForEach(paletteRoles, id: \.self) { role in
                    let p = BoardPiece(color: .black, role: role)
                    paletteButton(selected: editorTool == .piece(p), darkBacking: true) {
                        ChessPieceView(piece: p).padding(3)
                    } action: {
                        editorTool = .piece(p)
                    }
                }
            }

            // Quick editor actions
            HStack(spacing: 6) {
                editorActionButton("Start pos") {
                    if let start = ChessPosition.parse(fen: ChessPosition.startFEN) {
                        onEditPosition(start)
                    }
                }
                editorActionButton("Clear board") {
                    if let empty = ChessPosition.parse(fen: ChessPosition.emptyFEN) {
                        onEditPosition(empty)
                    }
                }
                editorActionButton("Rotate 180°") {
                    onEditPosition(position.rotated180())
                }
            }
        }
        .padding(.top, 8)
    }

    private func paletteButton<Content: View>(
        selected: Bool,
        darkBacking: Bool,
        @ViewBuilder content: () -> Content,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            content()
                .frame(maxWidth: .infinity)
                .frame(height: 34)
                .background(
                    selected
                        ? palette.tertiary
                        : (darkBacking ? Color(hex: 0xCFC7BA) : palette.surfaceLowest)
                )
                .foregroundStyle(selected ? palette.onTertiary : palette.onSurface)
                .clipShape(RoundedRectangle(cornerRadius: 6))
                .overlay(
                    RoundedRectangle(cornerRadius: 6)
                        .stroke(selected ? palette.tertiary : palette.outlineVariant, lineWidth: 1)
                )
        }
        .buttonStyle(.plain)
    }

    private func editorActionButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(ValkFont.sans(11.5, weight: .semibold))
                .frame(maxWidth: .infinity)
                .padding(.vertical, 6)
                .background(palette.surfaceLowest)
                .foregroundStyle(palette.onSurface)
                .clipShape(RoundedRectangle(cornerRadius: 6))
                .overlay(
                    RoundedRectangle(cornerRadius: 6)
                        .stroke(palette.outlineVariant, lineWidth: 1)
                )
        }
        .buttonStyle(.plain)
    }

    // MARK: - Coordinate & Gesture Mapping

    private func squareAt(row: Int, col: Int) -> Square {
        let f = orientation == .white ? col : 7 - col
        let r = orientation == .white ? 7 - row : row
        return Square(file: f, rank: r)!
    }

    private func pointToSquare(_ pt: CGPoint, boardSize: CGFloat) -> Square? {
        guard pt.x >= 0, pt.y >= 0, pt.x < boardSize, pt.y < boardSize else { return nil }
        let col = min(7, max(0, Int(pt.x / (boardSize / 8.0))))
        let row = min(7, max(0, Int(pt.y / (boardSize / 8.0))))
        return squareAt(row: row, col: col)
    }

    private func centerOf(_ sq: Square, sqSize: CGFloat) -> CGPoint {
        let col = orientation == .white ? sq.file : 7 - sq.file
        let row = orientation == .white ? 7 - sq.rank : sq.rank
        return CGPoint(x: (CGFloat(col) + 0.5) * sqSize, y: (CGFloat(row) + 0.5) * sqSize)
    }

    private func handleGestureChange(value: DragGesture.Value, boardSize: CGFloat) {
        if dragOrigin == nil {
            guard let startSq = pointToSquare(value.startLocation, boardSize: boardSize) else { return }
            if editMode {
                if editorTool == .move, position[startSq] != nil {
                    dragOrigin = startSq
                }
            } else if let p = position[startSq], p.color == position.turn {
                dragOrigin = startSq
            }
        }

        if dragOrigin != nil {
            let movedDist = hypot(value.translation.width, value.translation.height)
            if movedDist > 5 {
                isDragging = true
                dragLocation = value.location
            }
        }
    }

    private func handleGestureEnd(value: DragGesture.Value, boardSize: CGFloat) {
        let targetSq = pointToSquare(value.location, boardSize: boardSize)
        let origin = dragOrigin
        let wasDragging = isDragging

        dragOrigin = nil
        dragLocation = nil
        isDragging = false

        if editMode {
            if wasDragging, let origin {
                var next = position
                let moving = next[origin]
                next[origin] = nil
                if let targetSq, let moving {
                    next[targetSq] = moving
                }
                next.castling = next.sanitizedCastling()
                onEditPosition(next)
                return
            }

            if let tapped = pointToSquare(value.startLocation, boardSize: boardSize) {
                var next = position
                switch editorTool {
                case .move:
                    break
                case .erase:
                    next[tapped] = nil
                case .piece(let p):
                    next[tapped] = (next[tapped] == p) ? nil : p
                }
                next.castling = next.sanitizedCastling()
                onEditPosition(next)
            }
            return
        }

        // Play Mode
        if wasDragging, let origin, let targetSq, targetSq != origin {
            if position.legalDestinations(from: origin).contains(targetSq) {
                selectedSquare = nil
                attemptMove(from: origin, to: targetSq)
            }
            return
        }

        guard let tapped = pointToSquare(value.startLocation, boardSize: boardSize) else { return }
        if let sel = selectedSquare, sel != tapped, position.legalDestinations(from: sel).contains(tapped) {
            selectedSquare = nil
            attemptMove(from: sel, to: tapped)
        } else if let p = position[tapped], p.color == position.turn {
            selectedSquare = (selectedSquare == tapped) ? nil : tapped
        } else {
            selectedSquare = nil
        }
    }

    private func attemptMove(from: Square, to: Square) {
        if position.isPromotionMove(from: from, to: to) {
            pendingPromotion = PendingPromotion(from: from, to: to, color: position.turn)
        } else {
            onPlayMove(from, to, nil)
        }
    }
}
