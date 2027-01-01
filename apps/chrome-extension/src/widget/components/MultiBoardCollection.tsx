import { useEffect, useRef, type ReactNode } from 'react';
import {
  formatClockSeconds,
  getCurrentFen,
  type BroadcastGameSnapshot,
  type BroadcastPairing,
} from '@valklens/core';
import type { ValkLensScanResult } from '../vision/recognizer';
import { describeScannedBoard } from './BoardPicker';
import { MiniBoard } from './MiniBoard';

function useInViewCallback(onVisible: () => void, enabled: boolean) {
  const ref = useRef<HTMLDivElement | null>(null);
  const firedRef = useRef(false);

  useEffect(() => {
    firedRef.current = false;
  }, [enabled]);

  useEffect(() => {
    if (!enabled || firedRef.current) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      firedRef.current = true;
      onVisible();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !firedRef.current) {
          firedRef.current = true;
          onVisible();
          observer.disconnect();
        }
      },
      { rootMargin: '120px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [enabled, onVisible]);

  return ref;
}

function formatShortPairing(p: BroadcastPairing): string {
  const w = p.white.title ? `${p.white.title} ${p.white.shortName}` : p.white.shortName;
  const b = p.black.title ? `${p.black.title} ${p.black.shortName}` : p.black.shortName;
  return `${w} – ${b}`;
}

// MARK: - Live Broadcast Feed & Wall Cards

interface BroadcastPreviewCardProps {
  pairing: BroadcastPairing;
  snapshot?: BroadcastGameSnapshot;
  mode: 'feed' | 'wall';
  onRequestPreview: (boardNumber: number) => void;
  onSelect: (boardNumber: number) => void;
}

function BroadcastPreviewCard({
  pairing,
  snapshot,
  mode,
  onRequestPreview,
  onSelect,
}: BroadcastPreviewCardProps) {
  const needsPreview = !snapshot;
  const ref = useInViewCallback(
    () => onRequestPreview(pairing.boardNumber),
    needsPreview
  );

  const fen = snapshot ? getCurrentFen(snapshot.timeline) : null;
  const isLive = snapshot ? snapshot.live : pairing.live;
  const result = snapshot?.result ?? pairing.result;
  const wClock = formatClockSeconds(snapshot?.whiteClockSec);
  const bClock = formatClockSeconds(snapshot?.blackClockSec);

  if (mode === 'wall') {
    return (
      <div ref={ref} className="vl-wall-card-wrap">
        <button
          type="button"
          className="vl-wall-card"
          onClick={() => onSelect(pairing.boardNumber)}
          title={`Analyze Board ${pairing.boardNumber}: ${pairing.white.name} – ${pairing.black.name}`}
        >
          <div className="vl-wall-card-head">
            <span className="vl-wall-card-num">Bd {pairing.boardNumber}</span>
            {isLive ? (
              <span className="vl-live-dot" title="Live" />
            ) : result ? (
              <span className="vl-pairing-result">{result}</span>
            ) : null}
          </div>
          <MiniBoard fen={fen} className="vl-wall-board" />
          <div className="vl-wall-card-players">{formatShortPairing(pairing)}</div>
        </button>
      </div>
    );
  }

  return (
    <div ref={ref} className="vl-card vl-feed-card">
      <div className="vl-feed-card-head">
        <div className="vl-feed-card-title-group">
          {isLive && <span className="vl-live-dot" />}
          <span className="vl-feed-card-num">Bd {pairing.boardNumber}</span>
          <span className="vl-feed-card-sub">{formatShortPairing(pairing)}</span>
        </div>
        <button
          type="button"
          className="vl-feed-analyze-btn"
          onClick={() => onSelect(pairing.boardNumber)}
        >
          Analyze
        </button>
      </div>
      <div
        className="vl-feed-card-body"
        role="button"
        tabIndex={0}
        onClick={() => onSelect(pairing.boardNumber)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(pairing.boardNumber);
          }
        }}
      >
        <MiniBoard fen={fen} className="vl-feed-mini-board" />
        <div className="vl-feed-info">
          <div className="vl-feed-player-line">
            <span className="vl-player-swatch vl-black" />
            <span className="vl-feed-player-name">{pairing.black.name}</span>
            {bClock && <span className="vl-feed-clock">{bClock}</span>}
          </div>
          <div className="vl-feed-player-line">
            <span className="vl-player-swatch vl-white" />
            <span className="vl-feed-player-name">{pairing.white.name}</span>
            {wClock && <span className="vl-feed-clock">{wClock}</span>}
          </div>
          <div className="vl-feed-status-line">
            {isLive
              ? snapshot
                ? `${snapshot.moveCount} plies · Live`
                : 'Loading live game…'
              : result
                ? `Result: ${result}`
                : snapshot
                  ? `${snapshot.moveCount} plies`
                  : 'Tap to load'}
          </div>
        </div>
      </div>
    </div>
  );
}

