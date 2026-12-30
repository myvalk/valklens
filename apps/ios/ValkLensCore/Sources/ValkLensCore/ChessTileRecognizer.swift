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
        let start = CFAbsoluteTimeGetCurrent()
        let model = try loadModel()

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
        let gray = try renderToGray(cgImage: cgImage, padPx: padPx)
        var scan = try ChessboardDetector.recognizeGray(gray) { corners in
            try classifyTiles(gray, corners: corners)
        }

        // Direct 8x8 fallback when user tightly cropped a borderless board
        if scan == nil && preCropped {
            let rawGray = try renderToGray(cgImage: cgImage, padPx: 0)
            let fullCorners = BoardCorners(x0: 0, y0: 0, x1: rawGray.width, y1: rawGray.height)
            let pred = try classifyTiles(rawGray, corners: fullCorners)
            scan = BoardScanMatch(
                prediction: pred,
                corners: fullCorners,
                reliable: pred.minConfidence >= ChessboardDetector.confidenceFloor,
                plausible: ChessboardDetector.isPlausiblePosition(pred.placement)
            )
        }

        guard let match = scan else { return nil }
        let resolved = ChessboardDetector.resolveOrientation(match.prediction.placement)
        let pos = ChessPosition.parse(fen: resolved.placement, defaultTurn: defaultTurn)?.resolvingCheckTurn()
        let fullFEN = pos?.fen ?? "\(resolved.placement) \(defaultTurn.rawValue) - - 0 1"
        let elapsedMs = Int(round((CFAbsoluteTimeGetCurrent() - start) * 1000))

        return BoardRecognitionOutput(
            placement: resolved.placement,
            fen: fullFEN,
            orientation: resolved.orientation,
            confidence: match.prediction.meanConfidence,
            minConfidence: match.prediction.minConfidence,
            reliable: match.reliable,
            plausible: match.plausible,
            elapsedMs: elapsedMs
        )
    }

    private func renderToGray(cgImage: CGImage, padPx: Int) throws -> GrayImage {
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
        return rgba.withUnsafeBufferPointer { buf in
            ChessboardDetector.rgbaToGray(buf.baseAddress!, width: cw, height: ch)
        }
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
