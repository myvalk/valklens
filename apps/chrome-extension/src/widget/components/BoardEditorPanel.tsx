import { createElement } from 'react';
import { Check, Delete, Hand, RotateCcw, RotateCw, Trash2 } from 'lucide-react';
import {
  EMPTY_FEN,
  START_FEN,
  getAvailableCastlingRights,
  getFenCastling,
  getFenEnPassant,
  getFenTurn,
  getValidEnPassantSquares,
  rotateFen180,
  setFenEnPassant,
  setFenTurn,
  toggleFenCastlingRight,
  type BoardPiece,
  type CastlingRight,
  type Orientation,
  type PieceRole,
  type SideColor,
} from '@valklens/core';

export type EditorTool =
  | { kind: 'move' }
  | { kind: 'erase' }
  | { kind: 'piece'; piece: BoardPiece };

interface BoardEditorPanelProps {
  fen: string;
  editorTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  onEditFen: (nextFen: string) => void;
  onSetTurn: (turn: SideColor) => void;
  onDone: () => void;
}

const PIECE_ROLES: { role: PieceRole; label: string }[] = [
  { role: 'king', label: 'King' },
  { role: 'queen', label: 'Queen' },
  { role: 'rook', label: 'Rook' },
  { role: 'bishop', label: 'Bishop' },
  { role: 'knight', label: 'Knight' },
  { role: 'pawn', label: 'Pawn' },
];

const CASTLING_RIGHTS: { code: CastlingRight; label: string; requirement: string }[] = [
  { code: 'K', label: 'White kingside (O-O)', requirement: 'Requires White King on e1 and Rook on h1' },
  { code: 'Q', label: 'White queenside (O-O-O)', requirement: 'Requires White King on e1 and Rook on a1' },
  { code: 'k', label: 'Black kingside (O-O)', requirement: 'Requires Black King on e8 and Rook on h8' },
  { code: 'q', label: 'Black queenside (O-O-O)', requirement: 'Requires Black King on e8 and Rook on a8' },
];

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

export function describeEditorTool(tool: EditorTool): string {
  if (tool.kind === 'move') return 'Drag pieces freely · drop off-board to remove';
  if (tool.kind === 'erase') return 'Click squares to erase pieces';
  const colorLabel = tool.piece.color === 'white' ? 'White' : 'Black';
  const roleLabel = tool.piece.role[0].toUpperCase() + tool.piece.role.slice(1);
  return `Click squares to place ${colorLabel} ${roleLabel}`;
}

