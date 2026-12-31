import CoreGraphics
import CoreML
import Foundation

public struct BoardRecognitionOutput: Sendable {
    public let placement: String
    public let fen: String
    public let orientation: SideColor
    public let confidence: Float
    public let minConfidence: Float
    public let reliable: Bool
    public let plausible: Bool
    /// Squares where tile classification confidence was low and should be verified.
    public let lowConfidenceSquares: [Square]
    /// Normalized [0..1] bounding box in top-left image coordinates for thumbnail cropping.
    public let normalizedRect: CGRect
    public let elapsedMs: Int
}

public enum RecognizerError: LocalizedError {
    case modelNotFound
    case imageRenderFailed
    case invalidOutput

    public var errorDescription: String? {
        switch self {
        case .modelNotFound: return "Core ML model ChessTilesV2 could not be loaded."
        case .imageRenderFailed: return "Could not decode image pixels for scanning."
        case .invalidOutput: return "Core ML returned unexpected output tensor."
        }
    }
}

/// Thread-safe on-device Core ML chessboard recognizer powered by ChessTilesV2.mlpackage.
public final class ChessTileRecognizer: @unchecked Sendable {
    private let lock = NSLock()
    private var cachedModel: MLModel?
    private let maxDetectDim = 1600

    public init() {}

    private func loadModel() throws -> MLModel {
        lock.lock()
        defer { lock.unlock() }
        if let cachedModel { return cachedModel }

        let config = MLModelConfiguration()
        config.computeUnits = .all

        if let compiledURL = Bundle.module.url(forResource: "ChessTilesV2", withExtension: "mlmodelc") {
            let model = try MLModel(contentsOf: compiledURL, configuration: config)
            cachedModel = model
            return model
        }
        if let pkgURL = Bundle.module.url(forResource: "ChessTilesV2", withExtension: "mlpackage") {
            let compiled = try MLModel.compileModel(at: pkgURL)
            let model = try MLModel(contentsOf: compiled, configuration: config)
            cachedModel = model
            return model
        }
        throw RecognizerError.modelNotFound
    }

    private static func extractLowConfidenceSquares(
        confidences: [Float],
        orientation: SideColor,
        plausible: Bool
    ) -> [Square] {
        func toSquare(_ idx: Int) -> Square? {
            let r = idx / 8
            let f = idx % 8
            let mappedFile = orientation == .black ? 7 - f : f
            let mappedRank = orientation == .black ? 7 - r : r
            return Square(file: mappedFile, rank: mappedRank)
        }

        let belowFloor: [(sq: Square, conf: Float)] = confidences.prefix(64).enumerated().compactMap { idx, conf in
            guard conf < ChessboardDetector.confidenceFloor, let sq = toSquare(idx) else { return nil }
            return (sq, conf)
        }
        if !belowFloor.isEmpty {
            return belowFloor
                .sorted { $0.conf < $1.conf }
                .prefix(6)
                .map(\.sq)
        }

        if !plausible {
            return confidences.prefix(64).enumerated().compactMap { idx, conf -> (Square, Float)? in
                guard conf < 0.95, let sq = toSquare(idx) else { return nil }
                return (sq, conf)
            }
            .sorted { $0.1 < $1.1 }
            .prefix(2)
            .map(\.0)
        }

        return []
    }

    public func warmUp() {
        Task.detached(priority: .utility) { [weak self] in
            _ = try? self?.loadModel()
        }
    }

    public func recognize(
        cgImage: CGImage,
        preCropped: Bool = false,
        defaultTurn: SideColor = .white
    ) throws -> BoardRecognitionOutput? {
        try recognizeAll(cgImage: cgImage, preCropped: preCropped, defaultTurn: defaultTurn).first
    }

