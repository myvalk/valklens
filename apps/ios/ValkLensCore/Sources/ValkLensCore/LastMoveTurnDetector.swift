import Foundation

/// Infers which side is TO MOVE next by detecting visual last-move indicators on a scanned
/// chessboard:
///  1. Highlighted from/to square backgrounds (Lichess, Chess.com, FIDE, etc.)
///  2. Vivid move-arrow overlays (distinguishing last-move arrows from suggestion arrows
///     via arrowhead cross-section width).
public enum LastMoveTurnDetector {
    private struct SquareSample {
        let sr: Int
        let sc: Int
        let br: Int
        let bc: Int
        let piece: Character?
        let bgDist: Double
        let vividRatio: Double
    }

    private static let perimeterPoints: [(Double, Double)] = [
        (0.12, 0.14), (0.88, 0.14), (0.12, 0.86), (0.88, 0.86),
        (0.09, 0.50), (0.91, 0.50), (0.50, 0.09), (0.50, 0.91)
    ]

    public static func inferTurn(
        rgba: [UInt8],
        width: Int,
        height: Int,
        corners: BoardCorners,
        placement: String,
        orientation: SideColor
    ) -> SideColor? {
        let bw = corners.x1 - corners.x0
        let bh = corners.y1 - corners.y0
        guard bw >= 32, bh >= 32, width > 0, height > 0, rgba.count >= width * height * 4 else {
            return nil
        }
        guard let grid = parsePlacementGrid(placement) else { return nil }

        let sqW = Double(bw) / 8.0
        let sqH = Double(bh) / 8.0

        var sqRgb: [(Double, Double, Double)] = []
        sqRgb.reserveCapacity(64)
        var lightR: [Double] = [], lightG: [Double] = [], lightB: [Double] = []
        var darkR: [Double] = [], darkG: [Double] = [], darkB: [Double] = []

        for sr in 0..<8 {
            for sc in 0..<8 {
                var rs: [Double] = [], gs: [Double] = [], bs: [Double] = []
                for (fx, fy) in perimeterPoints {
                    let px = min(width - 1, max(0, Int(round(Double(corners.x0) + (Double(sc) + fx) * sqW))))
                    let py = min(height - 1, max(0, Int(round(Double(corners.y0) + (Double(sr) + fy) * sqH))))
                    let off = (py * width + px) * 4
                    rs.append(Double(rgba[off]))
                    gs.append(Double(rgba[off + 1]))
                    bs.append(Double(rgba[off + 2]))
                }
                let rgb = (median(rs), median(gs), median(bs))
                sqRgb.append(rgb)
                if (sr + sc) % 2 == 0 {
                    lightR.append(rgb.0); lightG.append(rgb.1); lightB.append(rgb.2)
                } else {
                    darkR.append(rgb.0); darkG.append(rgb.1); darkB.append(rgb.2)
                }
            }
        }

        let medLight = (median(lightR), median(lightG), median(lightB))
        let medDark = (median(darkR), median(darkG), median(darkB))

        var samples: [SquareSample] = []
        samples.reserveCapacity(64)
        let gridN = 10

        for sr in 0..<8 {
            for sc in 0..<8 {
                let idx = sr * 8 + sc
                let med = (sr + sc) % 2 == 0 ? medLight : medDark
                let bgDist = rgbDist(sqRgb[idx], med)

                var vivid = 0
                for gy in 0..<gridN {
                    let fy = 0.08 + (Double(gy) / Double(gridN - 1)) * 0.84
                    let py = min(height - 1, max(0, Int(round(Double(corners.y0) + (Double(sr) + fy) * sqH))))
                    let rowOff = py * width
                    for gx in 0..<gridN {
                        let fx = 0.08 + (Double(gx) / Double(gridN - 1)) * 0.84
                        let px = min(width - 1, max(0, Int(round(Double(corners.x0) + (Double(sc) + fx) * sqW))))
                        let off = (rowOff + px) * 4
                        let r = Double(rgba[off])
                        let g = Double(rgba[off + 1])
                        let b = Double(rgba[off + 2])
                        let sat = max(r, max(g, b)) - min(r, min(g, b))
                        if sat >= 55 && rgbDist((r, g, b), medLight) >= 45 && rgbDist((r, g, b), medDark) >= 45 {
                            vivid += 1
                        }
                    }
                }

                let br = orientation == .white ? sr : 7 - sr
                let bc = orientation == .white ? sc : 7 - sc
                samples.append(SquareSample(
                    sr: sr,
                    sc: sc,
                    br: br,
                    bc: bc,
                    piece: grid[br][bc],
                    bgDist: bgDist,
                    vividRatio: Double(vivid) / Double(gridN * gridN)
                ))
            }
        }

        // Pass 1: Highlighted square background pair
        let byBg = samples.sorted { $0.bgDist > $1.bgDist }
        if byBg[0].bgDist >= 22 && byBg[1].bgDist >= 22 {
            if byBg[1].bgDist >= byBg[2].bgDist + 15 {
                let a = byBg[0]
                let b = byBg[1]
                if (a.piece == nil) != (b.piece == nil) {
                    let fromSq = a.piece == nil ? a : b
                    let toSq = a.piece == nil ? b : a
                    if let p = toSq.piece, canPieceMove(p, fromR: fromSq.br, fromC: fromSq.bc, toR: toSq.br, toC: toSq.bc) {
                        return pieceColor(p).opposite
                    }
                } else if a.piece == nil && b.piece == nil {
                    if let castlingTurn = inferCastlingFromEmptyPair(a, b, grid: grid) {
                        return castlingTurn
                    }
                }
            }

            // 4-square castling highlight
            if byBg[3].bgDist >= 22 && byBg[3].bgDist >= byBg[4].bgDist + 15 {
                let top4 = byBg.prefix(4)
                let occupied = top4.filter { $0.piece != nil }
                let empty = top4.filter { $0.piece == nil }
                if occupied.count == 2 && empty.count == 2,
                   let p0 = occupied[0].piece, let p1 = occupied[1].piece {
                    let c0 = pieceColor(p0)
                    let c1 = pieceColor(p1)
                    if c0 == c1 && occupied[0].br == occupied[1].br {
                        return c0.opposite
                    }
                }
            }
        }

        // Pass 2: Vivid non-board move-arrow overlay
        let byVivid = samples.sorted { $0.vividRatio > $1.vividRatio }
        if byVivid[0].vividRatio >= 0.05 && byVivid[1].vividRatio >= 0.03 {
            let threshold = max(0.03, byVivid[0].vividRatio * 0.25)
            let active = byVivid.filter { $0.vividRatio >= threshold }
            let nextOutside = active.count < byVivid.count ? byVivid[active.count].vividRatio : 0.0

            if active.count >= 2 && active.count <= 5 && nextOutside <= 0.025 {
                var epA = active[0]
                var epB = active[1]
                var maxDistSq = -1
                for i in 0..<active.count {
                    for j in (i + 1)..<active.count {
                        let d2 = (active[i].sr - active[j].sr) * (active[i].sr - active[j].sr) +
                                 (active[i].sc - active[j].sc) * (active[i].sc - active[j].sc)
                        if d2 > maxDistSq {
                            maxDistSq = d2
                            epA = active[i]
                            epB = active[j]
                        }
                    }
                }

                if (epA.piece == nil) != (epB.piece == nil) {
                    let emptySq = epA.piece == nil ? epA : epB
                    let occSq = epA.piece == nil ? epB : epA
                    if let p = occSq.piece, canPieceMove(p, fromR: emptySq.br, fromC: emptySq.bc, toR: occSq.br, toC: occSq.bc) {
                        let dir = detectArrowDirection(
                            rgba: rgba,
                            width: width,
                            height: height,
                            corners: corners,
                            a: emptySq,
                            b: occSq,
                            medLight: medLight,
                            medDark: medDark
                        )
                        let moverColor = pieceColor(p)
                        if dir == .bToA {
                            return moverColor
                        }
                        return moverColor.opposite
                    }
                }
            }
        }

        return nil
    }