interface BroadcastCollectionViewProps {
  mode: 'feed' | 'wall';
  pairings: BroadcastPairing[];
  activeBoardNumber: number;
  previewSnapshots: Record<number, BroadcastGameSnapshot>;
  onRequestPreview: (boardNumber: number) => void;
  onSelectBoard: (boardNumber: number) => void;
  renderFocusedBoard?: () => ReactNode;
}

export function BroadcastCollectionView({
  mode,
  pairings,
  activeBoardNumber,
  previewSnapshots,
  onRequestPreview,
  onSelectBoard,
  renderFocusedBoard,
}: BroadcastCollectionViewProps) {
  if (mode === 'wall') {
    return (
      <div className="vl-wall-grid">
        {pairings.map((pairing) => (
          <BroadcastPreviewCard
            key={pairing.boardNumber}
            pairing={pairing}
            snapshot={previewSnapshots[pairing.boardNumber]}
            mode="wall"
            onRequestPreview={onRequestPreview}
            onSelect={onSelectBoard}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="vl-feed-list">
      {pairings.map((pairing) => {
        if (pairing.boardNumber === activeBoardNumber && renderFocusedBoard) {
          return (
            <div key={pairing.boardNumber} className="vl-feed-focused-slot">
              {renderFocusedBoard()}
            </div>
          );
        }
        return (
          <BroadcastPreviewCard
            key={pairing.boardNumber}
            pairing={pairing}
            snapshot={previewSnapshots[pairing.boardNumber]}
            mode="feed"
            onRequestPreview={onRequestPreview}
            onSelect={onSelectBoard}
          />
        );
      })}
    </div>
  );
}

// MARK: - Scanned Multi-Board Feed & Wall Views

interface ScannedCollectionViewProps {
  mode: 'feed' | 'wall';
  boards: ValkLensScanResult[];
  selectedIndex: number;
  onSelectBoard: (index: number) => void;
  renderFocusedBoard?: () => ReactNode;
}

export function ScannedCollectionView({
  mode,
  boards,
  selectedIndex,
  onSelectBoard,
  renderFocusedBoard,
}: ScannedCollectionViewProps) {
  if (mode === 'wall') {
    return (
      <div className="vl-wall-section">
        <div className="vl-wall-subhead">
          <span>{boards.length} boards detected</span>
          <span>Tap any board to analyze</span>
        </div>
        <div className="vl-wall-grid">
          {boards.map((board, idx) => {
            const desc = describeScannedBoard(board, idx, boards.length);
            return (
              <button
                key={`${idx}-${board.placement}`}
                type="button"
                className="vl-wall-card"
                onClick={() => onSelectBoard(idx)}
              >
                <div className="vl-wall-card-head">
                  <span className="vl-wall-card-num">{desc.title}</span>
                  <span className="vl-pairing-result">
                    {Math.round(board.confidence * 100)}%
                  </span>
                </div>
                <MiniBoard
                  fen={board.fen}
                  orientation={board.orientation}
                  className="vl-wall-board"
                />
                <div className="vl-wall-card-players">{desc.meta}</div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="vl-feed-list">
      {boards.map((board, idx) => {
        if (idx === selectedIndex && renderFocusedBoard) {
          return (
            <div key={`${idx}-${board.placement}`} className="vl-feed-focused-slot">
              {renderFocusedBoard()}
            </div>
          );
        }
        const desc = describeScannedBoard(board, idx, boards.length);
        return (
          <div key={`${idx}-${board.placement}`} className="vl-card vl-feed-card">
            <div className="vl-feed-card-head">
              <div className="vl-feed-card-title-group">
                <span className="vl-feed-card-num">{desc.title}</span>
                <span className="vl-feed-card-sub">{desc.meta}</span>
              </div>
              <button
                type="button"
                className="vl-feed-analyze-btn"
                onClick={() => onSelectBoard(idx)}
              >
                Analyze
              </button>
            </div>
            <div
              className="vl-feed-card-body"
              role="button"
              tabIndex={0}
              onClick={() => onSelectBoard(idx)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectBoard(idx);
                }
              }}
            >
              <MiniBoard
                fen={board.fen}
                orientation={board.orientation}
                className="vl-feed-mini-board"
              />
              <div className="vl-feed-info">
                <div className="vl-feed-player-name">{desc.title}</div>
                <div className="vl-feed-status-line">{desc.meta}</div>
                <div className="vl-feed-status-line">
                  Confidence: {Math.round(board.confidence * 100)}%
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
