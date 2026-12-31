import { useEffect, useState } from 'react';
import { Radio, X } from 'lucide-react';
import { parseLiveChessCloudTarget } from '@valklens/core';

interface BroadcastModalProps {
  detectedBroadcastId: string | null;
  initialValue?: string;
  isConnected?: boolean;
  loading: boolean;
  error: string | null;
  onConnect: (input: string) => void;
  onDisconnect?: () => void;
  onClose: () => void;
}

export function BroadcastModal({
  detectedBroadcastId,
  initialValue,
  isConnected,
  loading,
  error,
  onConnect,
  onDisconnect,
  onClose,
}: BroadcastModalProps) {
  const [draft, setDraft] = useState(
    initialValue ??
      (detectedBroadcastId
        ? `https://view.livechesscloud.com/#${detectedBroadcastId}`
        : '')
  );
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [loading, onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseLiveChessCloudTarget(draft);
    if (!parsed) {
      setLocalError(
        'Enter a valid LiveChessCloud URL (view.livechesscloud.com/#…) or broadcast UUID.'
      );
      return;
    }
    setLocalError(null);
    onConnect(draft.trim());
  };

  return (
    <div
      className="vl-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Follow live broadcast"
      onClick={() => {
        if (!loading) onClose();
      }}
    >
      <div
        className="vl-modal-card vl-broadcast-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="vl-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <Radio size={15} color="var(--vl-tertiary)" />
            <span className="vl-modal-title">Live Broadcast</span>
          </div>
          <button
            type="button"
            className="vl-icon-btn"
            onClick={onClose}
            disabled={loading}
            aria-label="Close"
          >
            <X size={15} />
          </button>
        </div>

        <form className="vl-broadcast-modal-body" onSubmit={handleSubmit}>
          <p className="vl-broadcast-modal-copy">
            Follow live games from <strong>LiveChessCloud</strong> with automatic move updates,
            clocks, and offline Stockfish analysis.
          </p>

          {detectedBroadcastId && (
            <button
              type="button"
              className="vl-detected-broadcast-pill"
              disabled={loading}
              onClick={() => onConnect(detectedBroadcastId)}
            >
              <span className="vl-live-dot" />
              <span className="vl-detected-broadcast-text">
                Detected on this tab · <code>{detectedBroadcastId.slice(0, 8)}…</code>
              </span>
              <span className="vl-detected-broadcast-cta">Connect</span>
            </button>
          )}

          <div className="vl-field-block">
            <label className="vl-field-label" htmlFor="vl-broadcast-input">
              LiveChessCloud URL or Broadcast ID
            </label>
            <input
              id="vl-broadcast-input"
              type="text"
              className="vl-input"
              placeholder="https://view.livechesscloud.com/#f5bf832b-..."
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setLocalError(null);
              }}
              spellCheck={false}
              autoFocus
            />
          </div>

          {(localError || error) && (
            <div style={{ color: 'var(--vl-error)', fontSize: 12 }}>
              {localError || error}
            </div>
          )}

          <div className="vl-broadcast-modal-foot">
            {isConnected && onDisconnect && (
              <button
                type="button"
                className="vl-btn vl-btn-danger-ghost"
                onClick={onDisconnect}
                disabled={loading}
              >
                Disconnect
              </button>
            )}
            <div style={{ flex: 1 }} />
            <button
              type="button"
              className="vl-btn"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="vl-btn vl-btn-primary"
              disabled={loading || !draft.trim()}
            >
              {loading ? 'Connecting…' : 'Follow broadcast'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
