import { useEffect, useState } from 'react';
import { Check, ChevronDown, Copy } from 'lucide-react';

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
  const [expanded, setExpanded] = useState(false);
  const [fenDraft, setFenDraft] = useState(fen);
  const [pgnDraft, setPgnDraft] = useState(pgn);
  const [inputError, setInputError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<'fen' | 'pgn' | null>(null);

  useEffect(() => {
    setFenDraft(fen);
  }, [fen]);

  useEffect(() => {
    setPgnDraft(pgn);
  }, [pgn]);

  const copyText = async (field: 'fen' | 'pgn', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => {
        setCopiedField((cur) => (cur === field ? null : cur));
      }, 1400);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="vl-card vl-io-card">
      <div className="vl-io-bar">
        <button
          type="button"
          className="vl-io-toggle"
          onClick={() => setExpanded((o) => !o)}
          aria-expanded={expanded}
          aria-controls="vl-io-drawer"
          title={expanded ? 'Collapse FEN / PGN' : 'Expand FEN / PGN editor'}
        >
          <span className="vl-io-title">FEN / PGN</span>
          <span className="vl-io-preview">{fen}</span>
          <ChevronDown
            size={14}
            className={`vl-picker-chevron ${expanded ? 'vl-rotated' : ''}`}
          />
        </button>

        <div className="vl-io-quick-actions">
          <button
            type="button"
            className={`vl-io-copy-btn ${copiedField === 'fen' ? 'vl-copied' : ''}`}
            onClick={() => void copyText('fen', fen)}
            title="Copy FEN"
          >
            {copiedField === 'fen' ? <Check size={12} /> : <Copy size={12} />}
            <span>FEN</span>
          </button>
          <button
            type="button"
            className={`vl-io-copy-btn ${copiedField === 'pgn' ? 'vl-copied' : ''}`}
            onClick={() => void copyText('pgn', pgn)}
            title="Copy PGN"
          >
            {copiedField === 'pgn' ? <Check size={12} /> : <Copy size={12} />}
            <span>PGN</span>
          </button>
        </div>
      </div>

      {expanded && (
        <div id="vl-io-drawer" className="vl-io-panel">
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
      )}
    </div>
  );
}
