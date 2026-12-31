import { Chess } from 'chess.js';
import { START_FEN, getFenTurn, hasBothKings, normalizeFen, setFenTurn, type SideColor } from './fen.js';

export interface MoveRecord {
  san: string;
  uci: string;
  from: string;
  to: string;
  fen: string;
}

export interface GameTimeline {
  initialFen: string;
  moves: MoveRecord[];
  currentIndex: number; // 0 = initialFen, 1 = after moves[0], etc.
}

export function createTimelineFromFen(fen: string): GameTimeline {
  return {
    initialFen: normalizeFen(fen),
    moves: [],
    currentIndex: 0,
  };
}

export function getCurrentFen(timeline: GameTimeline): string {
  if (timeline.currentIndex <= 0) return timeline.initialFen;
  const move = timeline.moves[timeline.currentIndex - 1];
  return move ? move.fen : timeline.initialFen;
}

export function getLastMoveSquares(timeline: GameTimeline): [string, string] | undefined {
  if (timeline.currentIndex <= 0) return undefined;
  const move = timeline.moves[timeline.currentIndex - 1];
  return move ? [move.from, move.to] : undefined;
}

export function playMoveOnTimeline(
  timeline: GameTimeline,
  from: string,
  to: string,
  promotion: 'q' | 'r' | 'b' | 'n' = 'q'
): GameTimeline | null {
  const activeFen = getCurrentFen(timeline);
  if (!hasBothKings(activeFen)) return null;

  try {
    const chess = new Chess(activeFen);
    const result = chess.move({ from, to, promotion });
    if (!result) return null;

    const uci = `${result.from}${result.to}${result.promotion ?? ''}`;
    const prefix = timeline.moves.slice(0, timeline.currentIndex);
    const nextMove: MoveRecord = {
      san: result.san,
      uci,
      from: result.from,
      to: result.to,
      fen: chess.fen(),
    };
    const nextMoves = [...prefix, nextMove];
    return {
      initialFen: timeline.initialFen,
      moves: nextMoves,
      currentIndex: nextMoves.length,
    };
  } catch {
    return null;
  }
}

