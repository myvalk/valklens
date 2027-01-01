import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { getFenTurn } from '@valklens/core';
import type { MultiBoardViewMode } from '../storage';
import type { ValkLensScanResult } from '../vision/recognizer';
import { MiniBoard } from './MiniBoard';

interface BoardPickerProps {
  boards: ValkLensScanResult[];
  selectedIndex: number;
  viewMode: MultiBoardViewMode;
  wallFocused?: boolean;
  onShowWall?: () => void;
  onSelect: (index: number) => void;
}

export function describeScannedBoard(
  board: ValkLensScanResult,
  idx: number,
  total: number
): {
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

export function BoardPicker({
  boards,
  selectedIndex,
  viewMode,
  wallFocused,
  onShowWall,
  onSelect,
}: BoardPickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeStripRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (viewMode === 'strip' && activeStripRef.current) {
      activeStripRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'nearest',
        block: 'nearest',
      });
    }
  }, [viewMode, selectedIndex]);

  const active = boards[selectedIndex] ?? boards[0];
  if (!active) return null;
  const activeDesc = describeScannedBoard(active, selectedIndex, boards.length);

  // Wall mode when focused on a single board
  if (viewMode === 'wall' && wallFocused && onShowWall) {
    return (
      <div className="vl-wall-back-bar">
        <button type="button" className="vl-wall-back-btn" onClick={onShowWall}>
          <ArrowLeft size={13} />
          <span>All {boards.length} boards</span>
        </button>
        <span className="vl-wall-back-title">{activeDesc.title}</span>
      </div>
    );
  }

  // Horizontal Scroll Strip (Option A)
  if (viewMode === 'strip') {
    return (
      <div className="vl-strip-wrap">
        <div className="vl-strip-scroll" role="listbox" aria-label="Detected chessboards">
          {boards.map((board, idx) => {
            const desc = describeScannedBoard(board, idx, boards.length);
            const selected = idx === selectedIndex;
            return (
              <button
                key={`${idx}-${board.placement}`}
                ref={selected ? activeStripRef : null}
                type="button"
                role="option"
                aria-selected={selected}
                className={`vl-strip-card ${selected ? 'vl-active' : ''}`}
                onClick={() => onSelect(idx)}
              >
                {board.thumbnailDataUrl ? (
                  <img
                    src={board.thumbnailDataUrl}
                    alt={`Board ${idx + 1}`}
                    className="vl-strip-thumb"
                  />
                ) : (
                  <MiniBoard fen={board.fen} className="vl-strip-thumb" />
                )}
                <span className="vl-strip-text">
                  <span className="vl-strip-title">{desc.title}</span>
                  <span className="vl-strip-meta">{desc.meta}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const renderDropdownMenu = () =>
    open ? (
      <div className="vl-board-picker-menu" role="listbox" aria-label="Detected chessboards">
        {boards.map((board, idx) => {
          const desc = describeScannedBoard(board, idx, boards.length);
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
              {board.thumbnailDataUrl ? (
                <img
                  src={board.thumbnailDataUrl}
                  alt={`Board ${idx + 1} preview`}
                  className="vl-board-thumb-lg"
                />
              ) : (
                <MiniBoard fen={board.fen} className="vl-board-thumb-lg" />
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
    ) : null;

  // Stepper / Pager (Option B — Default)
  if (viewMode === 'stepper') {
    return (
      <div className="vl-board-picker" ref={containerRef}>
        <div className="vl-stepper-shell">
          <button
            type="button"
            className="vl-stepper-arrow"
            disabled={selectedIndex <= 0}
            onClick={() => {
              setOpen(false);
              onSelect(Math.max(0, selectedIndex - 1));
            }}
            aria-label="Previous detected board"
            title="Previous board"
          >
            <ChevronLeft size={15} />
          </button>

          <button
            type="button"
            className="vl-stepper-center"
            onClick={() => setOpen((o) => !o)}
            aria-haspopup="listbox"
            aria-expanded={open}
            title="Tap to pick any board"
          >
            {active.thumbnailDataUrl && (
              <img src={active.thumbnailDataUrl} alt="" className="vl-board-thumb-sm" />
            )}
            <span className="vl-stepper-center-text">
              <span className="vl-stepper-title-row">
                <span className="vl-board-picker-title">{activeDesc.title}</span>
                <span className="vl-stepper-counter">
                  ({selectedIndex + 1}/{boards.length})
                </span>
              </span>
              <span className="vl-board-picker-meta">{activeDesc.meta}</span>
            </span>
          </button>

          <button
            type="button"
            className="vl-stepper-arrow"
            disabled={selectedIndex >= boards.length - 1}
            onClick={() => {
              setOpen(false);
              onSelect(Math.min(boards.length - 1, selectedIndex + 1));
            }}
            aria-label="Next detected board"
            title="Next board"
          >
            <ChevronRight size={15} />
          </button>
        </div>

        {boards.length <= 12 && (
          <div className="vl-stepper-dots" role="tablist" aria-label="Detected boards">
            {boards.map((_, idx) => (
              <button
                key={idx}
                type="button"
                className={`vl-stepper-dot ${idx === selectedIndex ? 'vl-active' : ''}`}
                onClick={() => {
                  setOpen(false);
                  onSelect(idx);
                }}
                aria-label={`Board ${idx + 1}`}
                aria-selected={idx === selectedIndex}
              />
            ))}
          </div>
        )}

        {renderDropdownMenu()}
      </div>
    );
  }

  // Dropdown (Original)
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
            <img src={active.thumbnailDataUrl} alt="" className="vl-board-thumb-sm" />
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

      {renderDropdownMenu()}
    </div>
  );
}
