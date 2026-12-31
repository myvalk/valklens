import { Chess } from 'chess.js';
import { START_FEN, type SideColor } from './fen.js';
import type { GameTimeline, MoveRecord } from './pgn.js';

export type BroadcastProviderId = 'livechesscloud';

export interface BroadcastPlayer {
  name: string;
  shortName: string;
  title?: string;
  federation?: string;
  fideId?: string;
}

export interface BroadcastRoundSummary {
  roundNumber: number;
  gameCount: number;
  liveCount: number;
}

export interface BroadcastTournament {
  provider: BroadcastProviderId;
  id: string;
  name: string;
  location?: string;
  country?: string;
  timeControl?: string;
  rounds: BroadcastRoundSummary[];
}

export interface BroadcastPairing {
  boardNumber: number;
  white: BroadcastPlayer;
  black: BroadcastPlayer;
  result?: string;
  live: boolean;
}

export interface BroadcastGameSnapshot {
  live: boolean;
  result?: string;
  timeline: GameTimeline;
  whiteClockSec?: number;
  blackClockSec?: number;
  clockRunning?: SideColor;
  moveCount: number;
  etag?: string;
}

export interface BroadcastPollResult {
  notModified: boolean;
  snapshot?: BroadcastGameSnapshot;
}

export interface ParsedBroadcastTarget {
  provider: BroadcastProviderId;
  id: string;
  roundNumber?: number;
  boardNumber?: number;
}

const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const LCC_BASE_URL = 'https://1.pool.livechesscloud.com/get';

export function parseLiveChessCloudId(input: string): string | null {
  const m = UUID_REGEX.exec(input.trim());
  return m ? m[0].toLowerCase() : null;
}

export function parseLiveChessCloudTarget(input: string): ParsedBroadcastTarget | null {
  const id = parseLiveChessCloudId(input);
  if (!id) return null;

  const roundMatch = /round-(\d+)/i.exec(input);
  const gameMatch = /game-(\d+)/i.exec(input);
  return {
    provider: 'livechesscloud',
    id,
    roundNumber: roundMatch ? Number(roundMatch[1]) : undefined,
    boardNumber: gameMatch ? Number(gameMatch[1]) : undefined,
  };
}

export function pickDefaultBroadcastRound(rounds: BroadcastRoundSummary[]): number {
  for (let i = rounds.length - 1; i >= 0; i--) {
    if (rounds[i].liveCount > 0) return rounds[i].roundNumber;
  }
  for (let i = rounds.length - 1; i >= 0; i--) {
    if (rounds[i].gameCount > 0) return rounds[i].roundNumber;
  }
  return 1;
}

export function normalizeBroadcastResult(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const upper = raw.trim().toUpperCase();
  if (upper === 'WHITEWIN' || upper === '1-0') return '1-0';
  if (upper === 'BLACKWIN' || upper === '0-1') return '0-1';
  if (upper === 'DRAW' || upper === '1/2-1/2' || upper === '½-½') return '½-½';
  if (upper === 'ONGOING' || upper === '*' || upper === 'NOTPLAYED' || upper === 'UNKNOWN') {
    return undefined;
  }
  return raw.trim();
}

