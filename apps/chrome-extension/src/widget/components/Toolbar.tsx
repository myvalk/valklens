import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  Copy,
  Crop,
  Pencil,
  RotateCcw,
  Settings,
  Upload,
} from 'lucide-react';
import type { SideColor } from '@valklens/core';
import type {
  MultiBoardViewMode,
  ThemePreference,
  ValkLensSettings,
} from '../storage';

interface ToolbarProps {
  hasBoard: boolean;
  hasLastFrame: boolean;
  turn: SideColor;
  editMode: boolean;
  copied: boolean;
  settings: ValkLensSettings;
  onSetTurn: (turn: SideColor) => void;
  onResetPosition: () => void;
  onFlipBoard: () => void;
  onCopyFen: () => void;
  onToggleEdit: () => void;
  onUploadClick: () => void;
  onCropLastFrame: () => void;
  onUpdateSettings: (patch: Partial<ValkLensSettings>) => void;
}

function KingIcon({ side }: { side: SideColor }) {
  if (side === 'w') {
    return (
      <svg
        width="17"
        height="17"
        viewBox="0 0 45 45"
        aria-hidden="true"
        className="vl-king-icon"
      >
        <g
          fill="none"
          fillRule="evenodd"
          stroke="#1C1B19"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M22.5 11.63V6M20 8h5" />
          <path
            d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"
            fill="#FAF9F5"
          />
          <path
            d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"
            fill="#FAF9F5"
          />
          <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0" />
        </g>
      </svg>
    );
  }
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 45 45"
      aria-hidden="true"
      className="vl-king-icon"
    >
      <g
        fill="none"
        fillRule="evenodd"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M22.5 11.63V6M20 8h5" />
        <path
          d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"
          fill="#1C1B19"
        />
        <path
          d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"
          fill="#1C1B19"
        />
        <path
          d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0"
          stroke="#F5F4F0"
          strokeWidth="1.6"
        />
      </g>
    </svg>
  );
}

export function Toolbar({
  hasBoard,
  hasLastFrame,
  turn,
  editMode,
  copied,
  settings,
  onSetTurn,
  onResetPosition,
  onFlipBoard,
  onCopyFen,
  onToggleEdit,
  onUploadClick,
  onCropLastFrame,
  onUpdateSettings,
}: ToolbarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  return (
    <div className="vl-toolbar" ref={popoverRef}>
      <div className="vl-turn-pill" role="group" aria-label="Side to move">
        <button
          type="button"
          className={`vl-turn-opt ${turn === 'w' ? 'vl-active' : ''}`}
          onClick={() => onSetTurn('w')}
          title="White to move"
          aria-label="White to move"
          aria-pressed={turn === 'w'}
        >
          <KingIcon side="w" />
        </button>
        <button
          type="button"
          className={`vl-turn-opt ${turn === 'b' ? 'vl-active' : ''}`}
          onClick={() => onSetTurn('b')}
          title="Black to move"
          aria-label="Black to move"
          aria-pressed={turn === 'b'}
        >
          <KingIcon side="b" />
        </button>
      </div>

      <div className="vl-toolbar-group">
        {hasBoard && (
          <>
            <button
              type="button"
              className="vl-icon-btn"
              onClick={onUploadClick}
              title="Upload image"
            >
              <Upload size={15} />
            </button>
            {hasLastFrame && (
              <button
                type="button"
                className="vl-icon-btn"
                onClick={onCropLastFrame}
                title="Crop captured image"
              >
                <Crop size={15} />
              </button>
            )}
            <button
              type="button"
              className="vl-icon-btn"
              onClick={onResetPosition}
              title="Reset to scanned position"
            >
              <RotateCcw size={15} />
            </button>
            <button
              type="button"
              className="vl-icon-btn"
              onClick={onFlipBoard}
              title="Flip board"
            >
              <ArrowUpDown size={15} />
            </button>
            <button
              type="button"
              className="vl-icon-btn"
              onClick={onCopyFen}
              title={copied ? 'FEN copied' : 'Copy FEN'}
            >
              {copied ? <Check size={15} color="var(--vl-success)" /> : <Copy size={15} />}
            </button>
            <button
              type="button"
              className={`vl-icon-btn ${editMode ? 'vl-active' : ''}`}
              onClick={onToggleEdit}
              title={editMode ? 'Finish editing' : 'Edit board'}
            >
              <Pencil size={15} />
            </button>
            <div className="vl-toolbar-divider" />
          </>
        )}

        <button
          type="button"
          className={`vl-icon-btn ${settingsOpen ? 'vl-active' : ''}`}
          onClick={() => setSettingsOpen((o) => !o)}
          title="Settings"
          aria-label="Open settings"
        >
          <Settings size={15} />
        </button>
      </div>

      {settingsOpen && (
        <div className="vl-settings-popover">
          <div className="vl-settings-title">Preferences</div>

          <label className="vl-setting-row">
            <span>Appearance</span>
            <select
              className="vl-setting-select"
              value={settings.theme}
              onChange={(e) =>
                onUpdateSettings({ theme: e.target.value as ThemePreference })
              }
            >
              <option value="system">Match system</option>
              <option value="light">Atelier light</option>
              <option value="dark">Atelier dark</option>
            </select>
          </label>

          <label className="vl-setting-row">
            <span>Multi-board view</span>
            <select
              className="vl-setting-select"
              value={settings.multiBoardView}
              onChange={(e) =>
                onUpdateSettings({
                  multiBoardView: e.target.value as MultiBoardViewMode,
                })
              }
            >
              <option value="stepper">Stepper (‹ ›)</option>
              <option value="dropdown">Dropdown</option>
              <option value="strip">Horizontal strip</option>
              <option value="feed">Vertical feed</option>
              <option value="wall">2-column wall</option>
            </select>
          </label>

          <label className="vl-setting-row">
            <span>Auto-run Stockfish</span>
            <input
              type="checkbox"
              checked={settings.autoRunEngine}
              onChange={(e) => onUpdateSettings({ autoRunEngine: e.target.checked })}
            />
          </label>

          <label className="vl-setting-row">
            <span>Move sounds</span>
            <input
              type="checkbox"
              checked={settings.moveSounds}
              onChange={(e) => onUpdateSettings({ moveSounds: e.target.checked })}
            />
          </label>

          <div className="vl-shortcuts-section">
            <div className="vl-shortcuts-heading">Keyboard shortcuts</div>
            <div className="vl-shortcuts-grid">
              <span>Open panel</span>
              <kbd className="vl-kbd">Alt+Shift+V</kbd>
              <span>Toggle engine</span>
              <kbd className="vl-kbd">Space</kbd>
              <span>Opponent threat</span>
              <kbd className="vl-kbd">T</kbd>
              <span>Flip / Edit</span>
              <span>
                <kbd className="vl-kbd">F</kbd> / <kbd className="vl-kbd">E</kbd>
              </span>
              <span>Copy FEN / Reset</span>
              <span>
                <kbd className="vl-kbd">C</kbd> / <kbd className="vl-kbd">R</kbd>
              </span>
              <span>Step moves</span>
              <span>
                <kbd className="vl-kbd">←</kbd> <kbd className="vl-kbd">→</kbd>
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
