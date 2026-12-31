import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  RotateCcw,
} from 'lucide-react';
import {
  START_FEN,
  createTimelineFromFen,
  getChessComAnalysisUrl,
  getCurrentFen,
  getFenTurn,
  getLastMoveSquares,
  getLichessAnalysisUrl,
  getThreatFen,
  loadTimelineFromPgn,
  lookupOpeningForTimeline,
  playMoveOnTimeline,
  playUciSequenceOnTimeline,
  setFenTurn,
  timelineToPgn,
  validateAndNormalizeFen,
  type GameTimeline,
  type Orientation,
  type SideColor,
} from '@valklens/core';
import type {
  ActionResponse,
  CaptureTabResponse,
  RuntimeMessage,
} from '../shared/messages';
import {
  cropDataUrlToBlob,
  recognizeAllChessboards,
  warmUpRecognizer,
  type ValkLensScanResult,
} from './vision/recognizer';
import { captureScreenFrame, cropNormalizedRegion } from './vision/capture';
import { StockfishController, type EngineStatus } from './engine/stockfish';
import { classifySanMoveSound, playMoveSound } from './sound';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  loadTabWorkspace,
  saveSettings,
  saveTabWorkspace,
  type ScanMode,
  type ValkLensSettings,
} from './storage';
import { HeaderBar } from './components/HeaderBar';
import { Toolbar } from './components/Toolbar';
import { EmptyDropzone } from './components/EmptyDropzone';
import { EvalBar } from './components/EvalBar';
import { ChessboardView } from './components/ChessboardView';
import { EnginePanel } from './components/EnginePanel';
import { FenPgnPanel } from './components/FenPgnPanel';
import { CropModal } from './components/CropModal';
import { BoardPicker } from './components/BoardPicker';

function hasChromeExtensionRuntime(): boolean {
  return Boolean(typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.runtime?.sendMessage);
}

function parsePanelTabId(): number | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.search).get('tabId');
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image data.'));
    reader.readAsDataURL(blob);
  });
}

