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

        for sr in 0..<8 {
            for sc in 0..<8 {
                let idx = sr * 8 + sc
                let med = (sr + sc) % 2 == 0 ? medLight : medDark
                let bgDist = rgbDist(sqRgb[idx], med)
                let br = orientation == .white ? sr : 7 - sr
                let bc = orientation == .white ? sc : 7 - sc
                samples.append(SquareSample(
                    sr: sr,
                    sc: sc,
                    br: br,
                    bc: bc,
                    piece: grid[br][bc],
                    bgDist: bgDist,
                    vividRatio: 0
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

        // Pass 2: Vivid non-board move-arrow overlay (orthogonal & diagonal arrows)
        return inferTurnFromMoveArrow(
            rgba: rgba,
            width: width,
            height: height,
            corners: corners,
            grid: grid,
            orientation: orientation,
            medLight: medLight,
            medDark: medDark
        )
    }

    // MARK: - Helpers

    private static func inferTurnFromMoveArrow(
        rgba: [UInt8],
        width: Int,
        height: Int,
        corners: BoardCorners,
        grid: [[Character?]],
        orientation: SideColor,
        medLight: (Double, Double, Double),
        medDark: (Double, Double, Double)
    ) -> SideColor? {
        let bw = Double(corners.x1 - corners.x0)
        let bh = Double(corners.y1 - corners.y0)
        let sqW = bw / 8.0
        let sqH = bh / 8.0

        let darkSat = max(medDark.0, max(medDark.1, medDark.2)) - min(medDark.0, min(medDark.1, medDark.2))
        let darkHue = rgbToHue(medDark.0, medDark.1, medDark.2)
        let lightSat = max(medLight.0, max(medLight.1, medLight.2)) - min(medLight.0, min(medLight.1, medLight.2))
        let lightHue = rgbToHue(medLight.0, medLight.1, medLight.2)

        let n = 128
        let insetX = bw * 0.025
        let insetY = bh * 0.025
        var pts: [(col: Double, row: Double)] = []
        pts.reserveCapacity(256)

        for iy in 0..<n {
            let py = min(height - 1, max(0, Int(round(Double(corners.y0) + insetY + (Double(iy) / Double(n - 1)) * (bh - 2.0 * insetY)))))
            let rowOff = py * width
            for ix in 0..<n {
                let px = min(width - 1, max(0, Int(round(Double(corners.x0) + insetX + (Double(ix) / Double(n - 1)) * (bw - 2.0 * insetX)))))
                let off = (rowOff + px) * 4
                let r = Double(rgba[off])
                let g = Double(rgba[off + 1])
                let b = Double(rgba[off + 2])
                let sat = max(r, max(g, b)) - min(r, min(g, b))
                guard sat >= 65 else { continue }
                guard rgbDist((r, g, b), medLight) >= 50, rgbDist((r, g, b), medDark) >= 50 else { continue }
                let hu = rgbToHue(r, g, b)
                if darkSat >= 25 && hueDiff(hu, darkHue) < 22 { continue }
                if lightSat >= 25 && hueDiff(hu, lightHue) < 22 { continue }
                pts.append((col: (Double(px) - Double(corners.x0)) / sqW, row: (Double(py) - Double(corners.y0)) / sqH))
            }
        }

        guard pts.count >= 20, pts.count <= 2500 else { return nil }

        var mx = 0.0
        var my = 0.0
        for p in pts { mx += p.col; my += p.row }
        mx /= Double(pts.count)
        my /= Double(pts.count)

        var sxx = 0.0, syy = 0.0, sxy = 0.0
        for p in pts {
            let dx = p.col - mx
            let dy = p.row - my
            sxx += dx * dx
            syy += dy * dy
            sxy += dx * dy
        }

        let angle = 0.5 * atan2(2.0 * sxy, sxx - syy)
        let ux = cos(angle)
        let uy = sin(angle)
        let vx = -uy
        let vy = ux

        var minP = Double.infinity
        var maxP = -Double.infinity
        for p in pts {
            let pr = (p.col - mx) * ux + (p.row - my) * uy
            if pr < minP { minP = pr }
            if pr > maxP { maxP = pr }
        }
        let span = maxP - minP
        guard span >= 0.55 else { return nil }

        let numBins = 10
        var minV = [Double](repeating: .infinity, count: numBins)
        var maxV = [Double](repeating: -.infinity, count: numBins)
        var counts = [Int](repeating: 0, count: numBins)

        for p in pts {
            let pr = ((p.col - mx) * ux + (p.row - my) * uy - minP) / span
            let perp = (p.col - mx) * vx + (p.row - my) * vy
            let bi = max(0, min(numBins - 1, Int(floor(pr * Double(numBins)))))
            counts[bi] += 1
            if perp < minV[bi] { minV[bi] = perp }
            if perp > maxV[bi] { maxV[bi] = perp }
        }

        var first = -1
        var last = -1
        var peak = -1
        var maxW = 0.0
        var widths = [Double](repeating: 0, count: numBins)
        for i in 0..<numBins {
            if counts[i] >= 2 {
                let w = maxV[i] - minV[i]
                widths[i] = w
                if first == -1 { first = i }
                last = i
                if w > maxW {
                    maxW = w
                    peak = i
                }
            }
        }
        guard first != -1, last - first >= 3, maxW >= 0.25, maxW <= 0.85 else { return nil }

        let startCol = Int(floor(mx + ux * (minP + 0.05)))
        let startRow = Int(floor(my + uy * (minP + 0.05)))
        let endCol = Int(floor(mx + ux * (maxP - 0.05)))
        let endRow = Int(floor(my + uy * (maxP - 0.05)))
        guard (0..<8).contains(startCol), (0..<8).contains(startRow),
              (0..<8).contains(endCol), (0..<8).contains(endRow),
              !(startCol == endCol && startRow == endRow) else {
            return nil
        }

        let firstW = widths[first]
        let lastW = widths[last]
        let arrowPointsStartToEnd: Bool
        if lastW < firstW * 0.88 {
            arrowPointsStartToEnd = true
        } else if firstW < lastW * 0.88 {
            arrowPointsStartToEnd = false
        } else {
            arrowPointsStartToEnd = (last - peak) < (peak - first)
        }

        let tailSr = arrowPointsStartToEnd ? startRow : endRow
        let tailSc = arrowPointsStartToEnd ? startCol : endCol
        let tipSr = arrowPointsStartToEnd ? endRow : startRow
        let tipSc = arrowPointsStartToEnd ? endCol : startCol

        let tailBr = orientation == .white ? tailSr : 7 - tailSr
        let tailBc = orientation == .white ? tailSc : 7 - tailSc
        let tipBr = orientation == .white ? tipSr : 7 - tipSr
        let tipBc = orientation == .white ? tipSc : 7 - tipSc

        let tailPiece = grid[tailBr][tailBc]
        let tipPiece = grid[tipBr][tipBc]

        if tailPiece == nil, let tp = tipPiece {
            if canPieceMove(tp, fromR: tailBr, fromC: tailBc, toR: tipBr, toC: tipBc) {
                return pieceColor(tp).opposite
            }
        }
        if let fp = tailPiece, tipPiece == nil {
            if canPieceMove(fp, fromR: tailBr, fromC: tailBc, toR: tipBr, toC: tipBc) {
                return pieceColor(fp)
            }
        }
        return nil
    }

    private static func rgbToHue(_ r: Double, _ g: Double, _ b: Double) -> Double {
        let mx = max(r, max(g, b))
        let mn = min(r, min(g, b))
        let d = mx - mn
        guard d > 1e-6 else { return 0 }
        var h: Double
        if mx == r {
            h = ((g - b) / d).truncatingRemainder(dividingBy: 6.0)
        } else if mx == g {
            h = (b - r) / d + 2.0
        } else {
            h = (r - g) / d + 4.0
        }
        h *= 60.0
        return h < 0 ? h + 360.0 : h
    }

    private static func hueDiff(_ h1: Double, _ h2: Double) -> Double {
        let d = abs(h1 - h2).truncatingRemainder(dividingBy: 360.0)
        return d > 180.0 ? 360.0 - d : d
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
