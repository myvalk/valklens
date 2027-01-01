import { createElement, useMemo } from 'react';
import { parsePlacementGrid, type Orientation } from '@valklens/core';

interface MiniBoardProps {
  fen?: string | null;
  orientation?: Orientation;
  className?: string;
}

const CHAR_TO_CLASS: Record<string, string> = {
  P: 'white pawn',
  N: 'white knight',
  B: 'white bishop',
  R: 'white rook',
  Q: 'white queen',
  K: 'white king',
  p: 'black pawn',
  n: 'black knight',
  b: 'black bishop',
  r: 'black rook',
  q: 'black queen',
  k: 'black king',
};

export function MiniBoard({
  fen,
  orientation = 'white',
  className = '',
}: MiniBoardProps) {
  const squares = useMemo(() => {
    if (!fen) return null;
    try {
      const placement = fen.trim().split(/\s+/)[0];
      const grid = parsePlacementGrid(placement);
      const out: { key: string; dark: boolean; pieceClass?: string }[] = [];
      for (let row = 0; row < 8; row++) {
        const r = orientation === 'white' ? row : 7 - row;
        for (let col = 0; col < 8; col++) {
          const c = orientation === 'white' ? col : 7 - col;
          const ch = grid[r][c];
          out.push({
            key: `${row}-${col}`,
            dark: (row + col) % 2 === 1,
            pieceClass: ch ? CHAR_TO_CLASS[ch] : undefined,
          });
        }
      }
      return out;
    } catch {
      return null;
    }
  }, [fen, orientation]);

  return (
    <div className={`vl-mini-board cg-wrap ${!squares ? 'vl-mini-board-loading' : ''} ${className}`}>
      {squares
        ? squares.map((sq) => (
            <div
              key={sq.key}
              className={`vl-mini-sq ${sq.dark ? 'vl-dark' : 'vl-light'}`}
            >
              {sq.pieceClass &&
                createElement('piece', {
                  className: `vl-mini-piece ${sq.pieceClass}`,
                  'aria-hidden': true,
                })}
            </div>
          ))
        : Array.from({ length: 64 }, (_, i) => {
            const row = Math.floor(i / 8);
            const col = i % 8;
            return (
              <div
                key={i}
                className={`vl-mini-sq ${(row + col) % 2 === 1 ? 'vl-dark' : 'vl-light'}`}
              />
            );
          })}
    </div>
  );
}
