import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Radio,
  RefreshCw,
  Search,
} from 'lucide-react';
import {
  getCurrentFen,
  type BroadcastGameSnapshot,
  type BroadcastPairing,
  type BroadcastTournament,
} from '@valklens/core';
import type { MultiBoardViewMode } from '../storage';
import { MiniBoard } from './MiniBoard';

interface BroadcastBarProps {
  tournament: BroadcastTournament;
  roundNumber: number;
  pairings: BroadcastPairing[];
  boardNumber: number;
  isGameLive: boolean;
  gameResult?: string;
  loading: boolean;
  viewMode: MultiBoardViewMode;
  previewSnapshots?: Record<number, BroadcastGameSnapshot>;
  wallFocused?: boolean;
  onShowWall?: () => void;
  onSelectRound: (round: number) => void;
  onSelectBoard: (board: number) => void;
  onChangeBroadcast: () => void;
}

function formatPairingLabel(p: BroadcastPairing): string {
  const w = p.white.title ? `${p.white.title} ${p.white.shortName}` : p.white.shortName;
  const b = p.black.title ? `${p.black.title} ${p.black.shortName}` : p.black.shortName;
  return `${w} – ${b}`;
}

export function BroadcastBar({
  tournament,
  roundNumber,
  pairings,
  boardNumber,
  isGameLive,
  gameResult,
  loading,
  viewMode,
  previewSnapshots = {},
  wallFocused = false,
  onShowWall,
  onSelectRound,
  onSelectBoard,
  onChangeBroadcast,
}: BroadcastBarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [boardMenuOpen, setBoardMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const menuRef = useRef<HTMLDivElement | null>(null);
  const activeStripRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setBoardMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBoardMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  useEffect(() => {
    if (viewMode === 'strip' && !collapsed && activeStripRef.current) {
      activeStripRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'nearest',
        block: 'nearest',
      });
    }
  }, [viewMode, collapsed, boardNumber]);

  const activeIndex = Math.max(
    0,
    pairings.findIndex((p) => p.boardNumber === boardNumber)
  );
  const activePairing = pairings[activeIndex] ?? pairings[0];

  const filteredPairings = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pairings;
    return pairings.filter((p) => {
      const text = `board ${p.boardNumber} bd ${p.boardNumber} ${p.white.name} ${p.black.name}`.toLowerCase();
      return text.includes(q);
    });
  }, [pairings, query]);

  const renderPairingMenu = () =>
    boardMenuOpen ? (
      <div className="vl-board-picker-menu vl-pairing-menu" role="listbox">
        {pairings.length > 6 && (
          <div className="vl-pairing-search">
            <Search size={12} color="var(--vl-on-surface-variant)" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter player or board…"
              className="vl-pairing-search-input"
              autoFocus
            />
          </div>
        )}

        {filteredPairings.length === 0 ? (
          <div className="vl-pairing-empty">No matching boards</div>
        ) : (
          filteredPairings.map((p) => {
            const selected = p.boardNumber === boardNumber;
            return (
              <button
                key={p.boardNumber}
                type="button"
                role="option"
                aria-selected={selected}
                className={`vl-pairing-item ${selected ? 'vl-active' : ''}`}
                onClick={() => {
                  setBoardMenuOpen(false);
                  onSelectBoard(p.boardNumber);
                }}
              >
                <span className="vl-pairing-num">Bd {p.boardNumber}</span>
                <span className="vl-pairing-names">
                  {p.white.name} – {p.black.name}
                </span>
                <span className="vl-pairing-tail">
                  {p.live ? (
                    <span className="vl-live-dot" title="Live" />
                  ) : p.result ? (
                    <span className="vl-pairing-result">{p.result}</span>
                  ) : null}
                  {selected && <Check size={13} className="vl-board-picker-check" />}
                </span>
              </button>
            );
          })
        )}
      </div>
    ) : null;

  const roundSelect = (
    <select
      className="vl-round-select"
      aria-label="Select round"
      value={roundNumber}
      onChange={(e) => {
        setBoardMenuOpen(false);
        onSelectRound(Number(e.target.value));
      }}
    >
      {tournament.rounds.map((r) => (
        <option key={r.roundNumber} value={r.roundNumber}>
          {`R${r.roundNumber}${r.liveCount > 0 ? ' ●' : ''}`}
        </option>
      ))}
    </select>
  );

  return (
    <div className="vl-card vl-broadcast-bar" ref={menuRef}>
      <div className="vl-broadcast-head">
        <button
          type="button"
          className="vl-broadcast-meta vl-broadcast-head-toggle"
          onClick={() => {
            setBoardMenuOpen(false);
            setCollapsed((c) => !c);
          }}
          aria-expanded={!collapsed}
          title={collapsed ? 'Expand round & board selector' : 'Collapse round & board selector'}
        >
          <span
            className={`vl-broadcast-status ${isGameLive ? 'vl-is-live' : ''}`}
            title={isGameLive ? 'Polling LiveChessCloud for new moves' : 'Game finished'}
          >
            {isGameLive ? (
              <>
                <span className="vl-live-dot" />
                <span>LIVE</span>
              </>
            ) : (
              <span>{gameResult ?? 'Final'}</span>
            )}
          </span>
          <span className="vl-broadcast-name" title={tournament.name}>
            {tournament.name}
          </span>
          {collapsed ? (
            <span className="vl-broadcast-collapsed-tag">
              R{roundNumber} · Bd {boardNumber}
            </span>
          ) : (
            tournament.timeControl && (
              <span className="vl-broadcast-tc">{tournament.timeControl}</span>
            )
          )}
        </button>

        <div className="vl-broadcast-head-actions">
          {loading && <RefreshCw size={12} className="vl-spin-icon" />}
          <button
            type="button"
            className="vl-icon-btn vl-sm-icon-btn"
            onClick={onChangeBroadcast}
            title="Switch or disconnect broadcast"
            aria-label="Switch broadcast"
          >
            <Radio size={13} />
          </button>
          <button
            type="button"
            className="vl-icon-btn vl-sm-icon-btn"
            onClick={() => {
              setBoardMenuOpen(false);
              setCollapsed((c) => !c);
            }}
            title={collapsed ? 'Expand round & board selector' : 'Collapse round & board selector'}
            aria-label={collapsed ? 'Expand broadcast selector' : 'Collapse broadcast selector'}
            aria-expanded={!collapsed}
          >
            <ChevronDown
              size={14}
              className={`vl-picker-chevron ${!collapsed ? 'vl-rotated' : ''}`}
            />
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          {viewMode === 'dropdown' && (
            <div className="vl-broadcast-controls">
              {roundSelect}
              <div className="vl-board-select-wrap">
                <button
                  type="button"
                  className={`vl-board-select-trigger ${boardMenuOpen ? 'vl-open' : ''}`}
                  onClick={() => {
                    setQuery('');
                    setBoardMenuOpen((o) => !o);
                  }}
                  aria-haspopup="listbox"
                  aria-expanded={boardMenuOpen}
                >
                  <span className="vl-board-select-num">Bd {boardNumber}</span>
                  <span className="vl-board-select-players">
                    {activePairing ? formatPairingLabel(activePairing) : 'Select board'}
                  </span>
                  {activePairing?.live ? (
                    <span className="vl-live-dot" />
                  ) : activePairing?.result ? (
                    <span className="vl-pairing-result">{activePairing.result}</span>
                  ) : null}
                  <ChevronDown
                    size={13}
                    className={`vl-picker-chevron ${boardMenuOpen ? 'vl-rotated' : ''}`}
                  />
                </button>
                {renderPairingMenu()}
              </div>
            </div>
          )}

          {viewMode === 'stepper' && (
            <>
              <div className="vl-broadcast-controls">
                {roundSelect}
                <div className="vl-board-select-wrap">
                  <div className="vl-broadcast-stepper">
                    <button
                      type="button"
                      className="vl-stepper-arrow vl-stepper-arrow-sm"
                      disabled={activeIndex <= 0}
                      onClick={() => {
                        setBoardMenuOpen(false);
                        const prev = pairings[activeIndex - 1];
                        if (prev) onSelectBoard(prev.boardNumber);
                      }}
                      aria-label="Previous board"
                      title="Previous board"
                    >
                      <ChevronLeft size={14} />
                    </button>

                    <button
                      type="button"
                      className="vl-broadcast-stepper-mid"
                      onClick={() => {
                        setQuery('');
                        setBoardMenuOpen((o) => !o);
                      }}
                      aria-haspopup="listbox"
                      aria-expanded={boardMenuOpen}
                      title="Click to search or pick any board"
                    >
                      <span className="vl-board-select-num">
                        Bd {boardNumber}
                        <span className="vl-stepper-counter">
                          {' '}
                          ({activeIndex + 1}/{Math.max(1, pairings.length)})
                        </span>
                      </span>
                      <span className="vl-board-select-players">
                        {activePairing ? formatPairingLabel(activePairing) : 'Select board'}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="vl-stepper-arrow vl-stepper-arrow-sm"
                      disabled={activeIndex >= pairings.length - 1}
                      onClick={() => {
                        setBoardMenuOpen(false);
                        const next = pairings[activeIndex + 1];
                        if (next) onSelectBoard(next.boardNumber);
                      }}
                      aria-label="Next board"
                      title="Next board"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>
                  {renderPairingMenu()}
                </div>
              </div>

              {pairings.length > 1 && pairings.length <= 12 && (
                <div className="vl-stepper-dots" role="tablist" aria-label="Round boards">
                  {pairings.map((p) => (
                    <button
                      key={p.boardNumber}
                      type="button"
                      className={`vl-stepper-dot ${p.boardNumber === boardNumber ? 'vl-active' : ''}`}
                      onClick={() => {
                        setBoardMenuOpen(false);
                        onSelectBoard(p.boardNumber);
                      }}
                      aria-label={`Board ${p.boardNumber}`}
                      aria-selected={p.boardNumber === boardNumber}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {viewMode === 'strip' && (
            <div className="vl-broadcast-strip-row">
              {roundSelect}
              <div className="vl-strip-scroll vl-broadcast-strip" role="listbox" aria-label="Round boards">
                {pairings.map((p) => {
                  const selected = p.boardNumber === boardNumber;
                  const snap = previewSnapshots[p.boardNumber];
                  const fen = snap ? getCurrentFen(snap.timeline) : null;
                  return (
                    <button
                      key={p.boardNumber}
                      ref={selected ? activeStripRef : null}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className={`vl-strip-card vl-strip-card-compact ${selected ? 'vl-active' : ''}`}
                      onClick={() => onSelectBoard(p.boardNumber)}
                    >
                      {fen && <MiniBoard fen={fen} className="vl-strip-thumb-sm" />}
                      <span className="vl-strip-text">
                        <span className="vl-strip-title-row">
                          <span className="vl-board-select-num">Bd {p.boardNumber}</span>
                          {p.live ? (
                            <span className="vl-live-dot" />
                          ) : p.result ? (
                            <span className="vl-pairing-result">{p.result}</span>
                          ) : null}
                        </span>
                        <span className="vl-strip-meta">{formatPairingLabel(p)}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {viewMode === 'feed' && (
            <div className="vl-broadcast-controls">
              {roundSelect}
              <span className="vl-broadcast-mode-hint">
                {pairings.length} boards · Vertical feed (analyzing Bd {boardNumber})
              </span>
            </div>
          )}

          {viewMode === 'wall' && (
            <div className="vl-broadcast-controls">
              {roundSelect}
              {wallFocused && onShowWall ? (
                <>
                  <button
                    type="button"
                    className="vl-wall-back-btn"
                    onClick={onShowWall}
                  >
                    <ArrowLeft size={13} />
                    <span>All {pairings.length} boards</span>
                  </button>
                  <span className="vl-wall-back-title">
                    Bd {boardNumber} · {activePairing ? formatPairingLabel(activePairing) : ''}
                  </span>
                </>
              ) : (
                <span className="vl-broadcast-mode-hint">
                  {pairings.length} boards · Tap any game to analyze
                </span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
