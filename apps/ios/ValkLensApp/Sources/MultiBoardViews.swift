import SwiftUI
import ValkLensCore

// MARK: - Lightweight 8x8 Mini Chessboard

struct MiniChessboardView: View {
    let position: ChessPosition?
    let orientation: SideColor
    let palette: ValkPalette

    var body: some View {
        VStack(spacing: 0) {
            ForEach(0..<8, id: \.self) { row in
                HStack(spacing: 0) {
                    ForEach(0..<8, id: \.self) { col in
                        let isDark = (row + col) % 2 == 1
                        let f = orientation == .white ? col : 7 - col
                        let r = orientation == .white ? 7 - row : row
                        let piece = position.flatMap { pos in
                            Square(file: f, rank: r).flatMap { pos[$0] }
                        }

                        ZStack {
                            isDark ? palette.boardDark : palette.boardLight
                            if let piece {
                                ChessPieceView(piece: piece)
                                    .padding(0.5)
                            }
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .aspectRatio(1, contentMode: .fit)
                    }
                }
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: 4))
        .overlay(
            RoundedRectangle(cornerRadius: 4)
                .stroke(palette.outlineVariant, lineWidth: 0.75)
        )
        .opacity(position == nil ? 0.55 : 1.0)
    }
}

// MARK: - Live Broadcast Feed & Wall Views

struct BroadcastCollectionView<FocusedContent: View>: View {
    let mode: MultiBoardViewMode
    let pairings: [BroadcastPairing]
    let activeBoardNumber: Int
    let previewSnapshots: [Int: BroadcastGameSnapshot]
    let palette: ValkPalette
    let onRequestPreview: (Int) -> Void
    let onSelectBoard: (Int) -> Void
    @ViewBuilder let focusedContent: () -> FocusedContent

    private let wallColumns = [
        GridItem(.flexible(), spacing: 8),
        GridItem(.flexible(), spacing: 8)
    ]

    var body: some View {
        if mode == .wall {
            LazyVGrid(columns: wallColumns, spacing: 8) {
                ForEach(pairings) { pairing in
                    wallCard(pairing)
                        .onAppear {
                            if previewSnapshots[pairing.boardNumber] == nil {
                                onRequestPreview(pairing.boardNumber)
                            }
                        }
                }
            }
        } else {
            LazyVStack(spacing: 10) {
                ForEach(pairings) { pairing in
                    if pairing.boardNumber == activeBoardNumber {
                        focusedContent()
                    } else {
                        feedCard(pairing)
                            .onAppear {
                                if previewSnapshots[pairing.boardNumber] == nil {
                                    onRequestPreview(pairing.boardNumber)
                                }
                            }
                    }
                }
            }
        }
    }

    private func wallCard(_ pairing: BroadcastPairing) -> some View {
        let snap = previewSnapshots[pairing.boardNumber]
        let isLive = snap?.live ?? pairing.live
        let result = snap?.result ?? pairing.result

        return Button {
            onSelectBoard(pairing.boardNumber)
        } label: {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 4) {
                    Text("Bd \(pairing.boardNumber)")
                        .font(ValkFont.mono(11))
                        .foregroundStyle(palette.tertiary)
                        .fixedSize()
                    Spacer(minLength: 4)
                    if isLive {
                        LivePulseDot()
                    } else if let result {
                        Text(result)
                            .font(ValkFont.mono(10.5))
                            .foregroundStyle(palette.onSurfaceVariant)
                    }
                }

                MiniChessboardView(
                    position: snap?.timeline.currentPosition,
                    orientation: .white,
                    palette: palette
                )

                Text(pairing.shortPairingLabel)
                    .font(ValkFont.sans(11))
                    .foregroundStyle(palette.onSurfaceVariant)
                    .lineLimit(1)
                    .truncationMode(.tail)
            }
            .padding(7)
            .background(palette.surfaceLowest)
            .clipShape(RoundedRectangle(cornerRadius: 8))
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .stroke(palette.outlineVariant, lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }

