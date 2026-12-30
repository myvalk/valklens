export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
  dpr: number;
}

/** Messages exchanged over chrome.runtime between Side Panel, Background, and Tab Overlay */
export type RuntimeMessage =
  | { type: 'VALKLENS_CAPTURE_ACTIVE_TAB' }
  | { type: 'VALKLENS_START_SELECT_AREA' }
  | { type: 'VALKLENS_OPEN_TAB'; url: string }
  | { type: 'VALKLENS_OVERLAY_START' }
  | { type: 'VALKLENS_AREA_SELECTED'; cropRect: CropRect }
  | { type: 'VALKLENS_AREA_CANCELLED' }
  | { type: 'VALKLENS_AREA_CAPTURED'; dataUrl: string; cropRect: CropRect }
  | { type: 'VALKLENS_AREA_ERROR'; error: string };

export interface CaptureTabResponse {
  ok: boolean;
  dataUrl?: string;
  error?: string;
}

export interface ActionResponse {
  ok: boolean;
  error?: string;
}
