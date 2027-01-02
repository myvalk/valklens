import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import {
  fetchUscfOnlineTournaments,
  fetchUscfPlayerProfile,
  formatSupplementMonth,
  formatUscfRatingValue,
  parseUscfPlayerId,
  type DetectedPlayerTab,
  type UscfFormatRatings,
  type UscfOnlineRatingSystem,
  type UscfOnlineTournament,
  type UscfPlayerProfile,
  type UscfRatingGroup,
} from '@valklens/core';
import {
  loadRecentPlayers,
  saveRecentPlayers,
  type RecentPlayerEntry,
} from '../storage';

interface PlayersViewProps {
  detectedTabPlayer: DetectedPlayerTab | null;
  activeTabEventId: string | null;
  onOpenUrl: (url: string, options?: { newTab?: boolean }) => void;
}

type OnlineFilter = 'all' | UscfOnlineRatingSystem;

const SYSTEM_BADGE: Record<UscfOnlineRatingSystem, string> = {
  OR: 'ONL-R',
  OQ: 'ONL-Q',
  OB: 'ONL-B',
};

function hasToBePublished(group: UscfRatingGroup): boolean {
  return Boolean(
    group.regular.toBePublished ||
      group.quick.toBePublished ||
      group.blitz.toBePublished
  );
}

function computeDelta(f: UscfFormatRatings): number | null {
  if (!f.published || !f.current) return null;
  const diff = f.current.rating - f.published.rating;
  return diff !== 0 ? diff : null;
}