    public func recognizeAll(
        cgImage: CGImage,
        preCropped: Bool = false,
        defaultTurn: SideColor = .white
    ) throws -> [BoardRecognitionOutput] {
        let start = CFAbsoluteTimeGetCurrent()
        let model = try loadModel()
        let maxDetectedBoards = 8
        let extraBoardMinConfidence: Float = 0.72
        let candidateMinBoardness: Double = 0.68

        func classifyTiles(_ gray: GrayImage, corners: BoardCorners) throws -> TilePrediction {
            let tiles = ChessboardDetector.extractTiles(gray, corners: corners)
            let array = try MLMultiArray(shape: [64, 1024], dataType: .float32)
            Self.writeTiles(tiles, into: array)
            let input = try MLDictionaryFeatureProvider(dictionary: ["tiles": MLFeatureValue(multiArray: array)])
            let output = try model.prediction(from: input)
            guard let outFeature = output.featureValue(for: "probs")?.multiArrayValue else {
                throw RecognizerError.invalidOutput
            }

            let probs = try Self.readProbs(from: outFeature)
            return ChessboardDetector.probsToPlacement(probs)
        }

        let padPx = preCropped ? 16 : 0
        let originalBuffers = try renderToBuffers(cgImage: cgImage, padPx: padPx)
        let originalGray = originalBuffers.gray
        var workingData = originalGray.data
        let imgW = originalGray.width
        let imgH = originalGray.height
        let contentW = max(1, imgW - padPx * 2)
        let contentH = max(1, imgH - padPx * 2)

        var results: [BoardRecognitionOutput] = []
        var acceptedCorners: [BoardCorners] = []

        func cornersOverlap(_ a: BoardCorners, _ b: BoardCorners) -> Bool {
            let ix = max(0, min(a.x1, b.x1) - max(a.x0, b.x0))
            let iy = max(0, min(a.y1, b.y1) - max(a.y0, b.y0))
            let minArea = min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0))
            return minArea > 0 && Double(ix * iy) / Double(minArea) > 0.3
        }

        func maskWorking(_ box: BoardCorners, margin: Int = 6) {
            let x0 = max(0, box.x0 - margin)
            let y0 = max(0, box.y0 - margin)
            let x1 = min(imgW, box.x1 + margin)
            let y1 = min(imgH, box.y1 + margin)
            guard x0 < x1, y0 < y1 else { return }
            for y in y0..<y1 {
                let row = y * imgW
                for x in x0..<x1 {
                    workingData[row + x] = 128
                }
            }
        }

        func cropGray(_ src: GrayImage, x0: Int, y0: Int, x1: Int, y1: Int) -> GrayImage {
            let cw = x1 - x0
            let ch = y1 - y0
            var sub = [Float](repeating: 128, count: cw * ch)
            for y in 0..<ch {
                let srcStart = (y0 + y) * src.width + x0
                let dstStart = y * cw
                for x in 0..<cw {
                    sub[dstStart + x] = src.data[srcStart + x]
                }
            }
            return GrayImage(data: sub, width: cw, height: ch)
        }

        func collectDistinctCandidates(_ subGray: GrayImage, ox: Int, oy: Int) -> [BoardCorners] {
            var rawCands: [BoardCorners] = []
            if let direct = ChessboardDetector.findChessboardCorners(subGray) {
                rawCands.append(direct)
                let snapped = ChessboardDetector.snapCorners(subGray, box: direct)
                if snapped != direct { rawCands.append(snapped) }
            }
            rawCands.append(contentsOf: ChessboardDetector.findBlurredBoardCandidates(subGray, known: rawCands))

            var unique: [BoardCorners] = []
            for c in rawCands {
                let cw = c.x1 - c.x0
                let ch = c.y1 - c.y0
                guard cw >= 64, ch >= 64 else { continue }
                guard Double(abs(cw - ch)) / Double(max(cw, ch)) <= 0.1 else { continue }
                guard ChessboardDetector.boardness(subGray, box: c) >= candidateMinBoardness else { continue }
                let absBox = BoardCorners(x0: c.x0 + ox, y0: c.y0 + oy, x1: c.x1 + ox, y1: c.y1 + oy)
                if acceptedCorners.contains(where: { cornersOverlap($0, absBox) }) ||
                   unique.contains(where: { cornersOverlap($0, absBox) }) {
                    continue
                }
                unique.append(absBox)
            }
            return unique
        }

        func classifyAndAdd(_ box: BoardCorners, overrideBuffers: (gray: GrayImage, rgba: [UInt8])? = nil, boxPadPx: Int = padPx) throws -> Bool {
            let srcBuffers = overrideBuffers ?? originalBuffers
            let srcGray = srcBuffers.gray
            let snapped = ChessboardDetector.snapCorners(srcGray, box: box)
            let readA = try classifyTiles(srcGray, corners: box)
            let readB = (snapped == box) ? nil : try classifyTiles(srcGray, corners: snapped)
            let useSnap = (readB?.meanConfidence ?? -1) > readA.meanConfidence
            let bestBox = useSnap ? snapped : box
            let bestRead = (useSnap ? readB : nil) ?? readA

            if acceptedCorners.contains(where: { cornersOverlap($0, bestBox) }) {
                return false
            }

            let plausible = ChessboardDetector.isPlausiblePosition(bestRead.placement)
            let reliable = bestRead.minConfidence >= ChessboardDetector.confidenceFloor
            if !results.isEmpty && (!plausible || bestRead.meanConfidence < extraBoardMinConfidence) {
                return false
            }

            let resolved = ChessboardDetector.resolveOrientation(bestRead.placement)
            let detectedTurn = LastMoveTurnDetector.inferTurn(
                rgba: srcBuffers.rgba,
                width: srcGray.width,
                height: srcGray.height,
                corners: bestBox,
                placement: resolved.placement,
                orientation: resolved.orientation
            )
            let effectiveTurn = detectedTurn ?? defaultTurn
            let pos = ChessPosition.parse(fen: resolved.placement, defaultTurn: effectiveTurn)?.resolvingCheckTurn()
            let fullFEN = pos?.fen ?? "\(resolved.placement) \(effectiveTurn.rawValue) - - 0 1"
            let elapsedMs = Int(round((CFAbsoluteTimeGetCurrent() - start) * 1000))

            let nx = max(0.0, min(1.0, Double(bestBox.x0 - boxPadPx) / Double(contentW)))
            let ny = max(0.0, min(1.0, Double(bestBox.y0 - boxPadPx) / Double(contentH)))
            let nw = max(0.01, min(1.0 - nx, Double(bestBox.x1 - bestBox.x0) / Double(contentW)))
            let nh = max(0.01, min(1.0 - ny, Double(bestBox.y1 - bestBox.y0) / Double(contentH)))

            acceptedCorners.append(bestBox)
            if overrideBuffers == nil {
                maskWorking(bestBox, margin: 6)
            }

            let lowConfidenceSquares = Self.extractLowConfidenceSquares(
                confidences: bestRead.confidences,
                orientation: resolved.orientation,
                plausible: plausible
            )

            results.append(BoardRecognitionOutput(
                placement: resolved.placement,
                fen: fullFEN,
                orientation: resolved.orientation,
                confidence: bestRead.meanConfidence,
                minConfidence: bestRead.minConfidence,
                reliable: reliable,
                plausible: plausible,
                lowConfidenceSquares: lowConfidenceSquares,
                normalizedRect: CGRect(x: nx, y: ny, width: nw, height: nh),
                elapsedMs: elapsedMs
            ))
            return true
        }

        if preCropped {
            let scan = try ChessboardDetector.recognizeGray(originalGray) { corners in
                try classifyTiles(originalGray, corners: corners)
            }
            if let match = scan {
                _ = try classifyAndAdd(match.corners)
            } else {
                let rawBuffers = try renderToBuffers(cgImage: cgImage, padPx: 0)
                let fullCorners = BoardCorners(x0: 0, y0: 0, x1: rawBuffers.gray.width, y1: rawBuffers.gray.height)
                _ = try classifyAndAdd(fullCorners, overrideBuffers: rawBuffers, boxPadPx: 0)
            }
        } else {
            // Phase 1: Iterative full-frame multi-candidate passes
            for pass in 0..<maxDetectedBoards {
                guard results.count < maxDetectedBoards else { break }
                let workingGray = GrayImage(data: workingData, width: imgW, height: imgH)
                let cands = collectDistinctCandidates(workingGray, ox: 0, oy: 0)
                var addedAny = false
                for box in cands {
                    guard results.count < maxDetectedBoards else { break }
                    if try classifyAndAdd(box) {
                        addedAny = true
                    }
                }
                if !addedAny {
                    if pass == 0 {
                        if let fallbackScan = try ChessboardDetector.recognizeGray(workingGray, classify: { corners in
                            try classifyTiles(originalGray, corners: corners)
                        }) {
                            _ = try classifyAndAdd(fallbackScan.corners)
                        }
                    }
                    break
                }
            }

            // Phase 2: Row-band sliding-window probe for closely spaced tournament grids
            let seedBoards = acceptedCorners
            for ref in seedBoards {
                guard results.count < maxDetectedBoards else { break }
                let size = ref.x1 - ref.x0
                let ry0 = max(0, Int(round(Double(ref.y0) - Double(size) * 0.25)))
                let ry1 = min(imgH, Int(round(Double(ref.y1) + Double(size) * 0.25)))
                let winW = min(imgW, Int(round(Double(size) * 1.65)))
                let step = max(32, Int(round(Double(size) * 0.6)))
                let maxStart = Int(Double(imgW) - Double(size) * 0.85)
                guard maxStart > 0 else { continue }

                var wx0 = 0
                while wx0 < maxStart && results.count < maxDetectedBoards {
                    let wx1 = min(imgW, wx0 + winW)
                    if Double(wx1 - wx0) >= Double(size) * 0.9 {
                        let cx = (wx0 + wx1) / 2
                        let cy = (ref.y0 + ref.y1) / 2
                        let alreadyCovered = acceptedCorners.contains { f in
                            cx >= f.x0 && cx <= f.x1 && cy >= f.y0 && cy <= f.y1
                        }
                        if !alreadyCovered {
                            let workingGray = GrayImage(data: workingData, width: imgW, height: imgH)
                            let sub = cropGray(workingGray, x0: wx0, y0: ry0, x1: wx1, y1: ry1)
                            for box in collectDistinctCandidates(sub, ox: wx0, oy: ry0) {
                                guard results.count < maxDetectedBoards else { break }
                                _ = try classifyAndAdd(box)
                            }
                        }
                    }
                    wx0 += step
                }
            }
        }

        // Sort detected boards in natural reading order (top-to-bottom rows, left-to-right)
        results.sort { a, b in
            let rowThreshold = min(a.normalizedRect.height, b.normalizedRect.height) * 0.4
            if abs(a.normalizedRect.minY - b.normalizedRect.minY) <= rowThreshold {
                return a.normalizedRect.minX < b.normalizedRect.minX
            }
            return a.normalizedRect.minY < b.normalizedRect.minY
        }

        return results
    }

    private func renderToBuffers(cgImage: CGImage, padPx: Int) throws -> (gray: GrayImage, rgba: [UInt8]) {
        let rawW = cgImage.width
        let rawH = cgImage.height
        let scale = min(1.0, Double(maxDetectDim) / Double(max(rawW, rawH)))
        let dw = max(1, Int(round(Double(rawW) * scale)))
        let dh = max(1, Int(round(Double(rawH) * scale)))
        let cw = dw + padPx * 2
        let ch = dh + padPx * 2

        var rgba = [UInt8](repeating: 128, count: cw * ch * 4)
        let colorSpace = CGColorSpaceCreateDeviceRGB()
        let bitmapInfo = CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue

        let ok = rgba.withUnsafeMutableBytes { rawBuf -> Bool in
            guard let ctx = CGContext(
                data: rawBuf.baseAddress,
                width: cw,
                height: ch,
                bitsPerComponent: 8,
                bytesPerRow: cw * 4,
                space: colorSpace,
                bitmapInfo: bitmapInfo
            ) else { return false }

            if padPx > 0 {
                ctx.setFillColor(red: 0.5, green: 0.5, blue: 0.5, alpha: 1.0)
                ctx.fill(CGRect(x: 0, y: 0, width: cw, height: ch))
            }
            ctx.interpolationQuality = .high
            ctx.draw(cgImage, in: CGRect(x: padPx, y: padPx, width: dw, height: dh))
            return true
        }

        guard ok else { throw RecognizerError.imageRenderFailed }
        let gray = rgba.withUnsafeBufferPointer { buf in
            ChessboardDetector.rgbaToGray(buf.baseAddress!, width: cw, height: ch)
        }
        return (gray, rgba)
    }

    /// Writes [64, 1024] Float tiles respecting MLMultiArray strides and IOSurface locking.
    static func writeTiles(_ tiles: [Float], into array: MLMultiArray) {
        array.withUnsafeMutableBytes { rawBuf, strides in
            guard let dst = rawBuf.baseAddress?.assumingMemoryBound(to: Float.self),
                  strides.count >= 2 else { return }
            let rowStride = strides[0]
            let colStride = strides[1]
            tiles.withUnsafeBufferPointer { src in
                guard let srcBase = src.baseAddress else { return }
                if colStride == 1 {
                    for tile in 0..<64 {
                        (dst + tile * rowStride).update(from: srcBase + tile * 1024, count: 1024)
                    }
                } else {
                    for tile in 0..<64 {
                        let dstRow = tile * rowStride
                        let srcRow = tile * 1024
                        for j in 0..<1024 {
                            dst[dstRow + j * colStride] = srcBase[srcRow + j]
                        }
                    }
                }
            }
        }
    }

    /// Reads [64, 13] class probabilities respecting padded row strides (common on iPhone ANE/GPU)
    /// and synchronizing IOSurface-backed Core ML output buffers via `withUnsafeBytes`.
    static func readProbs(from outFeature: MLMultiArray) throws -> [Float] {
        guard outFeature.shape.count == 2,
              outFeature.shape[0].intValue == 64,
              outFeature.shape[1].intValue == 13,
              outFeature.strides.count == 2 else {
            throw RecognizerError.invalidOutput
        }
        let rowStride = outFeature.strides[0].intValue
        let colStride = outFeature.strides[1].intValue
        var probs = [Float](repeating: 0, count: 64 * 13)

        switch outFeature.dataType {
        case .float32:
            outFeature.withUnsafeBytes { rawBuf in
                guard let ptr = rawBuf.baseAddress?.assumingMemoryBound(to: Float.self) else { return }
                for tile in 0..<64 {
                    let srcRow = tile * rowStride
                    let dstRow = tile * 13
                    for c in 0..<13 {
                        probs[dstRow + c] = ptr[srcRow + c * colStride]
                    }
                }
            }
        #if arch(arm64)
        case .float16:
            outFeature.withUnsafeBytes { rawBuf in
                guard let ptr = rawBuf.baseAddress?.assumingMemoryBound(to: Float16.self) else { return }
                for tile in 0..<64 {
                    let srcRow = tile * rowStride
                    let dstRow = tile * 13
                    for c in 0..<13 {
                        probs[dstRow + c] = Float(ptr[srcRow + c * colStride])
                    }
                }
            }
        #endif
        case .double:
            outFeature.withUnsafeBytes { rawBuf in
                guard let ptr = rawBuf.baseAddress?.assumingMemoryBound(to: Double.self) else { return }
                for tile in 0..<64 {
                    let srcRow = tile * rowStride
                    let dstRow = tile * 13
                    for c in 0..<13 {
                        probs[dstRow + c] = Float(ptr[srcRow + c * colStride])
                    }
                }
            }
        default:
            for tile in 0..<64 {
                let dstRow = tile * 13
                let tileNum = NSNumber(value: tile)
                for c in 0..<13 {
                    probs[dstRow + c] = outFeature[[tileNum, NSNumber(value: c)]].floatValue
                }
            }
        }
        return probs
    }
}