    // MARK: - Helpers

    private enum ArrowDir { case aToB, bToA }

    private static func detectArrowDirection(
        rgba: [UInt8],
        width: Int,
        height: Int,
        corners: BoardCorners,
        a: SquareSample,
        b: SquareSample,
        medLight: (Double, Double, Double),
        medDark: (Double, Double, Double)
    ) -> ArrowDir? {
        let sqW = Double(corners.x1 - corners.x0) / 8.0
        let sqH = Double(corners.y1 - corners.y0) / 8.0
        let ax = Double(corners.x0) + (Double(a.sc) + 0.5) * sqW
        let ay = Double(corners.y0) + (Double(a.sr) + 0.5) * sqH
        let bx = Double(corners.x0) + (Double(b.sc) + 0.5) * sqW
        let by = Double(corners.y0) + (Double(b.sr) + 0.5) * sqH
        let len = hypot(bx - ax, by - ay)
        guard len >= 8 else { return nil }

        let ux = (bx - ax) / len
        let uy = (by - ay) / len
        let vx = -uy
        let vy = ux

        let minSc = min(a.sc, b.sc)
        let maxSc = max(a.sc, b.sc)
        let minSr = min(a.sr, b.sr)
        let maxSr = max(a.sr, b.sr)

        let x0 = max(0, Int(floor(Double(corners.x0) + Double(minSc) * sqW)))
        let x1 = min(width, Int(ceil(Double(corners.x0) + Double(maxSc + 1) * sqW)))
        let y0 = max(0, Int(floor(Double(corners.y0) + Double(minSr) * sqH)))
        let y1 = min(height, Int(ceil(Double(corners.y0) + Double(maxSr + 1) * sqH)))

        let numBins = 10
        var minV = [Double](repeating: .infinity, count: numBins)
        var maxV = [Double](repeating: -.infinity, count: numBins)
        var counts = [Int](repeating: 0, count: numBins)

        let step = max(1, Int(round(min(sqW, sqH) / 48.0)))
        var py = y0
        while py < y1 {
            let rowOff = py * width
            var px = x0
            while px < x1 {
                let off = (rowOff + px) * 4
                let r = Double(rgba[off])
                let g = Double(rgba[off + 1])
                let bl = Double(rgba[off + 2])
                let sat = max(r, max(g, bl)) - min(r, min(g, bl))
                if sat >= 55 && rgbDist((r, g, bl), medLight) >= 45 && rgbDist((r, g, bl), medDark) >= 45 {
                    let proj = ((Double(px) - ax) * ux + (Double(py) - ay) * uy) / len
                    if proj >= -0.15 && proj <= 1.15 {
                        let bi = max(0, min(numBins - 1, Int(floor(proj * Double(numBins)))))
                        let perp = (Double(px) - ax) * vx + (Double(py) - ay) * vy
                        counts[bi] += 1
                        if perp < minV[bi] { minV[bi] = perp }
                        if perp > maxV[bi] { maxV[bi] = perp }
                    }
                }
                px += step
            }
            py += step
        }

        var first = -1
        var last = -1
        var peak = -1
        var maxW = 0.0
        for i in 0..<numBins {
            if counts[i] >= 3 {
                if first == -1 { first = i }
                last = i
                let w = maxV[i] - minV[i]
                if w > maxW {
                    maxW = w
                    peak = i
                }
            }
        }
        guard first != -1, last - first >= 2, maxW > 0 else { return nil }

        let firstW = maxV[first] - minV[first]
        let lastW = maxV[last] - minV[last]
        if lastW < firstW * 0.85 { return .aToB }
        if firstW < lastW * 0.85 { return .bToA }

        let distToEnd = last - peak
        let distToStart = peak - first
        if distToEnd < distToStart { return .aToB }
        if distToStart < distToEnd { return .bToA }
        return nil
    }