export function App() {
  const hasExtensionApi = useMemo(() => hasChromeExtensionRuntime(), []);
  const panelTabId = useMemo(() => parsePanelTabId(), []);

  const [settings, setSettings] = useState<ValkLensSettings>(DEFAULT_SETTINGS);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );
  const [pageVisible, setPageVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : !document.hidden
  );
  const [tabHydrated, setTabHydrated] = useState<boolean>(() => panelTabId === null);
  const [scanMode, setScanMode] = useState<ScanMode>(hasExtensionApi ? 'auto' : 'screen');
  const [preferredTurn, setPreferredTurn] = useState<SideColor>('w');
  const [timeline, setTimeline] = useState<GameTimeline | null>(null);
  const [scannedBaseFen, setScannedBaseFen] = useState<string | null>(null);
  const [detectedBoards, setDetectedBoards] = useState<ValkLensScanResult[]>([]);
  const [selectedBoardIndex, setSelectedBoardIndex] = useState(0);
  const [lowConfidenceSquares, setLowConfidenceSquares] = useState<string[]>([]);
  const [orientation, setOrientation] = useState<Orientation>('white');
  const [editMode, setEditMode] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [copied, setCopied] = useState(false);

  // Store the latest full image so the user can always re-crop if a screen has multiple boards
  const [lastSourceDataUrl, setLastSourceDataUrl] = useState<string | null>(null);
  const [cropPrompt, setCropPrompt] = useState<{ dataUrl: string; subtitle?: string } | null>(
    null
  );

  const [banner, setBanner] = useState<{
    kind: 'warn' | 'error' | 'info';
    text: string;
    monoDetail?: string;
    actionLabel?: string;
    onAction?: () => void;
    secondaryLabel?: string;
    onSecondary?: () => void;
  } | null>(null);

  const [engineEnabled, setEngineEnabled] = useState(false);
  const [threatMode, setThreatMode] = useState(false);
  const [engineStatus, setEngineStatus] = useState<EngineStatus>({
    ready: false,
    running: false,
    depth: 0,
    lines: [],
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stockfishRef = useRef<StockfishController | null>(null);
  const preferredTurnRef = useRef<SideColor>(preferredTurn);
  preferredTurnRef.current = preferredTurn;
  const settingsRef = useRef<ValkLensSettings>(settings);
  settingsRef.current = settings;

  const resolvedTheme: 'light' | 'dark' =
    settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme;

  // Watch OS color scheme changes
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Apply Valk theme attribute to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
  }, [resolvedTheme]);

  // Pause background CPU usage when this tab's side panel is hidden
  useEffect(() => {
    const onVisibilityChange = () => setPageVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // Hydrate per-tab workspace state when Chrome reloads this tab's side panel
  useEffect(() => {
    if (panelTabId === null) {
      setTabHydrated(true);
      return;
    }
    let cancelled = false;
    void loadTabWorkspace(panelTabId).then((saved) => {
      if (cancelled) return;
      if (saved) {
        setTimeline(saved.timeline);
        setScannedBaseFen(saved.scannedBaseFen);
        setDetectedBoards(saved.detectedBoards ?? []);
        setSelectedBoardIndex(saved.selectedBoardIndex ?? 0);
        setLowConfidenceSquares(saved.lowConfidenceSquares ?? []);
        setOrientation(saved.orientation ?? 'white');
        setPreferredTurn(saved.preferredTurn ?? 'w');
        setEditMode(Boolean(saved.editMode));
        setEngineEnabled(Boolean(saved.engineEnabled));
        setThreatMode(Boolean(saved.threatMode));
      }
      setTabHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, [panelTabId]);

  // Persist per-tab workspace state so switching tabs preserves each tab's position
  useEffect(() => {
    if (panelTabId === null || !tabHydrated) return;
    void saveTabWorkspace(panelTabId, {
      timeline,
      scannedBaseFen,
      detectedBoards,
      selectedBoardIndex,
      lowConfidenceSquares,
      orientation,
      preferredTurn,
      editMode,
      engineEnabled,
      threatMode,
    });
  }, [
    panelTabId,
    tabHydrated,
    timeline,
    scannedBaseFen,
    detectedBoards,
    selectedBoardIndex,
    lowConfidenceSquares,
    orientation,
    preferredTurn,
    editMode,
    engineEnabled,
    threatMode,
  ]);

  // Load persisted preferences and warm up ONNX recognizer
  useEffect(() => {
    void loadSettings().then((loaded) => {
      setSettings(loaded);
      setScanMode(
        hasExtensionApi
          ? loaded.defaultScanMode
          : loaded.defaultScanMode === 'upload'
            ? 'upload'
            : 'screen'
      );
    });
    warmUpRecognizer();
  }, [hasExtensionApi]);

  // Initialize Stockfish controller lifecycle
  useEffect(() => {
    const controller = new StockfishController();
    stockfishRef.current = controller;
    const unsubscribe = controller.subscribe(setEngineStatus);
    return () => {
      unsubscribe();
      controller.terminate();
      stockfishRef.current = null;
    };
  }, []);

  const currentFen = timeline ? getCurrentFen(timeline) : null;
  const currentTurn: SideColor = currentFen ? getFenTurn(currentFen) : preferredTurn;
  const lastMove = timeline ? getLastMoveSquares(timeline) : undefined;
  const opening = useMemo(
    () => (timeline ? lookupOpeningForTimeline(timeline) : null),
    [timeline]
  );
  const threatFen = useMemo(
    () => (currentFen ? getThreatFen(currentFen) : null),
    [currentFen]
  );
  const threatAvailable = Boolean(threatFen);
  const activeThreat = threatMode && threatAvailable;
  const engineTargetFen = activeThreat ? threatFen : currentFen;
  const pgnText = useMemo(() => (timeline ? timelineToPgn(timeline) : ''), [timeline]);
  const displayEngineStatus = useMemo<EngineStatus>(
    () =>
      engineTargetFen && engineStatus.fen === engineTargetFen
        ? engineStatus
        : {
            ...engineStatus,
            depth: 0,
            lines: [],
            bestMove: undefined,
          },
    [engineTargetFen, engineStatus]
  );

  // Run or stop Stockfish when FEN/toggle/threat/settings change
  useEffect(() => {
    const sf = stockfishRef.current;
    if (!sf) return;
    sf.configure({
      multiPv: settings.multiPv,
      depth: settings.engineDepth,
      infinite: settings.infiniteAnalysis,
      hashMb: settings.hashMb,
    });
    if (engineEnabled && !editMode && pageVisible) {
      if (threatMode && !threatFen) {
        sf.stop();
      } else if (engineTargetFen) {
        sf.analyze(engineTargetFen);
      } else {
        sf.stop();
      }
    } else {
      sf.stop();
    }
  }, [
    engineEnabled,
    engineTargetFen,
    threatMode,
    threatFen,
    editMode,
    pageVisible,
    settings.multiPv,
    settings.engineDepth,
    settings.infiniteAnalysis,
    settings.hashMb,
  ]);

  const applyScanResult = useCallback(
    (result: ValkLensScanResult, sourceDataUrl?: string) => {
      setTimeline(createTimelineFromFen(result.fen));
      setScannedBaseFen(result.fen);
      setOrientation(result.orientation);
      setEditMode(false);

      if (!result.plausible || !result.reliable) {
        setLowConfidenceSquares(result.lowConfidenceSquares ?? []);
        const confPct = Math.round(result.confidence * 100);
        setBanner({
          kind: 'warn',
          text: 'Verify position',
          monoDetail: `${confPct}%`,
          actionLabel: 'Edit board',
          onAction: () => setEditMode(true),
          secondaryLabel: sourceDataUrl ? 'Crop' : undefined,
          onSecondary: sourceDataUrl
            ? () =>
                setCropPrompt({
                  dataUrl: sourceDataUrl,
                  subtitle: 'Tightly frame the chessboard and rescan.',
                })
            : undefined,
        });
      } else {
        setLowConfidenceSquares([]);
        setBanner(null);
      }

      if (settingsRef.current.autoRunEngine) {
        setEngineEnabled(true);
      }
    },
    []
  );

  const runImageRecognition = useCallback(
    async (
      source: Blob | File,
      options: { preCropped: boolean; sourceDataUrl?: string; offerCropOnMiss?: boolean }
    ) => {
      setScanning(true);
      setBanner(null);

      let previewUrl = options.sourceDataUrl;
      if (!previewUrl) {
        try {
          previewUrl = await blobToDataUrl(source);
        } catch {
          previewUrl = undefined;
        }
      }
      if (previewUrl) {
        setLastSourceDataUrl(previewUrl);
      }

      try {
        const results = await recognizeAllChessboards(source, {
          preCropped: options.preCropped,
          defaultTurn: preferredTurnRef.current,
        });

        if (results.length === 0) {
          setDetectedBoards([]);
          setSelectedBoardIndex(0);
          if (options.offerCropOnMiss && previewUrl) {
            setCropPrompt({
              dataUrl: previewUrl,
              subtitle:
                'No board detected automatically — drag a box around the chessboard.',
            });
            return;
          }
          setBanner({
            kind: 'error',
            text: options.preCropped
              ? 'No chessboard found in selection.'
              : 'No chessboard detected automatically.',
            actionLabel: previewUrl ? 'Crop image' : undefined,
            onAction: previewUrl
              ? () =>
                  setCropPrompt({
                    dataUrl: previewUrl!,
                    subtitle: 'Drag across the chessboard to isolate it.',
                  })
              : undefined,
          });
          return;
        }

        setDetectedBoards(results);
        setSelectedBoardIndex(0);
        applyScanResult(results[0], previewUrl);
      } catch (err) {
        setBanner({
          kind: 'error',
          text:
            err instanceof Error
              ? `Scan error: ${err.message}`
              : 'Failed to scan chessboard image.',
        });
      } finally {
        setScanning(false);
      }
    },
    [applyScanResult]
  );

  // Listen to area-selection completion from background worker
  useEffect(() => {
    if (!hasExtensionApi) return;

    const listener = (message: RuntimeMessage) => {
      if (
        (message.type === 'VALKLENS_AREA_CAPTURED' ||
          message.type === 'VALKLENS_AREA_ERROR' ||
          message.type === 'VALKLENS_AREA_CANCELLED') &&
        panelTabId !== null &&
        message.tabId !== undefined &&
        message.tabId !== panelTabId
      ) {
        return;
      }

      if (message.type === 'VALKLENS_AREA_CAPTURED') {
        setLastSourceDataUrl(message.dataUrl);
        void cropDataUrlToBlob(message.dataUrl, message.cropRect)
          .then((blob) =>
            runImageRecognition(blob, {
              preCropped: true,
              sourceDataUrl: message.dataUrl,
            })
          )
          .catch((err) => {
            setScanning(false);
            setBanner({
              kind: 'error',
              text: err instanceof Error ? err.message : 'Failed to crop selection.',
            });
          });
      } else if (message.type === 'VALKLENS_AREA_ERROR') {
        setScanning(false);
        setBanner({ kind: 'error', text: message.error });
      } else if (message.type === 'VALKLENS_AREA_CANCELLED') {
        setScanning(false);
      }
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [hasExtensionApi, panelTabId, runImageRecognition]);

  // Global clipboard paste (Cmd+V / Ctrl+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void runImageRecognition(file, { preCropped: false, offerCropOnMiss: true });
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [runImageRecognition]);

  // Panel keyboard shortcuts (arrows, Space=engine, T=threat, F=flip, E=edit, C=copy FEN, R=reset)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!timeline || cropPrompt) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'e') {
        e.preventDefault();
        setEditMode((prev) => !prev);
        return;
      }
      if (lower === 'f') {
        e.preventDefault();
        setOrientation((o) => (o === 'white' ? 'black' : 'white'));
        return;
      }
      if (lower === 'c' && currentFen) {
        e.preventDefault();
        void navigator.clipboard
          ?.writeText(currentFen)
          .then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          })
          .catch(() => undefined);
        return;
      }
      if (lower === 'r') {
        e.preventDefault();
        setTimeline(createTimelineFromFen(scannedBaseFen ?? START_FEN));
        setEditMode(false);
        return;
      }

      if (editMode) return;

      if (e.key === ' ') {
        // Avoid hijacking Space when focused on a button
        if (tag === 'BUTTON') return;
        e.preventDefault();
        setEngineEnabled((prev) => {
          const next = !prev;
          if (!next) setThreatMode(false);
          return next;
        });
        return;
      }
      if (lower === 't' && (threatAvailable || threatMode)) {
        e.preventDefault();
        setThreatMode((prev) => {
          const next = !prev;
          if (next && !engineEnabled) setEngineEnabled(true);
          return next;
        });
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setTimeline((t) => {
          if (!t || t.currentIndex === 0) return t;
          if (settingsRef.current.moveSounds) playMoveSound('move');
          return { ...t, currentIndex: t.currentIndex - 1 };
        });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setTimeline((t) => {
          if (!t || t.currentIndex >= t.moves.length) return t;
          const nextIdx = t.currentIndex + 1;
          if (settingsRef.current.moveSounds) {
            playMoveSound(classifySanMoveSound(t.moves[nextIdx - 1]?.san));
          }
          return { ...t, currentIndex: nextIdx };
        });
      } else if (e.key === 'Home') {
        e.preventDefault();
        setTimeline((t) => (t ? { ...t, currentIndex: 0 } : t));
      } else if (e.key === 'End') {
        e.preventDefault();
        setTimeline((t) => (t ? { ...t, currentIndex: t.moves.length } : t));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [timeline, editMode, cropPrompt, currentFen, scannedBaseFen, threatAvailable, threatMode, engineEnabled]);

  const handleUpdateSettings = (patch: Partial<ValkLensSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void saveSettings(next);
      return next;
    });
  };

  const handleCaptureScreen = async () => {
    setBanner(null);
    setScanning(true);
    try {
      const frame = await captureScreenFrame();
      setLastSourceDataUrl(frame.dataUrl);
      await runImageRecognition(frame.blob, {
        preCropped: false,
        sourceDataUrl: frame.dataUrl,
        offerCropOnMiss: true,
      });
    } catch (err) {
      setScanning(false);
      // Ignore silent user cancel of OS capture dialog
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        return;
      }
      setBanner({
        kind: 'error',
        text:
          err instanceof Error ? err.message : 'Screen capture could not be completed.',
      });
    }
  };

  const handleAutoScanTab = async () => {
    if (!hasExtensionApi) {
      await handleCaptureScreen();
      return;
    }
    setBanner(null);
    setScanning(true);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'VALKLENS_CAPTURE_ACTIVE_TAB',
        tabId: panelTabId ?? undefined,
      } satisfies RuntimeMessage)) as CaptureTabResponse;
      if (!res?.ok || !res.dataUrl) {
        setScanning(false);
        setBanner({
          kind: 'error',
          text: res?.error || 'Could not capture active tab.',
          actionLabel: 'Capture screen',
          onAction: () => void handleCaptureScreen(),
        });
        return;
      }
      const blob = await cropDataUrlToBlob(res.dataUrl);
      await runImageRecognition(blob, {
        preCropped: false,
        sourceDataUrl: res.dataUrl,
        offerCropOnMiss: true,
      });
    } catch (err) {
      setScanning(false);
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Tab capture failed.',
      });
    }
  };

  const handleSelectAreaTab = async () => {
    if (!hasExtensionApi) {
      await handleCaptureScreen();
      return;
    }
    setBanner(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'VALKLENS_START_SELECT_AREA',
        tabId: panelTabId ?? undefined,
      } satisfies RuntimeMessage)) as ActionResponse;
      if (!res?.ok) {
        setBanner({
          kind: 'warn',
          text: res?.error || 'Select area is unavailable on this tab.',
          actionLabel: 'Capture screen',
          onAction: () => void handleCaptureScreen(),
        });
      }
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not start area selector.',
      });
    }
  };

  const triggerScan = (mode: ScanMode) => {
    if (mode === 'upload') {
      fileInputRef.current?.click();
    } else if (mode === 'screen') {
      void handleCaptureScreen();
    } else if (mode === 'select') {
      void handleSelectAreaTab();
    } else {
      void handleAutoScanTab();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      void runImageRecognition(file, { preCropped: false, offerCropOnMiss: true });
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      void runImageRecognition(file, { preCropped: false, offerCropOnMiss: true });
    }
  };

  const handleSetTurn = (nextTurn: SideColor) => {
    setPreferredTurn(nextTurn);
    if (currentFen && getFenTurn(currentFen) !== nextTurn) {
      setTimeline(createTimelineFromFen(setFenTurn(currentFen, nextTurn)));
    }
  };

  const handlePlayMove = useCallback(
    (from: string, to: string, promotion: 'q' | 'r' | 'b' | 'n' = 'q') => {
      setLowConfidenceSquares([]);
      setTimeline((prev) => {
        if (!prev) return prev;
        const next = playMoveOnTimeline(prev, from, to, promotion);
        if (next && settingsRef.current.moveSounds) {
          playMoveSound(classifySanMoveSound(next.moves[next.currentIndex - 1]?.san));
        }
        return next ?? prev;
      });
    },
    []
  );

  const handlePlayUciLine = useCallback((uciMoves: string[]) => {
    if (uciMoves.length === 0) return;
    setLowConfidenceSquares([]);
    setTimeline((prev) => {
      if (!prev) return prev;
      const next = playUciSequenceOnTimeline(prev, uciMoves);
      if (next && settingsRef.current.moveSounds) {
        playMoveSound(classifySanMoveSound(next.moves[next.currentIndex - 1]?.san));
      }
      return next ?? prev;
    });
  }, []);

  const handleEditFen = useCallback((nextFen: string) => {
    setLowConfidenceSquares([]);
    setTimeline(createTimelineFromFen(nextFen));
  }, []);

  const handleSetFen = (fenInput: string): string | null => {
    const res = validateAndNormalizeFen(fenInput, preferredTurn);
    if (!res.valid || !res.fen) {
      return res.error || 'Invalid FEN string.';
    }
    setDetectedBoards([]);
    setSelectedBoardIndex(0);
    setLowConfidenceSquares([]);
    setTimeline(createTimelineFromFen(res.fen));
    setBanner(null);
    return null;
  };

  const handleSetPgn = (pgnInput: string): string | null => {
    const res = loadTimelineFromPgn(pgnInput);
    if (!res.timeline) {
      return res.error || 'Invalid PGN.';
    }
    setDetectedBoards([]);
    setSelectedBoardIndex(0);
    setLowConfidenceSquares([]);
    setTimeline(res.timeline);
    setBanner(null);
    return null;
  };

  const handleSelectDetectedBoard = (idx: number) => {
    const chosen = detectedBoards[idx];
    if (!chosen) return;
    setSelectedBoardIndex(idx);
    applyScanResult(chosen, lastSourceDataUrl ?? undefined);
  };

  const handleCopyFen = async () => {
    if (!currentFen) return;
    try {
      await navigator.clipboard.writeText(currentFen);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      setBanner({ kind: 'error', text: 'Clipboard copy was blocked.' });
    }
  };

  const handleOpenExternal = (url: string) => {
    if (hasExtensionApi) {
      chrome.runtime
        .sendMessage({ type: 'VALKLENS_OPEN_TAB', url } satisfies RuntimeMessage)
        .catch(() => window.open(url, '_blank', 'noopener,noreferrer'));
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div
      className={`vl-app ${dragOver ? 'vl-drag-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      <HeaderBar
        hasExtensionApi={hasExtensionApi}
        scanMode={scanMode}
        scanning={scanning}
        resolvedTheme={resolvedTheme}
        onScan={triggerScan}
        onSelectMode={(mode) => {
          setScanMode(mode);
          handleUpdateSettings({ defaultScanMode: mode });
        }}
        onToggleTheme={() =>
          handleUpdateSettings({ theme: resolvedTheme === 'dark' ? 'light' : 'dark' })
        }
      />

      <Toolbar
        hasBoard={Boolean(timeline)}
        hasLastFrame={Boolean(lastSourceDataUrl)}
        turn={currentTurn}
        editMode={editMode}
        copied={copied}
        settings={settings}
        onSetTurn={handleSetTurn}
        onResetPosition={() => {
          const resetTarget = scannedBaseFen ?? START_FEN;
          setTimeline(createTimelineFromFen(resetTarget));
          setEditMode(false);
        }}
        onFlipBoard={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
        onCopyFen={() => void handleCopyFen()}
        onToggleEdit={() => setEditMode((e) => !e)}
        onUploadClick={() => fileInputRef.current?.click()}
        onCropLastFrame={() => {
          if (lastSourceDataUrl) {
            setCropPrompt({ dataUrl: lastSourceDataUrl });
          }
        }}
        onUpdateSettings={handleUpdateSettings}
      />

      <div className="vl-body">
        {banner && (
          <div className={`vl-banner vl-${banner.kind}`}>
            <span className="vl-banner-text">
              {banner.text}
              {banner.monoDetail ? (
                <>
                  {' '}
                  <span className="vl-banner-mono">({banner.monoDetail})</span>
                </>
              ) : null}
            </span>
            <div className="vl-banner-actions">
              {banner.secondaryLabel && banner.onSecondary && (
                <button
                  type="button"
                  className="vl-chip-btn"
                  onClick={banner.onSecondary}
                >
                  {banner.secondaryLabel}
                </button>
              )}
              {banner.actionLabel && banner.onAction && (
                <button
                  type="button"
                  className="vl-chip-btn"
                  onClick={banner.onAction}
                >
                  {banner.actionLabel}
                </button>
              )}
            </div>
          </div>
        )}

        {!timeline || !currentFen ? (
          <EmptyDropzone
            hasExtensionApi={hasExtensionApi}
            onUploadClick={() => fileInputRef.current?.click()}
            onAutoScan={() => triggerScan('auto')}
            onSelectArea={() => triggerScan('select')}
            onCaptureScreen={() => triggerScan('screen')}
            onOpenStartPosition={() => {
              setDetectedBoards([]);
              setSelectedBoardIndex(0);
              setLowConfidenceSquares([]);
              setTimeline(createTimelineFromFen(START_FEN));
              setScannedBaseFen(START_FEN);
              setEditMode(true);
            }}
          />
        ) : (
          <>
            {detectedBoards.length > 1 && (
              <BoardPicker
                boards={detectedBoards}
                selectedIndex={selectedBoardIndex}
                onSelect={handleSelectDetectedBoard}
              />
            )}

            <div className="vl-card">
              <div className="vl-board-row">
                <EvalBar
                  topLine={displayEngineStatus.lines[0]}
                  orientation={orientation}
                  active={engineEnabled && !editMode}
                />
                <ChessboardView
                  fen={currentFen}
                  orientation={orientation}
                  lastMove={lastMove}
                  lowConfidenceSquares={lowConfidenceSquares}
                  editMode={editMode}
                  showArrows={
                    settings.showBestMoveArrow &&
                    engineEnabled &&
                    (!threatMode || threatAvailable)
                  }
                  threatMode={activeThreat}
                  engineLines={displayEngineStatus.lines}
                  onPlayMove={handlePlayMove}
                  onEditFen={handleEditFen}
                />
              </div>

              <div className="vl-nav-bar">
                <div className="vl-nav-group">
                  <button
                    type="button"
                    className="vl-icon-btn"
                    disabled={timeline.currentIndex === 0}
                    onClick={() => setTimeline({ ...timeline, currentIndex: 0 })}
                    title="First position"
                  >
                    <ChevronFirst size={16} />
                  </button>
                  <button
                    type="button"
                    className="vl-icon-btn"
                    disabled={timeline.currentIndex === 0}
                    onClick={() =>
                      setTimeline({
                        ...timeline,
                        currentIndex: Math.max(0, timeline.currentIndex - 1),
                      })
                    }
                    title="Previous move"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    className="vl-icon-btn"
                    disabled={timeline.currentIndex >= timeline.moves.length}
                    onClick={() =>
                      setTimeline({
                        ...timeline,
                        currentIndex: Math.min(timeline.moves.length, timeline.currentIndex + 1),
                      })
                    }
                    title="Next move"
                  >
                    <ChevronRight size={16} />
                  </button>
                  <button
                    type="button"
                    className="vl-icon-btn"
                    disabled={timeline.currentIndex >= timeline.moves.length}
                    onClick={() =>
                      setTimeline({ ...timeline, currentIndex: timeline.moves.length })
                    }
                    title="Latest move"
                  >
                    <ChevronLast size={16} />
                  </button>
                  <span className="vl-ply-badge">
                    {timeline.moves.length > 0
                      ? `${timeline.currentIndex}/${timeline.moves.length}`
                      : editMode
                        ? 'Editor'
                        : 'Analysis'}
                  </span>
                  {opening && (
                    <span
                      className="vl-opening-badge"
                      title={`${opening.eco} · ${opening.name}`}
                    >
                      <span className="vl-opening-eco">{opening.eco}</span>
                      <span className="vl-opening-name">{opening.name}</span>
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  className="vl-icon-btn"
                  onClick={() =>
                    setTimeline(createTimelineFromFen(scannedBaseFen ?? timeline.initialFen))
                  }
                  title="Reset moves"
                >
                  <RotateCcw size={14} />
                </button>
              </div>
            </div>

            <EnginePanel
              fen={engineTargetFen ?? currentFen}
              enabled={engineEnabled}
              threatMode={threatMode}
              threatAvailable={threatAvailable}
              status={displayEngineStatus}
              settings={settings}
              onToggle={(next) => {
                if (next && editMode) setEditMode(false);
                if (!next) setThreatMode(false);
                setEngineEnabled(next);
              }}
              onToggleThreat={() => {
                setThreatMode((prev) => {
                  const next = !prev;
                  if (next) {
                    if (editMode) setEditMode(false);
                    if (!engineEnabled) setEngineEnabled(true);
                  }
                  return next;
                });
              }}
              onUpdateSettings={handleUpdateSettings}
              onPlayUciLine={handlePlayUciLine}
            />

            <FenPgnPanel
              fen={currentFen}
              pgn={pgnText}
              onSetFen={handleSetFen}
              onSetPgn={handleSetPgn}
            />
          </>
        )}
      </div>

      {currentFen && (
        <footer className="vl-footer">
          <button
            type="button"
            className="vl-export-btn"
            onClick={() => handleOpenExternal(getLichessAnalysisUrl(currentFen, orientation))}
          >
            <span>Open in Lichess</span>
            <ExternalLink size={12} />
          </button>
          <button
            type="button"
            className="vl-export-btn"
            onClick={() => handleOpenExternal(getChessComAnalysisUrl(currentFen, orientation))}
          >
            <span>Open in Chess.com</span>
            <ExternalLink size={12} />
          </button>
        </footer>
      )}

      {cropPrompt && (
        <CropModal
          dataUrl={cropPrompt.dataUrl}
          subtitle={cropPrompt.subtitle}
          onClose={() => setCropPrompt(null)}
          onScanFull={() => {
            const url = cropPrompt.dataUrl;
            setCropPrompt(null);
            void cropDataUrlToBlob(url).then((blob) =>
              runImageRecognition(blob, { preCropped: false, sourceDataUrl: url })
            );
          }}
          onConfirmCrop={(normRect) => {
            const url = cropPrompt.dataUrl;
            setCropPrompt(null);
            void cropNormalizedRegion(url, normRect).then((blob) =>
              runImageRecognition(blob, { preCropped: true, sourceDataUrl: url })
            );
          }}
        />
      )}

      {scanning && (
        <div className="vl-scanning-overlay">
          <div className="vl-spinner" />
          <div
            style={{
              fontFamily: 'var(--vl-font-display)',
              fontSize: 16,
              fontWeight: 600,
              color: 'var(--vl-on-surface)',
            }}
          >
            Scanning chessboard…
          </div>
          <div style={{ fontSize: 12, color: 'var(--vl-on-surface-variant)' }}>
            Running local ONNX vision model
          </div>
        </div>
      )}
    </div>
  );
}
