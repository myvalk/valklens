import { getFenTurn, getLegalUciMoves, validatePositionForEngine } from '@valklens/core';

export interface EngineLine {
  multipv: number;
  depth: number;
  /** Score normalized from White's perspective (+ = White better, - = Black better). */
  scoreType: 'cp' | 'mate';
  scoreValue: number;
  pv: string[];
}

export interface EngineStatus {
  ready: boolean;
  running: boolean;
  depth: number;
  lines: EngineLine[];
  fen?: string;
  bestMove?: string;
  error?: string;
}

type StatusListener = (status: EngineStatus) => void;

function resolveEngineUrl(): string {
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    return chrome.runtime.getURL('engine/stockfish.js');
  }
  return new URL('engine/stockfish.js', window.location.href).href;
}

export class StockfishController {
  private worker: Worker | null = null;
  private listeners = new Set<StatusListener>();
  private currentFen: string | null = null;
  private currentTurn: 'w' | 'b' = 'w';
  private activeLegalUcis = new Set<string>();
  private multiPv = 2;
  private appliedMultiPv: number | null = null;
  private targetDepth = 16;
  private infinite = false;
  private hashMb = 32;
  private appliedHashMb: number | null = null;

  /**
   * Single-threaded Stockfish WASM executes `isready` and `position` immediately
   * even while a `go` search is unwinding, so we MUST wait for the active search's
   * `bestmove` before sending `position fen ...` and the next `go ...`.
   */
  private searchInFlight = false;
  private stoppingForRestart = false;
  private pendingSearch = false;

  private state: EngineStatus = {
    ready: false,
    running: false,
    depth: 0,
    lines: [],
  };