export function BoardEditorPanel({
  fen,
  editorTool,
  onSelectTool,
  onEditFen,
  onSetTurn,
  onDone,
}: BoardEditorPanelProps) {
  const turn = getFenTurn(fen);
  const castling = getFenCastling(fen);
  const availableCastling = getAvailableCastlingRights(fen);
  const enPassant = getFenEnPassant(fen);
  const validEpSquares = getValidEnPassantSquares(fen);
  const epRank = turn === 'w' ? '6' : '3';
  const allEpSquares = FILES.map((f) => `${f}${epRank}`);

  const isPieceSelected = (color: Orientation, role: PieceRole) =>
    editorTool.kind === 'piece' &&
    editorTool.piece.color === color &&
    editorTool.piece.role === role;

  const togglePiece = (color: Orientation, role: PieceRole) => {
    if (isPieceSelected(color, role)) {
      onSelectTool({ kind: 'move' });
    } else {
      onSelectTool({ kind: 'piece', piece: { color, role } });
    }
  };

  const toggleErase = () => {
    if (editorTool.kind === 'erase') {
      onSelectTool({ kind: 'move' });
    } else {
      onSelectTool({ kind: 'erase' });
    }
  };

  const renderPieceRow = (color: Orientation) => (
    <div className="vl-editor-piece-row">
      {PIECE_ROLES.map(({ role, label }) => {
        const selected = isPieceSelected(color, role);
        const fullLabel = `${color === 'white' ? 'White' : 'Black'} ${label}`;
        return (
          <button
            key={`${color}-${role}`}
            type="button"
            className={`vl-editor-piece-tile cg-wrap ${selected ? 'vl-selected' : ''}`}
            onClick={() => togglePiece(color, role)}
            aria-pressed={selected}
            title={
              selected
                ? `${fullLabel} selected (click again to drag pieces)`
                : `Place ${fullLabel}`
            }
          >
            {createElement('piece', {
              className: `vl-editor-piece-svg ${color} ${role}`,
              'aria-hidden': true,
            })}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="vl-editor-stack">
      {/* Card 1: 6x2 Piece Palette + Quick Actions */}
      <div className="vl-card vl-editor-card">
        <div className="vl-editor-pieces">
          {renderPieceRow('white')}
          {renderPieceRow('black')}
        </div>

        <div className="vl-editor-divider" />

        <div className="vl-editor-action-row">
          <button
            type="button"
            className={`vl-editor-action-btn ${editorTool.kind === 'move' ? 'vl-active' : ''}`}
            onClick={() => onSelectTool({ kind: 'move' })}
            aria-pressed={editorTool.kind === 'move'}
            title="Drag and move pieces freely (drop off-board to delete)"
          >
            <Hand size={13.5} />
            <span>Move</span>
          </button>

          <button
            type="button"
            className={`vl-editor-action-btn ${editorTool.kind === 'erase' ? 'vl-active' : ''}`}
            onClick={toggleErase}
            aria-pressed={editorTool.kind === 'erase'}
            title="Click squares to erase pieces"
          >
            <Delete size={13.5} />
            <span>Erase</span>
          </button>

          <button
            type="button"
            className="vl-editor-action-btn"
            onClick={() => {
              if (editorTool.kind === 'erase') onSelectTool({ kind: 'move' });
              onEditFen(START_FEN);
            }}
            title="Reset board to starting position"
          >
            <RotateCcw size={13} />
            <span>Start pos</span>
          </button>

          <button
            type="button"
            className="vl-editor-action-btn"
            onClick={() => {
              if (editorTool.kind === 'erase') onSelectTool({ kind: 'move' });
              onEditFen(EMPTY_FEN);
            }}
            title="Clear all pieces from board"
          >
            <Trash2 size={13} />
            <span>Clear all</span>
          </button>
        </div>
      </div>

      {/* Card 2: Side to Move, Castling, En Passant & Done */}
      <div className="vl-card vl-editor-settings-card">
        <div className="vl-editor-setting-row">
          <span className="vl-editor-setting-label">Side to move</span>
          <div className="vl-editor-seg" role="group" aria-label="Side to move">
            <button
              type="button"
              className={`vl-editor-seg-btn ${turn === 'w' ? 'vl-active' : ''}`}
              onClick={() => {
                onSetTurn('w');
                onEditFen(setFenTurn(fen, 'w'));
              }}
              aria-pressed={turn === 'w'}
            >
              White
            </button>
            <button
              type="button"
              className={`vl-editor-seg-btn ${turn === 'b' ? 'vl-active' : ''}`}
              onClick={() => {
                onSetTurn('b');
                onEditFen(setFenTurn(fen, 'b'));
              }}
              aria-pressed={turn === 'b'}
            >
              Black
            </button>
          </div>
        </div>

        <div className="vl-editor-divider" />

        <div className="vl-editor-setting-row">
          <span className="vl-editor-setting-label">Castling</span>
          <div className="vl-editor-castling-group" role="group" aria-label="Castling rights">
            {CASTLING_RIGHTS.map(({ code, label, requirement }) => {
              const available = availableCastling.includes(code);
              const active = available && castling.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  className={`vl-castling-chip ${active ? 'vl-active' : ''}`}
                  disabled={!available}
                  aria-pressed={active}
                  title={available ? label : `${label} — ${requirement}`}
                  onClick={() => onEditFen(toggleFenCastlingRight(fen, code))}
                >
                  {code}
                </button>
              );
            })}
          </div>
        </div>

        <div className="vl-editor-divider" />

        <div className="vl-editor-setting-row">
          <label className="vl-editor-setting-label" htmlFor="vl-editor-ep-select">
            En passant
          </label>
          <select
            id="vl-editor-ep-select"
            className="vl-editor-ep-select"
            value={enPassant}
            onChange={(e) => onEditFen(setFenEnPassant(fen, e.target.value))}
          >
            <option value="-">None</option>
            {validEpSquares.length > 0 && (
              <optgroup label="Valid for current pawns">
                {validEpSquares.map((sq) => (
                  <option key={`valid-${sq}`} value={sq}>
                    {sq}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label={`Rank ${epRank} files`}>
              {allEpSquares
                .filter((sq) => !validEpSquares.includes(sq))
                .map((sq) => (
                  <option key={`all-${sq}`} value={sq}>
                    {sq}
                  </option>
                ))}
            </optgroup>
          </select>
        </div>

        <div className="vl-editor-divider" />

        <div className="vl-editor-footer-row">
          <button
            type="button"
            className="vl-editor-action-btn vl-editor-rotate-btn"
            onClick={() => onEditFen(rotateFen180(fen))}
            title="Rotate piece placement 180° (fixes upside-down scans)"
          >
            <RotateCw size={13.5} />
            <span>Rotate 180°</span>
          </button>

          <button
            type="button"
            className="vl-btn vl-btn-primary vl-editor-done-btn"
            onClick={onDone}
          >
            <Check size={14} />
            <span>Done · Analyze</span>
          </button>
        </div>
      </div>
    </div>
  );
}