export function playUciSequenceOnTimeline(
  timeline: GameTimeline,
  uciMoves: string[]
): GameTimeline | null {
  if (uciMoves.length === 0) return null;
  let next: GameTimeline = timeline;
  for (const uci of uciMoves) {
    if (uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promo = (uci[4] as 'q' | 'r' | 'b' | 'n' | undefined) ?? 'q';
    const advanced = playMoveOnTimeline(next, from, to, promo);
    if (!advanced) break;
    next = advanced;
  }
  return next === timeline ? null : next;
}

export function isPromotionMove(fen: string, from: string, to: string): boolean {
  if (!hasBothKings(fen)) return false;
  try {
    const chess = new Chess(fen);
    return chess
      .moves({ verbose: true })
      .some((m) => m.from === from && m.to === to && Boolean(m.promotion));
  } catch {
    return false;
  }
}

export function getInCheckColor(fen: string): 'white' | 'black' | false {
  if (!hasBothKings(fen)) return false;
  try {
    const chess = new Chess(fen);
    if (!chess.inCheck()) return false;
    return getFenTurn(fen) === 'w' ? 'white' : 'black';
  } catch {
    return false;
  }
}

/**
 * Builds the null-move (opponent-to-move) FEN used for Dedicated Threat Mode.
 * Returns null if the current side is in check or the position is invalid for Stockfish
 * (passing the turn while in check would leave the king capturable).
 */
export function getThreatFen(fen: string): string | null {
  if (validatePositionForEngine(fen) !== null) return null;
  if (getInCheckColor(fen) !== false) return null;
  const flipped = setFenTurn(fen, getFenTurn(fen) === 'w' ? 'b' : 'w');
  if (validatePositionForEngine(flipped) !== null) return null;
  return flipped;
}

export function getLegalDests(fen: string): Map<string, string[]> {
  const dests = new Map<string, string[]>();
  if (!hasBothKings(fen)) return dests;
  try {
    const chess = new Chess(fen);
    const moves = chess.moves({ verbose: true });
    for (const m of moves) {
      const list = dests.get(m.from) ?? [];
      list.push(m.to);
      dests.set(m.from, list);
    }
  } catch {
    // Non-playable / editor position (e.g., illegal check state)
  }
  return dests;
}

export function getLegalUciMoves(fen: string): Set<string> {
  const legal = new Set<string>();
  if (!hasBothKings(fen)) return legal;
  try {
    const chess = new Chess(fen);
    const moves = chess.moves({ verbose: true });
    for (const m of moves) {
      legal.add(`${m.from}${m.to}${m.promotion ?? ''}`);
    }
  } catch {
    // Non-playable / editor position
  }
  return legal;
}

/**
 * If a scanned FEN has the non-moving side's king in check while the moving side's
 * king is not in check, flips side-to-move to the checked side.
 */
export function resolveCheckTurn(fen: string): string {
  if (!hasBothKings(fen)) return fen;
  try {
    const opposite: SideColor = getFenTurn(fen) === 'w' ? 'b' : 'w';
    const flipped = setFenTurn(fen, opposite);
    const usInCheck = new Chess(fen).inCheck();
    const themInCheck = new Chess(flipped).inCheck();
    if (themInCheck && !usInCheck) {
      return flipped;
    }
    return fen;
  } catch {
    return fen;
  }
}

/**
 * Validates that a FEN is safe to send to Stockfish (both kings present, no pawns on
 * rank 1/8, and the non-moving side's king is not in check).
 */
export function validatePositionForEngine(fen: string): string | null {
  if (!hasBothKings(fen)) {
    return 'Both kings must be on the board to run Stockfish.';
  }
  const placement = fen.trim().split(/\s+/)[0] ?? '';
  const ranks = placement.split('/');
  if (ranks.length === 8 && (/[pP]/.test(ranks[0]) || /[pP]/.test(ranks[7]))) {
    return 'Illegal position: pawns cannot be on rank 1 or 8.';
  }
  try {
    const opposite: SideColor = getFenTurn(fen) === 'w' ? 'b' : 'w';
    const usInCheck = new Chess(fen).inCheck();
    const themInCheck = new Chess(setFenTurn(fen, opposite)).inCheck();
    if (themInCheck) {
      if (usInCheck) {
        return 'Illegal position: both kings are in check.';
      }
      const sideName = opposite === 'w' ? 'White' : 'Black';
      return `${sideName}'s king is in check — switch turn to ${sideName} to run Stockfish.`;
    }
    return null;
  } catch {
    return 'Illegal position: check king placement before running Stockfish.';
  }
}

export function timelineToPgn(timeline: GameTimeline): string {
  const headers: string[] = [];
  if (timeline.initialFen !== START_FEN) {
    headers.push('[SetUp "1"]');
    headers.push(`[FEN "${timeline.initialFen}"]`);
  }

  const startParts = timeline.initialFen.split(' ');
  const startTurn = startParts[1] === 'b' ? 'b' : 'w';
  let moveNumber = Number(startParts[5]) || 1;

  const tokens: string[] = [];
  let turn: 'w' | 'b' = startTurn;
  timeline.moves.forEach((m, idx) => {
    if (turn === 'w') {
      tokens.push(`${moveNumber}. ${m.san}`);
      turn = 'b';
    } else {
      if (idx === 0) {
        tokens.push(`${moveNumber}... ${m.san}`);
      } else {
        tokens.push(m.san);
      }
      moveNumber++;
      turn = 'w';
    }
  });

  const body = tokens.length > 0 ? `${tokens.join(' ')} *` : '*';
  return headers.length > 0 ? `${headers.join('\n')}\n${body}` : body;
}

export function loadTimelineFromPgn(pgn: string): { timeline?: GameTimeline; error?: string } {
  const trimmed = pgn.trim();
  if (!trimmed) {
    return { error: 'PGN is empty.' };
  }

  try {
    const chess = new Chess();
    chess.loadPgn(trimmed);

    const headerMap = chess.header();
    const initialFen = headerMap.FEN ? normalizeFen(headerMap.FEN) : START_FEN;
    const verboseHistory = chess.history({ verbose: true });

    const replay = new Chess(initialFen);
    const moves: MoveRecord[] = [];
    for (const h of verboseHistory) {
      const m = replay.move(h.san);
      if (!m) break;
      moves.push({
        san: m.san,
        uci: `${m.from}${m.to}${m.promotion ?? ''}`,
        from: m.from,
        to: m.to,
        fen: replay.fen(),
      });
    }

    return {
      timeline: {
        initialFen,
        moves,
        currentIndex: moves.length,
      },
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : 'Failed to parse PGN.',
    };
  }
}

/**
 * Converts a UCI PV line (e.g. ["e2e4", "e7e5", "g1f3"]) into readable SAN moves.
 */
export function uciLineToSan(fen: string, uciMoves: string[], maxMoves = 6): string[] {
  if (!hasBothKings(fen)) return uciMoves.slice(0, maxMoves);
  try {
    const chess = new Chess(fen);
    const out: string[] = [];
    for (const uci of uciMoves.slice(0, maxMoves)) {
      if (uci.length < 4) break;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined;
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      out.push(move.san);
    }
    return out;
  } catch {
    return uciMoves.slice(0, maxMoves);
  }
}
