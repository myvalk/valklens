import { uciLineToSan } from '@valklens/core';
import { formatEvalScore, type EngineStatus } from '../engine/stockfish';

interface EnginePanelProps {
  fen: string;
  enabled: boolean;
  status: EngineStatus;
  onToggle: (next: boolean) => void;
  onPlayUciMove: (uci: string) => void;
}

export function EnginePanel({
  fen,
  enabled,
  status,
  onToggle,
  onPlayUciMove,
}: EnginePanelProps) {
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

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          className="vl-switch-wrap"
          onClick={() => onToggle(!enabled)}
        >
          <span className={`vl-switch ${enabled ? 'vl-on' : ''}`}>
            <span className="vl-switch-knob" />
          </span>
          <span>Toggle engine</span>
        </button>
      </div>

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