export function formatClockSeconds(seconds?: number): string | null {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return null;
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`;
}

export function parseLiveChessCloudMoveToken(raw: string): {
  san: string;
  remainingSec?: number;
  spentSec?: number;
} {
  const parts = raw.trim().split(/\s+/);
  const rawSan = parts[0] ?? '';
  const san = rawSan === '0-0-0' ? 'O-O-O' : rawSan === '0-0' ? 'O-O' : rawSan;
  const timing = parts[1];
  if (!timing) return { san };

  const both = /^(\d+)\+(\d+)$/.exec(timing);
  if (both) {
    return { san, remainingSec: Number(both[1]), spentSec: Number(both[2]) };
  }
  const spentOnly = /^\+(\d+)$/.exec(timing);
  if (spentOnly) {
    return { san, spentSec: Number(spentOnly[1]) };
  }
  const remOnly = /^(\d+)$/.exec(timing);
  if (remOnly) {
    return { san, remainingSec: Number(remOnly[1]) };
  }
  return { san };
}

interface RawLccPlayer {
  fname?: string | null;
  mname?: string | null;
  lname?: string | null;
  title?: string | null;
  federation?: string | null;
  fideid?: string | number | null;
}

function parseLccPlayer(raw?: RawLccPlayer | null): BroadcastPlayer {
  const fname = raw?.fname?.trim() || '';
  const mname = raw?.mname?.trim() || '';
  const lname = raw?.lname?.trim() || '';
  const fullParts = [fname, mname, lname].filter(Boolean);
  const name = fullParts.length > 0 ? fullParts.join(' ') : 'Unknown';
  const shortName =
    fname && lname ? `${fname[0]}. ${lname}` : lname || fname || 'Unknown';
  return {
    name,
    shortName,
    title: raw?.title?.trim() || undefined,
    federation: raw?.federation?.trim() || undefined,
    fideId: raw?.fideid ? String(raw.fideid) : undefined,
  };
}

interface RawLccTournament {
  id?: string;
  name?: string;
  location?: string | null;
  country?: string | null;
  timecontrol?: string | null;
  rounds?: { count?: number; live?: number }[];
}

interface RawLccRound {
  pairings?: {
    white?: RawLccPlayer | null;
    black?: RawLccPlayer | null;
    result?: string | null;
    live?: boolean;
  }[];
}

interface RawLccGame {
  live?: boolean;
  result?: string | null;
  clock?: { white?: number | null; black?: number | null; run?: boolean | string | null } | null;
  moves?: string[];
}

export function parseLiveChessCloudGame(
  raw: unknown,
  etag?: string
): BroadcastGameSnapshot {
  const data = (raw ?? {}) as RawLccGame;
  const chess = new Chess(START_FEN);
  const moves: MoveRecord[] = [];
  let whiteClockSec: number | undefined;
  let blackClockSec: number | undefined;

  const rawMoves = Array.isArray(data.moves) ? data.moves : [];
  for (let i = 0; i < rawMoves.length; i++) {
    const parsed = parseLiveChessCloudMoveToken(rawMoves[i]);
    if (!parsed.san) continue;
    let moved = null;
    try {
      moved = chess.move(parsed.san);
    } catch {
      break;
    }
    if (!moved) break;

    if (parsed.remainingSec !== undefined) {
      if (i % 2 === 0) whiteClockSec = parsed.remainingSec;
      else blackClockSec = parsed.remainingSec;
    }

    moves.push({
      san: moved.san,
      uci: `${moved.from}${moved.to}${moved.promotion ?? ''}`,
      from: moved.from,
      to: moved.to,
      fen: chess.fen(),
    });
  }

  if (typeof data.clock?.white === 'number' && Number.isFinite(data.clock.white)) {
    whiteClockSec = data.clock.white;
  }
  if (typeof data.clock?.black === 'number' && Number.isFinite(data.clock.black)) {
    blackClockSec = data.clock.black;
  }

  const live = Boolean(data.live);
  const clockRunning: SideColor | undefined =
    live && moves.length > 0 ? (moves.length % 2 === 0 ? 'w' : 'b') : undefined;

  return {
    live,
    result: normalizeBroadcastResult(data.result),
    timeline: {
      initialFen: START_FEN,
      moves,
      currentIndex: moves.length,
    },
    whiteClockSec,
    blackClockSec,
    clockRunning,
    moveCount: moves.length,
    etag,
  };
}

export async function fetchLiveChessCloudTournament(
  broadcastId: string,
  signal?: AbortSignal
): Promise<BroadcastTournament> {
  const id = parseLiveChessCloudId(broadcastId);
  if (!id) {
    throw new Error('Invalid LiveChessCloud URL or Broadcast ID.');
  }
  const res = await fetch(`${LCC_BASE_URL}/${id}/tournament.json`, {
    signal,
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Broadcast not found (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as RawLccTournament;
  const rounds: BroadcastRoundSummary[] = (data.rounds ?? []).map((r, idx) => ({
    roundNumber: idx + 1,
    gameCount: Number(r.count) || 0,
    liveCount: Number(r.live) || 0,
  }));

  return {
    provider: 'livechesscloud',
    id,
    name: data.name?.trim() || data.id?.trim() || 'LiveChessCloud Broadcast',
    location: data.location?.trim() || undefined,
    country: data.country?.trim() || undefined,
    timeControl: data.timecontrol?.trim() || undefined,
    rounds,
  };
}

export async function fetchLiveChessCloudRound(
  broadcastId: string,
  roundNumber: number,
  signal?: AbortSignal
): Promise<BroadcastPairing[]> {
  const id = parseLiveChessCloudId(broadcastId);
  if (!id) throw new Error('Invalid Broadcast ID.');

  const res = await fetch(`${LCC_BASE_URL}/${id}/round-${roundNumber}/index.json`, {
    signal,
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Round ${roundNumber} unavailable (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as RawLccRound;
  return (data.pairings ?? []).map((p, idx) => ({
    boardNumber: idx + 1,
    white: parseLccPlayer(p.white),
    black: parseLccPlayer(p.black),
    result: normalizeBroadcastResult(p.result),
    live: Boolean(p.live),
  }));
}

export async function pollLiveChessCloudGame(
  broadcastId: string,
  roundNumber: number,
  boardNumber: number,
  etag?: string,
  signal?: AbortSignal
): Promise<BroadcastPollResult> {
  const id = parseLiveChessCloudId(broadcastId);
  if (!id) throw new Error('Invalid Broadcast ID.');

  const headers: Record<string, string> = {};
  if (etag) {
    headers['If-None-Match'] = etag;
  }

  const res = await fetch(
    `${LCC_BASE_URL}/${id}/round-${roundNumber}/game-${boardNumber}.json?poll`,
    {
      headers,
      signal,
      cache: 'no-store',
    }
  );
  if (res.status === 304) {
    return { notModified: true };
  }
  if (!res.ok) {
    throw new Error(`Board ${boardNumber} unavailable (HTTP ${res.status}).`);
  }
  const nextEtag = res.headers.get('etag') ?? undefined;
  const data = await res.json();
  return {
    notModified: false,
    snapshot: parseLiveChessCloudGame(data, nextEtag),
  };
}