    private func feedCard(_ pairing: BroadcastPairing) -> some View {
        let snap = previewSnapshots[pairing.boardNumber]
        let isLive = snap?.live ?? pairing.live
        let result = snap?.result ?? pairing.result
        let wClock = LiveChessCloud.formatClockSeconds(snap?.whiteClockSec)
        let bClock = LiveChessCloud.formatClockSeconds(snap?.blackClockSec)

        return VStack(spacing: 0) {
            HStack(spacing: 6) {
                if isLive {
                    LivePulseDot()
                }
                Text("Bd \(pairing.boardNumber)")
                    .font(ValkFont.mono(11))
                    .foregroundStyle(palette.tertiary)
                    .fixedSize()
                Text(pairing.shortPairingLabel)
                    .font(ValkFont.sans(11.5))
                    .foregroundStyle(palette.onSurfaceVariant)
                    .lineLimit(1)
                    .truncationMode(.tail)

                Spacer(minLength: 4)

                Button {
                    onSelectBoard(pairing.boardNumber)
                } label: {
                    Text("Analyze")
                        .font(ValkFont.sans(11, weight: .semibold))
                        .foregroundStyle(palette.onSurface)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 4)
                        .background(palette.surfaceLowest)
                        .clipShape(RoundedRectangle(cornerRadius: 6))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6)
                                .stroke(palette.outlineVariant, lineWidth: 1)
                        )
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 9)
            .padding(.vertical, 6)
            .background(palette.surfaceLow)
            .overlay(alignment: .bottom) {
                Rectangle().fill(palette.outlineVariant).frame(height: 1)
            }

            Button {
                onSelectBoard(pairing.boardNumber)
            } label: {
                HStack(spacing: 10) {
                    MiniChessboardView(
                        position: snap?.timeline.currentPosition,
                        orientation: .white,
                        palette: palette
                    )
                    .frame(width: 96, height: 96)

                    VStack(alignment: .leading, spacing: 6) {
                        feedPlayerLine(name: pairing.black.name, isWhite: false, clock: bClock)
                        feedPlayerLine(name: pairing.white.name, isWhite: true, clock: wClock)
                        Text(
                            isLive
                                ? (snap.map { "\($0.moveCount) plies · Live" } ?? "Loading live game…")
                                : (result.map { "Result: \($0)" } ?? (snap.map { "\($0.moveCount) plies" } ?? "Tap to load"))
                        )
                        .font(ValkFont.sans(11))
                        .foregroundStyle(palette.onSurfaceVariant)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(9)
            }
            .buttonStyle(.plain)
        }
        .background(palette.surfaceLowest)
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(palette.outlineVariant, lineWidth: 1)
        )
    }

    private func feedPlayerLine(name: String, isWhite: Bool, clock: String?) -> some View {
        HStack(spacing: 6) {
            RoundedRectangle(cornerRadius: 2)
                .fill(isWhite ? Color(hex: 0xFAF9F5) : Color(hex: 0x1C1B19))
                .frame(width: 9, height: 9)
                .overlay(
                    RoundedRectangle(cornerRadius: 2)
                        .stroke(palette.outline, lineWidth: 0.8)
                )
            Text(name)
                .font(ValkFont.sans(12, weight: .semibold))
                .foregroundStyle(palette.onSurface)
                .lineLimit(1)
                .truncationMode(.tail)
            Spacer(minLength: 4)
            if let clock {
                Text(clock)
                    .font(ValkFont.mono(11))
                    .foregroundStyle(palette.onSurfaceVariant)
                    .fixedSize()
            }
        }
    }
}

// MARK: - Scanned Multi-Board Feed & Wall Views

struct ScannedCollectionView<FocusedContent: View>: View {
    let mode: MultiBoardViewMode
    let boards: [DetectedBoardItem]
    let selectedIndex: Int
    let palette: ValkPalette
    let describeBoard: (DetectedBoardItem, Int, Int) -> (title: String, meta: String)
    let onSelectBoard: (Int) -> Void
    @ViewBuilder let focusedContent: () -> FocusedContent

    private let wallColumns = [
        GridItem(.flexible(), spacing: 8),
        GridItem(.flexible(), spacing: 8)
    ]

