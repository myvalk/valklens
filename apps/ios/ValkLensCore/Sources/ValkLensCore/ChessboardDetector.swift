import Foundation

/// Grayscale float image (0..255 row-major).
public struct GrayImage: Sendable {
    public let data: [Float]
    public let width: Int
    public let height: Int

    public init(data: [Float], width: Int, height: Int) {
        self.data = data
        self.width = width
        self.height = height
    }
}

public struct BoardCorners: Equatable, Sendable {
    public let x0: Int
    public let y0: Int
    public let x1: Int
    public let y1: Int

    public init(x0: Int, y0: Int, x1: Int, y1: Int) {
        self.x0 = x0
        self.y0 = y0
        self.x1 = x1
        self.y1 = y1
    }
}

public struct TilePrediction: Sendable {
    public let placement: String
    public let confidences: [Float]
    public let minConfidence: Float
    public let meanConfidence: Float
}

public struct BoardScanMatch: Sendable {
    public let prediction: TilePrediction
    public let corners: BoardCorners
    public let reliable: Bool
    public let plausible: Bool
}

/// Faithful Swift port of @scoriiu/fenshot (MIT) & Elucidation/tensorflow_chessbot (MIT).
public enum ChessboardDetector {
    public static let confidenceFloor: Float = 0.7
    public static let tileInputSize = 32 * 32

    private static let peakKeepRatio: Double = 0.2
    private static let minSeqLen = 7
    private static let errPx = 5
    private static let maxCandidateSeqs = 5
    private static let settledBoardness: Double = 0.8
    private static let contestMargin: Float = 0.03
    private static let maxScanPasses = 3
    private static let emptyPlacement = "8/8/8/8/8/8/8/8"
    private static let labels: [Character] = Array("1KQRBNPkqrbnp")

    // MARK: - Tile Extraction & Label Decoding

    public static func rgbaToGray(_ rgba: UnsafePointer<UInt8>, width: Int, height: Int) -> GrayImage {
        var data = [Float](repeating: 0, count: width * height)
        for i in 0..<(width * height) {
            let off = i * 4
            let r = Float(rgba[off])
            let g = Float(rgba[off + 1])
            let b = Float(rgba[off + 2])
            data[i] = 0.299 * r + 0.587 * g + 0.114 * b
        }
        return GrayImage(data: data, width: width, height: height)
    }

    @inline(__always)
    private static func sampleClamped(_ img: GrayImage, _ x: Int, _ y: Int) -> Float {
        let cx = min(img.width - 1, max(0, x))
        let cy = min(img.height - 1, max(0, y))
        return img.data[cy * img.width + cx]
    }

    /// Bilinear resize of corners crop to 256x256 in [0, 1], sliced into [64, 1024] tiles (A1..H8 order).
    public static func extractTiles(_ img: GrayImage, corners: BoardCorners) -> [Float] {
        let boardPx = 256
        let tilePx = 32
        let cw = Float(corners.x1 - corners.x0)
        let ch = Float(corners.y1 - corners.y0)
        var board = [Float](repeating: 0, count: boardPx * boardPx)

        for ty in 0..<boardPx {
            let sy = Float(corners.y0) + ((Float(ty) + 0.5) * ch) / Float(boardPx) - 0.5
            let fy = Int(floor(sy))
            let wy = sy - Float(fy)
            let invWy = 1.0 - wy
            for tx in 0..<boardPx {
                let sx = Float(corners.x0) + ((Float(tx) + 0.5) * cw) / Float(boardPx) - 0.5
                let fx = Int(floor(sx))
                let wx = sx - Float(fx)
                let invWx = 1.0 - wx
                let v =
                    sampleClamped(img, fx, fy) * invWx * invWy +
                    sampleClamped(img, fx + 1, fy) * wx * invWy +
                    sampleClamped(img, fx, fy + 1) * invWx * wy +
                    sampleClamped(img, fx + 1, fy + 1) * wx * wy
                board[ty * boardPx + tx] = v / 255.0
            }
        }

        var tiles = [Float](repeating: 0, count: 64 * tileInputSize)
        for rank in 0..<8 {
            for file in 0..<8 {
                let tile = rank * 8 + file
                let srcY0 = (7 - rank) * tilePx
                let srcX0 = file * tilePx
                for y in 0..<tilePx {
                    let srcRow = (srcY0 + y) * boardPx + srcX0
                    let dstRow = tile * tileInputSize + y * tilePx
                    for x in 0..<tilePx {
                        tiles[dstRow + x] = board[srcRow + x]
                    }
                }
            }
        }
        return tiles
    }

