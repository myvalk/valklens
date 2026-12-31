import { ECO_OPENINGS, type OpeningInfo } from './openingsData.js';
import type { GameTimeline } from './pgn.js';

export type { OpeningInfo };

/**
 * Looks up an ECO opening by the piece placement and side-to-move of a FEN
 * (ignores castling/en-passant/clocks so scanned boards always match).
 */
export function lookupOpening(fen: string): OpeningInfo | null {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 2) return null;
  const key = `${parts[0]} ${parts[1]}`;
  const hit = ECO_OPENINGS[key];
  if (!hit) return null;
  return { eco: hit[0], name: hit[1] };
}

/**
 * Walks backward from the timeline's active ply so the deepest named opening
 * stays visible even after players leave book.
 */
export function lookupOpeningForTimeline(timeline: GameTimeline): OpeningInfo | null {
  for (let idx = timeline.currentIndex; idx >= 0; idx--) {
    const fen = idx === 0 ? timeline.initialFen : timeline.moves[idx - 1]?.fen;
    if (!fen) continue;
    const match = lookupOpening(fen);
    if (match) return match;
  }
  return null;
}