function RatingsTable({
  group,
  nextSupplementLabel,
}: {
  group: UscfRatingGroup;
  nextSupplementLabel?: string | null;
}) {
  const showNext = hasToBePublished(group);
  const rows: { label: string; data: UscfFormatRatings }[] = [
    { label: 'Regular', data: group.regular },
    { label: 'Quick / Rapid', data: group.quick },
    { label: 'Blitz', data: group.blitz },
  ];

  return (
    <table className="vl-player-table">
      <thead>
        <tr>
          <th className="vl-pt-left">Format</th>
          <th className="vl-pt-right">Published</th>
          <th className="vl-pt-right">Current</th>
          {showNext && (
            <th
              className="vl-pt-right"
              title={
                nextSupplementLabel
                  ? `To be published (${nextSupplementLabel})`
                  : 'To be published'
              }
            >
              Next
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, data }) => {
          const delta = computeDelta(data);
          return (
            <tr key={label}>
              <td className="vl-pt-left vl-pt-format">{label}</td>
              <td className="vl-pt-right vl-pt-mono vl-pt-muted">
                {formatUscfRatingValue(data.published)}
              </td>
              <td className="vl-pt-right vl-pt-mono vl-pt-strong">
                <span>{formatUscfRatingValue(data.current)}</span>
                {delta !== null && (
                  <span
                    className={`vl-pt-delta ${delta > 0 ? 'vl-pos' : 'vl-neg'}`}
                  >
                    {delta > 0 ? `+${delta}` : String(delta)}
                  </span>
                )}
              </td>
              {showNext && (
                <td className="vl-pt-right vl-pt-mono vl-pt-next">
                  {data.toBePublished
                    ? formatUscfRatingValue(data.toBePublished)
                    : '—'}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function PlayersView({
  detectedTabPlayer,
  activeTabEventId,
  onOpenUrl,
}: PlayersViewProps) {
  const [query, setQuery] = useState('');
  const [profile, setProfile] = useState<UscfPlayerProfile | null>(null);
  const [tournaments, setTournaments] = useState<UscfOnlineTournament[]>([]);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [loadingTournaments, setLoadingTournaments] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tournamentsError, setTournamentsError] = useState<string | null>(null);
  const [onlineFilter, setOnlineFilter] = useState<OnlineFilter>('all');
  const [recentPlayers, setRecentPlayers] = useState<RecentPlayerEntry[]>([]);
  const [copiedId, setCopiedId] = useState(false);
  const [fideNotice, setFideNotice] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const lastAutoLoadedIdRef = useRef<string | null>(null);

  useEffect(() => {
    void loadRecentPlayers().then(setRecentPlayers);
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const lookupPlayer = useCallback(async (input: string) => {
    const id = parseUscfPlayerId(input);
    if (!id) {
      setError('Enter a valid 8-digit USCF ID or US Chess player URL.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setQuery(id);
    setError(null);
    setTournamentsError(null);
    setOnlineFilter('all');
    setLoadingProfile(true);
    setLoadingTournaments(true);
    setTournaments([]);

    try {
      const nextProfile = await fetchUscfPlayerProfile(id, controller.signal);
      if (controller.signal.aborted) return;

      setProfile(nextProfile);
      setLoadingProfile(false);

      // Save to recent lookups locally
      setRecentPlayers((prev) => {
        const entry: RecentPlayerEntry = {
          id: nextProfile.id,
          federation: 'uscf',
          fullName: nextProfile.fullName,
          state: nextProfile.state,
          regularRating:
            nextProfile.otb.regular.current?.rating ??
            nextProfile.otb.regular.published?.rating,
          hasOnlineRatings: nextProfile.hasOnlineRatings,
        };
        const updated = [entry, ...prev.filter((r) => r.id !== entry.id)].slice(0, 8);
        void saveRecentPlayers(updated);
        return updated;
      });

      // Fetch online tournaments in background (still check page 1 even if online ratings look empty,
      // or full history when online ratings exist)
      try {
        const onlineEvents = await fetchUscfOnlineTournaments(nextProfile.id, {
          maxPages: nextProfile.hasOnlineRatings ? 8 : 1,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setTournaments(onlineEvents);
        if (onlineEvents.length > 0 && !nextProfile.hasOnlineRatings) {
          setProfile((cur) => (cur ? { ...cur, hasOnlineRatings: true } : cur));
        }
      } catch (tErr) {
        if (!controller.signal.aborted) {
          setTournamentsError(
            tErr instanceof Error ? tErr.message : 'Could not load online tournaments.'
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingTournaments(false);
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setLoadingProfile(false);
      setLoadingTournaments(false);
      setError(err instanceof Error ? err.message : 'USCF lookup failed.');
    }
  }, []);

  // Auto-populate immediately when switching to Players on a USCF tab
  // and auto-refresh whenever the active tab navigates to another USCF player
  useEffect(() => {
    if (!detectedTabPlayer) return;
    if (detectedTabPlayer.federation === 'uscf') {
      if (lastAutoLoadedIdRef.current !== detectedTabPlayer.id) {
        lastAutoLoadedIdRef.current = detectedTabPlayer.id;
        void lookupPlayer(detectedTabPlayer.id);
      }
    }
  }, [detectedTabPlayer, lookupPlayer]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void lookupPlayer(query);
  };

  const handleLinkClick = (e: MouseEvent, url: string) => {
    const openInNewTab = e.metaKey || e.ctrlKey || e.shiftKey;
    onOpenUrl(url, { newTab: openInNewTab });
  };

  const handleLinkAuxClick = (e: MouseEvent, url: string) => {
    if (e.button === 1) {
      e.preventDefault();
      onOpenUrl(url, { newTab: true });
    }
  };

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1400);
    } catch {
      // Ignore clipboard errors
    }
  };

  const filteredTournaments = useMemo(() => {
    if (onlineFilter === 'all') return tournaments;
    return tournaments.filter((t) => t.ratingSystem === onlineFilter);
  }, [tournaments, onlineFilter]);

  const systemCounts = useMemo(() => {
    const counts = { all: tournaments.length, OR: 0, OQ: 0, OB: 0 };
    for (const t of tournaments) {
      counts[t.ratingSystem]++;
    }
    return counts;
  }, [tournaments]);

  const pubMonth = formatSupplementMonth(profile?.publishedSupplementDate);
  const nextMonth = formatSupplementMonth(profile?.nextSupplementDate);

  const otherRecent = useMemo(
    () => recentPlayers.filter((r) => r.id !== profile?.id),
    [recentPlayers, profile?.id]
  );

  return (
    <div className="vl-players-wrap">
      {/* Federation Selector Row */}
      <div className="vl-players-top-row">
        <div className="vl-editor-seg" role="tablist" aria-label="Rating federation">
          <button
            type="button"
            role="tab"
            aria-selected={!fideNotice}
            className={`vl-editor-seg-btn ${!fideNotice ? 'vl-active' : ''}`}
            onClick={() => setFideNotice(false)}
          >
            USCF
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={fideNotice}
            className={`vl-editor-seg-btn ${fideNotice ? 'vl-active' : ''}`}
            onClick={() => setFideNotice(true)}
            title="FIDE lookup coming soon"
          >
            FIDE · Soon
          </button>
        </div>

        {profile && (
          <button
            type="button"
            className="vl-icon-btn vl-sm-icon-btn"
            disabled={loadingProfile}
            onClick={() => void lookupPlayer(profile.id)}
            title="Refresh player ratings"
            aria-label="Refresh player ratings"
          >
            <RefreshCw size={13} className={loadingProfile ? 'vl-spin-icon' : ''} />
          </button>
        )}
      </div>

      {/* FIDE Coming Soon Banner */}
      {(fideNotice || detectedTabPlayer?.federation === 'fide') && (
        <div className="vl-banner vl-info">
          <span className="vl-banner-text">
            {detectedTabPlayer?.federation === 'fide'
              ? `FIDE #${detectedTabPlayer.id} detected on this tab — FIDE ratings lookup is coming soon.`
              : 'FIDE player ratings lookup is coming in the next update. USCF lookup is ready below.'}
          </span>
          {fideNotice && (
            <button
              type="button"
              className="vl-chip-btn"
              onClick={() => setFideNotice(false)}
            >
              USCF
            </button>
          )}
        </div>
      )}

      {/* Search Form */}
      <form className="vl-player-search-form" onSubmit={handleSubmit}>
        <div className="vl-player-search-box">
          <Search size={13} color="var(--vl-on-surface-variant)" />
          <input
            type="text"
            className="vl-player-search-input"
            placeholder="USCF ID or ratings.uschess.org URL"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setError(null);
            }}
            spellCheck={false}
            aria-label="USCF player ID or URL"
          />
          {query && (
            <button
              type="button"
              className="vl-player-clear-btn"
              onClick={() => {
                setQuery('');
                setError(null);
              }}
              aria-label="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="vl-btn vl-btn-primary vl-player-lookup-btn"
          disabled={loadingProfile || !query.trim()}
        >
          {loadingProfile ? 'Loading…' : 'Lookup'}
        </button>
      </form>

      {error && (
        <div className="vl-banner vl-error">
          <span className="vl-banner-text">{error}</span>
        </div>
      )}

      {/* Loading Skeleton when first loading */}
      {loadingProfile && !profile && (
        <div className="vl-card vl-player-loading-card">
          <div className="vl-spinner" />
          <span className="vl-player-loading-text">Fetching USCF ratings…</span>
        </div>
      )}

      {/* Player Profile + Layout A Stacked Cards */}
      {profile && (
        <>
          {/* Identity Card */}
          <div className="vl-card vl-player-id-card">
            <div className="vl-player-id-head">
              <div className="vl-player-id-main">
                <div className="vl-player-fullname">
                  {profile.fideTitle && (
                    <span className="vl-player-fide-title">{profile.fideTitle}</span>
                  )}
                  <span>{profile.fullName}</span>
                </div>
                <div className="vl-player-subline">
                  <button
                    type="button"
                    className="vl-player-id-copy"
                    onClick={() => void handleCopyId(profile.id)}
                    title="Copy USCF ID"
                  >
                    <span>USCF #{profile.id}</span>
                    {copiedId ? (
                      <Check size={11} color="var(--vl-success)" />
                    ) : (
                      <Copy size={11} />
                    )}
                  </button>
                  {profile.state && <span>· {profile.state}</span>}
                  {profile.fideId && <span>· FIDE {profile.fideId}</span>}
                </div>
              </div>

              <span
                className={`vl-online-badge ${profile.hasOnlineRatings ? 'vl-has-online' : ''}`}
                title={
                  profile.hasOnlineRatings
                    ? 'Player has USCF-rated online ratings'
                    : 'No USCF-rated online ratings on file'
                }
              >
                {profile.hasOnlineRatings && <span className="vl-live-dot" />}
                <span>{profile.hasOnlineRatings ? 'Online' : 'OTB Only'}</span>
              </span>
            </div>

            <div className="vl-player-id-foot">
              <span className="vl-player-status-meta">
                {profile.status ?? 'USCF Member'}
                {profile.expirationDate ? ` · Exp ${profile.expirationDate}` : ''}
                {profile.rank ? ` · #${profile.rank} US` : ''}
              </span>
              <button
                type="button"
                className="vl-player-ext-link"
                onClick={(e) => handleLinkClick(e, profile.profileUrl)}
                onAuxClick={(e) => handleLinkAuxClick(e, profile.profileUrl)}
                title="Open USCF profile in this tab (⌘/Ctrl-click or middle-click for background tab)"
              >
                <span>Open USCF</span>
                <ExternalLink size={11} />
              </button>
            </div>
          </div>

          {/* Card 1: Over-the-Board (OTB) Ratings */}
          <div className="vl-card vl-player-ratings-card">
            <div className="vl-player-card-head">
              <span className="vl-player-card-title">Over-the-Board (OTB)</span>
              {pubMonth && (
                <span className="vl-player-sup-pill">
                  {nextMonth ? `${pubMonth} · Next: ${nextMonth}` : `Sup: ${pubMonth}`}
                </span>
              )}
            </div>
            <RatingsTable group={profile.otb} nextSupplementLabel={nextMonth} />
          </div>

          {/* Card 2: Online Ratings */}
          <div className="vl-card vl-player-ratings-card">
            <div className="vl-player-card-head">
              <div className="vl-player-card-title-row">
                <span
                  className={
                    profile.hasOnlineRatings ? 'vl-live-dot' : 'vl-offline-dot'
                  }
                />
                <span className="vl-player-card-title">Online Ratings</span>
              </div>
              <span
                className={`vl-online-status-chip ${profile.hasOnlineRatings ? 'vl-has-online' : ''}`}
              >
                {profile.hasOnlineRatings ? 'Available' : 'None on file'}
              </span>
            </div>

            {profile.hasOnlineRatings ? (
              <RatingsTable group={profile.online} nextSupplementLabel={nextMonth} />
            ) : (
              <div className="vl-player-empty-note">
                This player has no USCF-rated online ratings on file.
              </div>
            )}
          </div>

          {/* Card 3: Online Tournaments List */}
          {(profile.hasOnlineRatings || loadingTournaments || tournaments.length > 0) && (
            <div className="vl-card vl-player-tournaments-card">
              <div className="vl-player-card-head">
                <div className="vl-player-card-title-row">
                  <Trophy size={13} color="var(--vl-tertiary)" />
                  <span className="vl-player-card-title">
                    Online Tournaments{!loadingTournaments ? ` (${tournaments.length})` : ''}
                  </span>
                </div>
                {loadingTournaments && (
                  <RefreshCw size={12} className="vl-spin-icon" />
                )}
              </div>

              {tournaments.length > 0 && (
                <div className="vl-online-filter-row" role="tablist" aria-label="Filter online tournaments">
                  {(
                    [
                      { id: 'all', label: 'All', count: systemCounts.all },
                      { id: 'OR', label: 'Regular', count: systemCounts.OR },
                      { id: 'OQ', label: 'Quick', count: systemCounts.OQ },
                      { id: 'OB', label: 'Blitz', count: systemCounts.OB },
                    ] as const
                  ).map((chip) => {
                    const active = onlineFilter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        className={`vl-online-filter-chip ${active ? 'vl-active' : ''}`}
                        onClick={() => setOnlineFilter(chip.id)}
                      >
                        <span>{chip.label}</span>
                        {chip.count > 0 && (
                          <span className="vl-filter-count">{chip.count}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {tournamentsError ? (
                <div className="vl-player-empty-note">{tournamentsError}</div>
              ) : loadingTournaments && tournaments.length === 0 ? (
                <div className="vl-player-empty-note">Loading online tournament history…</div>
              ) : filteredTournaments.length === 0 ? (
                <div className="vl-player-empty-note">
                  {tournaments.length === 0
                    ? 'No USCF-rated online tournaments found in recent history.'
                    : 'No online tournaments in this format.'}
                </div>
              ) : (
                <div className="vl-online-events-list">
                  {filteredTournaments.map((ev) => {
                    const isViewing = activeTabEventId === ev.eventId;
                    return (
                      <div
                        key={ev.id}
                        className={`vl-online-event-row ${isViewing ? 'vl-viewing' : ''}`}
                      >
                        <button
                          type="button"
                          className="vl-online-event-main"
                          onClick={(e) => handleLinkClick(e, ev.eventUrl)}
                          onAuxClick={(e) => handleLinkAuxClick(e, ev.eventUrl)}
                          title="Open crosstable in this tab (⌘/Ctrl-click or middle-click for background tab)"
                        >
                          <div className="vl-online-event-top">
                            <span className="vl-online-event-name">
                              {ev.eventName}
                              {ev.sectionName ? ` · ${ev.sectionName}` : ''}
                            </span>
                            <span className="vl-online-event-badges">
                              {isViewing && (
                                <span className="vl-online-event-viewing">Viewing</span>
                              )}
                              <span className="vl-online-event-sys">
                                {SYSTEM_BADGE[ev.ratingSystem]}
                              </span>
                            </span>
                          </div>
                          <div className="vl-online-event-bottom">
                            <span>{ev.endDate || ev.startDate}</span>
                            <span className="vl-online-event-rating">
                              {ev.preRating !== undefined && ev.postRating !== undefined ? (
                                <>
                                  <span>{ev.preRating} → </span>
                                  <strong>{ev.postRating}</strong>
                                  {ev.delta !== undefined && ev.delta !== 0 && (
                                    <strong
                                      className={`vl-pt-delta ${ev.delta > 0 ? 'vl-pos' : 'vl-neg'}`}
                                    >
                                      {ev.delta > 0 ? `+${ev.delta}` : String(ev.delta)}
                                    </strong>
                                  )}
                                </>
                              ) : ev.postRating !== undefined ? (
                                <strong>
                                  {ev.postRating}
                                  {ev.postProvisionalGames !== undefined
                                    ? `/P${ev.postProvisionalGames}`
                                    : ''}
                                </strong>
                              ) : (
                                <span>Crosstable</span>
                              )}
                            </span>
                          </div>
                        </button>
                        <button
                          type="button"
                          className="vl-online-event-newtab"
                          onClick={() => onOpenUrl(ev.eventUrl, { newTab: true })}
                          title="Open in new background tab"
                          aria-label={`Open ${ev.eventName} in new background tab`}
                        >
                          <ExternalLink size={12} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Empty Welcome / Recent Lookups */}
      {!profile && !loadingProfile && (
        <div className="vl-card vl-player-welcome-card">
          <div className="vl-player-welcome-title">Look up a USCF player</div>
          <p className="vl-player-welcome-copy">
            Enter an 8-digit USCF ID above, paste a{' '}
            <code>ratings.uschess.org</code> URL, or open any US Chess player page in your
            active tab to auto-populate Published, Current, Next, and Online ratings.
          </p>
        </div>
      )}

      {otherRecent.length > 0 && (
        <div className="vl-card vl-recent-players-card">
          <div className="vl-player-card-head">
            <span className="vl-player-card-title">Recent lookups</span>
            <span className="vl-player-sup-pill">Local</span>
          </div>
          <div className="vl-recent-players-list">
            {otherRecent.map((item) => (
              <button
                key={item.id}
                type="button"
                className="vl-recent-player-row"
                onClick={() => void lookupPlayer(item.id)}
              >
                <div className="vl-recent-player-info">
                  <span className="vl-recent-player-name">{item.fullName}</span>
                  <span className="vl-recent-player-meta">
                    #{item.id}
                    {item.state ? ` · ${item.state}` : ''}
                    {item.hasOnlineRatings ? ' · Online rated' : ''}
                  </span>
                </div>
                {item.regularRating !== undefined && (
                  <span className="vl-recent-player-rating">{item.regularRating}</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
