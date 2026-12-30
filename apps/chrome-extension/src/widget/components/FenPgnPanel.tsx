import { useEffect, useState } from 'react';

interface FenPgnPanelProps {
  fen: string;
  pgn: string;
  onSetFen: (fenInput: string) => string | null;
  onSetPgn: (pgnInput: string) => string | null;
}

export function FenPgnPanel({
  fen,
  pgn,
  onSetFen,
  onSetPgn,
}: FenPgnPanelProps) {
  const [fenDraft, setFenDraft] = useState(fen);
  const [pgnDraft, setPgnDraft] = useState(pgn);
  const [inputError, setInputError] = useState<string | null>(null);

  useEffect(() => {
    setFenDraft(fen);
  }, [fen]);

  useEffect(() => {
    setPgnDraft(pgn);
  }, [pgn]);

  return (
    <div className="vl-card vl-io-panel">
      <div className="vl-field-block">
        <label className="vl-field-label" htmlFor="vl-fen-input">
          FEN
        </label>
        <div className="vl-field-row">
          <input
            id="vl-fen-input"
            type="text"
            className="vl-input"
            value={fenDraft}
            onChange={(e) => setFenDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') setInputError(onSetFen(fenDraft));
            }}
            spellCheck={false}
          />
          <button
            type="button"
            className="vl-set-btn"
            onClick={() => setInputError(onSetFen(fenDraft))}
          >
            Set FEN
          </button>
        </div>
      </div>

      <div className="vl-field-block">
        <label className="vl-field-label" htmlFor="vl-pgn-input">
          PGN
        </label>
        <div className="vl-field-row">
          <textarea
            id="vl-pgn-input"
            className="vl-textarea"
            value={pgnDraft}
            onChange={(e) => setPgnDraft(e.target.value)}
            spellCheck={false}
          />
          <button
            type="button"
            className="vl-set-btn"
            onClick={() => setInputError(onSetPgn(pgnDraft))}
          >
            Set PGN
          </button>
        </div>
      </div>

      {inputError && (
        <div style={{ color: 'var(--vl-error)', fontSize: 12 }}>{inputError}</div>
      )}
    </div>
  );
}