    private static func inferCastlingFromEmptyPair(
        _ a: SquareSample,
        _ b: SquareSample,
        grid: [[Character?]]
    ) -> SideColor? {
        guard a.br == b.br else { return nil }
        let cols = [a.bc, b.bc].sorted()
        if a.br == 7 {
            if cols[0] == 4 && cols[1] == 7 && grid[7][6] == "K" && grid[7][5] == "R" { return .black }
            if cols[0] == 0 && cols[1] == 4 && grid[7][2] == "K" && grid[7][3] == "R" { return .black }
        }
        if a.br == 0 {
            if cols[0] == 4 && cols[1] == 7 && grid[0][6] == "k" && grid[0][5] == "r" { return .white }
            if cols[0] == 0 && cols[1] == 4 && grid[0][2] == "k" && grid[0][3] == "r" { return .white }
        }
        return nil
    }

    private static func canPieceMove(_ piece: Character, fromR: Int, fromC: Int, toR: Int, toC: Int) -> Bool {
        let dr = toR - fromR
        let dc = toC - fromC
        let adr = abs(dr)
        let adc = abs(dc)
        guard adr > 0 || adc > 0 else { return false }

        let isWhite = piece.isUppercase
        let role = Character(piece.lowercased())

        if role == "q" || role == "r" || role == "b" || role == "n" {
            if isWhite && toR == 0 && fromR == 1 && adc <= 1 { return true }
            if !isWhite && toR == 7 && fromR == 6 && adc <= 1 { return true }
        }

        switch role {
        case "r": return dr == 0 || dc == 0
        case "b": return adr == adc
        case "q": return dr == 0 || dc == 0 || adr == adc
        case "n": return (adr == 2 && adc == 1) || (adr == 1 && adc == 2)
        case "k": return (adr <= 1 && adc <= 1) || (dr == 0 && adc == 2 && (toR == 0 || toR == 7))
        case "p":
            if isWhite {
                return (dc == 0 && dr == -1) || (dc == 0 && dr == -2 && fromR == 6) || (adc == 1 && dr == -1)
            }
            return (dc == 0 && dr == 1) || (dc == 0 && dr == 2 && fromR == 1) || (adc == 1 && dr == 1)
        default:
            return false
        }
    }

    private static func pieceColor(_ ch: Character) -> SideColor {
        ch.isUppercase ? .white : .black
    }

    private static func parsePlacementGrid(_ placement: String) -> [[Character?]]? {
        let ranks = placement.split(separator: "/")
        guard ranks.count == 8 else { return nil }
        var grid: [[Character?]] = []
        grid.reserveCapacity(8)
        for rank in ranks {
            var row: [Character?] = []
            row.reserveCapacity(8)
            for ch in rank {
                if let digit = ch.wholeNumberValue, (1...8).contains(digit) {
                    for _ in 0..<digit { row.append(nil) }
                } else {
                    row.append(ch)
                }
            }
            guard row.count == 8 else { return nil }
            grid.append(row)
        }
        return grid
    }

    private static func median(_ values: [Double]) -> Double {
        guard !values.isEmpty else { return 0 }
        let sorted = values.sorted()
        let mid = sorted.count / 2
        return sorted.count % 2 == 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5
    }

    private static func rgbDist(_ a: (Double, Double, Double), _ b: (Double, Double, Double)) -> Double {
        let dr = a.0 - b.0
        let dg = a.1 - b.1
        let db = a.2 - b.2
        return sqrt(dr * dr + dg * dg + db * db)
    }
}
