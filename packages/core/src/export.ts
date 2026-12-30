import { Orientation } from './fen.js';

export function getLichessAnalysisUrl(fen: string, orientation: Orientation = 'white'): string {
  const encodedFen = fen.trim().replace(/ /g, '_');
  return `https://lichess.org/analysis/standard/${encodedFen}?color=${orientation}`;
}

export function getLichessEditorUrl(fen: string): string {
  const encodedFen = fen.trim().replace(/ /g, '_');
  return `https://lichess.org/editor/${encodedFen}`;
}

export function getChessComAnalysisUrl(fen: string, orientation: Orientation = 'white'): string {
  const params = new URLSearchParams({ fen: fen.trim() });
  if (orientation === 'black') {
    params.set('flip', 'true');
  }
  return `https://www.chess.com/analysis?${params.toString()}`;
}