    var body: some View {
        if mode == .wall {
            VStack(spacing: 8) {
                HStack {
                    Text("\(boards.count) boards detected")
                    Spacer()
                    Text("Tap any board to analyze")
                }
                .font(ValkFont.sans(11.5))
                .foregroundStyle(palette.onSurfaceVariant)
                .padding(.horizontal, 2)

                LazyVGrid(columns: wallColumns, spacing: 8) {
                    ForEach(Array(boards.enumerated()), id: \.element.id) { idx, item in
                        let desc = describeBoard(item, idx, boards.count)
                        let pos = ChessPosition.parse(fen: item.output.fen)
                        Button {
                            onSelectBoard(idx)
                        } label: {
                            VStack(alignment: .leading, spacing: 6) {
                                HStack(spacing: 4) {
                                    Text(desc.title)
                                        .font(ValkFont.mono(11))
                                        .foregroundStyle(palette.tertiary)
                                        .lineLimit(1)
                                    Spacer(minLength: 4)
                                    Text("\(Int(round(item.output.confidence * 100)))%")
                                        .font(ValkFont.mono(10.5))
                                        .foregroundStyle(palette.onSurfaceVariant)
                                }

                                MiniChessboardView(
                                    position: pos,
                                    orientation: item.output.orientation,
                                    palette: palette
                                )

                                Text(desc.meta)
                                    .font(ValkFont.sans(11))
                                    .foregroundStyle(palette.onSurfaceVariant)
                                    .lineLimit(1)
                            }
                            .padding(7)
                            .background(palette.surfaceLowest)
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                            .overlay(
                                RoundedRectangle(cornerRadius: 8)
                                    .stroke(palette.outlineVariant, lineWidth: 1)
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        } else {
            LazyVStack(spacing: 10) {
                ForEach(Array(boards.enumerated()), id: \.element.id) { idx, item in
                    if idx == selectedIndex {
                        focusedContent()
                    } else {
                        let desc = describeBoard(item, idx, boards.count)
                        let pos = ChessPosition.parse(fen: item.output.fen)
                        VStack(spacing: 0) {
                            HStack(spacing: 6) {
                                Text(desc.title)
                                    .font(ValkFont.mono(11))
                                    .foregroundStyle(palette.tertiary)
                                Text(desc.meta)
                                    .font(ValkFont.sans(11.5))
                                    .foregroundStyle(palette.onSurfaceVariant)
                                    .lineLimit(1)
                                Spacer(minLength: 4)
                                Button {
                                    onSelectBoard(idx)
                                } label: {
                                    Text("Analyze")
                                        .font(ValkFont.sans(11, weight: .semibold))
                                        .foregroundStyle(palette.onSurface)
                                        .padding(.horizontal, 9)
                                        .padding(.vertical, 4)
                                        .background(palette.surfaceLowest)
                                        .clipShape(RoundedRectangle(cornerRadius: 6))
                                        .overlay(
                                            RoundedRectangle(cornerRadius: 6)
                                                .stroke(palette.outlineVariant, lineWidth: 1)
                                        )
                                }
                                .buttonStyle(.plain)
                            }
                            .padding(.horizontal, 9)
                            .padding(.vertical, 6)
                            .background(palette.surfaceLow)
                            .overlay(alignment: .bottom) {
                                Rectangle().fill(palette.outlineVariant).frame(height: 1)
                            }

                            Button {
                                onSelectBoard(idx)
                            } label: {
                                HStack(spacing: 10) {
                                    MiniChessboardView(
                                        position: pos,
                                        orientation: item.output.orientation,
                                        palette: palette
                                    )
                                    .frame(width: 96, height: 96)

                                    VStack(alignment: .leading, spacing: 5) {
                                        Text(desc.title)
                                            .font(ValkFont.sans(12.5, weight: .semibold))
                                            .foregroundStyle(palette.onSurface)
                                        Text(desc.meta)
                                            .font(ValkFont.sans(11.5))
                                            .foregroundStyle(palette.onSurfaceVariant)
                                        Text("Confidence: \(Int(round(item.output.confidence * 100)))%")
                                            .font(ValkFont.mono(11))
                                            .foregroundStyle(palette.onSurfaceVariant)
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                }
                                .padding(9)
                            }
                            .buttonStyle(.plain)
                        }
                        .background(palette.surfaceLowest)
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                        .overlay(
                            RoundedRectangle(cornerRadius: 8)
                                .stroke(palette.outlineVariant, lineWidth: 1)
                        )
                    }
                }
            }
        }
    }
}
