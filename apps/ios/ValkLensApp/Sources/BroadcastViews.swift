import SwiftUI
import UIKit
import ValkLensCore

// MARK: - Live Pulse Dot

struct LivePulseDot: View {
    @State private var pulsing = false

    var body: some View {
        ZStack {
            Circle()
                .fill(Color(hex: 0x2F9E5B).opacity(pulsing ? 0.0 : 0.45))
                .frame(width: 7, height: 7)
                .scaleEffect(pulsing ? 2.1 : 1.0)
            Circle()
                .fill(Color(hex: 0x2F9E5B))
                .frame(width: 7, height: 7)
        }
        .frame(width: 10, height: 10)
        .onAppear {
            withAnimation(.easeOut(duration: 1.6).repeatForever(autoreverses: false)) {
                pulsing = true
            }
        }
    }
}

// MARK: - Broadcast Connect Sheet

struct BroadcastConnectSheet: View {
    let initialValue: String
    let isConnected: Bool
    let isLoading: Bool
    let errorMessage: String?
    let palette: ValkPalette
    let onConnect: (String) -> Void
    let onDisconnect: (() -> Void)?
    let onCancel: () -> Void

    @State private var draft: String
    @State private var localError: String?

    init(
        initialValue: String,
        isConnected: Bool = false,
        isLoading: Bool,
        errorMessage: String?,
        palette: ValkPalette,
        onConnect: @escaping (String) -> Void,
        onDisconnect: (() -> Void)? = nil,
        onCancel: @escaping () -> Void
    ) {
        self.initialValue = initialValue
        self.isConnected = isConnected
        self.isLoading = isLoading
        self.errorMessage = errorMessage
        self.palette = palette
        self.onConnect = onConnect
        self.onDisconnect = onDisconnect
        self.onCancel = onCancel
        self._draft = State(initialValue: initialValue)
    }

    var body: some View {
        NavigationStack {
            ZStack {
                palette.bg.ignoresSafeArea()

                VStack(alignment: .leading, spacing: 14) {
                    Text("Follow live games from **LiveChessCloud** with automatic move updates, clocks, and offline Stockfish analysis.")
                        .font(ValkFont.sans(13))
                        .foregroundStyle(palette.onSurfaceVariant)

                    VStack(alignment: .leading, spacing: 6) {
                        Text("LiveChessCloud URL or Broadcast ID")
                            .font(ValkFont.sans(11.5, weight: .semibold))
                            .foregroundStyle(palette.onSurfaceVariant)

                        HStack(spacing: 8) {
                            TextField(
                                "https://view.livechesscloud.com/#...",
                                text: $draft
                            )
                            .font(ValkFont.mono(12))
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .keyboardType(.URL)
                            .submitLabel(.go)
                            .onSubmit { submit() }
                            .onChange(of: draft) { _, _ in
                                localError = nil
                            }
                            .padding(.horizontal, 10)
                            .padding(.vertical, 10)
                            .background(palette.surfaceLowest)
                            .clipShape(RoundedRectangle(cornerRadius: 7))
                            .overlay(
                                RoundedRectangle(cornerRadius: 7)
                                    .stroke(palette.outlineVariant, lineWidth: 1)
                            )

                            Button {
                                if let pasted = UIPasteboard.general.string {
                                    draft = pasted.trimmingCharacters(in: .whitespacesAndNewlines)
                                    localError = nil
                                }
                            } label: {
                                Label("Paste", systemImage: "doc.on.clipboard")
                                    .labelStyle(.iconOnly)
                                    .font(.system(size: 14, weight: .medium))
                                    .foregroundStyle(palette.onSurface)
                                    .frame(width: 40, height: 40)
                                    .background(palette.surfaceLowest)
                                    .clipShape(RoundedRectangle(cornerRadius: 7))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 7)
                                            .stroke(palette.outlineVariant, lineWidth: 1)
                                    )
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("Paste URL from clipboard")
                        }
                    }

                    if let err = localError ?? errorMessage {
                        Text(err)
                            .font(ValkFont.sans(12, weight: .medium))
                            .foregroundStyle(palette.error)
                    }

                    Spacer(minLength: 4)

                    if isConnected, let onDisconnect {
                        Button {
                            onDisconnect()
                        } label: {
                            Text("Disconnect broadcast")
                                .font(ValkFont.sans(12.5, weight: .semibold))
                                .foregroundStyle(palette.error)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 9)
                                .background(palette.surfaceLowest)
                                .clipShape(RoundedRectangle(cornerRadius: 7))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 7)
                                        .stroke(palette.error.opacity(0.4), lineWidth: 1)
                                )
                        }
                        .buttonStyle(.plain)
                        .disabled(isLoading)
                    }

