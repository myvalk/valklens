import { Chess } from 'chess.js';
import { START_FEN, hasBothKings, normalizeFen } from './fen.js';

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