    public static func probsToPlacement(_ probs: [Float]) -> TilePrediction {
        var names: [Character] = []
        names.reserveCapacity(64)
        var confidences: [Float] = []
        confidences.reserveCapacity(64)

        for i in 0..<64 {
            var best: Float = -1
            var bestIdx = 0
            let base = i * 13
            for c in 0..<13 {
                let p = probs[base + c]
                if p > best {
                    best = p
                    bestIdx = c
                }
            }
            names.append(labels[bestIdx])
            confidences.append(best)
        }

        var ranks: [String] = []
        for r in stride(from: 7, through: 0, by: -1) {
            let slice = names[(r * 8)..<(r * 8 + 8)]
            var compressed = ""
            var ones = 0
            for ch in slice {
                if ch == "1" {
                    ones += 1
                } else {
                    if ones > 0 {
                        compressed += "\(ones)"
                        ones = 0
                    }
                    compressed.append(ch)
                }
            }
            if ones > 0 { compressed += "\(ones)" }
            ranks.append(compressed)
        }

        let minConf = confidences.min() ?? 0
        let meanConf = confidences.reduce(0, +) / Float(max(1, confidences.count))
        return TilePrediction(
            placement: ranks.joined(separator: "/"),
            confidences: confidences,
            minConfidence: minConf,
            meanConfidence: meanConf
        )
    }

    public static func flipPlacement(_ placement: String) -> String {
        placement
            .split(separator: "/")
            .reversed()
            .map { String($0.reversed()) }
            .joined(separator: "/")
    }

    public static func resolveOrientation(_ placement: String) -> (placement: String, orientation: SideColor) {
        func naturalness(_ p: String) -> Double? {
            let ranks = p.split(separator: "/")
            var white: [Double] = []
            var black: [Double] = []
            for (i, row) in ranks.enumerated() {
                let rank = Double(8 - i)
                for ch in row {
                    if ch == "P" { white.append(rank) }
                    else if ch == "p" { black.append(rank) }
                }
            }
            guard !white.isEmpty, !black.isEmpty else { return nil }
            let wMean = white.reduce(0, +) / Double(white.count)
            let bMean = black.reduce(0, +) / Double(black.count)
            return bMean - wMean
        }

        let asRead = naturalness(placement)
        let rotated = flipPlacement(placement)
        let asRotated = naturalness(rotated)
        if let r = asRead, let rot = asRotated, rot > r {
            return (rotated, .black)
        }
        return (placement, .white)
    }

    public static func isPlausiblePosition(_ placement: String) -> Bool {
        var wk = 0
        var bk = 0
        for ch in placement {
            if ch == "K" { wk += 1 }
            else if ch == "k" { bk += 1 }
        }
        return wk == 1 && bk == 1
    }

    // MARK: - Gradient-Peak Board Detection

    private static func gradientRows(_ img: GrayImage) -> [Float] {
        let w = img.width
        let h = img.height
        var out = [Float](repeating: 0, count: w * h)
        guard h >= 2 else { return out }
        let last = (h - 1) * w
        for x in 0..<w {
            out[x] = img.data[w + x] - img.data[x]
            out[last + x] = img.data[last + x] - img.data[last - w + x]
        }
        if h > 2 {
            for y in 1..<(h - 1) {
                let row = y * w
                let prev = (y - 1) * w
                let next = (y + 1) * w
                for x in 0..<w {
                    out[row + x] = (img.data[next + x] - img.data[prev + x]) * 0.5
                }
            }
        }
        return out
    }

