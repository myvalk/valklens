import { validateFen as chessValidateFen } from 'chess.js';

export type SideColor = 'w' | 'b';
export type Orientation = 'white' | 'black';
export type PieceRole = 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king';

export interface BoardPiece {
  color: Orientation;
  role: PieceRole;
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const EMPTY_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';

const CHAR_TO_PIECE: Record<string, BoardPiece> = {
  P: { color: 'white', role: 'pawn' },
  N: { color: 'white', role: 'knight' },
  B: { color: 'white', role: 'bishop' },
  R: { color: 'white', role: 'rook' },
  Q: { color: 'white', role: 'queen' },
  K: { color: 'white', role: 'king' },
  p: { color: 'black', role: 'pawn' },
  n: { color: 'black', role: 'knight' },
  b: { color: 'black', role: 'bishop' },
  r: { color: 'black', role: 'rook' },
  q: { color: 'black', role: 'queen' },
  k: { color: 'black', role: 'king' },
};

const ROLE_TO_CHAR: Record<PieceRole, string> = {
  pawn: 'p',
  knight: 'n',
  bishop: 'b',
  rook: 'r',
  queen: 'q',
  king: 'k',
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export function parsePlacementGrid(placement: string): (string | null)[][] {
  const ranks = placement.trim().split('/');
  if (ranks.length !== 8) {
    throw new Error(`Invalid FEN placement: expected 8 ranks, got ${ranks.length}`);
  }
  return ranks.map((rankStr) => {
    const row: (string | null)[] = [];
    for (const ch of rankStr) {
      if (ch >= '1' && ch <= '8') {
        const count = Number(ch);
        for (let i = 0; i < count; i++) row.push(null);
      } else if (CHAR_TO_PIECE[ch]) {
        row.push(ch);
      } else {
        throw new Error(`Invalid FEN character: "${ch}"`);
      }
    }
    if (row.length !== 8) {
      throw new Error(`Invalid FEN rank "${rankStr}": expected 8 squares, got ${row.length}`);
    }
    return row;
  });
}

export function gridToPlacement(grid: (string | null)[][]): string {
  return grid
    .map((row) => {
      let out = '';
      let empty = 0;
      for (const cell of row) {
        if (!cell) {
          empty++;
        } else {
          if (empty > 0) {
            out += String(empty);
            empty = 0;
          }
          out += cell;
        }
      }
      if (empty > 0) out += String(empty);
      return out;
    })
    .join('/');
}

/**
 * Infers plausible castling rights from king/rook home squares.
 */
export function inferCastlingRights(placement: string): string {
  try {
    const grid = parsePlacementGrid(placement);
    let rights = '';
    // Rank 1 is grid[7], Rank 8 is grid[0]
    if (grid[7][4] === 'K') {
      if (grid[7][7] === 'R') rights += 'K';
      if (grid[7][0] === 'R') rights += 'Q';
    }
    if (grid[0][4] === 'k') {
      if (grid[0][7] === 'r') rights += 'k';
      if (grid[0][0] === 'r') rights += 'q';
    }
    return rights || '-';
  } catch {
    return '-';
  }
}

/**
 * Normalizes a piece-placement string or partial FEN into a complete 6-field FEN.
 */
export function normalizeFen(input: string, defaultTurn: SideColor = 'w'): string {
  const parts = input.trim().split(/\s+/);
  const placement = parts[0] ?? '';
  const turn: SideColor = parts[1] === 'b' ? 'b' : parts[1] === 'w' ? 'w' : defaultTurn;
  const castling = parts[2] ?? inferCastlingRights(placement);
  const ep = parts[3] ?? '-';
  const halfmove = parts[4] && /^\d+$/.test(parts[4]) ? parts[4] : '0';
  const fullmove = parts[5] && /^[1-9]\d*$/.test(parts[5]) ? parts[5] : '1';
  return `${placement} ${turn} ${castling} ${ep} ${halfmove} ${fullmove}`;
}

export function setFenTurn(fen: string, turn: SideColor): string {
  const normalized = normalizeFen(fen, turn);
  const parts = normalized.split(' ');
  parts[1] = turn;
  parts[3] = '-'; // En passant square is invalid when flipping side to move manually
  return parts.join(' ');
}

export function getFenTurn(fen: string): SideColor {
  const parts = fen.trim().split(/\s+/);
  return parts[1] === 'b' ? 'b' : 'w';
}

export type CastlingRight = 'K' | 'Q' | 'k' | 'q';
const CASTLING_ORDER: readonly CastlingRight[] = ['K', 'Q', 'k', 'q'];

export function getFenCastling(fen: string): string {
  const normalized = normalizeFen(fen);
  return normalized.split(' ')[2] || '-';
}

export function getAvailableCastlingRights(fen: string): string {
  const placement = fen.trim().split(/\s+/)[0] ?? '';
  return inferCastlingRights(placement);
}

export function toggleFenCastlingRight(fen: string, right: CastlingRight): string {
  const normalized = normalizeFen(fen);
  const parts = normalized.split(' ');
  const available = inferCastlingRights(parts[0]);
  const current = new Set(parts[2] === '-' ? [] : parts[2].split(''));

  if (current.has(right)) {
    current.delete(right);
  } else if (available.includes(right)) {
    current.add(right);
  }

  const nextCastling =
    CASTLING_ORDER.filter((r) => current.has(r) && available.includes(r)).join('') || '-';
  parts[2] = nextCastling;
  return parts.join(' ');
}

export function getFenEnPassant(fen: string): string {
  const normalized = normalizeFen(fen);
  return normalized.split(' ')[3] || '-';
}

/**
 * Returns structurally valid en passant target squares for the side to move:
 * - White to move: `<file>6` where `<file>5` has a Black pawn and `<file>6` & `<file>7` are empty.
 * - Black to move: `<file>3` where `<file>4` has a White pawn and `<file>3` & `<file>2` are empty.
 */
export function getValidEnPassantSquares(fen: string): string[] {
  try {
    const normalized = normalizeFen(fen);
    const parts = normalized.split(' ');
    const grid = parsePlacementGrid(parts[0]);
    const turn: SideColor = parts[1] === 'b' ? 'b' : 'w';
    const out: string[] = [];

    for (let f = 0; f < 8; f++) {
      if (turn === 'w') {
        // Rank 7 = grid[1], Rank 6 = grid[2], Rank 5 = grid[3]
        if (grid[3][f] === 'p' && grid[2][f] === null && grid[1][f] === null) {
          out.push(`${FILES[f]}6`);
        }
      } else {
        // Rank 4 = grid[4], Rank 3 = grid[5], Rank 2 = grid[6]
        if (grid[4][f] === 'P' && grid[5][f] === null && grid[6][f] === null) {
          out.push(`${FILES[f]}3`);
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function setFenEnPassant(fen: string, square: string): string {
  const normalized = normalizeFen(fen);
  const parts = normalized.split(' ');
  const cleaned = square.trim().toLowerCase();
  if (!cleaned || cleaned === '-') {
    parts[3] = '-';
    return parts.join(' ');
  }
  const expectedRank = parts[1] === 'b' ? '3' : '6';
  if (/^[a-h]$/.test(cleaned)) {
    parts[3] = `${cleaned}${expectedRank}`;
  } else if (/^[a-h][36]$/.test(cleaned) && cleaned[1] === expectedRank) {
    parts[3] = cleaned;
  } else {
    parts[3] = '-';
  }
  return parts.join(' ');
}

/**
 * Rotates the 8x8 piece placement 180 degrees (top <-> bottom, left <-> right).
 * Useful when an input screenshot was oriented from Black's side and scanned upside-down.
 */
export function rotateFen180(fen: string): string {
  const normalized = normalizeFen(fen);
  const parts = normalized.split(' ');
  const grid = parsePlacementGrid(parts[0]);
  const rotated = grid
    .slice()
    .reverse()
    .map((row) => row.slice().reverse());
  const placement = gridToPlacement(rotated);
  const castling = inferCastlingRights(placement);
  return `${placement} ${parts[1]} ${castling} - 0 ${parts[5]}`;
}

export interface FenValidationResult {
  valid: boolean;
  fen?: string;
  error?: string;
}

export function validateAndNormalizeFen(
  input: string,
  defaultTurn: SideColor = 'w'
): FenValidationResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { valid: false, error: 'FEN is empty.' };
  }
  const normalized = normalizeFen(trimmed, defaultTurn);
  const res = chessValidateFen(normalized);
  if (!res.ok) {
    return { valid: false, error: res.error || 'Invalid FEN string.' };
  }
  return { valid: true, fen: normalized };
}

/**
 * Checks whether a placement has exactly one white king and one black king
 * (required by Stockfish and chess.js legal move generation).
 */
export function hasBothKings(fen: string): boolean {
  try {
    const placement = fen.trim().split(/\s+/)[0];
    let wk = 0;
    let bk = 0;
    for (const ch of placement) {
      if (ch === 'K') wk++;
      if (ch === 'k') bk++;
    }
    return wk === 1 && bk === 1;
  } catch {
    return false;
  }
}

export function fenToPieceMap(fen: string): Map<string, BoardPiece> {
  const map = new Map<string, BoardPiece>();
  const placement = fen.trim().split(/\s+/)[0];
  const grid = parsePlacementGrid(placement);
  for (let r = 0; r < 8; r++) {
    const rankNum = 8 - r;
    for (let f = 0; f < 8; f++) {
      const ch = grid[r][f];
      if (ch && CHAR_TO_PIECE[ch]) {
        map.set(`${FILES[f]}${rankNum}`, { ...CHAR_TO_PIECE[ch] });
      }
    }
  }
  return map;
}

export function pieceMapToFen(
  pieces: Map<string, BoardPiece>,
  turn: SideColor = 'w',
  existingCastling?: string
): string {
  const grid: (string | null)[][] = Array.from({ length: 8 }, () =>
    Array<string | null>(8).fill(null)
  );
  for (const [sq, piece] of pieces.entries()) {
    if (sq.length !== 2) continue;
    const f = FILES.indexOf(sq[0] as (typeof FILES)[number]);
    const r = 8 - Number(sq[1]);
    if (f < 0 || f > 7 || r < 0 || r > 7) continue;
    const base = ROLE_TO_CHAR[piece.role];
    grid[r][f] = piece.color === 'white' ? base.toUpperCase() : base;
  }
  const placement = gridToPlacement(grid);
  const inferred = inferCastlingRights(placement);
  // Keep only castling rights that remain structurally valid on the edited board
  const castling = existingCastling
    ? existingCastling
        .split('')
        .filter((c) => inferred.includes(c))
        .join('') || '-'
    : inferred;
  return `${placement} ${turn} ${castling} - 0 1`;
}
