import type {
  ActionResponse,
  CaptureTabResponse,
  RuntimeMessage,
} from '../shared/messages';

// Open ValkLens natively in Chrome's Side Panel whenever the user clicks the toolbar icon
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(() => undefined);

function isInjectableUrl(url?: string): boolean {
  if (!url) return false;
  return (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('file://')
  );
}

async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab ?? null;
}

async function captureActiveTab(): Promise<CaptureTabResponse> {
  const tab = await getActiveTab();
  if (!tab || tab.windowId === undefined) {
    return { ok: false, error: 'No active browser tab found to capture.' };
  }
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: 'png',
    });
    return { ok: true, dataUrl };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Could not capture this tab. Try "Capture screen" or upload a screenshot.',
    };
  }
}

async function startSelectAreaOnActiveTab(): Promise<ActionResponse> {
  const tab = await getActiveTab();
  if (!tab?.id) {
    return { ok: false, error: 'No active tab available.' };
  }
  if (!isInjectableUrl(tab.url)) {
    return {
      ok: false,
      error:
        'Area selection is unavailable on restricted browser pages. Use "Capture screen" or upload an image instead.',
    };
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js'],
    });
    await chrome.tabs.sendMessage(tab.id, {
      type: 'VALKLENS_OVERLAY_START',
    } satisfies RuntimeMessage);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Could not start area selection on this page. Try "Capture screen" instead.',
    };
  }
}

chrome.runtime.onMessage.addListener(
  (message: RuntimeMessage, sender, sendResponse) => {
    if (message.type === 'VALKLENS_CAPTURE_ACTIVE_TAB') {
      void captureActiveTab().then(sendResponse);
      return true;
    }

    if (message.type === 'VALKLENS_START_SELECT_AREA') {
      void startSelectAreaOnActiveTab().then(sendResponse);
      return true;
    }

    if (message.type === 'VALKLENS_AREA_SELECTED') {
      const windowId = sender.tab?.windowId;
      chrome.tabs
        .captureVisibleTab(windowId as number, { format: 'png' })
        .then((dataUrl) => {
          chrome.runtime
            .sendMessage({
              type: 'VALKLENS_AREA_CAPTURED',
              dataUrl,
              cropRect: message.cropRect,
            } satisfies RuntimeMessage)
            .catch(() => undefined);
          sendResponse({ ok: true } satisfies ActionResponse);
        })
        .catch((err) => {
          const error =
            err instanceof Error ? err.message : 'Failed to capture selected area.';
          chrome.runtime
            .sendMessage({
              type: 'VALKLENS_AREA_ERROR',
              error,
            } satisfies RuntimeMessage)
            .catch(() => undefined);
          sendResponse({ ok: false, error } satisfies ActionResponse);
        });
      return true;
    }

    if (message.type === 'VALKLENS_AREA_CANCELLED') {
      chrome.runtime
        .sendMessage({ type: 'VALKLENS_AREA_CANCELLED' } satisfies RuntimeMessage)
        .catch(() => undefined);
      sendResponse({ ok: true } satisfies ActionResponse);
      return false;
    }

    if (message.type === 'VALKLENS_OPEN_TAB' && message.url) {
      chrome.tabs.create({ url: message.url }).catch(() => undefined);
      sendResponse({ ok: true } satisfies ActionResponse);
      return false;
    }

    return false;
  }
);