                    HStack(spacing: 10) {
                        Button("Cancel") {
                            onCancel()
                        }
                        .font(ValkFont.sans(13, weight: .semibold))
                        .foregroundStyle(palette.onSurface)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 11)
                        .background(palette.surfaceLowest)
                        .clipShape(RoundedRectangle(cornerRadius: 7))
                        .overlay(
                            RoundedRectangle(cornerRadius: 7)
                                .stroke(palette.outlineVariant, lineWidth: 1)
                        )
                        .disabled(isLoading)

                        Button {
                            submit()
                        } label: {
                            HStack(spacing: 6) {
                                if isLoading {
                                    ProgressView()
                                        .tint(palette.onPrimary)
                                        .scaleEffect(0.8)
                                }
                                Text(isLoading ? "Connecting…" : "Follow broadcast")
                                    .font(ValkFont.sans(13, weight: .semibold))
                            }
                            .foregroundStyle(palette.onPrimary)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 11)
                            .background(palette.primary)
                            .clipShape(RoundedRectangle(cornerRadius: 7))
                        }
                        .buttonStyle(.plain)
                        .disabled(isLoading || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        .opacity(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? 0.55 : 1.0)
                    }
                }
                .padding(16)
            }
            .navigationTitle("Live Broadcast")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button {
                        onCancel()
                    } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 13, weight: .semibold))
                    }
                    .disabled(isLoading)
                }
            }
        }
    }

    private func submit() {
        let trimmed = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard LiveChessCloud.parseTarget(trimmed) != nil else {
            localError = LiveBroadcastError.invalidBroadcastID.localizedDescription
            return
        }
        localError = nil
        onConnect(trimmed)
    }
}

// MARK: - Broadcast Bar

struct BroadcastBarView: View {
    let tournament: BroadcastTournament
    let roundNumber: Int
    let pairings: [BroadcastPairing]
    let boardNumber: Int
    let isGameLive: Bool
    let gameResult: String?
    let isLoading: Bool
    let viewMode: MultiBoardViewMode
    let previewSnapshots: [Int: BroadcastGameSnapshot]
    let wallFocused: Bool
    let palette: ValkPalette
    let onShowWall: () -> Void
    let onSelectRound: (Int) -> Void
    let onSelectBoard: (Int) -> Void
    let onChangeBroadcast: () -> Void

    @State private var collapsed = false
    @State private var showBoardSheet = false

    private var activeIndex: Int {
        max(0, pairings.firstIndex(where: { $0.boardNumber == boardNumber }) ?? 0)
    }

    private var activePairing: BroadcastPairing? {
        pairings.indices.contains(activeIndex) ? pairings[activeIndex] : pairings.first
    }

