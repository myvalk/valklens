import { parsePlacementGrid, type Orientation, type SideColor } from './fen.js';

export interface RgbaImageBuffer {
  rgba: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

export interface BoardCornerRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface SquareSample {
  /** Screen grid row 0..7 (top to bottom) */
  sr: number;
  /** Screen grid col 0..7 (left to right) */
  sc: number;
  /** Standard FEN grid row 0..7 (0 = rank 8, 7 = rank 1) */
  br: number;
  /** Standard FEN grid col 0..7 (0 = file a, 7 = file h) */
  bc: number;
  piece: string | null;
  bgDist: number;
  vividRatio: number;
}

const PERIMETER_POINTS: readonly [number, number][] = [
  [0.12, 0.14],
  [0.88, 0.14],
  [0.12, 0.86],
  [0.88, 0.86],
  [0.09, 0.50],
  [0.91, 0.50],
  [0.50, 0.09],
  [0.50, 0.91],
];

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

function rgbDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function pieceColor(ch: string): SideColor {
  return ch === ch.toUpperCase() ? 'w' : 'b';
}

function canPieceMoveFromTo(
  piece: string,
  fromR: number,
  fromC: number,
  toR: number,
  toC: number
): boolean {
  const dr = toR - fromR;
  const dc = toC - fromC;
  const adr = Math.abs(dr);
  const adc = Math.abs(dc);
  if (adr === 0 && adc === 0) return false;

  const isWhite = piece === piece.toUpperCase();
  const role = piece.toLowerCase();

  // Promotion landing on back rank from adjacent rank
  if (role === 'q' || role === 'r' || role === 'b' || role === 'n') {
    if (isWhite && toR === 0 && fromR === 1 && adc <= 1) return true;
    if (!isWhite && toR === 7 && fromR === 6 && adc <= 1) return true;
  }

  switch (role) {
    case 'r':
      return dr === 0 || dc === 0;
    case 'b':
      return adr === adc;
    case 'q':
      return dr === 0 || dc === 0 || adr === adc;
    case 'n':
      return (adr === 2 && adc === 1) || (adr === 1 && adc === 2);
    case 'k':
      return (
        (adr <= 1 && adc <= 1) ||
        (dr === 0 && adc === 2 && (toR === 0 || toR === 7))
      );
    case 'p':
      if (isWhite) {
        return (
          (dc === 0 && dr === -1) ||
          (dc === 0 && dr === -2 && fromR === 6) ||
          (adc === 1 && dr === -1)
        );
      }
      return (
        (dc === 0 && dr === 1) ||
        (dc === 0 && dr === 2 && fromR === 1) ||
        (adc === 1 && dr === 1)
      );
    default:
      return false;
  }
}

/**
 * Checks whether a pair of empty highlighted squares corresponds to Lichess-style
 * castling highlights (e.g. e1 + h1 empty with K on g1 and R on f1).
 */
function inferCastlingFromEmptyPair(
  a: SquareSample,
  b: SquareSample,
  grid: (string | null)[][]
): SideColor | null {
  if (a.br !== b.br) return null;
  const cols = [a.bc, b.bc].sort((x, y) => x - y);
  // White castling on rank 1 (br === 7)
  if (a.br === 7) {
    if (cols[0] === 4 && cols[1] === 7 && grid[7][6] === 'K' && grid[7][5] === 'R') {
      return 'b';
    }
    if (cols[0] === 0 && cols[1] === 4 && grid[7][2] === 'K' && grid[7][3] === 'R') {
      return 'b';
    }
  }
  // Black castling on rank 8 (br === 0)
  if (a.br === 0) {
    if (cols[0] === 4 && cols[1] === 7 && grid[0][6] === 'k' && grid[0][5] === 'r') {
      return 'w';
    }
    if (cols[0] === 0 && cols[1] === 4 && grid[0][2] === 'k' && grid[0][3] === 'r') {
      return 'w';
    }
  }
  return null;
}

/**
 * Determines whether a chromatic arrow spanning screen squares `a` and `b`
 * points from `a -> b` ('aToB') or `b -> a` ('bToA') by measuring perpendicular
 * cross-section width along the axis from `a`'s center to `b`'s center.
 */
function detectArrowDirection(
  img: RgbaImageBuffer,
  corners: BoardCornerRect,
  a: SquareSample,
  b: SquareSample,
  medLight: [number, number, number],
  medDark: [number, number, number]
): 'aToB' | 'bToA' | null {
  const sqW = (corners.x1 - corners.x0) / 8;
  const sqH = (corners.y1 - corners.y0) / 8;
  const ax = corners.x0 + (a.sc + 0.5) * sqW;
  const ay = corners.y0 + (a.sr + 0.5) * sqH;
  const bx = corners.x0 + (b.sc + 0.5) * sqW;
  const by = corners.y0 + (b.sr + 0.5) * sqH;
  const len = Math.hypot(bx - ax, by - ay);
  if (len < 8) return null;

  const ux = (bx - ax) / len;
  const uy = (by - ay) / len;
  const vx = -uy;
  const vy = ux;

  const minSc = Math.min(a.sc, b.sc);
  const maxSc = Math.max(a.sc, b.sc);
  const minSr = Math.min(a.sr, b.sr);
  const maxSr = Math.max(a.sr, b.sr);

  const x0 = Math.max(0, Math.floor(corners.x0 + minSc * sqW));
  const x1 = Math.min(img.width, Math.ceil(corners.x0 + (maxSc + 1) * sqW));
  const y0 = Math.max(0, Math.floor(corners.y0 + minSr * sqH));
  const y1 = Math.min(img.height, Math.ceil(corners.y0 + (maxSr + 1) * sqH));

  const NUM_BINS = 10;
  const bins = Array.from({ length: NUM_BINS }, () => ({
    minV: Infinity,
    maxV: -Infinity,
    count: 0,
  }));

  const step = Math.max(1, Math.round(Math.min(sqW, sqH) / 48));
  for (let py = y0; py < y1; py += step) {
    const rowOff = py * img.width;
    for (let px = x0; px < x1; px += step) {
      const off = (rowOff + px) * 4;
      const r = img.rgba[off];
      const g = img.rgba[off + 1];
      const bl = img.rgba[off + 2];
      const sat = Math.max(r, g, bl) - Math.min(r, g, bl);
      if (
        sat >= 55 &&
        rgbDist(r, g, bl, medLight[0], medLight[1], medLight[2]) >= 45 &&
        rgbDist(r, g, bl, medDark[0], medDark[1], medDark[2]) >= 45
      ) {
        const proj = ((px - ax) * ux + (py - ay) * uy) / len;
        if (proj < -0.15 || proj > 1.15) continue;
        const bi = Math.max(0, Math.min(NUM_BINS - 1, Math.floor(proj * NUM_BINS)));
        const perp = (px - ax) * vx + (py - ay) * vy;
        const bin = bins[bi];
        bin.count++;
        if (perp < bin.minV) bin.minV = perp;
        if (perp > bin.maxV) bin.maxV = perp;
      }
    }
  }

  let first = -1;
  let last = -1;
  let peak = -1;
  let maxW = 0;
  for (let i = 0; i < NUM_BINS; i++) {
    if (bins[i].count >= 3) {
      if (first === -1) first = i;
      last = i;
      const width = bins[i].maxV - bins[i].minV;
      if (width > maxW) {
        maxW = width;
        peak = i;
      }
    }
  }
  if (first === -1 || last - first < 2 || maxW <= 0) return null;

  const firstW = bins[first].maxV - bins[first].minV;
  const lastW = bins[last].maxV - bins[last].minV;
  if (lastW < firstW * 0.85) return 'aToB';
  if (firstW < lastW * 0.85) return 'bToA';

  const distToEnd = last - peak;
  const distToStart = peak - first;
  if (distToEnd < distToStart) return 'aToB';
  if (distToStart < distToEnd) return 'bToA';
  return null;
}

/**
 * Infers which side is TO MOVE next by detecting visual last-move indicators on a scanned
 * chessboard:
 *  1. Highlighted from/to square backgrounds (Lichess, Chess.com, FIDE, etc.)
 *  2. Vivid move-arrow overlays (distinguishing last-move arrows from suggestion arrows
 *     via arrowhead cross-section direction).
 *
 * Returns `'w'` or `'b'` when a clear, geometrically valid indicator is found, or `null`
 * if the board has no unambiguous last-move highlight.
 */
export function inferTurnFromLastMove(
  img: RgbaImageBuffer,
  corners: BoardCornerRect,
  placement: string,
  orientation: Orientation
): SideColor | null {
  const bw = corners.x1 - corners.x0;
  const bh = corners.y1 - corners.y0;
  if (bw < 32 || bh < 32 || img.width <= 0 || img.height <= 0) return null;

  let grid: (string | null)[][];
  try {
    grid = parsePlacementGrid(placement);
  } catch {
    return null;
  }

  const sqW = bw / 8;
  const sqH = bh / 8;

  // Step 1: Estimate each square's perimeter background RGB & board light/dark medians
  const sqRgb: [number, number, number][] = [];
  const lightR: number[] = [];
  const lightG: number[] = [];
  const lightB: number[] = [];
  const darkR: number[] = [];
  const darkG: number[] = [];
  const darkB: number[] = [];

  for (let sr = 0; sr < 8; sr++) {
    for (let sc = 0; sc < 8; sc++) {
      const rs: number[] = [];
      const gs: number[] = [];
      const bs: number[] = [];
      for (const [fx, fy] of PERIMETER_POINTS) {
        const px = Math.min(img.width - 1, Math.max(0, Math.round(corners.x0 + (sc + fx) * sqW)));
        const py = Math.min(img.height - 1, Math.max(0, Math.round(corners.y0 + (sr + fy) * sqH)));
        const off = (py * img.width + px) * 4;
        rs.push(img.rgba[off]);
        gs.push(img.rgba[off + 1]);
        bs.push(img.rgba[off + 2]);
      }
      const rgb: [number, number, number] = [median(rs), median(gs), median(bs)];
      sqRgb.push(rgb);
      if ((sr + sc) % 2 === 0) {
        lightR.push(rgb[0]);
        lightG.push(rgb[1]);
        lightB.push(rgb[2]);
      } else {
        darkR.push(rgb[0]);
        darkG.push(rgb[1]);
        darkB.push(rgb[2]);
      }
    }
  }

  const medLight: [number, number, number] = [median(lightR), median(lightG), median(lightB)];
  const medDark: [number, number, number] = [median(darkR), median(darkG), median(darkB)];

  // Step 2: Compute per-square background outlier distance + vivid arrow pixel density
  const samples: SquareSample[] = [];
  for (let sr = 0; sr < 8; sr++) {
    for (let sc = 0; sc < 8; sc++) {
      const idx = sr * 8 + sc;
      const med = (sr + sc) % 2 === 0 ? medLight : medDark;
      const bgDist = rgbDist(sqRgb[idx][0], sqRgb[idx][1], sqRgb[idx][2], med[0], med[1], med[2]);

      let vivid = 0;
      const gridN = 10;
      for (let gy = 0; gy < gridN; gy++) {
        for (let gx = 0; gx < gridN; gx++) {
          const fx = 0.08 + (gx / (gridN - 1)) * 0.84;
          const fy = 0.08 + (gy / (gridN - 1)) * 0.84;
          const px = Math.min(img.width - 1, Math.max(0, Math.round(corners.x0 + (sc + fx) * sqW)));
          const py = Math.min(img.height - 1, Math.max(0, Math.round(corners.y0 + (sr + fy) * sqH)));
          const off = (py * img.width + px) * 4;
          const r = img.rgba[off];
          const g = img.rgba[off + 1];
          const bl = img.rgba[off + 2];
          const sat = Math.max(r, g, bl) - Math.min(r, g, bl);
          if (
            sat >= 55 &&
            rgbDist(r, g, bl, medLight[0], medLight[1], medLight[2]) >= 45 &&
            rgbDist(r, g, bl, medDark[0], medDark[1], medDark[2]) >= 45
          ) {
            vivid++;
          }
        }
      }

      const br = orientation === 'white' ? sr : 7 - sr;
      const bc = orientation === 'white' ? sc : 7 - sc;
      samples.push({
        sr,
        sc,
        br,
        bc,
        piece: grid[br][bc],
        bgDist,
        vividRatio: vivid / (gridN * gridN),
      });
    }
  }

  // Pass 1: Highlighted square pair (Lichess, Chess.com, FIDE, etc.)
  const byBg = samples.slice().sort((a, b) => b.bgDist - a.bgDist);
  if (byBg[0].bgDist >= 22 && byBg[1].bgDist >= 22) {
    // Standard 2-square last-move highlight
    if (byBg[1].bgDist >= byBg[2].bgDist + 15) {
      const a = byBg[0];
      const b = byBg[1];
      if ((a.piece === null) !== (b.piece === null)) {
        const fromSq = a.piece === null ? a : b;
        const toSq = a.piece === null ? b : a;
        if (toSq.piece && canPieceMoveFromTo(toSq.piece, fromSq.br, fromSq.bc, toSq.br, toSq.bc)) {
          return pieceColor(toSq.piece) === 'w' ? 'b' : 'w';
        }
      } else if (a.piece === null && b.piece === null) {
        const castlingTurn = inferCastlingFromEmptyPair(a, b, grid);
        if (castlingTurn) return castlingTurn;
      }
    }

    // 4-square castling highlight (king from/to + rook from/to)
    if (byBg[3].bgDist >= 22 && byBg[3].bgDist >= byBg[4].bgDist + 15) {
      const top4 = byBg.slice(0, 4);
      const occupied = top4.filter((s) => s.piece !== null);
      const empty = top4.filter((s) => s.piece === null);
      if (occupied.length === 2 && empty.length === 2) {
        const c0 = pieceColor(occupied[0].piece!);
        const c1 = pieceColor(occupied[1].piece!);
        if (c0 === c1 && occupied[0].br === occupied[1].br) {
          return c0 === 'w' ? 'b' : 'w';
        }
      }
    }
  }

  // Pass 2: Vivid move-arrow overlay (e.g. orange/blue/green move arrow with no square highlight)
  const byVivid = samples.slice().sort((a, b) => b.vividRatio - a.vividRatio);
  if (byVivid[0].vividRatio >= 0.05 && byVivid[1].vividRatio >= 0.03) {
    const threshold = Math.max(0.03, byVivid[0].vividRatio * 0.25);
    const active = byVivid.filter((s) => s.vividRatio >= threshold);
    const nextOutside = byVivid[active.length]?.vividRatio ?? 0;

    if (active.length >= 2 && active.length <= 5 && nextOutside <= 0.025) {
      // Find the two farthest squares in `active` as the arrow endpoints
      let epA = active[0];
      let epB = active[1];
      let maxDistSq = -1;
      for (let i = 0; i < active.length; i++) {
        for (let j = i + 1; j < active.length; j++) {
          const d2 =
            (active[i].sr - active[j].sr) ** 2 + (active[i].sc - active[j].sc) ** 2;
          if (d2 > maxDistSq) {
            maxDistSq = d2;
            epA = active[i];
            epB = active[j];
          }
        }
      }

      if ((epA.piece === null) !== (epB.piece === null)) {
        const emptySq = epA.piece === null ? epA : epB;
        const occSq = epA.piece === null ? epB : epA;
        if (occSq.piece && canPieceMoveFromTo(occSq.piece, emptySq.br, emptySq.bc, occSq.br, occSq.bc)) {
          const dir = detectArrowDirection(img, corners, emptySq, occSq, medLight, medDark);
          const moverColor = pieceColor(occSq.piece);
          if (dir === 'bToA') {
            // Arrow points from occupied square -> empty square (next-move suggestion for moverColor)
            return moverColor;
          }
          // Arrow points from empty square -> occupied square (last move by moverColor)
          return moverColor === 'w' ? 'b' : 'w';
        }
      }
    }
  }

  return null;
}