    private static func gradientCols(_ img: GrayImage) -> [Float] {
        let w = img.width
        let h = img.height
        var out = [Float](repeating: 0, count: w * h)
        guard w >= 2 else { return out }
        for y in 0..<h {
            let row = y * w
            out[row] = img.data[row + 1] - img.data[row]
            out[row + w - 1] = img.data[row + w - 1] - img.data[row + w - 2]
            if w > 2 {
                for x in 1..<(w - 1) {
                    out[row + x] = (img.data[row + x + 1] - img.data[row + x - 1]) * 0.5
                }
            }
        }
        return out
    }

    private static func houghResponse(_ grad: [Float], width: Int, height: Int, rows: Bool) -> [Double] {
        let n = rows ? height : width
        var pos = [Double](repeating: 0, count: n)
        var neg = [Double](repeating: 0, count: n)
        for y in 0..<height {
            let rowOff = y * width
            for x in 0..<width {
                let g = Double(grad[rowOff + x])
                let idx = rows ? y : x
                if g > 0 { pos[idx] += g } else { neg[idx] -= g }
            }
        }
        var out = [Double](repeating: 0, count: n)
        for i in 0..<n { out[i] = pos[i] * neg[i] }
        return out
    }

    private static func maxSlice(_ arr: [Double], _ from: Int, _ to: Int) -> Double {
        var m = -Double.infinity
        guard from < to else { return m }
        for i in from..<to where arr[i] > m { m = arr[i] }
        return m
    }

    private static func nonmaxSuppress(_ arr: [Double], winsize: Int = 5) -> [Double] {
        var out = arr
        let n = arr.count
        for i in 0..<n {
            let left = i == 0 ? 0.0 : maxSlice(arr, max(0, i - winsize), i)
            let right = i >= n - 2 ? 0.0 : maxSlice(arr, i + 1, min(n - 1, i + winsize))
            if arr[i] < left || arr[i] <= right {
                out[i] = 0
            }
        }
        return out
    }

    private static func getAllSequences(_ seq: [Int]) -> [[Int]] {
        guard seq.count >= minSeqLen else { return [] }
        var seqs: [[Int]] = []
        for i in 0..<(seq.count - 1) {
            for j in (i + 1)..<seq.count {
                var duplicate = false
                for prev in seqs {
                    for k in 0..<(prev.count - 1) {
                        if seq[i] == prev[k] && seq[j] == prev[k + 1] {
                            duplicate = true
                            break
                        }
                    }
                    if duplicate { break }
                }
                if duplicate { continue }

                let d = seq[j] - seq[i]
                if d < errPx { continue }
                var s = [seq[i], seq[j]]
                var nextTarget = s[s.count - 1] + d
                while true {
                    var bestIdx = 0
                    var bestDist = Int.max
                    for k in 0..<seq.count {
                        let dist = abs(seq[k] - nextTarget)
                        if dist < bestDist {
                            bestDist = dist
                            bestIdx = k
                        }
                    }
                    if bestDist >= errPx { break }
                    s.append(seq[bestIdx])
                    nextTarget = s[s.count - 1] + d
                }
                if s.count >= minSeqLen {
                    seqs.append(s)
                }
            }
        }
        return seqs
    }

    private static func trimSequence(_ seq: [Int], _ vals: [Double]) -> ([Int], [Double]) {
        var s = seq
        var v = vals
        if s.count > 9 {
            while s.count > 7 {
                if v[0] > v[v.count - 1] {
                    s.removeLast()
                    v.removeLast()
                } else {
                    s.removeFirst()
                    v.removeFirst()
                }
            }
        }
        return (s, v)
    }

    private static func medianDouble(_ arr: [Double]) -> Double {
        guard !arr.isEmpty else { return 0 }
        let s = arr.sorted()
        let mid = s.count / 2
        return s.count % 2 == 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2.0
    }

