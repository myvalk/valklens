export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
  dpr: number;
}

/** Messages exchanged over chrome.runtime between Side Panel, Background, and Tab Overlay */
export type RuntimeMessage =
  | { type: 'VALKLENS_CAPTURE_ACTIVE_TAB'; tabId?: number }
  | { type: 'VALKLENS_START_SELECT_AREA'; tabId?: number }
  | { type: 'VALKLENS_GET_TAB_URL'; tabId?: number }
  | { type: 'VALKLENS_TAB_URL_CHANGED'; tabId: number; url: string }
  | {
      type: 'VALKLENS_OPEN_TAB';
      url: string;
      target?: 'same' | 'new-background' | 'new-active';
      tabId?: number;
    }
  | { type: 'VALKLENS_OVERLAY_START' }
  | { type: 'VALKLENS_AREA_SELECTED'; cropRect: CropRect }
  | { type: 'VALKLENS_AREA_CANCELLED'; tabId?: number }
  | { type: 'VALKLENS_AREA_CAPTURED'; tabId?: number; dataUrl: string; cropRect: CropRect }
  | { type: 'VALKLENS_AREA_ERROR'; tabId?: number; error: string };

export interface TabUrlResponse {
  ok: boolean;
  url?: string;
}

export interface CaptureTabResponse {
  ok: boolean;
  dataUrl?: string;
  error?: string;
}

export interface ActionResponse {
  ok: boolean;
  error?: string;
}