  subscribe(listener: StatusListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<EngineStatus>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private ensureWorker(): void {
    if (this.worker) return;
    try {
      const worker = new Worker(resolveEngineUrl());
      this.worker = worker;

      worker.onmessage = (event: MessageEvent<string>) => {
        const line = typeof event.data === 'string' ? event.data.trim() : '';
        if (!line) return;
        this.handleUciLine(line);
      };

      worker.onerror = (err) => {
        this.searchInFlight = false;
        this.stoppingForRestart = false;
        this.pendingSearch = false;
        this.emit({
          running: false,
          ready: false,
          error: err.message || 'Stockfish worker error.',
        });
      };

      worker.postMessage('uci');
    } catch (err) {
      this.emit({
        running: false,
        ready: false,
        error: err instanceof Error ? err.message : 'Failed to start Stockfish WASM.',
      });
    }
  }

  private handleUciLine(line: string): void {
    if (line === 'uciok') {
      this.appliedHashMb = this.hashMb;
      this.appliedMultiPv = this.multiPv;
      this.worker?.postMessage(`setoption name Hash value ${this.hashMb}`);
      this.worker?.postMessage(`setoption name MultiPV value ${this.multiPv}`);
      this.worker?.postMessage('isready');
      return;
    }

    if (line === 'readyok') {
      this.emit({ ready: true, error: undefined });
      if (this.pendingSearch && !this.searchInFlight && this.currentFen) {
        this.startPendingSearch();
      }
      return;
    }

    if (line.startsWith('info ') && line.includes(' pv ') && line.includes(' score ')) {
      if (
        this.stoppingForRestart ||
        this.pendingSearch ||
        !this.searchInFlight ||
        !this.state.running
      ) {
        return;
      }
      const parsed = this.parseInfoLine(line);
      if (!parsed) return;

      const firstMove = parsed.pv[0];
      if (!firstMove || !this.activeLegalUcis.has(firstMove)) {
        return;
      }

      const updated = this.state.lines
        .filter((l) => l.multipv !== parsed.multipv && l.multipv <= this.multiPv)
        .concat(parsed)
        .sort((a, b) => a.multipv - b.multipv);

      this.emit({
        fen: this.currentFen ?? undefined,
        depth: Math.max(this.state.depth, parsed.depth),
        lines: updated,
        bestMove: updated[0]?.pv[0] ?? this.state.bestMove,
      });
      return;
    }

    if (line.startsWith('bestmove ')) {
      this.searchInFlight = false;
      const wasStopping = this.stoppingForRestart;
      this.stoppingForRestart = false;

      if (this.pendingSearch && this.currentFen) {
        // The interrupted search has now fully exited; start the queued search cleanly.
        this.startPendingSearch();
        return;
      }

      if (wasStopping || !this.state.running) {
        return;
      }

      const move = line.split(/\s+/)[1];
      const legalBest =
        move && move !== '(none)' && this.activeLegalUcis.has(move)
          ? move
          : this.state.bestMove;
      this.emit({
        running: false,
        bestMove: legalBest,
      });
    }
  }

  private parseInfoLine(line: string): EngineLine | null {
    const depthMatch = /\bdepth (\d+)/.exec(line);
    const multipvMatch = /\bmultipv (\d+)/.exec(line);
    const scoreMatch = /\bscore (cp|mate) (-?\d+)/.exec(line);
    const pvIndex = line.indexOf(' pv ');
    if (!depthMatch || !scoreMatch || pvIndex === -1) return null;

    const depth = Number(depthMatch[1]);
    const multipv = multipvMatch ? Number(multipvMatch[1]) : 1;
    const scoreType = scoreMatch[1] as 'cp' | 'mate';
    const rawScore = Number(scoreMatch[2]);
    // Stockfish reports score from side-to-move perspective; normalize to White perspective
    const sign = this.currentTurn === 'w' ? 1 : -1;
    const scoreValue = rawScore * sign;
    const pv = line
      .slice(pvIndex + 4)
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    return { multipv, depth, scoreType, scoreValue, pv };
  }

  configure(options: {
    multiPv?: number;
    depth?: number;
    infinite?: boolean;
    hashMb?: number;
  }): void {
    const nextMultiPv =
      options.multiPv !== undefined ? Math.max(1, Math.min(5, options.multiPv)) : this.multiPv;
    const nextDepth =
      options.depth !== undefined ? Math.max(10, Math.min(24, options.depth)) : this.targetDepth;
    const nextInfinite = options.infinite !== undefined ? options.infinite : this.infinite;
    const nextHashMb =
      options.hashMb !== undefined ? Math.max(16, Math.min(128, options.hashMb)) : this.hashMb;

    this.multiPv = nextMultiPv;
    this.targetDepth = nextDepth;
    this.infinite = nextInfinite;
    this.hashMb = nextHashMb;
  }

  analyze(fen: string): void {
    const validationError = validatePositionForEngine(fen);
    if (validationError) {
      this.stop();
      this.emit({
        fen,
        lines: [],
        depth: 0,
        bestMove: undefined,
        error: validationError,
      });
      return;
    }

    const legalUcis = getLegalUciMoves(fen);
    if (legalUcis.size === 0) {
      this.stop();
      this.emit({
        fen,
        running: false,
        depth: 0,
        lines: [],
        bestMove: undefined,
        error: undefined,
      });
      return;
    }

    this.currentFen = fen;
    this.currentTurn = getFenTurn(fen);
    this.activeLegalUcis = legalUcis;
    this.pendingSearch = true;
    this.emit({
      fen,
      running: true,
      depth: 0,
      lines: [],
      bestMove: undefined,
      error: undefined,
    });

    this.ensureWorker();
    if (!this.state.ready) {
      return;
    }

    if (this.searchInFlight) {
      if (!this.stoppingForRestart) {
        this.stoppingForRestart = true;
        this.worker?.postMessage('stop');
      }
    } else {
      this.startPendingSearch();
    }
  }

  private startPendingSearch(): void {
    if (!this.worker || !this.currentFen) return;
    this.pendingSearch = false;
    this.stoppingForRestart = false;

    if (this.appliedHashMb !== this.hashMb) {
      this.appliedHashMb = this.hashMb;
      this.worker.postMessage(`setoption name Hash value ${this.hashMb}`);
    }
    if (this.appliedMultiPv !== this.multiPv) {
      this.appliedMultiPv = this.multiPv;
      this.worker.postMessage(`setoption name MultiPV value ${this.multiPv}`);
    }
    this.worker.postMessage(`position fen ${this.currentFen}`);
    this.searchInFlight = true;
    this.worker.postMessage(this.infinite ? 'go infinite' : `go depth ${this.targetDepth}`);
  }

  stop(): void {
    this.currentFen = null;
    this.activeLegalUcis = new Set();
    this.pendingSearch = false;
    if (this.worker && this.searchInFlight && !this.stoppingForRestart) {
      this.stoppingForRestart = true;
      this.worker.postMessage('stop');
    }
    this.emit({ running: false });
  }

  terminate(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.currentFen = null;
    this.activeLegalUcis = new Set();
    this.searchInFlight = false;
    this.stoppingForRestart = false;
    this.pendingSearch = false;
    this.emit({
      ready: false,
      running: false,
      depth: 0,
      lines: [],
      fen: undefined,
      bestMove: undefined,
    });
  }
}

export function formatEvalScore(line?: EngineLine): string {
  if (!line) return '0.0';
  if (line.scoreType === 'mate') {
    const sign = line.scoreValue >= 0 ? '+' : '-';
    return `${sign}M${Math.abs(line.scoreValue)}`;
  }
  const pawns = line.scoreValue / 100;
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(1)}`;
}

/** Returns White's bar percentage in [5, 95] for smooth eval bar rendering. */
export function evalToWhitePercent(line?: EngineLine): number {
  if (!line) return 50;
  if (line.scoreType === 'mate') {
    return line.scoreValue > 0 ? 97 : 3;
  }
  const cp = Math.max(-1200, Math.min(1200, line.scoreValue));
  // Smooth sigmoid win-probability curve
  const pct = 50 + 50 * (2 / (1 + Math.exp(-0.0038 * cp)) - 1);
  return Math.max(4, Math.min(96, pct));
}
