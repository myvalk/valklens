import { useState } from 'react';
import { Infinity as InfinityIcon, Settings } from 'lucide-react';
import { uciLineToSan } from '@valklens/core';
import { formatEvalScore, type EngineStatus } from '../engine/stockfish';
import type { ValkLensSettings } from '../storage';

interface EnginePanelProps {
  fen: string;
  enabled: boolean;
  status: EngineStatus;
  settings: ValkLensSettings;
  onToggle: (next: boolean) => void;
  onUpdateSettings: (patch: Partial<ValkLensSettings>) => void;
  onPlayUciMove: (uci: string) => void;
}

const LINE_OPTIONS = [1, 2, 3, 4, 5] as const;
const HASH_OPTIONS = [16, 32, 64, 128] as const;

export function EnginePanel({
  fen,
  enabled,
  status,
  settings,
  onToggle,
  onUpdateSettings,
  onPlayUciMove,
}: EnginePanelProps) {
  const [configOpen, setConfigOpen] = useState(false);
  const topLine = status.lines[0];
  const scoreText = topLine ? formatEvalScore(topLine) : '—';
  const whiteAdv = !topLine || topLine.scoreValue >= 0;

  return (
    <div className="vl-card vl-engine-box">
      <div className="vl-engine-head">
        <div className="vl-engine-meta">
          <span>Stockfish 19</span>
          {enabled && (
            <>
              <span className={`vl-eval-pill ${whiteAdv ? 'vl-white-adv' : ''}`}>
                {scoreText}
              </span>
              <span className="vl-depth-pill">
                {status.running
                  ? `d${status.depth}…`
                  : status.depth > 0
                    ? `d${status.depth}`
                    : 'ready'}
              </span>
            </>
          )}
        </div>

        <div className="vl-engine-controls">
          <button
            type="button"
            className={`vl-icon-btn ${configOpen ? 'vl-active' : ''}`}
            onClick={() => setConfigOpen((o) => !o)}
            title="Engine settings"
            aria-label="Engine settings"
            aria-expanded={configOpen}
          >
            <Settings size={14} />
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Toggle Stockfish engine"
            className="vl-switch-wrap"
            onClick={() => onToggle(!enabled)}
          >
            <span className={`vl-switch ${enabled ? 'vl-on' : ''}`}>
              <span className="vl-switch-knob" />
            </span>
          </button>
        </div>
      </div>

      {configOpen && (
        <div className="vl-engine-drawer">
          <div className="vl-drawer-row">
            <span className="vl-drawer-label">Lines</span>
            <div className="vl-seg-group" role="group" aria-label="Number of lines">
              {LINE_OPTIONS.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`vl-seg-btn ${settings.multiPv === n ? 'vl-active' : ''}`}
                  onClick={() => onUpdateSettings({ multiPv: n })}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="vl-drawer-row">
            <span className="vl-drawer-label">Depth</span>
            <div className="vl-depth-controls">
              <input
                type="range"
                min={10}
                max={24}
                step={1}
                disabled={settings.infiniteAnalysis}
                value={settings.engineDepth}
                onChange={(e) => onUpdateSettings({ engineDepth: Number(e.target.value) })}
                className="vl-range"
              />
              <span className="vl-drawer-mono">
                {settings.infiniteAnalysis ? '∞' : `d${settings.engineDepth}`}
              </span>
              <button
                type="button"
                className={`vl-inf-btn ${settings.infiniteAnalysis ? 'vl-active' : ''}`}
                onClick={() =>
                  onUpdateSettings({ infiniteAnalysis: !settings.infiniteAnalysis })
                }
                title="Toggle infinite analysis"
              >
                <InfinityIcon size={13} />
              </button>
            </div>
          </div>

          <div className="vl-drawer-row">
            <span className="vl-drawer-label">Hash</span>
            <div className="vl-seg-group" role="group" aria-label="Hash memory in MB">
              {HASH_OPTIONS.map((mb) => (
                <button
                  key={mb}
                  type="button"
                  className={`vl-seg-btn ${settings.hashMb === mb ? 'vl-active' : ''}`}
                  onClick={() => onUpdateSettings({ hashMb: mb })}
                >
                  {mb}M
                </button>
              ))}
            </div>
          </div>

          <label className="vl-drawer-row" style={{ cursor: 'pointer' }}>
            <span className="vl-drawer-label">Best-move arrows</span>
            <input
              type="checkbox"
              checked={settings.showBestMoveArrow}
              onChange={(e) => onUpdateSettings({ showBestMoveArrow: e.target.checked })}
            />
          </label>
        </div>
      )}

      {enabled && status.error && (
        <div style={{ marginTop: 8, color: 'var(--vl-error)', fontSize: 12 }}>
          {status.error}
        </div>
      )}

      {enabled && !status.error && status.lines.length > 0 && (
        <div className="vl-pv-list">
          {status.lines.map((line) => {
            const sanMoves = uciLineToSan(fen, line.pv, 7);
            const firstUci = line.pv[0];
            return (
              <div
                key={line.multipv}
                className="vl-pv-row"
                title="Click to play move"
                onClick={() => {
                  if (firstUci) onPlayUciMove(firstUci);
                }}
              >
                <span className="vl-pv-score">{formatEvalScore(line)}</span>
                <span className="vl-pv-moves">{sanMoves.join(' ')}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
