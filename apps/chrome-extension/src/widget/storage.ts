export type ScanMode = 'auto' | 'select' | 'screen' | 'upload';
export type ThemePreference = 'system' | 'light' | 'dark';

export interface ValkLensSettings {
  defaultScanMode: ScanMode;
  theme: ThemePreference;
  autoRunEngine: boolean;
  engineDepth: number;
  infiniteAnalysis: boolean;
  multiPv: number;
  hashMb: number;
  showBestMoveArrow: boolean;
}

export const DEFAULT_SETTINGS: ValkLensSettings = {
  defaultScanMode: 'auto',
  theme: 'system',
  autoRunEngine: false,
  engineDepth: 16,
  infiniteAnalysis: false,
  multiPv: 2,
  hashMb: 32,
  showBestMoveArrow: true,
};

const STORAGE_KEY = 'valklens_settings_v2';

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
