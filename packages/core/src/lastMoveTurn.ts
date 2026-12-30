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

function rgbToHue(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 1e-6) return 0;
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

function hueDiff(h1: number, h2: number): number {
  const d = Math.abs(h1 - h2) % 360;
  return d > 180 ? 360 - d : d;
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
 * Pass 2: Detects a vivid non-board move arrow (orthogonal, diagonal, or knight) by
 * filtering out board hues & outer frame borders, fitting the principal axis (PCA) of the
 * arrow pixel blob to locate exact tail/tip squares, and measuring cross-section width to
 * distinguish last-move arrows (empty -> occupied) from suggestion arrows (occupied -> empty).
 */
function inferTurnFromMoveArrow(
  img: RgbaImageBuffer,
  corners: BoardCornerRect,
  grid: (string | null)[][],
  orientation: Orientation,
  medLight: [number, number, number],
  medDark: [number, number, number]
): SideColor | null {
  const bw = corners.x1 - corners.x0;
  const bh = corners.y1 - corners.y0;
  const sqW = bw / 8;
  const sqH = bh / 8;

  const darkSat = Math.max(...medDark) - Math.min(...medDark);
  const darkHue = rgbToHue(medDark[0], medDark[1], medDark[2]);
  const lightSat = Math.max(...medLight) - Math.min(...medLight);
  const lightHue = rgbToHue(medLight[0], medLight[1], medLight[2]);

  // Sample board interior on a 128x128 grid, inset 2.5% from the outer board frame
  const N = 128;
  const insetX = bw * 0.025;
  const insetY = bh * 0.025;
  const pts: { col: number; row: number }[] = [];

  for (let iy = 0; iy < N; iy++) {
    const py = Math.min(
      img.height - 1,
      Math.max(0, Math.round(corners.y0 + insetY + (iy / (N - 1)) * (bh - 2 * insetY)))
    );
    const rowOff = py * img.width;
    for (let ix = 0; ix < N; ix++) {
      const px = Math.min(
        img.width - 1,
        Math.max(0, Math.round(corners.x0 + insetX + (ix / (N - 1)) * (bw - 2 * insetX)))
      );
      const off = (rowOff + px) * 4;
      const r = img.rgba[off];
      const g = img.rgba[off + 1];
      const b = img.rgba[off + 2];
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (sat < 65) continue;
      if (
        rgbDist(r, g, b, medLight[0], medLight[1], medLight[2]) < 50 ||
        rgbDist(r, g, b, medDark[0], medDark[1], medDark[2]) < 50
      ) {
        continue;
      }
      const hu = rgbToHue(r, g, b);
      if (darkSat >= 25 && hueDiff(hu, darkHue) < 22) continue;
      if (lightSat >= 25 && hueDiff(hu, lightHue) < 22) continue;
      pts.push({ col: (px - corners.x0) / sqW, row: (py - corners.y0) / sqH });
    }
  }

  if (pts.length < 20 || pts.length > 2500) return null;

  // Principal axis via 2D covariance (PCA)
  let mx = 0;
  let my = 0;
  for (const p of pts) {
    mx += p.col;
    my += p.row;
  }
  mx /= pts.length;
  my /= pts.length;

  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of pts) {
    const dx = p.col - mx;
    const dy = p.row - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }

  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const vx = -uy;
  const vy = ux;

  let minP = Infinity;
  let maxP = -Infinity;
  for (const p of pts) {
    const pr = (p.col - mx) * ux + (p.row - my) * uy;
    if (pr < minP) minP = pr;
    if (pr > maxP) maxP = p.col !== undefined ? pr : pr;
  }
  const span = maxP - minP;
  if (span < 0.55) return null;

  const NUM_BINS = 10;
  const bins = Array.from({ length: NUM_BINS }, () => ({
    minV: Infinity,
    maxV: -Infinity,
    count: 0,
  }));

  for (const p of pts) {
    const pr = ((p.col - mx) * ux + (p.row - my) * uy - minP) / span;
    const perp = (p.col - mx) * vx + (p.row - my) * vy;
    const bi = Math.max(0, Math.min(NUM_BINS - 1, Math.floor(pr * NUM_BINS)));
    const bin = bins[bi];
    bin.count++;
    if (perp < bin.minV) bin.minV = perp;
    if (perp > bin.maxV) bin.maxV = perp;
  }

  let first = -1;
  let last = -1;
  let peak = -1;
  let maxW = 0;
  const widths = new Array<number>(NUM_BINS).fill(0);
  for (let i = 0; i < NUM_BINS; i++) {
    if (bins[i].count >= 2) {
      const width = bins[i].maxV - bins[i].minV;
      widths[i] = width;
      if (first === -1) first = i;
      last = i;
      if (width > maxW) {
        maxW = width;
        peak = i;
      }
    }
  }
  if (first === -1 || last - first < 3 || maxW < 0.25 || maxW > 0.85) return null;

  // Locate start and end squares (pulling slightly inward by 0.05 sq to stay cleanly inside endpoint squares)
  const startCol = Math.floor(mx + ux * (minP + 0.05));
  const startRow = Math.floor(my + uy * (minP + 0.05));
  const endCol = Math.floor(mx + ux * (maxP - 0.05));
  const endRow = Math.floor(my + uy * (maxP - 0.05));
  if (
    startCol < 0 || startCol > 7 || startRow < 0 || startRow > 7 ||
    endCol < 0 || endCol > 7 || endRow < 0 || endRow > 7
  ) {
    return null;
  }
  if (startCol === endCol && startRow === endRow) return null;

  // Determine arrowhead direction (start -> end vs end -> start)
  const firstW = widths[first];
  const lastW = widths[last];
  let arrowPointsStartToEnd: boolean;
  if (lastW < firstW * 0.88) {
    arrowPointsStartToEnd = true;
  } else if (firstW < lastW * 0.88) {
    arrowPointsStartToEnd = false;
  } else {
    arrowPointsStartToEnd = last - peak < peak - first;
  }

  const tailSr = arrowPointsStartToEnd ? startRow : endRow;
  const tailSc = arrowPointsStartToEnd ? startCol : endCol;
  const tipSr = arrowPointsStartToEnd ? endRow : startRow;
  const tipSc = arrowPointsStartToEnd ? endCol : startCol;

  const tailBr = orientation === 'white' ? tailSr : 7 - tailSr;
  const tailBc = orientation === 'white' ? tailSc : 7 - tailSc;
  const tipBr = orientation === 'white' ? tipSr : 7 - tipSr;
  const tipBc = orientation === 'white' ? tipSc : 7 - tipSc;

  const tailPiece = grid[tailBr][tailBc];
  const tipPiece = grid[tipBr][tipBc];

  // Last-move arrow: empty tail -> occupied tip (piece on tip just moved there)
  if (tailPiece === null && tipPiece !== null) {
    if (canPieceMoveFromTo(tipPiece, tailBr, tailBc, tipBr, tipBc)) {
      return pieceColor(tipPiece) === 'w' ? 'b' : 'w';
    }
  }
  // Suggestion arrow: occupied tail -> empty tip (piece on tail is suggested to move)
  if (tailPiece !== null && tipPiece === null) {
    if (canPieceMoveFromTo(tailPiece, tailBr, tailBc, tipBr, tipBc)) {
      return pieceColor(tailPiece);
    }
  }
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

  // Step 2: Compute per-square background outlier distance
  const samples: SquareSample[] = [];
  for (let sr = 0; sr < 8; sr++) {
    for (let sc = 0; sc < 8; sc++) {
      const idx = sr * 8 + sc;
      const med = (sr + sc) % 2 === 0 ? medLight : medDark;
      const bgDist = rgbDist(sqRgb[idx][0], sqRgb[idx][1], sqRgb[idx][2], med[0], med[1], med[2]);
      const br = orientation === 'white' ? sr : 7 - sr;
      const bc = orientation === 'white' ? sc : 7 - sc;
      samples.push({
        sr,
        sc,
        br,
        bc,
        piece: grid[br][bc],
        bgDist,
        vividRatio: 0,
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

  // Pass 2: Vivid non-board move-arrow overlay (orthogonal & diagonal arrows)
  return inferTurnFromMoveArrow(img, corners, grid, orientation, medLight, medDark);
}
