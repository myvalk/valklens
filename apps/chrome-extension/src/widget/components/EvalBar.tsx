import type { Orientation } from '@valklens/core';
import { evalToWhitePercent, formatEvalScore, type EngineLine } from '../engine/stockfish';

interface EvalBarProps {
  topLine?: EngineLine;
  orientation: Orientation;
  active: boolean;
}

export function EvalBar({ topLine, orientation, active }: EvalBarProps) {
  const whitePct = active ? evalToWhitePercent(topLine) : 50;
  const label = active && topLine ? formatEvalScore(topLine) : '—';

  const fillStyle =
    orientation === 'white'
      ? { bottom: 0, height: `${whitePct}%` }
      : { top: 0, height: `${whitePct}%` };

  return (
    <div
      className="vl-eval-bar"
      role="img"
      aria-label={active && topLine ? `Evaluation ${label}` : 'Evaluation inactive'}
      title={active && topLine ? `Stockfish evaluation: ${label}` : 'Enable Stockfish to evaluate'}
    >
      <div className="vl-eval-fill" style={fillStyle} />
      <div className="vl-eval-midline" />
    </div>
  );
}