    private static func checkerboardScore(_ img: GrayImage, _ x0: Int, _ y0: Int, _ x1: Int, _ y1: Int) -> Double {
        let w = x1 - x0
        let h = y1 - y0
        guard w > 0, h > 0 else { return 0 }
        var score = 0.0
        for ty in 0..<64 {
            let sy = y0 + (ty * h) / 64
            let validY = sy >= 0 && sy < img.height
            let rowOff = sy * img.width
            let tyBand = ty / 8
            for tx in 0..<64 {
                let sx = x0 + (tx * w) / 64
                let px: Double = (validY && sx >= 0 && sx < img.width) ? Double(img.data[rowOff + sx]) : 0.0
                let parity: Double = ((tx / 8 + tyBand) % 2 == 0) ? 1.0 : -1.0
                score += (parity * px) / 64.0
            }
        }
        return score
    }

    private struct CandidateSeq {
        let trimmed: [Int]
        let full: [Int]
    }

    private static func rankedPeakSequences(_ hough: [Double]) -> [CandidateSeq] {
        let suppressed = nonmaxSuppress(hough)
        let peak = maxSlice(suppressed, 0, suppressed.count)
        guard peak > 0 else { return [] }

        var positions: [Int] = []
        var valueAt: [Int: Double] = [:]
        for i in 0..<suppressed.count {
            let v = suppressed[i] / peak
            if v >= peakKeepRatio {
                positions.append(i)
                valueAt[i] = v
            }
        }
        let seqs = getAllSequences(positions)
        guard !seqs.isEmpty else { return [] }

        let scored: [(CandidateSeq, Double)] = seqs.map { seq in
            let vals = seq.map { valueAt[$0] ?? 0 }
            let (tSeq, tVals) = trimSequence(seq, vals)
            let mean = tVals.reduce(0, +) / Double(max(1, tVals.count))
            return (CandidateSeq(trimmed: tSeq, full: seq), mean)
        }.sorted { $0.1 > $1.1 }

        var unique: [CandidateSeq] = []
        for (cand, _) in scored {
            if !unique.contains(where: { $0.full == cand.full }) {
                unique.append(cand)
            }
            if unique.count >= maxCandidateSeqs { break }
        }
        return unique
    }

    public static func snapCorners(_ img: GrayImage, box: BoardCorners) -> BoardCorners {
        let tile = Double(box.x1 - box.x0) / 8.0
        let radius = max(2, Int(round(tile / 3.0)))
        var bestDx = 0
        var bestDy = 0
        var bestScore = -Double.infinity

        func evalAt(_ dx: Int, _ dy: Int) {
            let s = checkerboardScore(img, box.x0 + dx, box.y0 + dy, box.x1 + dx, box.y1 + dy)
            if s > bestScore {
                bestScore = s
                bestDx = dx
                bestDy = dy
            }
        }

        for dy in stride(from: -radius, through: radius, by: 2) {
            for dx in stride(from: -radius, through: radius, by: 2) {
                evalAt(dx, dy)
            }
        }
        let cx = bestDx
        let cy = bestDy
        for dy in (cy - 2)...(cy + 2) {
            for dx in (cx - 2)...(cx + 2) {
                evalAt(dx, dy)
            }
        }
        return BoardCorners(x0: box.x0 + bestDx, y0: box.y0 + bestDy, x1: box.x1 + bestDx, y1: box.y1 + bestDy)
    }

    private static func reconstructSquareBoard(_ img: GrayImage, good: [Int], isX: Bool) -> (BoardCorners, Double)? {
        guard good.count >= 2 else { return nil }
        let diffs = zip(good.dropFirst(), good).map { Double($0 - $1) }
        let tile = medianDouble(diffs)
        guard tile > 0 else { return nil }
        let gA = good[0]
        let gB = good[good.count - 1]
        guard gB - gA > 0 else { return nil }
        let pad = Int(round(tile))

        var extents: [(Int, Int)] = [(gA, gB)]
        if good.count >= 7 {
            for k in 0...(good.count - 7) {
                let e = (good[k] - pad, good[k + 6] + pad)
                if !extents.contains(where: { abs($0.0 - e.0) <= 2 && abs($0.1 - e.1) <= 2 }) {
                    extents.append(e)
                }
            }
        }

        let limit = isX ? img.height : img.width
        var best: BoardCorners? = nil
        var bestScore = -Double.infinity
        let step = max(2, Int(round(tile / 8.0)))

        for (eA, eB) in extents {
            let span = eB - eA
            for start in stride(from: -span, through: limit, by: step) {
                let box = isX
                    ? BoardCorners(x0: eA, y0: start, x1: eB, y1: start + span)
                    : BoardCorners(x0: start, y0: eA, x1: start + span, y1: eB)
                let score = checkerboardScore(img, box.x0, box.y0, box.x1, box.y1)
                if score > bestScore {
                    bestScore = score
                    best = box
                }
            }
        }
        return best.map { ($0, bestScore) }
    }

