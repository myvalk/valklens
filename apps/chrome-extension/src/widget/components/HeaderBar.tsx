import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ChevronDown,
  Crop,
  Monitor,
  Moon,
  Radio,
  ScanSearch,
  Sun,
  Upload,
} from 'lucide-react';
import type { ScanMode } from '../storage';

interface HeaderBarProps {
  hasExtensionApi: boolean;
  scanMode: ScanMode;
  scanning: boolean;
  resolvedTheme: 'light' | 'dark';
  broadcastActive: boolean;
  onScan: (mode: ScanMode) => void;
  onSelectMode: (mode: ScanMode) => void;
  onOpenBroadcast: () => void;
  onToggleTheme: () => void;
}

function getBrandIconUrl(): string {
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    return chrome.runtime.getURL('icons/icon-128.png');
  }
  return new URL('icons/icon-128.png', window.location.href).href;
}

export function HeaderBar({
  hasExtensionApi,
  scanMode,
  scanning,
  resolvedTheme,
  broadcastActive,
  onScan,
  onSelectMode,
  onOpenBroadcast,
  onToggleTheme,
}: HeaderBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const modeMeta: Record<ScanMode, { label: string; icon: ReactNode }> = {
    auto: { label: 'Auto scan', icon: <ScanSearch size={14} /> },
    select: { label: 'Select area', icon: <Crop size={14} /> },
    screen: { label: 'Capture screen', icon: <Monitor size={14} /> },
    upload: { label: 'Upload image', icon: <Upload size={14} /> },
  };

  const activeMode =
    !hasExtensionApi && (scanMode === 'auto' || scanMode === 'select')
      ? 'screen'
      : scanMode;

  return (
    <header className="vl-header">
      <div className="vl-brand">
        <img
          src={getBrandIconUrl()}
          alt="ValkLens"
          className="vl-brand-icon"
          width={28}
          height={28}
        />
        <span className="vl-brand-title">ValkLens</span>
      </div>

      <div className="vl-header-actions">
        <button
          type="button"
          className="vl-icon-btn"
          onClick={onToggleTheme}
          title={
            resolvedTheme === 'dark'
              ? 'Switch to light Atelier theme'
              : 'Switch to dark Atelier theme'
          }
          aria-label="Toggle color theme"
        >
          {resolvedTheme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
        </button>

        <div className="vl-scan-split" ref={menuRef}>
          <button
            type="button"
            className="vl-scan-main"
            disabled={scanning}
            onClick={() => onScan(activeMode)}
            title={modeMeta[activeMode].label}
          >
            {modeMeta[activeMode].icon}
            <span>{scanning ? 'Scanning…' : 'Scan'}</span>
          </button>
          <button
            type="button"
            className="vl-scan-caret"
            disabled={scanning}
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Choose capture mode"
            aria-expanded={menuOpen}
          >
            <ChevronDown size={14} />
          </button>

          {menuOpen && (
            <div className="vl-dropdown" role="menu">
              {hasExtensionApi && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className={`vl-dropdown-item ${activeMode === 'auto' ? 'vl-active' : ''}`}
                    onClick={() => {
                      onSelectMode('auto');
                      setMenuOpen(false);
                      onScan('auto');
                    }}
                  >
                    <ScanSearch size={14} />
                    <span>Auto scan tab</span>
                    <span className="vl-dropdown-hint">Instant</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={`vl-dropdown-item ${activeMode === 'select' ? 'vl-active' : ''}`}
                    onClick={() => {
                      onSelectMode('select');
                      setMenuOpen(false);
                      onScan('select');
                    }}
                  >
                    <Crop size={14} />
                    <span>Select area</span>
                    <span className="vl-dropdown-hint">Tab</span>
                  </button>
                </>
              )}

              <button
                type="button"
                role="menuitem"
                className={`vl-dropdown-item ${activeMode === 'screen' ? 'vl-active' : ''}`}
                onClick={() => {
                  onSelectMode('screen');
                  setMenuOpen(false);
                  onScan('screen');
                }}
              >
                <Monitor size={14} />
                <span>Capture screen</span>
                <span className="vl-dropdown-hint">Any app</span>
              </button>

              <button
                type="button"
                role="menuitem"
                className={`vl-dropdown-item ${activeMode === 'upload' ? 'vl-active' : ''}`}
                onClick={() => {
                  onSelectMode('upload');
                  setMenuOpen(false);
                  onScan('upload');
                }}
              >
                <Upload size={14} />
                <span>Upload image</span>
                <span className="vl-dropdown-hint">File / ⌘V</span>
              </button>

              <div className="vl-dropdown-divider" />

              <button
                type="button"
                role="menuitem"
                className={`vl-dropdown-item ${broadcastActive ? 'vl-active' : ''}`}
                onClick={() => {
                  setMenuOpen(false);
                  onOpenBroadcast();
                }}
              >
                <Radio size={14} />
                <span>Live broadcast</span>
                <span className="vl-dropdown-hint">LCC</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