    var body: some View {
        VStack(spacing: collapsed ? 0 : 7) {
            HStack(spacing: 6) {
                Button {
                    withAnimation(.easeOut(duration: 0.16)) {
                        collapsed.toggle()
                    }
                } label: {
                    HStack(spacing: 6) {
                        // Live / Result status pill
                        HStack(spacing: 4) {
                            if isGameLive {
                                LivePulseDot()
                                Text("LIVE")
                            } else {
                                Text(gameResult ?? "Final")
                            }
                        }
                        .font(ValkFont.mono(10))
                        .foregroundStyle(isGameLive ? palette.success : palette.onSurfaceVariant)
                        .padding(.horizontal, 6)
                        .padding(.vertical, 3)
                        .background(
                            isGameLive
                                ? Color(hex: 0x2F9E5B, opacity: 0.14)
                                : palette.surfaceContainer
                        )
                        .clipShape(Capsule())
                        .overlay(
                            Capsule().stroke(
                                isGameLive
                                    ? Color(hex: 0x2F9E5B, opacity: 0.4)
                                    : palette.outlineVariant,
                                lineWidth: 1
                            )
                        )
                        .fixedSize()

                        Text(tournament.name)
                            .font(ValkFont.sans(12.5, weight: .semibold))
                            .foregroundStyle(palette.onSurface)
                            .lineLimit(1)
                            .truncationMode(.tail)

                        if collapsed {
                            Text("R\(roundNumber) · Bd \(boardNumber)")
                                .font(ValkFont.mono(10.5))
                                .foregroundStyle(palette.tertiary)
                                .lineLimit(1)
                                .fixedSize()
                        } else if let tc = tournament.timeControl {
                            Text(tc)
                                .font(ValkFont.mono(10.5))
                                .foregroundStyle(palette.onSurfaceVariant)
                                .lineLimit(1)
                                .fixedSize()
                        }

                        Spacer(minLength: 4)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)

                if isLoading {
                    ProgressView()
                        .tint(palette.tertiary)
                        .scaleEffect(0.7)
                        .frame(width: 22, height: 22)
                }

                Button(action: onChangeBroadcast) {
                    Image(systemName: "dot.radiowaves.left.and.right")
                        .font(.system(size: 12.5, weight: .medium))
                        .foregroundStyle(palette.onSurfaceVariant)
                        .frame(width: 26, height: 26)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Switch or disconnect broadcast")

                Button {
                    withAnimation(.easeOut(duration: 0.16)) {
                        collapsed.toggle()
                    }
                } label: {
                    Image(systemName: "chevron.down")
                        .font(.system(size: 11.5, weight: .semibold))
                        .foregroundStyle(palette.onSurfaceVariant)
                        .rotationEffect(.degrees(collapsed ? 0 : 180))
                        .frame(width: 26, height: 26)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(collapsed ? "Expand round and board selector" : "Collapse round and board selector")
            }

            if !collapsed {
                switch viewMode {
                case .dropdown:
                    HStack(spacing: 6) {
                        roundMenu
                        dropdownTrigger
                    }
                case .stepper:
                    VStack(spacing: 6) {
                        HStack(spacing: 6) {
                            roundMenu
                            stepperControl
                        }
                        if pairings.count > 1 && pairings.count <= 12 {
                            HStack(spacing: 5) {
                                ForEach(pairings) { p in
                                    let active = p.boardNumber == boardNumber
                                    Button {
                                        onSelectBoard(p.boardNumber)
                                    } label: {
                                        Capsule()
                                            .fill(active ? palette.tertiary : palette.outlineVariant)
                                            .frame(width: active ? 18 : 6, height: 5)
                                    }
                                    .buttonStyle(.plain)
                                    .accessibilityLabel("Board \(p.boardNumber)")
                                }
                            }
                        }
                    }
                case .strip:
                    HStack(spacing: 6) {
                        roundMenu
                        ScrollViewReader { proxy in
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 6) {
                                    ForEach(pairings) { p in
                                        let active = p.boardNumber == boardNumber
                                        let snap = previewSnapshots[p.boardNumber]
                                        Button {
                                            onSelectBoard(p.boardNumber)
                                        } label: {
                                            HStack(spacing: 6) {
                                                if let pos = snap?.timeline.currentPosition {
                                                    MiniChessboardView(
                                                        position: pos,
                                                        orientation: .white,
                                                        palette: palette
                                                    )
                                                    .frame(width: 28, height: 28)
                                                }
                                                VStack(alignment: .leading, spacing: 1) {
                                                    HStack(spacing: 4) {
                                                        Text("Bd \(p.boardNumber)")
                                                            .font(ValkFont.mono(10.5))
                                                            .foregroundStyle(palette.tertiary)
                                                        Spacer(minLength: 2)
                                                        if p.live {
                                                            LivePulseDot()
                                                        } else if let res = p.result {
                                                            Text(res)
                                                                .font(ValkFont.mono(10))
                                                                .foregroundStyle(palette.onSurfaceVariant)
                                                        }
                                                    }
                                                    Text(p.shortPairingLabel)
                                                        .font(ValkFont.sans(10.5, weight: .medium))
                                                        .foregroundStyle(palette.onSurface)
                                                        .lineLimit(1)
                                                        .truncationMode(.tail)
                                                }
                                            }
                                            .frame(width: 148, alignment: .leading)
                                            .padding(.horizontal, 7)
                                            .padding(.vertical, 5)
                                            .background(active ? palette.tertiaryContainer : palette.surfaceLow)
                                            .clipShape(RoundedRectangle(cornerRadius: 7))
                                            .overlay(
                                                RoundedRectangle(cornerRadius: 7)
                                                    .stroke(
                                                        active ? palette.tertiary : palette.outlineVariant,
                                                        lineWidth: active ? 1.5 : 1
                                                    )
                                            )
                                        }
                                        .buttonStyle(.plain)
                                        .id(p.boardNumber)
                                    }
                                }
                            }
                            .onChange(of: boardNumber) { _, next in
                                withAnimation(.easeOut(duration: 0.2)) {
                                    proxy.scrollTo(next, anchor: .center)
                                }
                            }
                        }
                    }
                case .feed:
                    HStack(spacing: 8) {
                        roundMenu
                        Text("\(pairings.count) boards · Vertical feed (Bd \(boardNumber))")
                            .font(ValkFont.sans(11.5))
                            .foregroundStyle(palette.onSurfaceVariant)
                            .lineLimit(1)
                        Spacer(minLength: 0)
                    }
                case .wall:
                    HStack(spacing: 8) {
                        roundMenu
                        if wallFocused {
                            Button(action: onShowWall) {
                                HStack(spacing: 4) {
                                    Image(systemName: "arrow.left")
                                        .font(.system(size: 11, weight: .semibold))
                                    Text("All \(pairings.count) boards")
                                        .font(ValkFont.sans(11.5, weight: .semibold))
                                }
                                .foregroundStyle(palette.onSurface)
                                .padding(.horizontal, 9)
                                .frame(height: 30)
                                .background(palette.surfaceLow)
                                .clipShape(RoundedRectangle(cornerRadius: 6))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 6)
                                        .stroke(palette.outlineVariant, lineWidth: 1)
                                )
                            }
                            .buttonStyle(.plain)
                            .fixedSize()

                            Text("Bd \(boardNumber) · \(activePairing?.shortPairingLabel ?? "")")
                                .font(ValkFont.sans(11.5, weight: .medium))
                                .foregroundStyle(palette.onSurfaceVariant)
                                .lineLimit(1)
                                .truncationMode(.tail)
                        } else {
                            Text("\(pairings.count) boards · Tap any game to analyze")
                                .font(ValkFont.sans(11.5))
                                .foregroundStyle(palette.onSurfaceVariant)
                                .lineLimit(1)
                        }
                        Spacer(minLength: 0)
                    }
                }
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 8)
        .background(palette.surfaceLowest)
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(palette.outlineVariant, lineWidth: 1)
        )
        .sheet(isPresented: $showBoardSheet) {
            BroadcastPairingPickerSheet(
                roundNumber: roundNumber,
                pairings: pairings,
                selectedBoard: boardNumber,
                palette: palette,
                onSelect: { board in
                    showBoardSheet = false
                    onSelectBoard(board)
                },
                onClose: { showBoardSheet = false }
            )
            .presentationDetents([.medium, .large])
        }
    }

    private var roundMenu: some View {
        Menu {
            ForEach(tournament.rounds) { r in
                Button {
                    onSelectRound(r.roundNumber)
                } label: {
                    let label = "Round \(r.roundNumber)\(r.liveCount > 0 ? " ●" : "")"
                    if r.roundNumber == roundNumber {
                        Label(label, systemImage: "checkmark")
                    } else {
                        Text(label)
                    }
                }
            }
        } label: {
            HStack(spacing: 4) {
                Text("R\(roundNumber)")
                    .font(ValkFont.mono(11.5))
                    .foregroundStyle(palette.onSurface)
                Image(systemName: "chevron.down")
                    .font(.system(size: 9.5, weight: .semibold))
                    .foregroundStyle(palette.onSurfaceVariant)
            }
            .padding(.horizontal, 8)
            .frame(height: 30)
            .background(palette.surfaceLow)
            .clipShape(RoundedRectangle(cornerRadius: 6))
            .overlay(
                RoundedRectangle(cornerRadius: 6)
                    .stroke(palette.outlineVariant, lineWidth: 1)
            )
        }
        .fixedSize()
    }

    private var dropdownTrigger: some View {
        Button {
            showBoardSheet = true
        } label: {
            HStack(spacing: 6) {
                Text("Bd \(boardNumber)")
                    .font(ValkFont.mono(11))
                    .foregroundStyle(palette.tertiary)
                    .fixedSize()

                Text(activePairing?.shortPairingLabel ?? "Select board")
                    .font(ValkFont.sans(12, weight: .medium))
                    .foregroundStyle(palette.onSurface)
                    .lineLimit(1)
                    .truncationMode(.tail)

                Spacer(minLength: 4)

                if activePairing?.live == true {
                    LivePulseDot()
                } else if let res = activePairing?.result {
                    Text(res)
                        .font(ValkFont.mono(10.5))
                        .foregroundStyle(palette.onSurfaceVariant)
                        .fixedSize()
                }

                Image(systemName: "chevron.down")
                    .font(.system(size: 10, weight: .semibold))
                    .foregroundStyle(palette.onSurfaceVariant)
            }
            .padding(.horizontal, 9)
            .frame(height: 30)
            .background(palette.surfaceLow)
            .clipShape(RoundedRectangle(cornerRadius: 6))
            .overlay(
                RoundedRectangle(cornerRadius: 6)
                    .stroke(palette.outlineVariant, lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }

    private var stepperControl: some View {
        HStack(spacing: 4) {
            Button {
                if activeIndex > 0 {
                    onSelectBoard(pairings[activeIndex - 1].boardNumber)
                }
            } label: {
                Image(systemName: "chevron.left")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(palette.onSurface)
                    .opacity(activeIndex <= 0 ? 0.3 : 1.0)
                    .frame(width: 26, height: 28)
            }
            .buttonStyle(.plain)
            .disabled(activeIndex <= 0)
            .accessibilityLabel("Previous board")

            Button {
                showBoardSheet = true
            } label: {
                HStack(spacing: 5) {
                    Text("Bd \(boardNumber)")
                        .font(ValkFont.mono(11))
                        .foregroundStyle(palette.tertiary)
                        .fixedSize()
                    Text("(\(activeIndex + 1)/\(max(1, pairings.count)))")
                        .font(ValkFont.mono(10.5))
                        .foregroundStyle(palette.onSurfaceVariant)
                        .fixedSize()
                    Text(activePairing?.shortPairingLabel ?? "")
                        .font(ValkFont.sans(11.5, weight: .medium))
                        .foregroundStyle(palette.onSurface)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            Button {
                if activeIndex + 1 < pairings.count {
                    onSelectBoard(pairings[activeIndex + 1].boardNumber)
                }
            } label: {
                Image(systemName: "chevron.right")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(palette.onSurface)
                    .opacity(activeIndex + 1 >= pairings.count ? 0.3 : 1.0)
                    .frame(width: 26, height: 28)
            }
            .buttonStyle(.plain)
            .disabled(activeIndex + 1 >= pairings.count)
            .accessibilityLabel("Next board")
        }
        .padding(.horizontal, 2)
        .frame(height: 30)
        .background(palette.surfaceLow)
        .clipShape(RoundedRectangle(cornerRadius: 6))
        .overlay(
            RoundedRectangle(cornerRadius: 6)
                .stroke(palette.outlineVariant, lineWidth: 1)
        )
    }
}

// MARK: - Searchable Pairing Picker Sheet

struct BroadcastPairingPickerSheet: View {
    let roundNumber: Int
    let pairings: [BroadcastPairing]
    let selectedBoard: Int
    let palette: ValkPalette
    let onSelect: (Int) -> Void
    let onClose: () -> Void

    @State private var query = ""

    private var filteredPairings: [BroadcastPairing] {
        let q = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return pairings }
        return pairings.filter { p in
            let haystack = "board \(p.boardNumber) bd \(p.boardNumber) \(p.white.name) \(p.black.name)".lowercased()
            return haystack.contains(q)
        }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                palette.bg.ignoresSafeArea()

                VStack(spacing: 0) {
                    if pairings.count > 5 {
                        HStack(spacing: 7) {
                            Image(systemName: "magnifyingglass")
                                .font(.system(size: 13))
                                .foregroundStyle(palette.onSurfaceVariant)
                            TextField("Filter player or board…", text: $query)
                                .font(ValkFont.sans(13))
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                            if !query.isEmpty {
                                Button {
                                    query = ""
                                } label: {
                                    Image(systemName: "xmark.circle.fill")
                                        .font(.system(size: 13))
                                        .foregroundStyle(palette.onSurfaceVariant)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 8)
                        .background(palette.surfaceLowest)
                        .clipShape(RoundedRectangle(cornerRadius: 7))
                        .overlay(
                            RoundedRectangle(cornerRadius: 7)
                                .stroke(palette.outlineVariant, lineWidth: 1)
                        )
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                    }

                    ScrollView {
                        LazyVStack(spacing: 6) {
                            if filteredPairings.isEmpty {
                                Text("No matching boards")
                                    .font(ValkFont.sans(13))
                                    .foregroundStyle(palette.onSurfaceVariant)
                                    .padding(.top, 24)
                            } else {
                                ForEach(filteredPairings) { pairing in
                                    let isSelected = pairing.boardNumber == selectedBoard
                                    Button {
                                        onSelect(pairing.boardNumber)
                                    } label: {
                                        HStack(spacing: 9) {
                                            Text("Bd \(pairing.boardNumber)")
                                                .font(ValkFont.mono(11.5))
                                                .foregroundStyle(palette.tertiary)
                                                .frame(width: 40, alignment: .leading)

                                            Text(pairing.fullPairingLabel)
                                                .font(ValkFont.sans(13, weight: isSelected ? .semibold : .medium))
                                                .foregroundStyle(palette.onSurface)
                                                .lineLimit(1)
                                                .truncationMode(.tail)

                                            Spacer(minLength: 4)

                                            if pairing.live {
                                                LivePulseDot()
                                            } else if let res = pairing.result {
                                                Text(res)
                                                    .font(ValkFont.mono(11))
                                                    .foregroundStyle(palette.onSurfaceVariant)
                                            }

                                            if isSelected {
                                                Image(systemName: "checkmark")
                                                    .font(.system(size: 12, weight: .semibold))
                                                    .foregroundStyle(palette.tertiary)
                                            }
                                        }
                                        .padding(.horizontal, 11)
                                        .padding(.vertical, 10)
                                        .background(isSelected ? palette.tertiaryContainer : palette.surfaceLowest)
                                        .clipShape(RoundedRectangle(cornerRadius: 7))
                                        .overlay(
                                            RoundedRectangle(cornerRadius: 7)
                                                .stroke(
                                                    isSelected ? palette.tertiary.opacity(0.45) : palette.outlineVariant,
                                                    lineWidth: 1
                                                )
                                        )
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                        }
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                    }
                }
            }
            .navigationTitle("Round \(roundNumber) Boards")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { onClose() }
                }
            }
        }
    }
}

// MARK: - Player & Clock Strip inside Board Card

struct BroadcastPlayerStripView: View {
    let side: SideColor
    let player: BroadcastPlayer
    let clockSeconds: Int?
    let isClockRunning: Bool
    let scoreText: String?
    let isTop: Bool
    let palette: ValkPalette

    var body: some View {
        HStack(spacing: 8) {
            HStack(spacing: 6) {
                RoundedRectangle(cornerRadius: 2)
                    .fill(side == .white ? Color(hex: 0xFAF9F5) : Color(hex: 0x1C1B19))
                    .frame(width: 10, height: 10)
                    .overlay(
                        RoundedRectangle(cornerRadius: 2)
                            .stroke(palette.outline, lineWidth: 0.9)
                    )

                if let title = player.title {
                    Text(title)
                        .font(ValkFont.mono(10.5))
                        .foregroundStyle(palette.tertiary)
                        .fixedSize()
                }

                Text(player.name)
                    .font(ValkFont.sans(12.5, weight: .semibold))
                    .foregroundStyle(palette.onSurface)
                    .lineLimit(1)
                    .truncationMode(.tail)
            }

            Spacer(minLength: 4)

            HStack(spacing: 6) {
                if let scoreText {
                    Text(scoreText)
                        .font(ValkFont.mono(11))
                        .foregroundStyle(palette.onSurfaceVariant)
                        .fixedSize()
                }

                if let formatted = LiveChessCloud.formatClockSeconds(clockSeconds) {
                    Text(formatted)
                        .font(ValkFont.mono(11.5))
                        .foregroundStyle(isClockRunning ? palette.onPrimary : palette.onSurfaceVariant)
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .background(isClockRunning ? palette.primary : palette.surfaceContainer)
                        .clipShape(RoundedRectangle(cornerRadius: 4))
                        .overlay(
                            RoundedRectangle(cornerRadius: 4)
                                .stroke(isClockRunning ? palette.primary : palette.outlineVariant, lineWidth: 1)
                        )
                        .fixedSize()
                }
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 6)
        .background(palette.surfaceLow)
        .overlay(alignment: isTop ? .bottom : .top) {
            Rectangle().fill(palette.outlineVariant).frame(height: 1)
        }
    }
}
