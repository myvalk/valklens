import type { CropRect, RuntimeMessage } from '../shared/messages';

declare global {
  interface Window {
    __VALKLENS_OVERLAY_LISTENER__?: boolean;
  }
}

if (!window.__VALKLENS_OVERLAY_LISTENER__) {
  window.__VALKLENS_OVERLAY_LISTENER__ = true;
  initValkLensAreaSelector();
}

function initValkLensAreaSelector(): void {
  let hostEl: HTMLDivElement | null = null;
  let cleanupListeners: (() => void) | null = null;

  function teardown(): void {
    cleanupListeners?.();
    cleanupListeners = null;
    hostEl?.remove();
    hostEl = null;
  }

  function waitTwoFrames(): Promise<void> {
    return new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  }

  function cancelOverlay(): void {
    teardown();
    chrome.runtime
      .sendMessage({ type: 'VALKLENS_AREA_CANCELLED' } satisfies RuntimeMessage)
      .catch(() => undefined);
  }

  function startOverlay(): void {
    teardown();

    hostEl = document.createElement('div');
    hostEl.id = 'valklens-area-selector';
    hostEl.style.all = 'initial';
    const shadow = hostEl.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      .vl-backdrop {
        position: fixed;
        inset: 0;
        z-index: 2147483647;
        background: rgba(20, 19, 17, 0.48);
        cursor: crosshair;
        user-select: none;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      }
      .vl-pill {
        position: fixed;
        top: 24px;
        left: 50%;
        transform: translateX(-50%);
        background: #1C1B19;
        color: #F7F6F3;
        border: 1px solid #45433E;
        border-radius: 9999px;
        padding: 10px 18px;
        display: flex;
        align-items: center;
        gap: 10px;
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
        pointer-events: none;
      }
      .vl-pill-dot {
        width: 8px;
        height: 8px;
        border-radius: 9999px;
        background: #E5B98A;
      }
      .vl-pill-main {
        font-size: 13.5px;
        font-weight: 600;
        letter-spacing: -0.01em;
      }
      .vl-pill-sub {
        font-size: 12px;
        color: #B8B5AE;
      }
      .vl-rect {
        position: fixed;
        border: 2px solid #E5B98A;
        background: rgba(229, 185, 138, 0.12);
        box-shadow: 0 0 0 9999px rgba(20, 19, 17, 0.5);
        pointer-events: none;
        display: none;
        border-radius: 2px;
      }
      .vl-dim-badge {
        position: absolute;
        bottom: -26px;
        right: 0;
        background: #1C1B19;
        color: #EAE8E3;
        border: 1px solid #45433E;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 11px;
        font-weight: 500;
        padding: 2px 7px;
        border-radius: 4px;
        white-space: nowrap;
      }
    `;

    const backdrop = document.createElement('div');
    backdrop.className = 'vl-backdrop';

    const pill = document.createElement('div');
    pill.className = 'vl-pill';
    pill.innerHTML = `
      <span class="vl-pill-dot"></span>
      <span class="vl-pill-main">Drag to select a chessboard</span>
      <span class="vl-pill-sub">Right-click or Esc to cancel</span>
    `;

    const rectEl = document.createElement('div');
    rectEl.className = 'vl-rect';
    const badge = document.createElement('div');
    badge.className = 'vl-dim-badge';
    rectEl.appendChild(badge);

    backdrop.appendChild(pill);
    backdrop.appendChild(rectEl);
    shadow.appendChild(style);
    shadow.appendChild(backdrop);
    document.documentElement.appendChild(hostEl);

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let rect: { x: number; y: number; width: number; height: number } | null = null;

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      backdrop.style.background = 'transparent';
      rectEl.style.display = 'block';
      rectEl.style.left = `${startX}px`;
      rectEl.style.top = `${startY}px`;
      rectEl.style.width = '0px';
      rectEl.style.height = '0px';
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!dragging) return;
      const x = Math.min(startX, e.clientX);
      const y = Math.min(startY, e.clientY);
      const w = Math.abs(e.clientX - startX);
      const h = Math.abs(e.clientY - startY);
      rect = { x, y, width: w, height: h };
      rectEl.style.left = `${x}px`;
      rectEl.style.top = `${y}px`;
      rectEl.style.width = `${w}px`;
      rectEl.style.height = `${h}px`;
      badge.textContent = `${Math.round(w)} × ${Math.round(h)}`;
    };

    const onMouseUp = async (e: MouseEvent) => {
      if (!dragging || e.button !== 0) return;
      dragging = false;
      const finalRect = rect;
      teardown();

      if (!finalRect || finalRect.width < 24 || finalRect.height < 24) {
        chrome.runtime
          .sendMessage({ type: 'VALKLENS_AREA_CANCELLED' } satisfies RuntimeMessage)
          .catch(() => undefined);
        return;
      }

      // Wait two animation frames so the overlay is completely repainted away before capture
      await waitTwoFrames();

      const cropRect: CropRect = {
        ...finalRect,
        dpr: window.devicePixelRatio || 1,
      };
      chrome.runtime
        .sendMessage({
          type: 'VALKLENS_AREA_SELECTED',
          cropRect,
        } satisfies RuntimeMessage)
        .catch(() => undefined);
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      cancelOverlay();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancelOverlay();
      }
    };

    backdrop.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove, true);
    window.addEventListener('mouseup', onMouseUp, true);
    backdrop.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown, true);

    cleanupListeners = () => {
      backdrop.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove, true);
      window.removeEventListener('mouseup', onMouseUp, true);
      backdrop.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }

  chrome.runtime.onMessage.addListener((msg: RuntimeMessage) => {
    if (msg?.type === 'VALKLENS_OVERLAY_START') {
      startOverlay();
    }
  });
}