    private static func repairParity(_ img: GrayImage, box: BoardCorners) -> BoardCorners {
        let score = checkerboardScore(img, box.x0, box.y0, box.x1, box.y1)
        if score >= 0 { return box }
        let tile = Int(round(Double(box.x1 - box.x0) / 8.0))
        var best = box
        var bestScore = score
        for (sx, sy) in [(tile, 0), (-tile, 0), (0, tile), (0, -tile)] {
            let c = BoardCorners(x0: box.x0 + sx, y0: box.y0 + sy, x1: box.x1 + sx, y1: box.y1 + sy)
            let s = checkerboardScore(img, c.x0, c.y0, c.x1, c.y1)
            if s > bestScore {
                bestScore = s
                best = c
            }
        }
        return best
    }

    public static func findChessboardCorners(_ img: GrayImage) -> BoardCorners? {
        guard img.width >= 32, img.height >= 32 else { return nil }
        let gradY = gradientRows(img)
        let gradX = gradientCols(img)
        let houghRows = houghResponse(gradY, width: img.width, height: img.height, rows: true)
        let houghCols = houghResponse(gradX, width: img.width, height: img.height, rows: false)

        let candidatesY = rankedPeakSequences(houghRows)
        let candidatesX = rankedPeakSequences(houghCols)
        let linesY = candidatesY.first?.trimmed
        let linesX = candidatesX.first?.trimmed

        if linesX != nil && linesY == nil {
            var best: BoardCorners? = nil
            var bestScore = -Double.infinity
            for cand in candidatesX {
                if let (box, score) = reconstructSquareBoard(img, good: cand.full, isX: true), score > bestScore {
                    bestScore = score
                    best = box
                }
            }
            return best.map { repairParity(img, box: $0) }
        }

        if linesY != nil && linesX == nil {
            var best: BoardCorners? = nil
            var bestScore = -Double.infinity
            for cand in candidatesY {
                if let (box, score) = reconstructSquareBoard(img, good: cand.full, isX: false), score > bestScore {
                    bestScore = score
                    best = box
                }
            }
            return best.map { repairParity(img, box: $0) }
        }

        guard let lx = linesX, let ly = linesY, lx.count >= 7, ly.count >= 7 else { return nil }
        let dx = medianDouble(zip(lx.dropFirst(), lx).map { Double($0 - $1) })
        let dy = medianDouble(zip(ly.dropFirst(), ly).map { Double($0 - $1) })

        var best: BoardCorners? = nil
        var bestScore = -Double.infinity
        for kx in 0...(lx.count - 7) {
            for ky in 0...(ly.count - 7) {
                let x0 = Int(round(Double(lx[kx]) - dx))
                let x1 = Int(round(Double(lx[kx + 6]) + dx))
                let y0 = Int(round(Double(ly[ky]) - dy))
                let y1 = Int(round(Double(ly[ky + 6]) + dy))
                let score = checkerboardScore(img, x0, y0, x1, y1)
                if score > bestScore {
                    bestScore = score
                    best = BoardCorners(x0: x0, y0: y0, x1: x1, y1: y1)
                }
            }
        }
        return best.map { repairParity(img, box: $0) }
    }

