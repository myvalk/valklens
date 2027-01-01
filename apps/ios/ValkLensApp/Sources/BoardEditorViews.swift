import SwiftUI
import ValkLensCore

extension BoardEditorTool {
    var hintText: String {
        switch self {
        case .move:
            return "Drag pieces freely · drop off-board to remove"
        case .erase:
            return "Tap squares to erase pieces"
        case .piece(let piece):
            let colorName = piece.color == .white ? "White" : "Black"
            let roleName: String
            switch piece.role {
            case .king: roleName = "King"
            case .queen: roleName = "Queen"
            case .rook: roleName = "Rook"
            case .bishop: roleName = "Bishop"
            case .knight: roleName = "Knight"
            case .pawn: roleName = "Pawn"
            }
            return "Tap squares to place \(colorName) \(roleName)"
        }
    }
}

struct BoardEditorPanelView: View {
    let position: ChessPosition
    @Binding var editorTool: BoardEditorTool
    let effectiveScheme: ColorScheme
    let palette: ValkPalette
    let onEditPosition: (ChessPosition) -> Void
    let onSetTurn: (SideColor) -> Void
    let onDone: () -> Void

    private let roles: [PieceRole] = [.king, .queen, .rook, .bishop, .knight, .pawn]
    private let castlingRights: [Character] = ["K", "Q", "k", "q"]

    var body: some View {
        VStack(spacing: 10) {
            paletteCard
            settingsCard
        }
    }

    // MARK: - Card 1: 6x2 Piece Palette + Quick Actions

