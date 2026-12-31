import { createElement, useEffect, useMemo, useRef, useState } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { Key } from 'chessground/types';
import type { DrawBrush, DrawBrushes, DrawShape } from 'chessground/draw';
import {
  EMPTY_FEN,
  START_FEN,
  fenToPieceMap,
  getFenTurn,
  getInCheckColor,
  getLegalDests,
  isPromotionMove,
  pieceMapToFen,
  rotateFen180,
  type BoardPiece,
  type Orientation,
  type PieceRole,
} from '@valklens/core';
import type { EngineLine } from '../engine/stockfish';

type EditorTool =
  | { kind: 'move' }
  | { kind: 'erase' }
  | { kind: 'piece'; piece: BoardPiece };

type PromotionRole = 'q' | 'r' | 'b' | 'n';

interface PendingPromotion {
  from: string;
  to: string;
  color: Orientation;
}

interface ChessboardViewProps {
  fen: string;
  orientation: Orientation;
  lastMove?: [string, string];
  lowConfidenceSquares?: string[];
  editMode: boolean;
  showArrows: boolean;
  threatMode?: boolean;
  engineLines: EngineLine[];
  onPlayMove: (from: string, to: string, promotion?: PromotionRole) => void;
  onEditFen: (nextFen: string) => void;
}

const VALK_ARROW_COLOR = '#8B5E34';
const THREAT_ARROW_COLOR = '#C93838';
const VALK_BRUSH_LEVELS = 10;

const PROMOTION_OPTIONS: { code: PromotionRole; role: PieceRole; label: string }[] = [
  { code: 'q', role: 'queen', label: 'Queen' },
  { code: 'r', role: 'rook', label: 'Rook' },
  { code: 'b', role: 'bishop', label: 'Bishop' },
  { code: 'n', role: 'knight', label: 'Knight' },
];

/**
 * 10 quantized single-color Valk Bronze brushes scaling from light/thin (level 0)
 * to dark/bold (level 9) so Chessground caches markers cleanly and updates shapes
 * whenever relative PV evaluations shift.
 */
const VALK_DRAW_BRUSHES: Partial<DrawBrushes> = (() => {
  const brushes: Record<string, DrawBrush> = {};
  for (let i = 0; i < VALK_BRUSH_LEVELS; i++) {
    const t = i / (VALK_BRUSH_LEVELS - 1);
    const opacity = Number((0.28 + t * 0.58).toFixed(2));
    const lineWidth = Number((7.5 + t * 8.0).toFixed(1));
    brushes[`valk${i}`] = {
      key: `valk${i}`,
      color: VALK_ARROW_COLOR,
      opacity,
      lineWidth,
    };
    brushes[`threat${i}`] = {
      key: `threat${i}`,
      color: THREAT_ARROW_COLOR,
      opacity,
      lineWidth,
    };
  }
  return brushes;
})();

function lineWinProbabilityForMover(line: EngineLine, turn: 'w' | 'b'): number {
  const sign = turn === 'w' ? 1 : -1;
  const moverScore = line.scoreValue * sign;
  if (line.scoreType === 'mate') {
    if (moverScore > 0) return 0.999 - Math.min(20, Math.abs(moverScore)) * 0.001;
    return 0.001 + Math.min(20, Math.abs(moverScore)) * 0.001;
  }
  const cp = Math.max(-1500, Math.min(1500, moverScore));
  return 1 / (1 + Math.exp(-0.0038 * cp));
}

const WHITE_PIECES: { role: PieceRole; glyph: string; label: string }[] = [
  { role: 'king', glyph: '♔', label: 'White King' },
  { role: 'queen', glyph: '♕', label: 'White Queen' },
  { role: 'rook', glyph: '♖', label: 'White Rook' },
  { role: 'bishop', glyph: '♗', label: 'White Bishop' },
  { role: 'knight', glyph: '♘', label: 'White Knight' },
  { role: 'pawn', glyph: '♙', label: 'White Pawn' },
];

