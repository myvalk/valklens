export type PlayerFederation = 'uscf' | 'fide';
export type UscfOnlineRatingSystem = 'OR' | 'OQ' | 'OB';

export interface UscfRatingValue {
  rating: number;
  isProvisional?: boolean;
  gamesPlayed?: number;
  floor?: number;
}

export interface UscfFormatRatings {
  published?: UscfRatingValue;
  current?: UscfRatingValue;
  toBePublished?: UscfRatingValue;
}

export interface UscfRatingGroup {
  regular: UscfFormatRatings;
  quick: UscfFormatRatings;
  blitz: UscfFormatRatings;
}

export interface UscfOnlineTournament {
  id: string;
  eventId: string;
  eventName: string;
  sectionNumber: number;
  sectionName?: string;
  startDate: string;
  endDate: string;
  stateCode?: string;
  format?: string;
  ratingSystem: UscfOnlineRatingSystem;
  preRating?: number;
  postRating?: number;
  delta?: number;
  postProvisionalGames?: number;
  eventUrl: string;
}

export interface UscfPlayerProfile {
  id: string;
  fullName: string;
  firstName: string;
  lastName: string;
  state?: string;
  status?: string;
  expirationDate?: string;
  fideId?: string;
  fideTitle?: string;
  fideCountry?: string;
  rank?: number;
  stateRank?: number;
  lastChangedDate?: string;
  profileUrl: string;
  publishedSupplementDate?: string;
  nextSupplementDate?: string;
  otb: UscfRatingGroup;
  online: UscfRatingGroup;
  hasOnlineRatings: boolean;
}

export interface DetectedPlayerTab {
  federation: PlayerFederation;
  id: string;
  url: string;
}

const USCF_API_BASE = 'https://ratings-api.uschess.org/api/v1';

export function parseUscfPlayerId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Raw numeric USCF ID (7–9 digits)
  if (/^\d{7,9}$/.test(trimmed)) {
    return trimmed;
  }

  // Modern US Chess portal: https://ratings.uschess.org/player/12847250
  const modernMatch = /ratings\.uschess\.org\/player\/(\d{7,9})/i.exec(trimmed);
  if (modernMatch) return modernMatch[1];

  // Legacy MSA pages: https://www.uschess.org/msa/MbrDtlMain.php?12847250 (or MbrDtlTnmtHst, etc.)
  const msaMatch = /uschess\.org\/msa\/MbrDtl[A-Za-z]*\.php\?(\d{7,9})/i.exec(trimmed);
  if (msaMatch) return msaMatch[1];

  // Generic uschess.org URL containing a member ID query/path segment
  if (/uschess\.org/i.test(trimmed)) {
    const fallback = /(?:member|player|id)[=/](\d{7,9})/i.exec(trimmed);
    if (fallback) return fallback[1];
  }

  return null;
}

export function parseFidePlayerId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const fideMatch = /ratings\.fide\.com\/profile\/(\d{4,10})/i.exec(trimmed);
  return fideMatch ? fideMatch[1] : null;
}

export function parseUscfEventId(input?: string | null): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Modern US Chess portal: https://ratings.uschess.org/event/202509218492
  const modernMatch = /ratings\.uschess\.org\/event\/([A-Za-z0-9_-]+)/i.exec(trimmed);
  if (modernMatch) return modernMatch[1];

  // Legacy MSA crosstables: https://www.uschess.org/msa/XtblMain.php?202509218492.1
  const msaMatch = /uschess\.org\/msa\/Xtbl[A-Za-z]*\.php\?(\d{8,14})/i.exec(trimmed);
  if (msaMatch) return msaMatch[1];

  return null;
}

export function detectPlayerFromUrl(url?: string | null): DetectedPlayerTab | null {
  if (!url) return null;
  const uscfId = parseUscfPlayerId(url);
  if (uscfId && /uschess\.org/i.test(url)) {
    return { federation: 'uscf', id: uscfId, url };
  }
  const fideId = parseFidePlayerId(url);
  if (fideId) {
    return { federation: 'fide', id: fideId, url };
  }
  return null;
}