    public static func boardness(_ img: GrayImage, box: BoardCorners) -> Double {
        let tw = Double(box.x1 - box.x0) / 8.0
        let th = Double(box.y1 - box.y0) / 8.0
        guard tw >= 6, th >= 6 else { return -1 }
        let patch = max(1, Int(round(tw / 10.0)))
        let samples: [(Double, Double)] = [(0.16, 0.16), (0.84, 0.16), (0.16, 0.84), (0.84, 0.84)]

        var backgrounds: [Double] = []
        var colours: [Double] = []
        for r in 0..<8 {
            for c in 0..<8 {
                let x = Double(box.x0) + Double(c) * tw
                let y = Double(box.y0) + Double(r) * th
                var vals: [Double] = []
                for (fx, fy) in samples {
                    let cx = Int(round(x + fx * tw))
                    let cy = Int(round(y + fy * th))
                    var sum = 0.0
                    var n = 0
                    let yStart = max(0, cy - patch)
                    let yEnd = min(img.height - 1, cy + patch)
                    let xStart = max(0, cx - patch)
                    let xEnd = min(img.width - 1, cx + patch)
                    if yStart <= yEnd && xStart <= xEnd {
                        for py in yStart...yEnd {
                            for px in xStart...xEnd {
                                sum += Double(img.data[py * img.width + px])
                                n += 1
                            }
                        }
                    }
                    if n > 0 { vals.append(sum / Double(n)) }
                }
                if vals.count >= 2 {
                    backgrounds.append(medianDouble(vals))
                    colours.append((r + c) % 2 == 0 ? 1.0 : -1.0)
                }
            }
        }

        guard backgrounds.count >= 48 else { return -1 }
        let meanBg = backgrounds.reduce(0, +) / Double(backgrounds.count)
        let meanCol = colours.reduce(0, +) / Double(colours.count)
        var cov = 0.0
        var varBg = 0.0
        var varCol = 0.0
        for i in 0..<backgrounds.count {
            let db = backgrounds[i] - meanBg
            let dc = colours[i] - meanCol
            cov += db * dc
            varBg += db * db
            varCol += dc * dc
        }
        return (varBg > 0 && varCol > 0) ? cov / sqrt(varBg * varCol) : 0
    }

    private static func boxBlur(_ img: GrayImage, radius: Int) -> GrayImage {
        let w = img.width
        let h = img.height
        let span = Float(2 * radius + 1)
        var tmp = [Float](repeating: 0, count: w * h)
        var out = [Float](repeating: 0, count: w * h)

        for y in 0..<h {
            let row = y * w
            var acc: Float = 0
            for x in (-radius)...radius {
                acc += img.data[row + min(w - 1, max(0, x))]
            }
            for x in 0..<w {
                tmp[row + x] = acc / span
                acc += img.data[row + min(w - 1, x + radius + 1)] - img.data[row + max(0, x - radius)]
            }
        }

        for x in 0..<w {
            var acc: Float = 0
            for y in (-radius)...radius {
                acc += tmp[min(h - 1, max(0, y)) * w + x]
            }
            for y in 0..<h {
                out[y * w + x] = acc / span
                acc += tmp[min(h - 1, y + radius + 1) * w + x] - tmp[max(0, y - radius) * w + x]
            }
        }
        return GrayImage(data: out, width: w, height: h)
    }

    private static func halve(_ img: GrayImage) -> GrayImage {
        let w = img.width >> 1
        let h = img.height >> 1
        var out = [Float](repeating: 0, count: w * h)
        for y in 0..<h {
            let top = 2 * y * img.width
            let bottom = top + img.width
            for x in 0..<w {
                out[y * w + x] = (img.data[top + 2 * x] + img.data[top + 2 * x + 1] + img.data[bottom + 2 * x] + img.data[bottom + 2 * x + 1]) * 0.25
            }
        }
        return GrayImage(data: out, width: w, height: h)
    }

    private static func sameBox(_ a: BoardCorners, _ b: BoardCorners) -> Bool {
        abs(a.x0 - b.x0) <= 1 && abs(a.y0 - b.y0) <= 1 && abs(a.x1 - b.x1) <= 1 && abs(a.y1 - b.y1) <= 1
    }