const BLACK_PIECES: { role: PieceRole; glyph: string; label: string }[] = [
  { role: 'king', glyph: '♚', label: 'Black King' },
  { role: 'queen', glyph: '♛', label: 'Black Queen' },
  { role: 'rook', glyph: '♜', label: 'Black Rook' },
  { role: 'bishop', glyph: '♝', label: 'Black Bishop' },
  { role: 'knight', glyph: '♞', label: 'Black Knight' },
  { role: 'pawn', glyph: '♟', label: 'Black Pawn' },
];

export function ChessboardView({
  fen,
  orientation,
  lastMove,
  lowConfidenceSquares,
  editMode,
  showArrows,
  threatMode = false,
  engineLines,
  onPlayMove,
  onEditFen,
}: ChessboardViewProps) {
  const boardElRef = useRef<HTMLDivElement | null>(null);
  const cgRef = useRef<Api | null>(null);
  const [editorTool, setEditorTool] = useState<EditorTool>({ kind: 'move' });
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);

  // Keep latest callbacks/props accessible to Chessground event closures
  const latestRef = useRef({
    fen,
    editMode,
    editorTool,
    onPlayMove,
    onEditFen,
  });
  latestRef.current = { fen, editMode, editorTool, onPlayMove, onEditFen };

  const shapes = useMemo<DrawShape[]>(() => {
    if (editMode || !showArrows || engineLines.length === 0) return [];
    const boardTurn = getFenTurn(fen);
    const evalTurn = threatMode ? (boardTurn === 'w' ? 'b' : 'w') : boardTurn;
    const brushPrefix = threatMode ? 'threat' : 'valk';
    const lines = engineLines.slice(0, 5);
    const probs = lines.map((l) => lineWinProbabilityForMover(l, evalTurn));
    const bestProb = Math.max(...probs);

    const ranked: DrawShape[] = [];
    lines.forEach((line, idx) => {
      const uci = line.pv[0];
      if (!uci || uci.length < 4) return;
      const loss = Math.max(0, bestProb - probs[idx]);
      // Combine evaluation gap with a subtle rank hierarchy so #1 is always darkest/largest
      const evalFactor = Math.exp(-loss * 4.5);
      const rankFactor = idx === 0 ? 1 : Math.max(0.25, 0.86 - (idx - 1) * 0.14);
      const weight = idx === 0 ? 1 : Math.max(0, Math.min(0.92, evalFactor * rankFactor));
      const level = Math.max(
        0,
        Math.min(VALK_BRUSH_LEVELS - 1, Math.round(weight * (VALK_BRUSH_LEVELS - 1)))
      );
      ranked.push({
        orig: uci.slice(0, 2) as Key,
        dest: uci.slice(2, 4) as Key,
        brush: `${brushPrefix}${level}`,
      });
    });

    // Draw weaker lines first so the strongest (darkest & thickest) arrow renders on top
    return ranked.reverse();
  }, [editMode, showArrows, threatMode, engineLines, fen]);

  useEffect(() => {
    const el = boardElRef.current;
    if (!el) return;
    const api = Chessground(el, {
      fen,
      orientation,
      coordinates: true,
      animation: { enabled: true, duration: 150 },
      highlight: { lastMove: true, check: true },
      draggable: { enabled: true, showGhost: true },
      drawable: {
        enabled: true,
        brushes: VALK_DRAW_BRUSHES as DrawBrushes,
      },
      events: {
        move: (orig, dest) => {
          const { editMode: isEdit, fen: currentFen } = latestRef.current;
          if (isEdit) {
            const map = fenToPieceMap(currentFen);
            const moving = map.get(orig);
            map.delete(orig);
            if (moving) map.set(dest, moving);
            const parts = currentFen.split(' ');
            latestRef.current.onEditFen(pieceMapToFen(map, getFenTurn(currentFen), parts[2]));
          } else if (isPromotionMove(currentFen, orig, dest)) {
            setPendingPromotion({
              from: orig,
              to: dest,
              color: getFenTurn(currentFen) === 'w' ? 'white' : 'black',
            });
          } else {
            latestRef.current.onPlayMove(orig, dest);
          }
        },
        select: (key) => {
          const { editMode: isEdit, editorTool: tool, fen: currentFen } = latestRef.current;
          if (!isEdit || tool.kind === 'move') return;

          const map = fenToPieceMap(currentFen);
          if (tool.kind === 'erase') {
            if (!map.has(key)) return;
            map.delete(key);
          } else if (tool.kind === 'piece') {
            const existing = map.get(key);
            // Clicking the same piece toggles it off for rapid corrections
            if (
              existing &&
              existing.color === tool.piece.color &&
              existing.role === tool.piece.role
            ) {
              map.delete(key);
            } else {
              map.set(key, { ...tool.piece });
            }
          }
          const parts = currentFen.split(' ');
          latestRef.current.onEditFen(pieceMapToFen(map, getFenTurn(currentFen), parts[2]));
        },
      },
    });

    // Chessground memoizes board.getBoundingClientRect() and only clears it on
    // window scroll/resize or element resize. When banners or the multi-board
    // picker mount/unmount above the board, its Y offset shifts without resizing,
    // offsetting click/drag hit-testing. Clear the cached rect in the capture
    // phase right before Chessground handles any pointer/mouse/touch start.
    const refreshBounds = () => {
      api.state.dom.bounds.clear();
    };
    el.addEventListener('pointerdown', refreshBounds, { capture: true, passive: true });
    el.addEventListener('mousedown', refreshBounds, { capture: true, passive: true });
    el.addEventListener('touchstart', refreshBounds, { capture: true, passive: true });

    cgRef.current = api;
    return () => {
      el.removeEventListener('pointerdown', refreshBounds, { capture: true });
      el.removeEventListener('mousedown', refreshBounds, { capture: true });
      el.removeEventListener('touchstart', refreshBounds, { capture: true });
      api.destroy();
      cgRef.current = null;
    };
  }, []);

  useEffect(() => {
    setPendingPromotion(null);
  }, [fen, editMode]);

  useEffect(() => {
    if (!pendingPromotion) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPendingPromotion(null);
        cgRef.current?.set({ fen: latestRef.current.fen });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingPromotion]);

  useEffect(() => {
    const api = cgRef.current;
    if (!api) return;

    const turn = getFenTurn(fen) === 'w' ? 'white' : 'black';
    const legalDests = editMode ? undefined : (getLegalDests(fen) as Map<Key, Key[]>);
    const inCheckColor = editMode ? false : getInCheckColor(fen);

    const customHighlights = new Map<Key, string>();
    if (!editMode && lowConfidenceSquares && lowConfidenceSquares.length > 0) {
      for (const sq of lowConfidenceSquares) {
        customHighlights.set(sq as Key, 'vl-low-conf-sq');
      }
    }

    const config: Config = {
      fen,
      orientation,
      turnColor: turn,
      check: inCheckColor,
      lastMove: editMode ? undefined : (lastMove as [Key, Key] | undefined),
      highlight: {
        lastMove: true,
        check: true,
        custom: customHighlights.size > 0 ? customHighlights : undefined,
      },
      movable: editMode
        ? {
            free: editorTool.kind === 'move',
            color: editorTool.kind === 'move' ? 'both' : undefined,
            showDests: false,
          }
        : {
            free: false,
            color: turn,
            dests: legalDests,
            showDests: true,
          },
      draggable: {
        enabled: !editMode || editorTool.kind === 'move',
        deleteOnDropOff: editMode,
      },
      selectable: {
        enabled: true,
      },
      drawable: {
        enabled: true,
        brushes: VALK_DRAW_BRUSHES as DrawBrushes,
      },
    };

    api.state.dom.bounds.clear();
    api.set(config);
  }, [fen, orientation, lastMove, lowConfidenceSquares, editMode, editorTool]);

  useEffect(() => {
    const api = cgRef.current;
    if (!api) return;
    api.setAutoShapes(shapes);
  }, [shapes]);

  const cancelPromotion = () => {
    setPendingPromotion(null);
    cgRef.current?.set({ fen });
  };

  const commitPromotion = (role: PromotionRole) => {
    if (!pendingPromotion) return;
    const { from, to } = pendingPromotion;
    setPendingPromotion(null);
    onPlayMove(from, to, role);
  };

  const promoLayout = useMemo(() => {
    if (!pendingPromotion) return null;
    const fileIdx = pendingPromotion.to.charCodeAt(0) - 97; // 'a' = 0 .. 'h' = 7
    const col = orientation === 'white' ? fileIdx : 7 - fileIdx;
    const anchorTop =
      (pendingPromotion.color === 'white' && orientation === 'white') ||
      (pendingPromotion.color === 'black' && orientation === 'black');
    const items = anchorTop ? PROMOTION_OPTIONS : [...PROMOTION_OPTIONS].reverse();
    return { col, anchorTop, items };
  }, [pendingPromotion, orientation]);

  const isSelected = (color: Orientation, role: PieceRole) =>
    editorTool.kind === 'piece' &&
    editorTool.piece.color === color &&
    editorTool.piece.role === role;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
      <div className="vl-board-stage">
        <div ref={boardElRef} className="vl-cg-wrap" />

        {pendingPromotion && promoLayout && (
          <div
            className="vl-promo-backdrop"
            role="dialog"
            aria-label="Choose promotion piece"
            onClick={cancelPromotion}
          >
            <div
              className={`vl-promo-column ${promoLayout.anchorTop ? 'vl-promo-top' : 'vl-promo-bottom'}`}
              style={{ left: `${promoLayout.col * 12.5}%` }}
              onClick={(e) => e.stopPropagation()}
            >
              {promoLayout.items.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  className="vl-promo-btn cg-wrap"
                  onClick={() => commitPromotion(opt.code)}
                  title={`Promote to ${opt.label}`}
                  aria-label={`Promote to ${opt.label}`}
                >
                  {createElement('piece', {
                    className: `vl-promo-piece ${pendingPromotion.color} ${opt.role}`,
                    'aria-hidden': true,
                  })}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {editMode && (
        <div className="vl-editor-bar">
          <div className="vl-palette-row">
            <button
              type="button"
              className={`vl-palette-btn ${editorTool.kind === 'move' ? 'vl-selected' : ''}`}
              onClick={() => setEditorTool({ kind: 'move' })}
              title="Drag / move pieces freely"
            >
              ✋
            </button>
            {WHITE_PIECES.map((p) => (
              <button
                key={`w-${p.role}`}
                type="button"
                className={`vl-palette-btn ${isSelected('white', p.role) ? 'vl-selected' : ''}`}
                onClick={() =>
                  setEditorTool({ kind: 'piece', piece: { color: 'white', role: p.role } })
                }
                title={`Place ${p.label}`}
              >
                {p.glyph}
              </button>
            ))}
          </div>

          <div className="vl-palette-row">
            <button
              type="button"
              className={`vl-palette-btn ${editorTool.kind === 'erase' ? 'vl-selected' : ''}`}
              onClick={() => setEditorTool({ kind: 'erase' })}
              title="Click square to remove piece"
            >
              ✕
            </button>
            {BLACK_PIECES.map((p) => (
              <button
                key={`b-${p.role}`}
                type="button"
                className={`vl-palette-btn ${isSelected('black', p.role) ? 'vl-selected' : ''}`}
                onClick={() =>
                  setEditorTool({ kind: 'piece', piece: { color: 'black', role: p.role } })
                }
                title={`Place ${p.label}`}
              >
                {p.glyph}
              </button>
            ))}
          </div>

          <div className="vl-editor-actions">
            <button
              type="button"
              className="vl-mini-btn"
              onClick={() => onEditFen(START_FEN)}
            >
              Start pos
            </button>
            <button
              type="button"
              className="vl-mini-btn"
              onClick={() => onEditFen(EMPTY_FEN)}
            >
              Clear board
            </button>
            <button
              type="button"
              className="vl-mini-btn"
              onClick={() => onEditFen(rotateFen180(fen))}
              title="Rotate piece placement 180° (fixes inverted Black/White orientation)"
            >
              Rotate 180°
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
