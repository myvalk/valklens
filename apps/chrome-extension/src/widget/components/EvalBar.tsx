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
  const whiteWinning = !topLine || topLine.scoreValue >= 0;

  const fillStyle =
    orientation === 'white'
      ? { bottom: 0, height: `${whitePct}%` }
      : { top: 0, height: `${whitePct}%` };

  const labelOnBottom =
    (orientation === 'white' && whiteWinning) ||
    (orientation === 'black' && !whiteWinning);

  const labelStyle = {
    ...(labelOnBottom ? { bottom: 2 } : { top: 2 }),
    color: whiteWinning ? '#1C1B19' : '#EAE8E3',
  };

  return (
    <div
      className="vl-eval-bar"
      title={active && topLine ? `Stockfish evaluation: ${label}` : 'Enable Stockfish to evaluate'}
    >
      <div className="vl-eval-fill" style={fillStyle} />
      <span className="vl-eval-label" style={labelStyle}>
        {label}
      </span>
    </div>
  );
}
