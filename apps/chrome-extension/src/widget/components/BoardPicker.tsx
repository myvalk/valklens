import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { getFenTurn } from '@valklens/core';
import type { ValkLensScanResult } from '../vision/recognizer';

interface BoardPickerProps {
  boards: ValkLensScanResult[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}

function describeBoard(board: ValkLensScanResult, idx: number, total: number): {
  title: string;
  meta: string;
} {
  const pieceCount = board.placement.replace(/[^a-zA-Z]/g, '').length;
  const turn = getFenTurn(board.fen);
  const king = turn === 'w' ? '♔' : '♚';
  const sideLabel = turn === 'w' ? 'White' : 'Black';

  let posHint = '';
  if (total === 2) {
    posHint = idx === 0 ? ' · Left' : ' · Right';
  } else if (total === 3) {
    posHint = idx === 0 ? ' · Left' : idx === 1 ? ' · Center' : ' · Right';
  }

  return {
    title: `Board ${idx + 1}${posHint}`,
    meta: `${king} ${sideLabel} · ${pieceCount} pcs`,
  };
}

export function BoardPicker({ boards, selectedIndex, onSelect }: BoardPickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const active = boards[selectedIndex] ?? boards[0];
  if (!active) return null;
  const activeDesc = describeBoard(active, selectedIndex, boards.length);

  return (
    <div className="vl-board-picker" ref={containerRef}>
      <button
        type="button"
        className={`vl-board-picker-trigger ${open ? 'vl-open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Select detected chessboard"
      >
        <span className="vl-board-picker-left">
          {active.thumbnailDataUrl && (
            <img
              src={active.thumbnailDataUrl}
              alt=""
              className="vl-board-thumb-sm"
            />
          )}
          <span className="vl-board-picker-summary">
            <span className="vl-board-picker-title">{activeDesc.title}</span>
            <span className="vl-board-picker-meta">{activeDesc.meta}</span>
          </span>
        </span>
        <span className="vl-board-picker-right">
          <span className="vl-board-count-pill">{boards.length} boards</span>
          <ChevronDown size={14} className={`vl-picker-chevron ${open ? 'vl-rotated' : ''}`} />
        </span>
      </button>

      {open && (
        <div className="vl-board-picker-menu" role="listbox" aria-label="Detected chessboards">
          {boards.map((board, idx) => {
            const desc = describeBoard(board, idx, boards.length);
            const selected = idx === selectedIndex;
            return (
              <button
                key={`${idx}-${board.placement}`}
                type="button"
                role="option"
                aria-selected={selected}
                className={`vl-board-picker-item ${selected ? 'vl-active' : ''}`}
                onClick={() => {
                  onSelect(idx);
                  setOpen(false);
                }}
              >
                {board.thumbnailDataUrl && (
                  <img
                    src={board.thumbnailDataUrl}
                    alt={`Board ${idx + 1} preview`}
                    className="vl-board-thumb-lg"
                  />
                )}
                <span className="vl-board-picker-item-text">
                  <span className="vl-board-picker-item-title">{desc.title}</span>
                  <span className="vl-board-picker-item-meta">{desc.meta}</span>
                </span>
                {selected && <Check size={14} className="vl-board-picker-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