    public static func findBlurredBoardCandidates(_ img: GrayImage, known: [BoardCorners] = []) -> [BoardCorners] {
        var found: [BoardCorners] = []
        func consider(_ box: BoardCorners) {
            let w = Double(box.x1 - box.x0)
            let h = Double(box.y1 - box.y0)
            guard w > 0, abs(w - h) / w <= 0.08 else { return }
            if known.contains(where: { sameBox($0, box) }) || found.contains(where: { sameBox($0, box) }) { return }
            if boardness(img, box: box) < 0.5 { return }
            found.append(box)
        }

        let half = max(img.width, img.height) > 1000
        let base = half ? halve(img) : img
        let scale = half ? 2 : 1
        let radii = half ? [0, 1, 2] : [1, 2, 3, 4]
        func up(_ b: BoardCorners) -> BoardCorners {
            BoardCorners(x0: b.x0 * scale, y0: b.y0 * scale, x1: b.x1 * scale, y1: b.y1 * scale)
        }

        for r in radii {
            let blurred = r > 0 ? boxBlur(base, radius: r) : base
            guard let box = findChessboardCorners(blurred) else { continue }
            consider(up(box))
            consider(up(snapCorners(blurred, box: box)))
        }
        return found
    }

    private static func maskRegion(_ img: GrayImage, box: BoardCorners) -> GrayImage {
        var data = img.data
        let x0 = max(0, box.x0)
        let y0 = max(0, box.y0)
        let x1 = min(img.width, box.x1)
        let y1 = min(img.height, box.y1)
        if x0 < x1 && y0 < y1 {
            for y in y0..<y1 {
                let row = y * img.width
                for x in x0..<x1 {
                    data[row + x] = 128
                }
            }
        }
        return GrayImage(data: data, width: img.width, height: img.height)
    }

    public static func recognizeGray(
        _ gray: GrayImage,
        classify: (BoardCorners) throws -> TilePrediction
    ) throws -> BoardScanMatch? {
        var working = gray
        var fallback: BoardScanMatch? = nil

        for _ in 0..<maxScanPasses {
            guard let result = try scanOnce(working, classify: classify) else { break }
            if result.plausible { return result }
            let fallbackIsEmpty = fallback == nil || fallback?.prediction.placement == emptyPlacement
            if fallbackIsEmpty && (fallback == nil || result.prediction.placement != emptyPlacement) {
                fallback = result
            }
            working = maskRegion(working, box: result.corners)
        }
        return fallback
    }

    private static func scanOnce(
        _ gray: GrayImage,
        classify: (BoardCorners) throws -> TilePrediction
    ) throws -> BoardScanMatch? {
        var boxes: [BoardCorners] = []
        if let corners = findChessboardCorners(gray) {
            boxes.append(corners)
            let snapped = snapCorners(gray, box: corners)
            if snapped != corners { boxes.append(snapped) }
        }

        var reads: [(TilePrediction, BoardCorners)] = []
        for box in boxes {
            reads.append((try classify(box), box))
        }

        if let first = reads.max(by: { $0.0.meanConfidence < $1.0.meanConfidence }),
           first.0.minConfidence >= confidenceFloor,
           isPlausiblePosition(first.0.placement),
           boardness(gray, box: first.1) >= settledBoardness {
            return BoardScanMatch(
                prediction: first.0,
                corners: first.1,
                reliable: true,
                plausible: true
            )
        }

        for box in findBlurredBoardCandidates(gray, known: boxes) {
            reads.append((try classify(box), box))
        }

        guard let best = reads.max(by: { $0.0.meanConfidence < $1.0.meanConfidence }) else {
            return nil
        }
        let contested = reads.contains {
            $0.0.placement != best.0.placement &&
            $0.0.meanConfidence >= best.0.meanConfidence - contestMargin
        }
        return BoardScanMatch(
            prediction: best.0,
            corners: best.1,
            reliable: best.0.minConfidence >= confidenceFloor && !contested,
            plausible: isPlausiblePosition(best.0.placement)
        )
    }
}
