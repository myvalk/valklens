import PhotosUI
import SwiftUI
import UIKit
import ValkLensCore

public struct ContentView: View {
    @Environment(\.colorScheme) private var systemScheme
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var scenePhase

    @State private var vm = ValkLensViewModel()
    @State private var photoItem: PhotosPickerItem?
    @State private var showPhotoPicker = false
    @State private var showCamera = false
    @State private var showSettings = false
    @State private var showEngineSettings = false
    @State private var showBoardPicker = false
    @State private var showFenPgn = false
    @State private var editorTool: BoardEditorTool = .move

    private var effectiveScheme: ColorScheme {
        vm.themePreference.colorScheme ?? systemScheme
    }

    private var palette: ValkPalette {
        ValkPalette.forScheme(effectiveScheme)
    }

    public init() {}

    public var body: some View {
        ZStack {
            palette.bg.ignoresSafeArea()

            VStack(spacing: 0) {
                commandHeader
                subToolbar

                ScrollView {
                    VStack(spacing: 12) {
                        if let banner = vm.banner {
                            bannerView(banner)
                        }

                        if let timeline = vm.timeline, let pos = vm.currentPosition, let fen = vm.currentFEN {
                            let hasMultiBroadcast = vm.broadcastTournament != nil && vm.broadcastPairings.count > 1
                            let hasMultiScan = vm.broadcastTournament == nil && vm.detectedBoards.count > 1
                            let showingWallOverview = vm.multiBoardView == .wall && !vm.wallFocused && (hasMultiBroadcast || hasMultiScan)

                            if let tournament = vm.broadcastTournament,
                               horizontalSizeClass != .regular || showingWallOverview || vm.multiBoardView == .feed {
                                broadcastBar(tournament: tournament)
                            }

                            if hasMultiScan && (vm.multiBoardView == .stepper || vm.multiBoardView == .dropdown || vm.multiBoardView == .strip || (vm.multiBoardView == .wall && vm.wallFocused)) {
                                boardPickerView
                            }

                            if hasMultiBroadcast && vm.multiBoardView == .wall && !vm.wallFocused {
                                BroadcastCollectionView(
                                    mode: .wall,
                                    pairings: vm.broadcastPairings,
                                    activeBoardNumber: vm.broadcastBoard,
                                    previewSnapshots: vm.broadcastPreviews,
                                    palette: palette,
                                    onRequestPreview: { b in vm.requestBroadcastPreview(boardNumber: b) },
                                    onSelectBoard: { b in
                                        vm.wallFocused = true
                                        vm.selectBroadcastBoard(b)
                                    }
                                ) { EmptyView() }
                            } else if hasMultiBroadcast && vm.multiBoardView == .feed {
                                BroadcastCollectionView(
                                    mode: .feed,
                                    pairings: vm.broadcastPairings,
                                    activeBoardNumber: vm.broadcastBoard,
                                    previewSnapshots: vm.broadcastPreviews,
                                    palette: palette,
                                    onRequestPreview: { b in vm.requestBroadcastPreview(boardNumber: b) },
                                    onSelectBoard: { b in vm.selectBroadcastBoard(b) }
                                ) {
                                    VStack(spacing: 12) {
                                        boardCard(timeline: timeline, position: pos)
                                        if vm.editMode {
                                            boardEditorPanel(position: pos)
                                        } else {
                                            engineCard(fen: fen)
                                        }
                                    }
                                }
                            } else if hasMultiScan && vm.multiBoardView == .wall && !vm.wallFocused {
                                ScannedCollectionView(
                                    mode: .wall,
                                    boards: vm.detectedBoards,
                                    selectedIndex: vm.selectedBoardIndex,
                                    palette: palette,
                                    describeBoard: describeDetectedBoard,
                                    onSelectBoard: { idx in
                                        vm.wallFocused = true
                                        vm.selectDetectedBoard(at: idx)
                                    }
                                ) { EmptyView() }
                            } else if hasMultiScan && vm.multiBoardView == .feed {
                                ScannedCollectionView(
                                    mode: .feed,
                                    boards: vm.detectedBoards,
                                    selectedIndex: vm.selectedBoardIndex,
                                    palette: palette,
                                    describeBoard: describeDetectedBoard,
                                    onSelectBoard: { idx in vm.selectDetectedBoard(at: idx) }
                                ) {
                                    VStack(spacing: 12) {
                                        boardCard(timeline: timeline, position: pos)
                                        if vm.editMode {
                                            boardEditorPanel(position: pos)
                                        } else {
                                            engineCard(fen: fen)
                                        }
                                    }
                                }
                            } else if horizontalSizeClass == .regular {
                                HStack(alignment: .top, spacing: 14) {
                                    VStack(spacing: 10) {
                                        if let tournament = vm.broadcastTournament {
                                            broadcastBar(tournament: tournament)
                                        }
                                        boardCard(timeline: timeline, position: pos)
                                    }
                                    .frame(maxWidth: 460)
                                    VStack(spacing: 12) {
                                        if vm.editMode {
                                            boardEditorPanel(position: pos)
                                        } else {
                                            engineCard(fen: fen)
                                        }
                                        fenPgnCard
                                    }
                                    .frame(maxWidth: .infinity)
                                }
                            } else {
                                boardCard(timeline: timeline, position: pos)
                                if vm.editMode {
                                    boardEditorPanel(position: pos)
                                } else {
                                    engineCard(fen: fen)
                                }
                            }

                            if !showingWallOverview && (horizontalSizeClass != .regular || vm.multiBoardView == .feed) {
                                fenPgnCard
                            }
                        } else {
                            emptyWelcomeView
                                .frame(maxWidth: 520)
                        }
                    }
                    .padding(14)
                }

                if let fen = vm.currentFEN {
                    exportFooter(fen: fen)
                }
            }

            if vm.isScanning {
                scanningOverlay
            }
        }
        .preferredColorScheme(vm.themePreference.colorScheme)
        .photosPicker(isPresented: $showPhotoPicker, selection: $photoItem, matching: .images)
        .onChange(of: photoItem) { _, newValue in
            guard let newValue else { return }
            photoItem = nil
            vm.handlePhotoSelection(newValue)
        }
        .fullScreenCover(isPresented: $showCamera) {
            CameraPickerView { captured in
                Task {
                    await vm.scanImage(captured, preCropped: false, offerCropOnMiss: true)
                }
            }
            .ignoresSafeArea()
        }
        .sheet(isPresented: Binding(
            get: { vm.cropSheetImage != nil },
            set: { if !$0 { vm.cropSheetImage = nil } }
        )) {
            if let img = vm.cropSheetImage {
                ImageCropSheet(
                    image: img,
                    subtitle: vm.cropSheetSubtitle,
                    palette: palette,
                    onScanFull: {
                        vm.cropSheetImage = nil
                        Task { await vm.scanImage(img, preCropped: false, offerCropOnMiss: false) }
                    },
                    onScanCropped: { cropped in
                        vm.cropSheetImage = nil
                        Task { await vm.scanImage(cropped, preCropped: true, offerCropOnMiss: false) }
                    },
                    onCancel: { vm.cropSheetImage = nil }
                )
            }
        }
        .sheet(isPresented: $showSettings) {
            settingsSheet
                .presentationDetents([.medium])
        }
        .sheet(isPresented: $vm.broadcastModalOpen) {
            BroadcastConnectSheet(
                initialValue: vm.broadcastTournament.map { "https://view.livechesscloud.com/#\($0.id)" }
                    ?? vm.lastBroadcastInput,
                isConnected: vm.broadcastTournament != nil,
                isLoading: vm.broadcastLoading,
                errorMessage: vm.broadcastModalError,
                palette: palette,
                onConnect: { input in
                    vm.connectToBroadcast(input: input)
                },
                onDisconnect: {
                    vm.exitBroadcast()
                    vm.broadcastModalOpen = false
                },
                onCancel: {
                    vm.broadcastModalOpen = false
                }
            )
            .presentationDetents([.fraction(0.52), .medium])
        }
        .onChange(of: scenePhase) { _, nextPhase in
            vm.setSceneActive(nextPhase == .active)
        }
        .onChange(of: vm.editMode) { _, isEditing in
            if !isEditing {
                editorTool = .move
            }
        }
    }