    private var paletteCard: some View {
        VStack(spacing: 10) {
            VStack(spacing: 6) {
                pieceRow(color: .white)
                pieceRow(color: .black)
            }

            Rectangle()
                .fill(palette.outlineVariant.opacity(0.7))
                .frame(height: 1)

            HStack(spacing: 5) {
                actionButton(
                    icon: "hand.raised",
                    label: "Move",
                    active: editorTool == .move
                ) {
                    editorTool = .move
                }

                actionButton(
                    icon: "delete.left",
                    label: "Erase",
                    active: editorTool == .erase
                ) {
                    editorTool = (editorTool == .erase) ? .move : .erase
                }

                actionButton(
                    icon: "arrow.counterclockwise",
                    label: "Start pos",
                    active: false
                ) {
                    if editorTool == .erase { editorTool = .move }
                    if let start = ChessPosition.parse(fen: ChessPosition.startFEN) {
                        onEditPosition(start)
                    }
                }

                actionButton(
                    icon: "trash",
                    label: "Clear all",
                    active: false
                ) {
                    if editorTool == .erase { editorTool = .move }
                    if let empty = ChessPosition.parse(fen: ChessPosition.emptyFEN) {
                        onEditPosition(empty)
                    }
                }
            }
        }
        .padding(10)
        .background(palette.surfaceLowest)
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(palette.outlineVariant, lineWidth: 1)
        )
    }

    private func pieceRow(color: SideColor) -> some View {
        let idleFill = effectiveScheme == .dark ? Color(hex: 0x2F2D29) : palette.surfaceLow

        return HStack(spacing: 6) {
            ForEach(roles, id: \.self) { role in
                let piece = BoardPiece(color: color, role: role)
                let selected = editorTool == .piece(piece)
                Button {
                    editorTool = selected ? .move : .piece(piece)
                } label: {
                    ChessPieceView(piece: piece)
                        .padding(5)
                        .frame(maxWidth: .infinity)
                        .aspectRatio(1.08, contentMode: .fit)
                        .background(selected ? palette.tertiaryContainer : idleFill)
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                        .overlay(
                            RoundedRectangle(cornerRadius: 8)
                                .stroke(
                                    selected ? palette.tertiary : palette.outlineVariant,
                                    lineWidth: selected ? 2 : 1.25
                                )
                        )
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(color.label) \(role.rawValue)")
            }
        }
    }

    private func actionButton(
        icon: String,
        label: String,
        active: Bool,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Image(systemName: icon)
                    .font(.system(size: 11.5, weight: .semibold))
                Text(label)
                    .font(ValkFont.sans(11.5, weight: .semibold))
                    .lineLimit(1)
                    .minimumScaleFactor(0.82)
            }
            .frame(maxWidth: .infinity)
            .padding(.horizontal, 4)
            .padding(.vertical, 9)
            .background(active ? palette.tertiaryContainer : palette.surfaceLow)
            .foregroundStyle(active ? palette.onTertiaryContainer : palette.onSurface)
            .clipShape(RoundedRectangle(cornerRadius: 8))
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .stroke(
                        active ? palette.tertiary : palette.outlineVariant,
                        lineWidth: 1.25
                    )
            )
        }
        .buttonStyle(.plain)
    }

    // MARK: - Card 2: Side to Move, Castling, En Passant & Done

    private var settingsCard: some View {
        let availableCastling = position.availableCastlingRights
        let validEp = position.validEnPassantSquares
        let epRank = position.turn == .white ? 5 : 2
        let allEpSquares = (0..<8).compactMap { Square(file: $0, rank: epRank) }
        let otherEpSquares = allEpSquares.filter { !validEp.contains($0) }

        return VStack(spacing: 10) {
            // Side to move
            HStack {
                Text("Side to move")
                    .font(ValkFont.sans(12.5, weight: .semibold))
                    .foregroundStyle(palette.onSurface)
                Spacer()
                HStack(spacing: 2) {
                    sideSegmentButton(side: .white)
                    sideSegmentButton(side: .black)
                }
                .padding(2)
                .background(palette.surfaceContainer)
                .clipShape(RoundedRectangle(cornerRadius: 8))
                .overlay(
                    RoundedRectangle(cornerRadius: 8)
                        .stroke(palette.outlineVariant, lineWidth: 1)
                )
            }

            Rectangle()
                .fill(palette.outlineVariant.opacity(0.7))
                .frame(height: 1)

            // Castling
            HStack {
                Text("Castling")
                    .font(ValkFont.sans(12.5, weight: .semibold))
                    .foregroundStyle(palette.onSurface)
                Spacer()
                HStack(spacing: 6) {
                    ForEach(castlingRights, id: \.self) { code in
                        let available = availableCastling.contains(code)
                        let active = available && position.castling.contains(code)
                        Button {
                            onEditPosition(position.togglingCastlingRight(code))
                        } label: {
                            Text(String(code))
                                .font(ValkFont.mono(12))
                                .frame(width: 32, height: 32)
                                .background(active ? palette.tertiaryContainer : palette.surfaceLow)
                                .foregroundStyle(active ? palette.onTertiaryContainer : palette.onSurfaceVariant)
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 8)
                                        .stroke(
                                            active ? palette.tertiary : palette.outlineVariant,
                                            lineWidth: 1.25
                                        )
                                )
                                .opacity(available ? 1.0 : 0.34)
                        }
                        .buttonStyle(.plain)
                        .disabled(!available)
                    }
                }
            }

            Rectangle()
                .fill(palette.outlineVariant.opacity(0.7))
                .frame(height: 1)

            // En passant
            HStack {
                Text("En passant")
                    .font(ValkFont.sans(12.5, weight: .semibold))
                    .foregroundStyle(palette.onSurface)
                Spacer()
                Menu {
                    Button {
                        onEditPosition(position.withEnPassant(nil))
                    } label: {
                        if position.enPassant == nil {
                            Label("None", systemImage: "checkmark")
                        } else {
                            Text("None")
                        }
                    }

                    if !validEp.isEmpty {
                        Section("Valid for current pawns") {
                            ForEach(validEp, id: \.self) { sq in
                                epMenuItem(sq)
                            }
                        }
                    }

                    Section("Rank \(epRank + 1) files") {
                        ForEach(otherEpSquares, id: \.self) { sq in
                            epMenuItem(sq)
                        }
                    }
                } label: {
                    HStack(spacing: 6) {
                        Text(position.enPassant?.algebraic ?? "None")
                            .font(ValkFont.mono(12))
                            .foregroundStyle(palette.onSurface)
                        Image(systemName: "chevron.down")
                            .font(.system(size: 10, weight: .semibold))
                            .foregroundStyle(palette.onSurfaceVariant)
                    }
                    .padding(.horizontal, 10)
                    .frame(minWidth: 88, minHeight: 32)
                    .background(palette.surfaceLow)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(palette.outlineVariant, lineWidth: 1.25)
                    )
                }
            }

            Rectangle()
                .fill(palette.outlineVariant.opacity(0.7))
                .frame(height: 1)

            // Footer: Rotate 180° + Done · Analyze
            HStack(spacing: 8) {
                Button {
                    onEditPosition(position.rotated180())
                } label: {
                    HStack(spacing: 5) {
                        Image(systemName: "arrow.triangle.2.circlepath")
                            .font(.system(size: 12, weight: .semibold))
                        Text("Rotate 180°")
                            .font(ValkFont.sans(12, weight: .semibold))
                    }
                    .padding(.horizontal, 11)
                    .padding(.vertical, 9)
                    .background(palette.surfaceLow)
                    .foregroundStyle(palette.onSurface)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(palette.outlineVariant, lineWidth: 1.25)
                    )
                }
                .buttonStyle(.plain)

                Button {
                    onDone()
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "checkmark")
                            .font(.system(size: 12.5, weight: .bold))
                        Text("Done · Analyze")
                            .font(ValkFont.sans(12.5, weight: .semibold))
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 9)
                    .background(palette.primary)
                    .foregroundStyle(palette.onPrimary)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                }
                .buttonStyle(.plain)
            }
        }
        .padding(10)
        .background(palette.surfaceLowest)
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(palette.outlineVariant, lineWidth: 1)
        )
    }

    private func sideSegmentButton(side: SideColor) -> some View {
        let active = position.turn == side
        let activeBg = effectiveScheme == .dark ? Color(hex: 0x3D3932) : palette.surfaceLowest

        return Button {
            onSetTurn(side)
            onEditPosition(position.withTurn(side))
        } label: {
            Text(side.label)
                .font(ValkFont.sans(12, weight: .semibold))
                .foregroundStyle(active ? palette.onSurface : palette.onSurfaceVariant)
                .padding(.horizontal, 14)
                .padding(.vertical, 6)
                .background(active ? activeBg : .clear)
                .clipShape(RoundedRectangle(cornerRadius: 6))
                .shadow(
                    color: active ? Color.black.opacity(effectiveScheme == .dark ? 0.25 : 0.1) : .clear,
                    radius: 1.5,
                    y: 1
                )
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private func epMenuItem(_ sq: Square) -> some View {
        Button {
            onEditPosition(position.withEnPassant(sq))
        } label: {
            if position.enPassant == sq {
                Label(sq.algebraic, systemImage: "checkmark")
            } else {
                Text(sq.algebraic)
            }
        }
    }
}
