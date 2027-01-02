import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Check,
  ChevronDown,
  Crop,
  LayoutGrid,
  Monitor,
  Moon,
  Radio,
  ScanSearch,
  Sun,
  Upload,
  UserRound,
} from 'lucide-react';
import type { AppSection, ScanMode } from '../storage';

interface HeaderBarProps {
  activeSection: AppSection;
  hasDetectedTabPlayer: boolean;
  hasExtensionApi: boolean;
  scanMode: ScanMode;
  scanning: boolean;
  resolvedTheme: 'light' | 'dark';
  broadcastActive: boolean;
  onSelectSection: (section: AppSection) => void;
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
  activeSection,
  hasDetectedTabPlayer,
  hasExtensionApi,
  scanMode,
  scanning,
  resolvedTheme,
  broadcastActive,
  onSelectSection,
  onScan,
  onSelectMode,
  onOpenBroadcast,
  onToggleTheme,
}: HeaderBarProps) {
  const [sectionMenuOpen, setSectionMenuOpen] = useState(false);
  const [scanMenuOpen, setScanMenuOpen] = useState(false);
  const brandMenuRef = useRef<HTMLDivElement | null>(null);
  const scanMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (brandMenuRef.current && !brandMenuRef.current.contains(e.target as Node)) {
        setSectionMenuOpen(false);
      }
      if (scanMenuRef.current && !scanMenuRef.current.contains(e.target as Node)) {
        setScanMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSectionMenuOpen(false);
        setScanMenuOpen(false);
      }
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
      <div className="vl-brand-wrap" ref={brandMenuRef}>
        <button
          type="button"
          className={`vl-brand-trigger ${sectionMenuOpen ? 'vl-open' : ''}`}
          onClick={() => {
            setScanMenuOpen(false);
            setSectionMenuOpen((o) => !o);
          }}
          aria-haspopup="menu"
          aria-expanded={sectionMenuOpen}
          title="Switch between Boards and Players"
        >
          <img
            src={getBrandIconUrl()}
            alt="ValkLens"
            className="vl-brand-icon"
            width={28}
            height={28}
          />
          <span className="vl-brand-title">ValkLens</span>
          <span className="vl-section-pill">
            <span>{activeSection === 'boards' ? 'Boards' : 'Players'}</span>
            {activeSection === 'boards' && hasDetectedTabPlayer && (
              <span className="vl-section-detect-dot" title="Player page detected on this tab" />
            )}
            <ChevronDown
              size={12}
              className={`vl-picker-chevron ${sectionMenuOpen ? 'vl-rotated' : ''}`}
            />
          </span>
        </button>

        {sectionMenuOpen && (
          <div className="vl-dropdown vl-brand-dropdown" role="menu" aria-label="ValkLens sections">
            <button
              type="button"
              role="menuitemradio"
              aria-checked={activeSection === 'boards'}
              className={`vl-section-menu-item ${activeSection === 'boards' ? 'vl-active' : ''}`}
              onClick={() => {
                setSectionMenuOpen(false);
                onSelectSection('boards');
              }}
            >
              <LayoutGrid size={15} className="vl-section-menu-icon" />
              <span className="vl-section-menu-copy">
                <span className="vl-section-menu-title">Boards</span>
                <span className="vl-section-menu-sub">Scan, analyze &amp; live games</span>
              </span>
              {activeSection === 'boards' && (
                <Check size={14} className="vl-board-picker-check" />
              )}
            </button>

            <button
              type="button"
              role="menuitemradio"
              aria-checked={activeSection === 'players'}
              className={`vl-section-menu-item ${activeSection === 'players' ? 'vl-active' : ''}`}
              onClick={() => {
                setSectionMenuOpen(false);
                onSelectSection('players');
              }}
            >
              <UserRound size={15} className="vl-section-menu-icon" />
              <span className="vl-section-menu-copy">
                <span className="vl-section-menu-title">
                  <span>Players</span>
                  {hasDetectedTabPlayer && (
                    <span className="vl-live-dot" title="Player detected on active tab" />
                  )}
                </span>
                <span className="vl-section-menu-sub">USCF &amp; FIDE rating lookup</span>
              </span>
              {activeSection === 'players' && (
                <Check size={14} className="vl-board-picker-check" />
              )}
            </button>
          </div>
        )}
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

        {activeSection === 'boards' && (
          <div className="vl-scan-split" ref={scanMenuRef}>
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
              onClick={() => {
                setSectionMenuOpen(false);
                setScanMenuOpen((o) => !o);
              }}
              aria-label="Choose capture mode"
              aria-expanded={scanMenuOpen}
            >
              <ChevronDown size={14} />
            </button>

            {scanMenuOpen && (
              <div className="vl-dropdown" role="menu">
                {hasExtensionApi && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      className={`vl-dropdown-item ${activeMode === 'auto' ? 'vl-active' : ''}`}
                      onClick={() => {
                        onSelectMode('auto');
                        setScanMenuOpen(false);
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
                        setScanMenuOpen(false);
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
                    setScanMenuOpen(false);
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
                    setScanMenuOpen(false);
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
                    setScanMenuOpen(false);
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
        )}
      </div>
    </header>
  );
}
