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
import type { ThemePreference, ValkLensSettings } from '../storage';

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
        >
          <span>♔</span>
          <span>White</span>
        </button>
        <button
          type="button"
          className={`vl-turn-opt ${turn === 'b' ? 'vl-active' : ''}`}
          onClick={() => onSetTurn('b')}
          title="Black to move"
        >
          <span>♚</span>
          <span>Black</span>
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
            <span>Auto-run Stockfish</span>
            <input
              type="checkbox"
              checked={settings.autoRunEngine}
              onChange={(e) => onUpdateSettings({ autoRunEngine: e.target.checked })}
            />
          </label>

          <label className="vl-setting-row">
            <span>Best-move arrows</span>
            <input
              type="checkbox"
              checked={settings.showBestMoveArrow}
              onChange={(e) =>
                onUpdateSettings({ showBestMoveArrow: e.target.checked })
              }
            />
          </label>

          <label className="vl-setting-row">
            <span>Engine lines</span>
            <select
              className="vl-setting-select"
              value={settings.multiPv}
              onChange={(e) => onUpdateSettings({ multiPv: Number(e.target.value) })}
            >
              <option value={1}>1 line</option>
              <option value={2}>2 lines</option>
              <option value={3}>3 lines</option>
            </select>
          </label>

          <label className="vl-setting-row">
            <span>Search depth</span>
            <select
              className="vl-setting-select"
              value={settings.engineDepth}
              onChange={(e) =>
                onUpdateSettings({ engineDepth: Number(e.target.value) })
              }
            >
              <option value={12}>Depth 12 (fast)</option>
              <option value={16}>Depth 16 (balanced)</option>
              <option value={20}>Depth 20 (deep)</option>
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
