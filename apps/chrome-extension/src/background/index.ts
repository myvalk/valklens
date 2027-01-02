import type {
  ActionResponse,
  CaptureTabResponse,
  RuntimeMessage,
  TabUrlResponse,
} from '../shared/messages';

const TAB_STORAGE_PREFIX = 'valklens_tab_v1_';

function disableGlobalSidePanel(): void {
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: false })
    .catch(() => undefined);
  chrome.sidePanel.setOptions({ enabled: false }).catch(() => undefined);
}

chrome.runtime.onInstalled.addListener(() => {
  disableGlobalSidePanel();
});

chrome.runtime.onStartup.addListener(() => {
  disableGlobalSidePanel();
});

// Open a tab-specific Side Panel when the user clicks the ValkLens toolbar icon.
// Both setOptions and open are invoked synchronously in the click turn (without
// awaiting between them) so Chrome preserves the user-gesture token for open().
chrome.action.onClicked.addListener((tab) => {
  const tabId = tab.id;
  if (tabId === undefined) return;

  chrome.sidePanel
    .setOptions({
      tabId,
      path: `widget.html?tabId=${tabId}`,
      enabled: true,
    })
    .catch(() => undefined);

  chrome.sidePanel.open({ tabId }).catch(() => undefined);
});

// Clean up persisted per-tab workspace state when a tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session
    ?.remove(`${TAB_STORAGE_PREFIX}${tabId}`)
    .catch(() => undefined);
});

// Notify this tab's side panel whenever the tab navigates to a new URL
// (powers live USCF player & LiveChessCloud broadcast auto-detection)
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const nextUrl = changeInfo.url ?? (changeInfo.status === 'complete' ? tab.url : undefined);
  if (!nextUrl) return;
  chrome.runtime
    .sendMessage({
      type: 'VALKLENS_TAB_URL_CHANGED',
      tabId,
      url: nextUrl,
    } satisfies RuntimeMessage)
    .catch(() => undefined);
});

function isInjectableUrl(url?: string): boolean {
  if (!url) return false;
  return (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('file://')
  );
}

async function resolveTargetTab(requestedTabId?: number): Promise<chrome.tabs.Tab | null> {
  if (typeof requestedTabId === 'number') {
    try {
      const tab = await chrome.tabs.get(requestedTabId);
      if (tab) return tab;
    } catch {
      // Fall back to active tab lookup
    }
  }
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab ?? null;
}

async function captureActiveTab(requestedTabId?: number): Promise<CaptureTabResponse> {
  const tab = await resolveTargetTab(requestedTabId);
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

async function startSelectAreaOnActiveTab(
  requestedTabId?: number
): Promise<ActionResponse> {
  const tab = await resolveTargetTab(requestedTabId);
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
      void captureActiveTab(message.tabId).then(sendResponse);
      return true;
    }

    if (message.type === 'VALKLENS_START_SELECT_AREA') {
      void startSelectAreaOnActiveTab(message.tabId).then(sendResponse);
      return true;
    }

    if (message.type === 'VALKLENS_GET_TAB_URL') {
      void resolveTargetTab(message.tabId)
        .then((tab) => sendResponse({ ok: Boolean(tab?.url), url: tab?.url } satisfies TabUrlResponse))
        .catch(() => sendResponse({ ok: false } satisfies TabUrlResponse));
      return true;
    }

    if (message.type === 'VALKLENS_AREA_SELECTED') {
      const windowId = sender.tab?.windowId;
      const tabId = sender.tab?.id;
      chrome.tabs
        .captureVisibleTab(windowId as number, { format: 'png' })
        .then((dataUrl) => {
          chrome.runtime
            .sendMessage({
              type: 'VALKLENS_AREA_CAPTURED',
              tabId,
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
              tabId,
              error,
            } satisfies RuntimeMessage)
            .catch(() => undefined);
          sendResponse({ ok: false, error } satisfies ActionResponse);
        });
      return true;
    }

    if (message.type === 'VALKLENS_AREA_CANCELLED') {
      chrome.runtime
        .sendMessage({
          type: 'VALKLENS_AREA_CANCELLED',
          tabId: sender.tab?.id,
        } satisfies RuntimeMessage)
        .catch(() => undefined);
      sendResponse({ ok: true } satisfies ActionResponse);
      return false;
    }

    if (message.type === 'VALKLENS_OPEN_TAB' && message.url) {
      const target = message.target ?? 'new-active';
      if (target === 'same') {
        void resolveTargetTab(message.tabId)
          .then((tab) => {
            if (tab?.id !== undefined) {
              return chrome.tabs.update(tab.id, { url: message.url });
            }
            return chrome.tabs.create({ url: message.url });
          })
          .catch(() => chrome.tabs.create({ url: message.url }).catch(() => undefined));
      } else if (target === 'new-background') {
        void resolveTargetTab(message.tabId)
          .then((tab) =>
            chrome.tabs.create({
              url: message.url,
              active: false,
              ...(tab?.windowId !== undefined ? { windowId: tab.windowId } : {}),
              ...(tab?.index !== undefined ? { index: tab.index + 1 } : {}),
              ...(tab?.id !== undefined ? { openerTabId: tab.id } : {}),
            })
          )
          .catch(() =>
            chrome.tabs.create({ url: message.url, active: false }).catch(() => undefined)
          );
      } else {
        chrome.tabs.create({ url: message.url }).catch(() => undefined);
      }
      sendResponse({ ok: true } satisfies ActionResponse);
      return false;
    }

    return false;
  }
);