export function formatUscfRatingValue(val?: UscfRatingValue): string {
  if (!val || !Number.isFinite(val.rating)) return 'Unrated';
  if (val.isProvisional && val.gamesPlayed !== undefined) {
    return `${val.rating}/P${val.gamesPlayed}`;
  }
  if (val.isProvisional) {
    return `${val.rating}P`;
  }
  return String(val.rating);
}

export function formatSupplementMonth(isoDate?: string): string | null {
  if (!isoDate) return null;
  const match = /^(\d{4})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const monthIdx = Number(match[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return isoDate;
  return `${months[monthIdx]} ${match[1]}`;
}

// MARK: - Raw US Chess MUIR API Schemas & Pure Parsers

interface RawUscfMemberRating {
  rating?: number | null;
  ratingSystem?: string | null;
  isProvisional?: boolean | null;
  gamesPlayed?: number | null;
  floor?: number | null;
}

interface RawUscfMember {
  id?: string | number | null;
  firstName?: string | null;
  middleName?: string | null;
  lastName?: string | null;
  stateRep?: string | null;
  jurisdiction?: string | null;
  status?: string | null;
  expirationDate?: string | null;
  fideId?: string | number | null;
  fideTitle?: string | null;
  fideCountry?: string | null;
  rank?: number | null;
  stateRank?: number | null;
  lastChangedDate?: string | null;
  ratings?: RawUscfMemberRating[] | null;
}

interface RawUscfSupplementRating {
  source?: string | null;
  rating?: number | null;
  provisionalGameCount?: number | null;
}

interface RawUscfSupplementItem {
  ratingSupplementDate?: string | null;
  ratings?: RawUscfSupplementRating[] | null;
}

interface RawUscfSupplementsResponse {
  items?: RawUscfSupplementItem[] | null;
}

interface RawUscfRatingRecord {
  eventId?: string | null;
  sectionNumber?: number | null;
  preRating?: number | null;
  postRating?: number | null;
  ratingSource?: string | null;
  postProvisionalGameCount?: number | null;
}

interface RawUscfSectionItem {
  id?: string | null;
  sectionNumber?: number | null;
  sectionName?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  format?: string | null;
  ratingSystem?: string | null;
  ratingRecords?: RawUscfRatingRecord[] | null;
  event?: {
    id?: string | null;
    name?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    stateCode?: string | null;
  } | null;
}

interface RawUscfSectionsResponse {
  items?: RawUscfSectionItem[] | null;
  offset?: number;
  pageSize?: number;
  hasNextPage?: boolean;
}

function emptyRatingGroup(): UscfRatingGroup {
  return { regular: {}, quick: {}, blitz: {} };
}

function assignSystemRating(
  otb: UscfRatingGroup,
  online: UscfRatingGroup,
  system: string,
  slot: 'published' | 'current' | 'toBePublished',
  value: UscfRatingValue
) {
  switch (system.toUpperCase()) {
    case 'R':
      otb.regular[slot] = value;
      break;
    case 'Q':
      otb.quick[slot] = value;
      break;
    case 'B':
      otb.blitz[slot] = value;
      break;
    case 'OR':
      online.regular[slot] = value;
      break;
    case 'OQ':
      online.quick[slot] = value;
      break;
    case 'OB':
      online.blitz[slot] = value;
      break;
  }
}

function hasAnyFormatRating(f: UscfFormatRatings): boolean {
  return Boolean(f.published || f.current || f.toBePublished);
}

export function parseUscfPlayerProfile(
  rawMember: unknown,
  rawSupplements?: unknown,
  nowDate: Date = new Date()
): UscfPlayerProfile {
  const m = (rawMember ?? {}) as RawUscfMember;
  const id = String(m.id ?? '').trim();
  const firstName = (m.firstName ?? '').trim();
  const middleName = (m.middleName ?? '').trim();
  const lastName = (m.lastName ?? '').trim();
  const fullName =
    [firstName, middleName, lastName].filter(Boolean).join(' ') || `USCF #${id}`;

  const otb = emptyRatingGroup();
  const online = emptyRatingGroup();

  // 1. Current (live) ratings from /members/{id}
  for (const r of m.ratings ?? []) {
    if (typeof r.rating === 'number' && Number.isFinite(r.rating) && r.ratingSystem) {
      assignSystemRating(otb, online, r.ratingSystem, 'current', {
        rating: Math.round(r.rating),
        isProvisional: Boolean(r.isProvisional),
        gamesPlayed:
          typeof r.gamesPlayed === 'number' && Number.isFinite(r.gamesPlayed)
            ? r.gamesPlayed
            : undefined,
        floor:
          typeof r.floor === 'number' && Number.isFinite(r.floor)
            ? r.floor
            : undefined,
      });
    }
  }

  // 2. Published & To-Be-Published ratings from /members/{id}/rating-supplements
  const supResp = (rawSupplements ?? {}) as RawUscfSupplementsResponse;
  const supItems = (supResp.items ?? [])
    .filter((s) => Boolean(s.ratingSupplementDate))
    .slice()
    .sort((a, b) =>
      String(b.ratingSupplementDate ?? '').localeCompare(
        String(a.ratingSupplementDate ?? '')
      )
    );

  const todayISO = nowDate.toISOString().slice(0, 10);
  const futureSup = supItems.find(
    (s) => String(s.ratingSupplementDate) > todayISO
  );
  const publishedSup = supItems.find(
    (s) => String(s.ratingSupplementDate) <= todayISO
  );

  const applySupplement = (
    sup: RawUscfSupplementItem | undefined,
    slot: 'published' | 'toBePublished'
  ) => {
    if (!sup) return;
    for (const r of sup.ratings ?? []) {
      if (typeof r.rating === 'number' && Number.isFinite(r.rating) && r.source) {
        const provGames =
          typeof r.provisionalGameCount === 'number' &&
          Number.isFinite(r.provisionalGameCount)
            ? r.provisionalGameCount
            : undefined;
        assignSystemRating(otb, online, r.source, slot, {
          rating: Math.round(r.rating),
          isProvisional: provGames !== undefined,
          gamesPlayed: provGames,
        });
      }
    }
  };

  applySupplement(publishedSup, 'published');
  applySupplement(futureSup, 'toBePublished');

  const hasOnlineRatings =
    hasAnyFormatRating(online.regular) ||
    hasAnyFormatRating(online.quick) ||
    hasAnyFormatRating(online.blitz);

  return {
    id,
    fullName,
    firstName,
    lastName,
    state: (m.stateRep ?? m.jurisdiction ?? undefined)?.trim() || undefined,
    status: m.status?.trim() || undefined,
    expirationDate: m.expirationDate?.trim() || undefined,
    fideId: m.fideId ? String(m.fideId).trim() : undefined,
    fideTitle: m.fideTitle?.trim() || undefined,
    fideCountry: m.fideCountry?.trim() || undefined,
    rank: typeof m.rank === 'number' ? m.rank : undefined,
    stateRank: typeof m.stateRank === 'number' ? m.stateRank : undefined,
    lastChangedDate: m.lastChangedDate?.trim() || undefined,
    profileUrl: `https://ratings.uschess.org/player/${id}`,
    publishedSupplementDate: publishedSup?.ratingSupplementDate ?? undefined,
    nextSupplementDate: futureSup?.ratingSupplementDate ?? undefined,
    otb,
    online,
    hasOnlineRatings,
  };
}

export function extractUscfOnlineTournaments(
  rawSections: unknown
): UscfOnlineTournament[] {
  const resp = (rawSections ?? {}) as RawUscfSectionsResponse;
  const items = resp.items ?? [];
  const results: UscfOnlineTournament[] = [];

  for (const sec of items) {
    const eventId = (sec.event?.id ?? '').trim();
    const eventName = (sec.event?.name ?? '').trim() || 'US Chess Online Event';
    const startDate = (sec.startDate ?? sec.event?.startDate ?? '').trim();
    const endDate = (sec.endDate ?? sec.event?.endDate ?? startDate).trim();
    const sectionNumber = Number(sec.sectionNumber) || 1;
    const sectionName = sec.sectionName?.trim() || undefined;
    const stateCode = sec.event?.stateCode?.trim() || undefined;
    const format = sec.format?.trim() || undefined;
    const eventUrl = eventId
      ? `https://ratings.uschess.org/event/${eventId}`
      : 'https://ratings.uschess.org/';

    const onlineRecords = (sec.ratingRecords ?? []).filter((rec) => {
      const src = (rec.ratingSource ?? '').toUpperCase();
      return src === 'OR' || src === 'OQ' || src === 'OB';
    });

    if (onlineRecords.length > 0) {
      for (const rec of onlineRecords) {
        const sys = (rec.ratingSource ?? '').toUpperCase() as UscfOnlineRatingSystem;
        const pre =
          typeof rec.preRating === 'number' && Number.isFinite(rec.preRating)
            ? Math.round(rec.preRating)
            : undefined;
        const post =
          typeof rec.postRating === 'number' && Number.isFinite(rec.postRating)
            ? Math.round(rec.postRating)
            : undefined;
        const delta =
          pre !== undefined && post !== undefined ? post - pre : undefined;
        results.push({
          id: `${sec.id ?? eventId}-${sectionNumber}-${sys}`,
          eventId,
          eventName,
          sectionNumber,
          sectionName,
          startDate,
          endDate,
          stateCode,
          format,
          ratingSystem: sys,
          preRating: pre,
          postRating: post,
          delta,
          postProvisionalGames:
            typeof rec.postProvisionalGameCount === 'number'
              ? rec.postProvisionalGameCount
              : undefined,
          eventUrl,
        });
      }
      continue;
    }

    const secSys = (sec.ratingSystem ?? '').toUpperCase();
    if (secSys === 'OR' || secSys === 'OQ' || secSys === 'OB') {
      results.push({
        id: `${sec.id ?? eventId}-${sectionNumber}-${secSys}`,
        eventId,
        eventName,
        sectionNumber,
        sectionName,
        startDate,
        endDate,
        stateCode,
        format,
        ratingSystem: secSys,
        eventUrl,
      });
    }
  }

  return results;
}

// MARK: - Network Client

export async function fetchUscfPlayerProfile(
  idOrUrl: string,
  signal?: AbortSignal
): Promise<UscfPlayerProfile> {
  const id = parseUscfPlayerId(idOrUrl);
  if (!id) {
    throw new Error('Enter a valid 8-digit USCF ID or US Chess player URL.');
  }

  const [memberRes, supRes] = await Promise.all([
    fetch(`${USCF_API_BASE}/members/${id}`, { signal, cache: 'no-store' }),
    fetch(`${USCF_API_BASE}/members/${id}/rating-supplements`, {
      signal,
      cache: 'no-store',
    }).catch(() => null),
  ]);

  if (memberRes.status === 404) {
    throw new Error(`USCF player #${id} not found.`);
  }
  if (!memberRes.ok) {
    throw new Error(`US Chess lookup failed (HTTP ${memberRes.status}).`);
  }

  const memberJson = await memberRes.json();
  const supJson = supRes && supRes.ok ? await supRes.json() : undefined;
  return parseUscfPlayerProfile(memberJson, supJson);
}

export async function fetchUscfOnlineTournaments(
  idOrUrl: string,
  options?: { maxPages?: number; signal?: AbortSignal }
): Promise<UscfOnlineTournament[]> {
  const id = parseUscfPlayerId(idOrUrl);
  if (!id) throw new Error('Invalid USCF ID.');

  const maxPages = options?.maxPages ?? 8;
  const pageSize = 100;
  const all: UscfOnlineTournament[] = [];
  const seenIds = new Set<string>();

  for (let page = 0; page < maxPages; page++) {
    const offset = page * pageSize;
    const res = await fetch(
      `${USCF_API_BASE}/members/${id}/sections?Size=${pageSize}&Offset=${offset}`,
      { signal: options?.signal, cache: 'no-store' }
    );
    if (!res.ok) {
      if (page === 0) {
        throw new Error(`Could not load tournaments (HTTP ${res.status}).`);
      }
      break;
    }
    const json = (await res.json()) as RawUscfSectionsResponse;
    for (const ev of extractUscfOnlineTournaments(json)) {
      if (!seenIds.has(ev.id)) {
        seenIds.add(ev.id);
        all.push(ev);
      }
    }
    if (!json.hasNextPage) break;
  }

  return all;
}