    // MARK: - Command Header

    private var commandHeader: some View {
        HStack(spacing: 10) {
            HStack(spacing: 9) {
                Image("ValkLogoMark")
                    .resizable()
                    .frame(width: 28, height: 28)
                    .clipShape(RoundedRectangle(cornerRadius: 6))
                    .overlay(
                        RoundedRectangle(cornerRadius: 6)
                            .stroke(palette.outlineVariant, lineWidth: 0.75)
                    )

                Text("ValkLens")
                    .font(ValkFont.display(20))
                    .foregroundStyle(palette.onSurface)
            }

            Spacer()

            Button {
                vm.themePreference = (effectiveScheme == .dark) ? .light : .dark
            } label: {
                Image(systemName: effectiveScheme == .dark ? "sun.max" : "moon")
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(palette.onSurfaceVariant)
                    .frame(width: 34, height: 34)
                    .background(palette.surfaceLow)
                    .clipShape(RoundedRectangle(cornerRadius: 6))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Toggle color theme")

            Menu {
                Button {
                    showPhotoPicker = true
                } label: {
                    Label("Photos & screenshots", systemImage: "photo.on.rectangle")
                }

                Button {
                    vm.pasteFromClipboard()
                } label: {
                    Label("Paste image or FEN", systemImage: "doc.on.clipboard")
                }

                if UIImagePickerController.isSourceTypeAvailable(.camera) {
                    Button {
                        showCamera = true
                    } label: {
                        Label("Scan with camera", systemImage: "camera")
                    }
                }

                Divider()

                Button {
                    vm.openBroadcastSheet()
                } label: {
                    Label("Live broadcast", systemImage: "dot.radiowaves.left.and.right")
                }

                Button {
                    vm.openBoardEditor()
                } label: {
                    Label("Open board editor", systemImage: "square.grid.3x3")
                }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "viewfinder")
                        .font(.system(size: 13, weight: .semibold))
                    Text(vm.isScanning ? "Scanning…" : "Scan")
                        .font(ValkFont.sans(13, weight: .semibold))
                    Image(systemName: "chevron.down")
                        .font(.system(size: 10, weight: .semibold))
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(palette.primary)
                .foregroundStyle(palette.onPrimary)
                .clipShape(RoundedRectangle(cornerRadius: 6))
            }
            .disabled(vm.isScanning)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(palette.surfaceLowest)
        .overlay(alignment: .bottom) {
            Rectangle().fill(palette.outlineVariant).frame(height: 1)
        }
    }

    // MARK: - Sub-Toolbar

    private var subToolbar: some View {
        HStack(spacing: 4) {
            // Side-to-move icon-only king pill switcher
            HStack(spacing: 2) {
                turnPillButton(side: .white)
                turnPillButton(side: .black)
            }
            .padding(2)
            .background(effectiveScheme == .dark ? Color(hex: 0x1B1A17) : palette.surfaceContainer)
            .clipShape(Capsule())
            .overlay(
                Capsule().stroke(
                    effectiveScheme == .dark ? Color(hex: 0x3D3A34) : palette.outlineVariant,
                    lineWidth: 1
                )
            )
            .fixedSize(horizontal: true, vertical: false)

            Spacer(minLength: 4)

            if vm.timeline != nil {
                toolbarIcon("photo.badge.plus", label: "Upload image") {
                    showPhotoPicker = true
                }
                if vm.lastSourceImage != nil {
                    toolbarIcon("crop", label: "Crop image") {
                        vm.cropSheetSubtitle = "Adjust crop around the chessboard."
                        vm.cropSheetImage = vm.lastSourceImage
                    }
                }
                toolbarIcon("arrow.counterclockwise", label: "Reset position") {
                    vm.resetToScanned()
                }
                .keyboardShortcut("r", modifiers: .command)
                toolbarIcon("arrow.up.arrow.down", label: "Flip board") {
                    vm.orientation = vm.orientation.opposite
                }
                .keyboardShortcut("f", modifiers: .command)
                toolbarIcon(
                    vm.copiedFEN ? "checkmark" : "doc.on.doc",
                    label: "Copy FEN",
                    tint: vm.copiedFEN ? palette.success : nil
                ) {
                    vm.copyFENToClipboard()
                }
                toolbarIcon("pencil", label: "Edit board", active: vm.editMode) {
                    vm.editMode.toggle()
                    vm.syncEngine()
                }
                .keyboardShortcut("e", modifiers: .command)
            }

            toolbarIcon("gearshape", label: "Preferences") {
                showSettings = true
            }
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .background(palette.surfaceLow)
        .overlay(alignment: .bottom) {
            Rectangle().fill(palette.outlineVariant).frame(height: 1)
        }
    }

    private func turnPillButton(side: SideColor) -> some View {
        let active = vm.currentTurn == side
        let isDark = effectiveScheme == .dark
        let activeFill = isDark ? Color(hex: 0x3D3932) : palette.surfaceLowest
        let activeBorder = isDark ? palette.tertiary : palette.tertiary.opacity(0.45)

        return Button {
            vm.setTurn(side)
        } label: {
            ChessPieceView(piece: BoardPiece(color: side, role: .king))
                .frame(width: 18, height: 18)
                .frame(width: 30, height: 26)
                .background(active ? activeFill : .clear)
                .clipShape(Capsule())
                .overlay(
                    Capsule()
                        .stroke(active ? activeBorder : .clear, lineWidth: isDark ? 1.25 : 1)
                )
                .shadow(color: active ? Color.black.opacity(isDark ? 0.35 : 0.12) : .clear, radius: isDark ? 2.5 : 1.5, y: 1)
                .opacity(active ? 1.0 : (isDark ? 0.45 : 0.5))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(side.label) to move")
    }

    private func toolbarIcon(
        _ systemName: String,
        label: String,
        active: Bool = false,
        tint: Color? = nil,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: 13.5, weight: .medium))
                .foregroundStyle(active ? palette.onPrimary : (tint ?? palette.onSurfaceVariant))
                .frame(width: 27, height: 28)
                .background(active ? palette.primary : .clear)
                .clipShape(RoundedRectangle(cornerRadius: 6))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }

    // MARK: - Welcome / Capture Empty State

    private var emptyWelcomeView: some View {
        let hasCamera = UIImagePickerController.isSourceTypeAvailable(.camera)

        return VStack(alignment: .leading, spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Scan a chessboard")
                    .font(ValkFont.display(26))
                    .foregroundStyle(palette.onSurface)
                Text("Import a screenshot from Photos, follow a LiveChessCloud broadcast, or snap a diagram to convert into FEN and analyze offline with Stockfish.")
                    .font(ValkFont.sans(13.5))
                    .foregroundStyle(palette.onSurfaceVariant)
            }

            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                captureTile(
                    icon: "photo.on.rectangle",
                    title: "Photos & screenshots",
                    subtitle: "Pick from library",
                    featured: true
                ) {
                    showPhotoPicker = true
                }

                captureTile(
                    icon: "doc.on.clipboard",
                    title: "Paste clipboard",
                    subtitle: "Image, FEN, or URL",
                    featured: false
                ) {
                    vm.pasteFromClipboard()
                }

                if hasCamera {
                    captureTile(
                        icon: "camera",
                        title: "Camera scanner",
                        subtitle: "Book diagrams & screens",
                        featured: false
                    ) {
                        showCamera = true
                    }
                }

                captureTile(
                    icon: "dot.radiowaves.left.and.right",
                    title: "Live broadcast",
                    subtitle: "Follow LiveChessCloud",
                    featured: false
                ) {
                    vm.openBroadcastSheet()
                }

                if !hasCamera {
                    captureTile(
                        icon: "square.grid.3x3",
                        title: "Board editor",
                        subtitle: "Set up any position",
                        featured: false
                    ) {
                        vm.openBoardEditor()
                    }
                }
            }

            if hasCamera {
                Button {
                    vm.openBoardEditor()
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "square.grid.3x3")
                            .font(.system(size: 14, weight: .semibold))
                        Text("Open board editor")
                            .font(ValkFont.sans(13, weight: .semibold))
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 11)
                    .background(palette.surfaceLowest)
                    .foregroundStyle(palette.onSurface)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(palette.outlineVariant, lineWidth: 1)
                    )
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.top, 8)
    }

    private func captureTile(
        icon: String,
        title: String,
        subtitle: String,
        featured: Bool,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 8) {
                Image(systemName: icon)
                    .font(.system(size: 18, weight: .semibold))
                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(ValkFont.sans(13.5, weight: .semibold))
                    Text(subtitle)
                        .font(ValkFont.sans(11.5))
                        .opacity(0.75)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14)
            .background(featured ? palette.primary : palette.surfaceLowest)
            .foregroundStyle(featured ? palette.onPrimary : palette.onSurface)
            .clipShape(RoundedRectangle(cornerRadius: 8))
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .stroke(featured ? palette.primary : palette.outlineVariant, lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }

    // MARK: - Banner

    private func bannerView(_ b: ScanBanner) -> some View {
        let bg: Color
        let fg: Color
        switch b.kind {
        case .info:
            bg = palette.surfaceLowest
            fg = palette.onSurfaceVariant
        case .warn:
            bg = palette.tertiaryContainer
            fg = palette.onTertiaryContainer
        case .error:
            bg = palette.errorContainer
            fg = palette.onErrorContainer
        }

        return HStack(spacing: 8) {
            HStack(spacing: 5) {
                Text(b.text)
                    .font(ValkFont.sans(12, weight: .medium))
                if let detail = b.monoDetail {
                    Text("(\(detail))")
                        .font(ValkFont.mono(11.5))
                }
            }
            .foregroundStyle(fg)

            Spacer(minLength: 4)

            if b.showCropAction, let img = vm.lastSourceImage {
                chipButton("Crop", color: fg) {
                    vm.cropSheetSubtitle = "Tighten crop around the chessboard."
                    vm.cropSheetImage = img
                }
            }
            if b.showEditAction {
                chipButton("Edit", color: fg) {
                    vm.editMode = true
                    vm.syncEngine()
                }
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 9)
        .background(bg)
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(palette.outlineVariant, lineWidth: 1)
        )
    }

    private func chipButton(_ title: String, color: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(ValkFont.sans(11, weight: .semibold))
                .foregroundStyle(color)
                .padding(.horizontal, 9)
                .padding(.vertical, 4)
                .overlay(Capsule().stroke(color, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }

    // MARK: - Multi-Board Visual Thumbnail Dropdown

    private func describeDetectedBoard(_ item: DetectedBoardItem, index: Int, total: Int) -> (title: String, meta: String) {
        let pieceCount = item.output.placement.filter { $0.isLetter }.count
        let pos = ChessPosition.parse(fen: item.output.fen)
        let turn = pos?.turn ?? .white
        let king = turn == .white ? "♔" : "♚"
        let posHint: String
        if total == 2 {
            posHint = index == 0 ? " · Left" : " · Right"
        } else if total == 3 {
            posHint = index == 0 ? " · Left" : (index == 1 ? " · Center" : " · Right")
        } else {
            posHint = ""
        }
        return ("Board \(index + 1)\(posHint)", "\(king) \(turn.label) · \(pieceCount) pcs")
    }

    @ViewBuilder
    private var boardPickerView: some View {
        let boards = vm.detectedBoards
        let safeIndex = boards.indices.contains(vm.selectedBoardIndex) ? vm.selectedBoardIndex : 0
        let active = boards[safeIndex]
        let activeDesc = describeDetectedBoard(active, index: safeIndex, total: boards.count)

        if vm.multiBoardView == .wall && vm.wallFocused {
            HStack(spacing: 8) {
                Button {
                    vm.wallFocused = false
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "arrow.left")
                            .font(.system(size: 11.5, weight: .semibold))
                        Text("All \(boards.count) boards")
                            .font(ValkFont.sans(12, weight: .semibold))
                    }
                    .foregroundStyle(palette.onSurface)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(palette.surfaceLowest)
                    .clipShape(RoundedRectangle(cornerRadius: 7))
                    .overlay(
                        RoundedRectangle(cornerRadius: 7)
                            .stroke(palette.outlineVariant, lineWidth: 1)
                    )
                }
                .buttonStyle(.plain)

                Spacer(minLength: 4)

                Text(activeDesc.title)
                    .font(ValkFont.sans(12, weight: .semibold))
                    .foregroundStyle(palette.onSurfaceVariant)
            }
        } else if vm.multiBoardView == .strip {
            ScrollViewReader { proxy in
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 7) {
                        ForEach(Array(boards.enumerated()), id: \.element.id) { idx, item in
                            let desc = describeDetectedBoard(item, index: idx, total: boards.count)
                            let selected = idx == safeIndex
                            Button {
                                vm.selectDetectedBoard(at: idx)
                            } label: {
                                HStack(spacing: 8) {
                                    if let thumb = item.thumbnail {
                                        Image(uiImage: thumb)
                                            .resizable()
                                            .scaledToFill()
                                            .frame(width: 34, height: 34)
                                            .clipShape(RoundedRectangle(cornerRadius: 4))
                                            .overlay(
                                                RoundedRectangle(cornerRadius: 4)
                                                    .stroke(palette.outlineVariant, lineWidth: 0.75)
                                            )
                                    } else {
                                        MiniChessboardView(
                                            position: ChessPosition.parse(fen: item.output.fen),
                                            orientation: item.output.orientation,
                                            palette: palette
                                        )
                                        .frame(width: 34, height: 34)
                                    }

                                    VStack(alignment: .leading, spacing: 1) {
                                        Text(desc.title)
                                            .font(ValkFont.sans(11.5, weight: .semibold))
                                            .foregroundStyle(palette.onSurface)
                                            .lineLimit(1)
                                        Text(desc.meta)
                                            .font(ValkFont.mono(10.5))
                                            .foregroundStyle(palette.onSurfaceVariant)
                                            .lineLimit(1)
                                    }
                                }
                                .frame(width: 150, alignment: .leading)
                                .padding(.horizontal, 7)
                                .padding(.vertical, 6)
                                .background(selected ? palette.tertiaryContainer : palette.surfaceLowest)
                                .clipShape(RoundedRectangle(cornerRadius: 8))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 8)
                                        .stroke(
                                            selected ? palette.tertiary : palette.outlineVariant,
                                            lineWidth: selected ? 1.5 : 1
                                        )
                                )
                            }
                            .buttonStyle(.plain)
                            .id(idx)
                        }
                    }
                }
                .onChange(of: safeIndex) { _, next in
                    withAnimation(.easeOut(duration: 0.2)) {
                        proxy.scrollTo(next, anchor: .center)
                    }
                }
            }
        } else {
            VStack(spacing: 6) {
                if vm.multiBoardView == .stepper {
                    HStack(spacing: 5) {
                        Button {
                            showBoardPicker = false
                            if safeIndex > 0 { vm.selectDetectedBoard(at: safeIndex - 1) }
                        } label: {
                            Image(systemName: "chevron.left")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(palette.onSurface)
                                .opacity(safeIndex <= 0 ? 0.3 : 1.0)
                                .frame(width: 30, height: 30)
                                .background(palette.surfaceLow)
                                .clipShape(RoundedRectangle(cornerRadius: 6))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 6)
                                        .stroke(palette.outlineVariant, lineWidth: 1)
                                )
                        }
                        .buttonStyle(.plain)
                        .disabled(safeIndex <= 0)

                        Button {
                            withAnimation(.easeOut(duration: 0.16)) {
                                showBoardPicker.toggle()
                            }
                        } label: {
                            HStack(spacing: 8) {
                                if let thumb = active.thumbnail {
                                    Image(uiImage: thumb)
                                        .resizable()
                                        .scaledToFill()
                                        .frame(width: 24, height: 24)
                                        .clipShape(RoundedRectangle(cornerRadius: 4))
                                        .overlay(
                                            RoundedRectangle(cornerRadius: 4)
                                                .stroke(palette.outlineVariant, lineWidth: 0.75)
                                        )
                                }

                                VStack(alignment: .leading, spacing: 1) {
                                    HStack(spacing: 4) {
                                        Text(activeDesc.title)
                                            .font(ValkFont.sans(12, weight: .semibold))
                                            .foregroundStyle(palette.onSurface)
                                            .lineLimit(1)
                                        Text("(\(safeIndex + 1)/\(boards.count))")
                                            .font(ValkFont.mono(10.5))
                                            .foregroundStyle(palette.onSurfaceVariant)
                                    }
                                    Text(activeDesc.meta)
                                        .font(ValkFont.mono(10.5))
                                        .foregroundStyle(palette.onSurfaceVariant)
                                        .lineLimit(1)
                                }
                                Spacer(minLength: 2)
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)

                        Button {
                            showBoardPicker = false
                            if safeIndex + 1 < boards.count { vm.selectDetectedBoard(at: safeIndex + 1) }
                        } label: {
                            Image(systemName: "chevron.right")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(palette.onSurface)
                                .opacity(safeIndex + 1 >= boards.count ? 0.3 : 1.0)
                                .frame(width: 30, height: 30)
                                .background(palette.surfaceLow)
                                .clipShape(RoundedRectangle(cornerRadius: 6))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 6)
                                        .stroke(palette.outlineVariant, lineWidth: 1)
                                )
                        }
                        .buttonStyle(.plain)
                        .disabled(safeIndex + 1 >= boards.count)
                    }
                    .padding(5)
                    .background(palette.surfaceLowest)
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(showBoardPicker ? palette.tertiary : palette.outlineVariant, lineWidth: 1)
                    )

                    if boards.count <= 12 {
                        HStack(spacing: 5) {
                            ForEach(0..<boards.count, id: \.self) { idx in
                                let selected = idx == safeIndex
                                Button {
                                    showBoardPicker = false
                                    vm.selectDetectedBoard(at: idx)
                                } label: {
                                    Capsule()
                                        .fill(selected ? palette.tertiary : palette.outlineVariant)
                                        .frame(width: selected ? 18 : 6, height: 5)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                } else {
                    Button {
                        withAnimation(.easeOut(duration: 0.16)) {
                            showBoardPicker.toggle()
                        }
                    } label: {
                        HStack(spacing: 8) {
                            if let thumb = active.thumbnail {
                                Image(uiImage: thumb)
                                    .resizable()
                                    .scaledToFill()
                                    .frame(width: 24, height: 24)
                                    .clipShape(RoundedRectangle(cornerRadius: 4))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 4)
                                            .stroke(palette.outlineVariant, lineWidth: 0.75)
                                    )
                            }

                            HStack(spacing: 6) {
                                Text(activeDesc.title)
                                    .font(ValkFont.sans(12.5, weight: .semibold))
                                    .foregroundStyle(palette.onSurface)
                                Text(activeDesc.meta)
                                    .font(ValkFont.mono(11))
                                    .foregroundStyle(palette.onSurfaceVariant)
                                    .lineLimit(1)
                            }

                            Spacer(minLength: 4)

                            Text("\(boards.count) boards")
                                .font(ValkFont.mono(10.5))
                                .padding(.horizontal, 7)
                                .padding(.vertical, 2)
                                .background(palette.tertiaryContainer)
                                .foregroundStyle(palette.onTertiaryContainer)
                                .clipShape(Capsule())

                            Image(systemName: "chevron.down")
                                .font(.system(size: 11, weight: .semibold))
                                .foregroundStyle(palette.onSurfaceVariant)
                                .rotationEffect(.degrees(showBoardPicker ? 180 : 0))
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 7)
                        .background(palette.surfaceLowest)
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                        .overlay(
                            RoundedRectangle(cornerRadius: 8)
                                .stroke(showBoardPicker ? palette.tertiary : palette.outlineVariant, lineWidth: 1)
                        )
                    }
                    .buttonStyle(.plain)
                }

                if showBoardPicker {
                    VStack(spacing: 4) {
                        ForEach(Array(boards.enumerated()), id: \.element.id) { idx, item in
                            let desc = describeDetectedBoard(item, index: idx, total: boards.count)
                            let selected = idx == safeIndex
                            Button {
                                vm.selectDetectedBoard(at: idx)
                                withAnimation(.easeOut(duration: 0.14)) {
                                    showBoardPicker = false
                                }
                            } label: {
                                HStack(spacing: 10) {
                                    if let thumb = item.thumbnail {
                                        Image(uiImage: thumb)
                                            .resizable()
                                            .scaledToFill()
                                            .frame(width: 38, height: 38)
                                            .clipShape(RoundedRectangle(cornerRadius: 4))
                                            .overlay(
                                                RoundedRectangle(cornerRadius: 4)
                                                    .stroke(palette.outlineVariant, lineWidth: 0.75)
                                            )
                                    }

                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(desc.title)
                                            .font(ValkFont.sans(12.5, weight: .semibold))
                                            .foregroundStyle(palette.onSurface)
                                        Text(desc.meta)
                                            .font(ValkFont.mono(11))
                                            .foregroundStyle(palette.onSurfaceVariant)
                                    }

                                    Spacer(minLength: 4)

                                    if selected {
                                        Image(systemName: "checkmark")
                                            .font(.system(size: 12, weight: .semibold))
                                            .foregroundStyle(palette.tertiary)
                                    }
                                }
                                .padding(.horizontal, 8)
                                .padding(.vertical, 6)
                                .background(selected ? palette.tertiaryContainer : .clear)
                                .clipShape(RoundedRectangle(cornerRadius: 6))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 6)
                                        .stroke(selected ? palette.tertiary.opacity(0.45) : .clear, lineWidth: 1)
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(6)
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

    // MARK: - Live Broadcast Bar & Player Helpers

    private func broadcastBar(tournament: BroadcastTournament) -> some View {
        BroadcastBarView(
            tournament: tournament,
            roundNumber: vm.broadcastRound,
            pairings: vm.broadcastPairings,
            boardNumber: vm.broadcastBoard,
            isGameLive: vm.liveGame?.live ?? false,
            gameResult: vm.liveGame?.result ?? vm.activeBroadcastPairing?.result,
            isLoading: vm.broadcastLoading,
            viewMode: vm.multiBoardView,
            previewSnapshots: vm.broadcastPreviews,
            wallFocused: vm.wallFocused,
            palette: palette,
            onShowWall: { vm.wallFocused = false },
            onSelectRound: { round in vm.selectBroadcastRound(round) },
            onSelectBoard: { board in vm.selectBroadcastBoard(board) },
            onChangeBroadcast: { vm.openBroadcastSheet() }
        )
    }

    private func broadcastScoreText(for side: SideColor, result: String?) -> String? {
        guard let result else { return nil }
        switch result {
        case "1-0": return side == .white ? "1" : "0"
        case "0-1": return side == .white ? "0" : "1"
        case "½-½": return "½"
        default: return nil
        }
    }

    // MARK: - Board Card

    private func boardCard(timeline: GameTimeline, position: ChessPosition) -> some View {
        let broadcastPairing = vm.broadcastTournament != nil ? vm.activeBroadcastPairing : nil
        let topSide: SideColor = vm.orientation == .white ? .black : .white
        let bottomSide: SideColor = vm.orientation
        let gameResult = vm.liveGame?.result ?? broadcastPairing?.result

        return VStack(spacing: 0) {
            if let pairing = broadcastPairing {
                let topPlayer = topSide == .white ? pairing.white : pairing.black
                let topClock = topSide == .white ? vm.liveGame?.whiteClockSec : vm.liveGame?.blackClockSec
                BroadcastPlayerStripView(
                    side: topSide,
                    player: topPlayer,
                    clockSeconds: topClock,
                    isClockRunning: vm.liveGame?.clockRunning == topSide,
                    scoreText: broadcastScoreText(for: topSide, result: gameResult),
                    isTop: true,
                    palette: palette
                )
            }

            HStack(alignment: .top, spacing: 6) {
                EvalBarView(
                    topLine: vm.stockfish.lines.first,
                    orientation: vm.orientation,
                    active: vm.engineEnabled && !vm.editMode,
                    palette: palette
                )

                ChessboardView(
                    position: position,
                    orientation: vm.orientation,
                    lastMove: timeline.lastMove,
                    lowConfidenceSquares: vm.lowConfidenceSquares,
                    editMode: vm.editMode,
                    editorTool: editorTool,
                    showArrows: vm.showBestMoveArrows && vm.engineEnabled && (!vm.threatMode || vm.threatAvailable),
                    threatMode: vm.activeThreatMode,
                    engineLines: vm.stockfish.lines,
                    palette: palette,
                    onPlayMove: { from, to, promo in vm.playMove(from: from, to: to, promotion: promo) },
                    onEditPosition: { edited in vm.applyEditedPosition(edited) }
                )
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 8)
            .padding(.top, 8)
            .padding(.bottom, 6)

            if let pairing = broadcastPairing {
                let bottomPlayer = bottomSide == .white ? pairing.white : pairing.black
                let bottomClock = bottomSide == .white ? vm.liveGame?.whiteClockSec : vm.liveGame?.blackClockSec
                BroadcastPlayerStripView(
                    side: bottomSide,
                    player: bottomPlayer,
                    clockSeconds: bottomClock,
                    isClockRunning: vm.liveGame?.clockRunning == bottomSide,
                    scoreText: broadcastScoreText(for: bottomSide, result: gameResult),
                    isTop: false,
                    palette: palette
                )
            }

            // Move navigation strip (or compact editor tool hint while editing)
            if vm.editMode {
                HStack {
                    Spacer(minLength: 0)
                    Text(editorTool.hintText)
                        .font(ValkFont.sans(11))
                        .foregroundStyle(palette.onSurfaceVariant)
                        .lineLimit(1)
                        .truncationMode(.tail)
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 7)
                .background(palette.surfaceLow)
                .overlay(alignment: .top) {
                    Rectangle().fill(palette.outlineVariant).frame(height: 1)
                }
            } else {
            HStack(spacing: 4) {
                navBtn("backward.end", disabled: timeline.currentIndex == 0) { vm.navigate(to: 0) }
                navBtn("chevron.left", disabled: timeline.currentIndex == 0) { vm.navigate(to: timeline.currentIndex - 1) }
                navBtn("chevron.right", disabled: timeline.currentIndex >= timeline.moves.count) { vm.navigate(to: timeline.currentIndex + 1) }
                navBtn("forward.end", disabled: timeline.currentIndex >= timeline.moves.count) { vm.navigate(to: timeline.moves.count) }

                Text(
                    timeline.moves.isEmpty
                        ? (vm.editMode ? "Editor" : "Analysis")
                        : "\(timeline.currentIndex)/\(timeline.moves.count)"
                )
                .font(ValkFont.mono(11))
                .foregroundStyle(palette.onSurfaceVariant)
                .padding(.leading, 4)
                .fixedSize()

                if vm.broadcastTournament != nil, let live = vm.liveGame, !vm.isFollowingLive {
                    Button {
                        vm.jumpToLive()
                    } label: {
                        HStack(spacing: 5) {
                            if live.live {
                                LivePulseDot()
                            }
                            Text(
                                live.live
                                    ? (vm.unseenLiveMoves > 0 ? "Live (+\(vm.unseenLiveMoves))" : "Jump to live")
                                    : "Back to game"
                            )
                            .font(ValkFont.sans(11, weight: .semibold))
                            .lineLimit(1)
                            .fixedSize()
                        }
                        .foregroundStyle(palette.success)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(Color(hex: 0x2F9E5B, opacity: 0.14))
                        .clipShape(Capsule())
                        .overlay(
                            Capsule().stroke(Color(hex: 0x2F9E5B, opacity: 0.45), lineWidth: 1)
                        )
                    }
                    .buttonStyle(.plain)
                    .padding(.leading, 4)
                } else if let opening = vm.currentOpening {
                    HStack(spacing: 4) {
                        Text(opening.eco)
                            .font(ValkFont.mono(10.5))
                            .foregroundStyle(palette.tertiary)
                            .fixedSize()
                        Text(opening.name)
                            .font(ValkFont.sans(11, weight: .medium))
                            .foregroundStyle(palette.onSurface)
                            .lineLimit(1)
                            .truncationMode(.tail)
                    }
                    .padding(.horizontal, 7)
                    .padding(.vertical, 3)
                    .background(palette.surfaceContainer)
                    .clipShape(Capsule())
                    .overlay(Capsule().stroke(palette.outlineVariant, lineWidth: 1))
                    .padding(.leading, 4)
                    .accessibilityLabel(opening.displayLabel)
                }

                Spacer(minLength: 4)

                navBtn("arrow.counterclockwise", disabled: timeline.moves.isEmpty) {
                    vm.resetToScanned()
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(palette.surfaceLow)
            .overlay(alignment: .top) {
                Rectangle().fill(palette.outlineVariant).frame(height: 1)
            }
            }
        }
        .background(palette.surfaceLowest)
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(palette.outlineVariant, lineWidth: 1)
        )
    }

    private func navBtn(_ icon: String, disabled: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(palette.onSurfaceVariant)
                .opacity(disabled ? 0.35 : 1.0)
                .frame(width: 30, height: 28)
        }
        .disabled(disabled)
        .buttonStyle(.plain)
    }

    private func boardEditorPanel(position: ChessPosition) -> some View {
        BoardEditorPanelView(
            position: position,
            editorTool: $editorTool,
            effectiveScheme: effectiveScheme,
            palette: palette,
            onEditPosition: { edited in vm.applyEditedPosition(edited) },
            onSetTurn: { side in vm.preferredTurn = side },
            onDone: {
                vm.editMode = false
                editorTool = .move
                vm.syncEngine()
            }
        )
    }

    // MARK: - Stockfish Card

    private func engineCard(fen: String) -> some View {
        let activeThreat = vm.activeThreatMode
        let evalFEN = vm.engineTargetFEN ?? fen
        let top = vm.stockfish.lines.first
        let whiteAdv = (top?.scoreValue ?? 0) >= 0
        let threatAccent = effectiveScheme == .dark ? Color(hex: 0xFF9C94) : Color(hex: 0xC93838)

        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                HStack(spacing: 6) {
                    Text("Stockfish")
                        .font(ValkFont.sans(13.5, weight: .semibold))
                        .foregroundStyle(palette.onSurface)
                        .lineLimit(1)
                        .fixedSize()

                    if vm.engineEnabled && (!vm.threatMode || vm.threatAvailable) {
                        Text(top?.formattedScore ?? "—")
                            .font(ValkFont.mono(11.5))
                            .lineLimit(1)
                            .fixedSize()
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2)
                            .background(
                                activeThreat
                                    ? Color(hex: 0xC93838, opacity: 0.16)
                                    : (whiteAdv ? Color.white : Color(hex: 0x262522))
                            )
                            .foregroundStyle(
                                activeThreat
                                    ? threatAccent
                                    : (whiteAdv ? Color(hex: 0x1C1B19) : Color(hex: 0xF5F4F0))
                            )
                            .clipShape(Capsule())
                            .overlay(
                                Capsule().stroke(
                                    activeThreat ? Color(hex: 0xC93838, opacity: 0.45) : palette.outlineVariant,
                                    lineWidth: 1
                                )
                            )

                        Text(
                            vm.stockfish.isRunning
                                ? "d\(vm.stockfish.depth)…"
                                : (vm.stockfish.depth > 0 ? "d\(vm.stockfish.depth)" : "ready")
                        )
                        .font(ValkFont.mono(11))
                        .foregroundStyle(palette.onSurfaceVariant)
                        .lineLimit(1)
                        .fixedSize()
                    }
                }

                Spacer(minLength: 4)

                HStack(spacing: 6) {
                    Button {
                        vm.toggleThreatMode()
                    } label: {
                        Image(systemName: "scope")
                            .font(.system(size: 13.5, weight: .semibold))
                            .frame(width: 28, height: 28)
                            .background(vm.threatMode ? Color(hex: 0xC93838) : palette.surfaceLow)
                            .foregroundStyle(vm.threatMode ? Color.white : palette.onSurfaceVariant)
                            .clipShape(RoundedRectangle(cornerRadius: 6))
                            .overlay(
                                RoundedRectangle(cornerRadius: 6)
                                    .stroke(vm.threatMode ? Color(hex: 0xC93838) : palette.outlineVariant, lineWidth: 1)
                            )
                            .opacity(!vm.threatAvailable && !vm.threatMode ? 0.4 : 1.0)
                    }
                    .disabled(!vm.threatAvailable && !vm.threatMode)
                    .buttonStyle(.plain)
                    .accessibilityLabel(vm.threatMode ? "Exit opponent threat mode" : "Show opponent threat")

                    Button {
                        withAnimation(.easeOut(duration: 0.16)) {
                            showEngineSettings.toggle()
                        }
                    } label: {
                        Image(systemName: "gearshape")
                            .font(.system(size: 14, weight: .medium))
                            .foregroundStyle(showEngineSettings ? palette.onPrimary : palette.onSurfaceVariant)
                            .frame(width: 28, height: 28)
                            .background(showEngineSettings ? palette.primary : palette.surfaceLow)
                            .clipShape(RoundedRectangle(cornerRadius: 6))
                            .overlay(
                                RoundedRectangle(cornerRadius: 6)
                                    .stroke(showEngineSettings ? palette.primary : palette.outlineVariant, lineWidth: 1)
                            )
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Engine settings")

                    Toggle("Toggle engine", isOn: Binding(
                        get: { vm.engineEnabled },
                        set: { vm.setEngineEnabled($0) }
                    ))
                    .labelsHidden()
                    .tint(palette.tertiary)
                }
            }

            if showEngineSettings {
                engineSettingsDrawer
            }

            if vm.engineEnabled && vm.threatMode && !vm.threatAvailable {
                Text("King is in check — opponent null-move threat is unavailable.")
                    .font(ValkFont.sans(11.5))
                    .foregroundStyle(palette.onSurfaceVariant)
            } else if vm.engineEnabled, let err = vm.stockfish.error {
                Text(err)
                    .font(ValkFont.sans(12))
                    .foregroundStyle(palette.error)
            } else if vm.engineEnabled, !vm.stockfish.lines.isEmpty {
                let startPos = ChessPosition.parse(fen: evalFEN)
                let startTurn = startPos?.turn ?? .white
                let startMoveNum = startPos?.fullmoveNumber ?? 1

                VStack(spacing: 5) {
                    ForEach(vm.stockfish.lines) { line in
                        let sanMoves = GameTimeline.uciLineToSAN(fen: evalFEN, uciMoves: line.pv, maxMoves: 7)
                        let tokens: [(idx: Int, prefix: String, san: String)] = {
                            var moveNum = startMoveNum
                            var turn = startTurn
                            return sanMoves.enumerated().map { idx, san in
                                var prefix = ""
                                if turn == .white {
                                    prefix = "\(moveNum)."
                                    turn = .black
                                } else {
                                    if idx == 0 { prefix = "\(moveNum)…" }
                                    moveNum += 1
                                    turn = .white
                                }
                                return (idx, prefix, san)
                            }
                        }()

                        HStack(spacing: 6) {
                            if activeThreat {
                                Text(line.formattedScore)
                                    .font(ValkFont.mono(11.5))
                                    .foregroundStyle(threatAccent)
                                    .frame(width: 44, alignment: .leading)
                                    .padding(.vertical, 3)
                            } else {
                                Button {
                                    if let first = line.pv.first {
                                        vm.playUCILine([first])
                                    }
                                } label: {
                                    Text(line.formattedScore)
                                        .font(ValkFont.mono(11.5))
                                        .foregroundStyle(palette.tertiary)
                                        .frame(width: 44, alignment: .leading)
                                        .padding(.vertical, 3)
                                }
                                .buttonStyle(.plain)
                            }

                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 3) {
                                    ForEach(tokens, id: \.idx) { tok in
                                        if activeThreat {
                                            HStack(spacing: 2) {
                                                if !tok.prefix.isEmpty {
                                                    Text(tok.prefix)
                                                        .font(ValkFont.mono(10.5))
                                                        .foregroundStyle(palette.onSurfaceVariant)
                                                }
                                                Text(tok.san)
                                                    .font(ValkFont.mono(11.5))
                                                    .foregroundStyle(palette.onSurface)
                                            }
                                            .padding(.horizontal, 4)
                                            .padding(.vertical, 3)
                                        } else {
                                            Button {
                                                vm.playUCILine(Array(line.pv.prefix(tok.idx + 1)))
                                            } label: {
                                                HStack(spacing: 2) {
                                                    if !tok.prefix.isEmpty {
                                                        Text(tok.prefix)
                                                            .font(ValkFont.mono(10.5))
                                                            .foregroundStyle(palette.onSurfaceVariant)
                                                    }
                                                    Text(tok.san)
                                                        .font(ValkFont.mono(11.5))
                                                        .foregroundStyle(palette.onSurface)
                                                }
                                                .padding(.horizontal, 5)
                                                .padding(.vertical, 3)
                                                .background(palette.surfaceContainer.opacity(0.6))
                                                .clipShape(RoundedRectangle(cornerRadius: 4))
                                            }
                                            .buttonStyle(.plain)
                                        }
                                    }
                                }
                            }
                        }
                        .padding(.horizontal, 8)
                        .padding(.vertical, 5)
                        .background(activeThreat ? Color(hex: 0xC93838, opacity: 0.08) : palette.surfaceLow)
                        .clipShape(RoundedRectangle(cornerRadius: 6))
                        .overlay(
                            RoundedRectangle(cornerRadius: 6)
                                .stroke(activeThreat ? Color(hex: 0xC93838, opacity: 0.35) : palette.outlineVariant, lineWidth: 1)
                        )
                    }
                }
            }
        }
        .padding(12)
        .background(palette.surfaceLowest)
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(palette.outlineVariant, lineWidth: 1)
        )
    }

    private var engineSettingsDrawer: some View {
        VStack(spacing: 10) {
            Rectangle()
                .fill(palette.outlineVariant)
                .frame(height: 1)

            // MultiPV Lines (1..5)
            HStack {
                Text("Lines")
                    .font(ValkFont.sans(12, weight: .medium))
                    .foregroundStyle(palette.onSurfaceVariant)
                Spacer()
                HStack(spacing: 2) {
                    ForEach([1, 2, 3, 4, 5], id: \.self) { count in
                        let selected = vm.multiPV == count
                        Button {
                            vm.multiPV = count
                        } label: {
                            Text("\(count)")
                                .font(ValkFont.mono(11.5))
                                .padding(.horizontal, 9)
                                .padding(.vertical, 4)
                                .background(selected ? palette.primary : .clear)
                                .foregroundStyle(selected ? palette.onPrimary : palette.onSurfaceVariant)
                                .clipShape(RoundedRectangle(cornerRadius: 4))
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(2)
                .background(palette.surfaceLow)
                .clipShape(RoundedRectangle(cornerRadius: 6))
                .overlay(
                    RoundedRectangle(cornerRadius: 6)
                        .stroke(palette.outlineVariant, lineWidth: 1)
                )
            }

            // Depth slider (10..24) + Infinite toggle
            HStack(spacing: 8) {
                Text("Depth")
                    .font(ValkFont.sans(12, weight: .medium))
                    .foregroundStyle(palette.onSurfaceVariant)

                Slider(
                    value: Binding(
                        get: { Double(vm.engineDepth) },
                        set: { vm.engineDepth = Int($0.rounded()) }
                    ),
                    in: 10...24,
                    step: 1
                )
                .tint(palette.tertiary)
                .disabled(vm.infiniteAnalysis)
                .opacity(vm.infiniteAnalysis ? 0.4 : 1.0)

                Text(vm.infiniteAnalysis ? "∞" : "d\(vm.engineDepth)")
                    .font(ValkFont.mono(11.5))
                    .foregroundStyle(palette.onSurface)
                    .frame(width: 28, alignment: .trailing)

                Button {
                    vm.infiniteAnalysis.toggle()
                } label: {
                    Image(systemName: "infinity")
                        .font(.system(size: 12, weight: .semibold))
                        .frame(width: 28, height: 26)
                        .background(vm.infiniteAnalysis ? palette.tertiary : palette.surfaceLow)
                        .foregroundStyle(vm.infiniteAnalysis ? palette.onTertiary : palette.onSurfaceVariant)
                        .clipShape(RoundedRectangle(cornerRadius: 5))
                        .overlay(
                            RoundedRectangle(cornerRadius: 5)
                                .stroke(vm.infiniteAnalysis ? palette.tertiary : palette.outlineVariant, lineWidth: 1)
                        )
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Toggle infinite analysis")
            }

            // Hash Size (16 / 32 / 64 / 128 MB)
            HStack {
                Text("Hash")
                    .font(ValkFont.sans(12, weight: .medium))
                    .foregroundStyle(palette.onSurfaceVariant)
                Spacer()
                HStack(spacing: 2) {
                    ForEach([16, 32, 64, 128], id: \.self) { mb in
                        let selected = vm.hashMB == mb
                        Button {
                            vm.hashMB = mb
                        } label: {
                            Text("\(mb)M")
                                .font(ValkFont.mono(11))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 4)
                                .background(selected ? palette.primary : .clear)
                                .foregroundStyle(selected ? palette.onPrimary : palette.onSurfaceVariant)
                                .clipShape(RoundedRectangle(cornerRadius: 4))
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(2)
                .background(palette.surfaceLow)
                .clipShape(RoundedRectangle(cornerRadius: 6))
                .overlay(
                    RoundedRectangle(cornerRadius: 6)
                        .stroke(palette.outlineVariant, lineWidth: 1)
                )
            }

            // Best-move arrows toggle
            HStack {
                Text("Best-move arrows")
                    .font(ValkFont.sans(12, weight: .medium))
                    .foregroundStyle(palette.onSurfaceVariant)
                Spacer()
                Toggle("Best-move arrows", isOn: $vm.showBestMoveArrows)
                    .labelsHidden()
                    .tint(palette.tertiary)
            }
        }
        .padding(.top, 2)
    }

    // MARK: - Collapsible FEN & PGN Card

    private var fenPgnCard: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 6) {
                Button {
                    withAnimation(.easeOut(duration: 0.16)) {
                        showFenPgn.toggle()
                    }
                } label: {
                    HStack(spacing: 7) {
                        Text("FEN / PGN")
                            .font(ValkFont.sans(12, weight: .semibold))
                            .foregroundStyle(palette.onSurface)
                            .fixedSize()

                        Text(vm.currentFEN ?? "")
                            .font(ValkFont.mono(11))
                            .foregroundStyle(palette.onSurfaceVariant)
                            .lineLimit(1)
                            .truncationMode(.tail)

                        Spacer(minLength: 4)

                        Image(systemName: "chevron.down")
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundStyle(palette.onSurfaceVariant)
                            .rotationEffect(.degrees(showFenPgn ? 180 : 0))
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)

                quickCopyChip(label: "FEN", copied: vm.copiedFEN) {
                    vm.copyFENToClipboard()
                }
                quickCopyChip(label: "PGN", copied: vm.copiedPGN) {
                    vm.copyPGNToClipboard()
                }
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)

            if showFenPgn {
                Rectangle()
                    .fill(palette.outlineVariant)
                    .frame(height: 1)

                VStack(alignment: .leading, spacing: 10) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("FEN")
                            .font(ValkFont.sans(11, weight: .semibold))
                            .foregroundStyle(palette.onSurfaceVariant)
                        HStack(spacing: 6) {
                            TextField("FEN string", text: $vm.fenDraft)
                                .font(ValkFont.mono(11.5))
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .padding(.horizontal, 9)
                                .padding(.vertical, 8)
                                .background(palette.surfaceLow)
                                .clipShape(RoundedRectangle(cornerRadius: 6))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 6)
                                        .stroke(palette.outlineVariant, lineWidth: 1)
                                )
                            Button("Set FEN") { vm.applyFENDraft() }
                                .font(ValkFont.sans(12, weight: .semibold))
                                .padding(.horizontal, 11)
                                .padding(.vertical, 8)
                                .background(palette.secondaryContainer)
                                .foregroundStyle(palette.onSecondaryContainer)
                                .clipShape(RoundedRectangle(cornerRadius: 6))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 6)
                                        .stroke(palette.outlineVariant, lineWidth: 1)
                                )
                        }
                    }

                    VStack(alignment: .leading, spacing: 4) {
                        Text("PGN")
                            .font(ValkFont.sans(11, weight: .semibold))
                            .foregroundStyle(palette.onSurfaceVariant)
                        HStack(alignment: .top, spacing: 6) {
                            TextEditor(text: $vm.pgnDraft)
                                .font(ValkFont.mono(11.5))
                                .scrollContentBackground(.hidden)
                                .frame(minHeight: 62, maxHeight: 96)
                                .padding(6)
                                .background(palette.surfaceLow)
                                .clipShape(RoundedRectangle(cornerRadius: 6))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 6)
                                        .stroke(palette.outlineVariant, lineWidth: 1)
                                )
                            Button("Set PGN") { vm.applyPGNDraft() }
                                .font(ValkFont.sans(12, weight: .semibold))
                                .padding(.horizontal, 11)
                                .padding(.vertical, 8)
                                .background(palette.secondaryContainer)
                                .foregroundStyle(palette.onSecondaryContainer)
                                .clipShape(RoundedRectangle(cornerRadius: 6))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 6)
                                        .stroke(palette.outlineVariant, lineWidth: 1)
                                )
                        }
                    }

                    if let ioError = vm.ioError {
                        Text(ioError)
                            .font(ValkFont.sans(12))
                            .foregroundStyle(palette.error)
                    }
                }
                .padding(12)
            }
        }
        .background(palette.surfaceLowest)
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(palette.outlineVariant, lineWidth: 1)
        )
    }

    private func quickCopyChip(label: String, copied: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 3) {
                Image(systemName: copied ? "checkmark" : "doc.on.doc")
                    .font(.system(size: 10.5, weight: .semibold))
                Text(label)
                    .font(ValkFont.sans(11, weight: .semibold))
            }
            .foregroundStyle(copied ? palette.success : palette.onSurfaceVariant)
            .padding(.horizontal, 7)
            .padding(.vertical, 4)
            .background(palette.surfaceLow)
            .clipShape(RoundedRectangle(cornerRadius: 5))
            .overlay(
                RoundedRectangle(cornerRadius: 5)
                    .stroke(copied ? palette.success.opacity(0.45) : palette.outlineVariant, lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }

    // MARK: - Pinned Export Footer

    private func exportFooter(fen: String) -> some View {
        HStack(spacing: 10) {
            exportButton("Open in Lichess") {
                if let url = ExportLinks.lichessAnalysisURL(fen: fen, orientation: vm.orientation) {
                    openURL(url)
                }
            }
            exportButton("Open in Chess.com") {
                if let url = ExportLinks.chessComAnalysisURL(fen: fen, orientation: vm.orientation) {
                    openURL(url)
                }
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(palette.surfaceLowest)
        .overlay(alignment: .top) {
            Rectangle().fill(palette.outlineVariant).frame(height: 1)
        }
    }

    private func exportButton(_ title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Text(title)
                    .font(ValkFont.sans(12.5, weight: .semibold))
                Image(systemName: "arrow.up.right.square")
                    .font(.system(size: 12))
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 9)
            .background(palette.surfaceLow)
            .foregroundStyle(palette.onSurface)
            .clipShape(RoundedRectangle(cornerRadius: 6))
            .overlay(
                RoundedRectangle(cornerRadius: 6)
                    .stroke(palette.outlineVariant, lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }

    // MARK: - Settings & Scanning Overlay

    private var settingsSheet: some View {
        NavigationStack {
            Form {
                Section("Appearance") {
                    Picker("Theme", selection: $vm.themePreference) {
                        ForEach(ThemePreference.allCases) { pref in
                            Text(pref.label).tag(pref)
                        }
                    }

                    Picker("Multi-board view", selection: $vm.multiBoardView) {
                        ForEach(MultiBoardViewMode.allCases) { mode in
                            Text(mode.label).tag(mode)
                        }
                    }
                }

                Section("General") {
                    Toggle("Auto-run Stockfish after scan", isOn: $vm.autoRunEngine)
                    Toggle("Move sounds", isOn: $vm.moveSounds)
                }

                Section("About") {
                    HStack {
                        Text("Vision engine")
                        Spacer()
                        Text("Core ML · On-device")
                            .foregroundStyle(.secondary)
                    }
                    HStack {
                        Text("Chess engine")
                        Spacer()
                        Text("Stockfish C++ (local)")
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .navigationTitle("Preferences")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { showSettings = false }
                }
            }
        }
    }

    private var scanningOverlay: some View {
        ZStack {
            palette.bg.opacity(0.88).ignoresSafeArea()
            VStack(spacing: 12) {
                ProgressView()
                    .tint(palette.tertiary)
                    .scaleEffect(1.2)
                Text("Scanning chessboard…")
                    .font(ValkFont.display(18))
                    .foregroundStyle(palette.onSurface)
                Text("Running on-device Core ML model")
                    .font(ValkFont.sans(12.5))
                    .foregroundStyle(palette.onSurfaceVariant)
            }
        }
    }
}
