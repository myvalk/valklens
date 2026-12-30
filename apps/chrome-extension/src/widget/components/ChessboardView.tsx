import { useEffect, useMemo, useRef, useState } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { Key } from 'chessground/types';
import type { DrawShape } from 'chessground/draw';
import {
  EMPTY_FEN,
  START_FEN,
  fenToPieceMap,
  getFenTurn,
  getLegalDests,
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

interface ChessboardViewProps {
  fen: string;
  orientation: Orientation;
  lastMove?: [string, string];
  editMode: boolean;
  showArrows: boolean;
  engineLines: EngineLine[];
  onPlayMove: (from: string, to: string) => void;
  onEditFen: (nextFen: string) => void;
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
  editMode,
  showArrows,
  engineLines,
  onPlayMove,
  onEditFen,
}: ChessboardViewProps) {
  const boardElRef = useRef<HTMLDivElement | null>(null);
  const cgRef = useRef<Api | null>(null);
  const [editorTool, setEditorTool] = useState<EditorTool>({ kind: 'move' });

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
    const brushes = ['blue', 'green', 'yellow'] as const;
    const out: DrawShape[] = [];
    engineLines.slice(0, 2).forEach((line, idx) => {
      const uci = line.pv[0];
      if (!uci || uci.length < 4) return;
      out.push({
        orig: uci.slice(0, 2) as Key,
        dest: uci.slice(2, 4) as Key,
        brush: brushes[idx] ?? 'blue',
      });
    });
    return out;
  }, [editMode, showArrows, engineLines]);

  useEffect(() => {
    if (!boardElRef.current) return;
    const api = Chessground(boardElRef.current, {
      fen,
      orientation,
      coordinates: true,
      animation: { enabled: true, duration: 150 },
      highlight: { lastMove: true, check: true },
      draggable: { enabled: true, showGhost: true },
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

    cgRef.current = api;
    return () => {
      api.destroy();
      cgRef.current = null;
    };
  }, []);

  useEffect(() => {
    const api = cgRef.current;
    if (!api) return;

    const turn = getFenTurn(fen) === 'w' ? 'white' : 'black';
    const legalDests = editMode ? undefined : (getLegalDests(fen) as Map<Key, Key[]>);

    const config: Config = {
      fen,
      orientation,
      turnColor: turn,
      lastMove: editMode ? undefined : (lastMove as [Key, Key] | undefined),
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
        autoShapes: shapes,
      },
    };

    api.set(config);
  }, [fen, orientation, lastMove, editMode, editorTool, shapes]);

  const isSelected = (color: Orientation, role: PieceRole) =>
    editorTool.kind === 'piece' &&
    editorTool.piece.color === color &&
    editorTool.piece.role === role;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0 }}>
      <div className="vl-board-stage">
        <div ref={boardElRef} className="vl-cg-wrap" />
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
