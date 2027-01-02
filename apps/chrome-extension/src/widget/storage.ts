import type { GameTimeline, Orientation, SideColor } from '@valklens/core';
import type { ValkLensScanResult } from './vision/recognizer';

export type ScanMode = 'auto' | 'select' | 'screen' | 'upload';
export type ThemePreference = 'system' | 'light' | 'dark';
export type MultiBoardViewMode = 'stepper' | 'dropdown' | 'strip' | 'feed' | 'wall';
export type AppSection = 'boards' | 'players';

export interface RecentPlayerEntry {
  id: string;
  federation: 'uscf' | 'fide';
  fullName: string;
  state?: string;
  regularRating?: number;
  hasOnlineRatings: boolean;
}

export interface ValkLensSettings {
  defaultScanMode: ScanMode;
  theme: ThemePreference;
  multiBoardView: MultiBoardViewMode;
  autoRunEngine: boolean;
  engineDepth: number;
  infiniteAnalysis: boolean;
  multiPv: number;
  hashMb: number;
  showBestMoveArrow: boolean;
  moveSounds: boolean;
}

export interface PersistedBroadcastSession {
  id: string;
  roundNumber: number;
  boardNumber: number;
}

export interface TabWorkspaceState {
  timeline: GameTimeline | null;
  scannedBaseFen: string | null;
  detectedBoards: ValkLensScanResult[];
  selectedBoardIndex: number;
  lowConfidenceSquares?: string[];
  orientation: Orientation;
  preferredTurn: SideColor;
  editMode: boolean;
  engineEnabled: boolean;
  threatMode?: boolean;
  broadcastSession?: PersistedBroadcastSession | null;
}

export const DEFAULT_SETTINGS: ValkLensSettings = {
  defaultScanMode: 'auto',
  theme: 'system',
  multiBoardView: 'stepper',
  autoRunEngine: false,
  engineDepth: 16,
  infiniteAnalysis: false,
  multiPv: 2,
  hashMb: 32,
  showBestMoveArrow: true,
  moveSounds: false,
};

const STORAGE_KEY = 'valklens_settings_v2';
const TAB_STORAGE_PREFIX = 'valklens_tab_v1_';
const RECENT_PLAYERS_KEY = 'valklens_recent_players_v1';

export async function loadRecentPlayers(): Promise<RecentPlayerEntry[]> {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const result = await chrome.storage.local.get(RECENT_PLAYERS_KEY);
      if (Array.isArray(result?.[RECENT_PLAYERS_KEY])) {
        return result[RECENT_PLAYERS_KEY] as RecentPlayerEntry[];
      }
    } else if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(RECENT_PLAYERS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as RecentPlayerEntry[];
      }
    }
  } catch {
    // Ignore storage errors
  }
  return [];
}

export async function saveRecentPlayers(entries: RecentPlayerEntry[]): Promise<void> {
  const trimmed = entries.slice(0, 8);
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await chrome.storage.local.set({ [RECENT_PLAYERS_KEY]: trimmed });
    } else if (typeof localStorage !== 'undefined') {
      localStorage.setItem(RECENT_PLAYERS_KEY, JSON.stringify(trimmed));
    }
  } catch {
    // Ignore storage errors
  }
}

function tabStorageKey(tabId: number): string {
  return `${TAB_STORAGE_PREFIX}${tabId}`;
}

export async function loadSettings(): Promise<ValkLensSettings> {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const result = await chrome.storage.local.get(STORAGE_KEY);
      if (result && result[STORAGE_KEY]) {
        return { ...DEFAULT_SETTINGS, ...result[STORAGE_KEY] };
      }
    } else if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    }
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_SETTINGS };
}

export async function saveSettings(settings: ValkLensSettings): Promise<void> {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await chrome.storage.local.set({ [STORAGE_KEY]: settings });
    } else if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    }
  } catch {
    // Ignore storage errors
  }
}

export async function loadTabWorkspace(
  tabId: number
): Promise<TabWorkspaceState | null> {
  const key = tabStorageKey(tabId);
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.session) {
      const result = await chrome.storage.session.get(key);
      if (result && result[key]) {
        return result[key] as TabWorkspaceState;
      }
    } else if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(key);
      if (raw) return JSON.parse(raw) as TabWorkspaceState;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export async function saveTabWorkspace(
  tabId: number,
  state: TabWorkspaceState
): Promise<void> {
  const key = tabStorageKey(tabId);
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.session) {
      await chrome.storage.session.set({ [key]: state });
    } else if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(key, JSON.stringify(state));
    }
  } catch {
    // Retry without board thumbnails if session storage quota is tight
    try {
      const compact: TabWorkspaceState = {
        ...state,
        detectedBoards: state.detectedBoards.map(({ thumbnailDataUrl: _t, ...rest }) => rest),
      };
      if (typeof chrome !== 'undefined' && chrome.storage?.session) {
        await chrome.storage.session.set({ [key]: compact });
      } else if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(key, JSON.stringify(compact));
      }
    } catch {
      // Ignore storage errors
    }
  }
}
