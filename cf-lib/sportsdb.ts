/**
 * Shared TheSportsDB standings fetcher & normalizer for HALABA City FC.
 * Supports strict validation so failed upstream API calls never overwrite stored D1 standings.
 */

export interface StandingTeamRecord {
  teamId: string;
  teamName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  form: ('W' | 'D' | 'L')[];
  isHalaba: boolean;
  badgeUrl?: string;
  position: number;
}

export interface FetchSportsDbStandingsResult {
  ok: boolean;
  liveFetched: boolean;
  source: string;
  standings: StandingTeamRecord[];
  error?: string;
}

export const BASE_EPL_CUTOFF_DATE = '2026-12-16';

const BADGE_FILE_REGEX = /^[A-Za-z0-9_-]{1,120}\.(?:png|jpe?g|webp)$/i;

/**
 * Rewrites external upstream club badge URLs to the local same-origin /api/club-badge proxy
 * without exposing upstream CDN hostnames in public API responses or HTML/DOM.
 */
export function toProxiedBadgeUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const cleaned = rawUrl.trim().replace(/\/tiny$/i, '');
  if (!cleaned) return undefined;
  if (cleaned.startsWith('/api/club-badge') || cleaned.startsWith('/images/') || cleaned.startsWith('./images/') || cleaned.startsWith('data:image/')) {
    return cleaned;
  }
  try {
    const parsed = new URL(cleaned);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'r2.thesportsdb.com' || parsed.hostname === 'www.thesportsdb.com') &&
      parsed.pathname.startsWith('/images/media/team/badge/')
    ) {
      const fileName = parsed.pathname.slice('/images/media/team/badge/'.length).replace(/\/tiny$/i, '');
      if (BADGE_FILE_REGEX.test(fileName)) {
        return `/api/club-badge?b=${encodeURIComponent(fileName)}`;
      }
    }
  } catch {
    // Ignore malformed URLs
  }
  return cleaned;
}

export const BASE_EPL_STANDINGS: Omit<StandingTeamRecord, 'position'>[] = [
  { teamId: 'cbe_sa', teamName: 'Ethiopia Nigd Bank (CBE SA)', played: 9, won: 5, drawn: 2, lost: 2, goalsFor: 7, goalsAgainst: 6, goalDifference: 1, points: 17, form: ['L', 'W', 'W', 'L', 'W'], isHalaba: false, badgeUrl: '/api/club-badge?b=fn7am21727368578.png' },
  { teamId: 'bahirdar', teamName: 'Bahir Dar Kenema', played: 9, won: 4, drawn: 4, lost: 1, goalsFor: 13, goalsAgainst: 7, goalDifference: 6, points: 16, form: ['W', 'D', 'D', 'W', 'D'], isHalaba: false, badgeUrl: '/api/club-badge?b=o25wvi1790265058.png' },
  { teamId: 'defence', teamName: 'Mechal', played: 9, won: 4, drawn: 4, lost: 1, goalsFor: 9, goalsAgainst: 4, goalDifference: 5, points: 16, form: ['D', 'D', 'D', 'W', 'D'], isHalaba: false, badgeUrl: '/api/club-badge?b=o1ig4m1760893133.png' },
  { teamId: 'negelle', teamName: 'Negelle Arsi', played: 9, won: 4, drawn: 4, lost: 1, goalsFor: 10, goalsAgainst: 6, goalDifference: 4, points: 16, form: ['W', 'W', 'L', 'D', 'D'], isHalaba: false, badgeUrl: '/api/club-badge?b=3vj7z31760913824.png' },
  { teamId: 'saintgeorge', teamName: 'Saint George SC (Kidus Giorgis)', played: 9, won: 3, drawn: 5, lost: 1, goalsFor: 10, goalsAgainst: 7, goalDifference: 3, points: 14, form: ['W', 'W', 'D', 'D', 'W'], isHalaba: false, badgeUrl: '/api/club-badge?b=r5orqa1615830067.png' },
  { teamId: 'electric', teamName: 'Ethio Electric', played: 9, won: 4, drawn: 2, lost: 3, goalsFor: 5, goalsAgainst: 4, goalDifference: 1, points: 14, form: ['L', 'W', 'D', 'L', 'W'], isHalaba: false, badgeUrl: '/api/club-badge?b=nywmq91790265280.png' },
  { teamId: 'wolaitta', teamName: 'Wolaitta Dicha (Welayta Dicha)', played: 9, won: 3, drawn: 4, lost: 2, goalsFor: 13, goalsAgainst: 7, goalDifference: 6, points: 13, form: ['W', 'L', 'D', 'W', 'D'], isHalaba: false, badgeUrl: '/api/club-badge?b=zveh4e1615830076.png' },
  { teamId: 'sidama', teamName: 'Sidama Coffee SC (Sidama Bunna)', played: 6, won: 4, drawn: 1, lost: 1, goalsFor: 7, goalsAgainst: 2, goalDifference: 5, points: 13, form: ['D', 'W', 'W', 'W', 'W'], isHalaba: false, badgeUrl: '/api/club-badge?b=45f96b1790265577.png' },
  { teamId: 'adama', teamName: 'Adama Kenema SC', played: 9, won: 3, drawn: 4, lost: 2, goalsFor: 8, goalsAgainst: 5, goalDifference: 3, points: 13, form: ['D', 'L', 'W', 'W', 'D'], isHalaba: false, badgeUrl: '/api/club-badge?b=4yijrk1615830040.png' },
  { teamId: 'insurance', teamName: 'Ethiopian Medhin (Insurance)', played: 8, won: 3, drawn: 2, lost: 3, goalsFor: 12, goalsAgainst: 11, goalDifference: 1, points: 11, form: ['W', 'L', 'D', 'L', 'W'], isHalaba: false, badgeUrl: '/api/club-badge?b=oboroa1776295149.png' },
  { teamId: 'shaggar', teamName: 'Shaggar City FC (Sheger Ketema)', played: 9, won: 3, drawn: 2, lost: 4, goalsFor: 7, goalsAgainst: 9, goalDifference: -2, points: 11, form: ['L', 'W', 'W', 'L', 'L'], isHalaba: false, badgeUrl: '/api/club-badge?b=shaggar_city_epl.png' },
  { teamId: 'bunna', teamName: 'Ethiopian Coffee SC (Bunna)', played: 9, won: 3, drawn: 2, lost: 4, goalsFor: 6, goalsAgainst: 10, goalDifference: -4, points: 11, form: ['D', 'W', 'D', 'W', 'L'], isHalaba: false, badgeUrl: '/api/club-badge?b=welkj51790265316.png' },
  { teamId: 'halaba', teamName: 'Halaba Ketema (በርበሬዎቹ)', played: 9, won: 2, drawn: 4, lost: 3, goalsFor: 7, goalsAgainst: 13, goalDifference: -6, points: 10, form: ['W', 'L', 'D', 'D', 'L'], isHalaba: true, badgeUrl: '/images/halaba-city-fc-logo.png' },
  { teamId: 'welwalo', teamName: 'Welwalo Adigrat Univ.', played: 8, won: 1, drawn: 5, lost: 2, goalsFor: 5, goalsAgainst: 6, goalDifference: -1, points: 8, form: ['D', 'L', 'W', 'D', 'D'], isHalaba: false, badgeUrl: '/api/club-badge?b=x1aihm1727368029.png' },
  { teamId: 'fasil', teamName: 'Fasil Kenema', played: 9, won: 1, drawn: 5, lost: 3, goalsFor: 7, goalsAgainst: 9, goalDifference: -2, points: 8, form: ['L', 'D', 'L', 'W', 'D'], isHalaba: false, badgeUrl: '/api/club-badge?b=xivgrb1790265423.png' },
  { teamId: 'hawassa', teamName: 'Hawassa Kenema SC', played: 8, won: 1, drawn: 3, lost: 4, goalsFor: 6, goalsAgainst: 10, goalDifference: -4, points: 6, form: ['W', 'L', 'L', 'D', 'L'], isHalaba: false, badgeUrl: '/api/club-badge?b=hawassa_city_sc.png' },
  { teamId: 'hosaena', teamName: 'Hadiya Hossana', played: 8, won: 1, drawn: 2, lost: 5, goalsFor: 4, goalsAgainst: 11, goalDifference: -7, points: 5, form: ['L', 'L', 'D', 'L', 'L'], isHalaba: false, badgeUrl: '/api/club-badge?b=9f0ozj1790265391.png' },
  { teamId: 'gamochencha', teamName: 'Gamo Chencha', played: 8, won: 0, drawn: 1, lost: 7, goalsFor: 1, goalsAgainst: 10, goalDifference: -9, points: 1, form: ['L', 'L', 'L', 'L', 'L'], isHalaba: false, badgeUrl: '/api/club-badge?b=o3yz391790265452.png' },
];

export function normalizeEplId(strTeam: string, idTeam?: string): string {
  const s = (strTeam || '').toLowerCase();
  const id = String(idTeam || '');
  if (s.includes('halaba')) return 'halaba';
  if (s.includes('cbe') || s.includes('nigd') || s.includes('commercial bank')) return 'cbe_sa';
  if (s.includes('medhin') || s.includes('insurance')) return 'insurance';
  if (s.includes('adama')) return 'adama';
  if (s.includes('electric')) return 'electric';
  if (s.includes('bahir')) return 'bahirdar';
  if (s.includes('fasil')) return 'fasil';
  if (s.includes('bunna') && !s.includes('sidama')) return 'bunna';
  if (s.includes('coffee') && !s.includes('sidama')) return 'bunna';
  if (s.includes('george') || s.includes('giorgis')) return 'saintgeorge';
  if (s.includes('defence') || s.includes('mekelakeya') || s.includes('mechal')) return 'defence';
  if (s.includes('welwalo')) return 'welwalo';
  if (s.includes('dicha') || s.includes('wolaitta') || s.includes('wolaita') || s.includes('welayta')) return 'wolaitta';
  if (s.includes('hosaena') || s.includes('hossana') || s.includes('hosana') || s.includes('hadiya')) return 'hosaena';
  if (s.includes('diredawa') || s.includes('dire dawa')) return 'diredawa';
  if (s.includes('chencha') || s.includes('gamo')) return 'gamochencha';
  if (s.includes('sidama')) return 'sidama';
  if (s.includes('hawassa')) return 'hawassa';
  if (s.includes('shaggar') || s.includes('sheger')) return 'shaggar';
  if (s.includes('negelle') || s.includes('negele')) return 'negelle';

  switch (id) {
    case '157333':
      return 'halaba';
    case '149377':
      return 'cbe_sa';
    case '146921':
      return 'insurance';
    case '141024':
      return 'adama';
    case '146920':
      return 'electric';
    case '141026':
      return 'bahirdar';
    case '141029':
      return 'fasil';
    case '141028':
      return 'bunna';
    case '141030':
      return 'saintgeorge';
    case '143767':
      return 'defence';
    case '149378':
      return 'welwalo';
    case '141032':
      return 'wolaitta';
    case '141033':
      return 'hosaena';
    case '157334':
      return 'gamochencha';
    case '141031':
      return 'sidama';
    case '141025':
      return 'hawassa';
    case '153586':
      return 'shaggar';
    case '153585':
      return 'negelle';
    default:
      return id || s.replace(/[^a-z0-9]/g, '');
  }
}

function canonicalizeTeamName(canonicalId: string, strTeam: string): string {
  switch (canonicalId) {
    case 'cbe_sa':
      return 'Ethiopia Nigd Bank (CBE SA)';
    case 'halaba':
      return 'Halaba Ketema (በርበሬዎቹ)';
    case 'insurance':
      return 'Ethiopian Medhin (Insurance)';
    case 'adama':
      return 'Adama Kenema SC';
    case 'electric':
      return 'Ethio Electric';
    case 'hosaena':
      return 'Hadiya Hossana';
    default:
      return strTeam || 'Team';
  }
}

interface RoundCacheEntry {
  events: any[];
  hasLive: boolean;
  allFinished?: boolean;
  fetchedAt: number;
}

const roundEventsCache = new Map<string, RoundCacheEntry>();
const seasonEventsCache = new Map<string, { events: any[]; fetchedAt: number }>();
let pastLeagueEventsCache: { events: any[]; fetchedAt: number } | null = null;

function isRateLimitedText(text: string): boolean {
  const lower = text.toLowerCase();
  return lower.includes('error code: 1015') || lower.includes('rate limit') || lower.includes('too many requests');
}

async function parseSafeJson(response: Response): Promise<any | null> {
  if (!response.ok) return null;
  const text = await response.text();
  if (!text || text.trim().startsWith('<') || isRateLimitedText(text)) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function fetchJsonWith429Retry(
  url: string,
  doFetch: typeof fetch
): Promise<{ ok: boolean; rateLimited: boolean; data: any | null; status?: number }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await doFetch(url);
      const text = await res.text();
      if (res.status === 429 || isRateLimitedText(text)) {
        if (attempt === 0) {
          await sleepMs(600);
          continue;
        }
        return { ok: false, rateLimited: true, data: null, status: res.status };
      }
      if (!res.ok || !text || text.trim().startsWith('<')) {
        return { ok: false, rateLimited: false, data: null, status: res.status };
      }
      const parsed = JSON.parse(text);
      return { ok: true, rateLimited: false, data: parsed, status: res.status };
    } catch {
      return { ok: false, rateLimited: false, data: null };
    }
  }
  return { ok: false, rateLimited: true, data: null, status: 429 };
}

async function fetchSeasonEventsWithCache(
  season: string,
  doFetch: typeof fetch,
  nowMs: number = Date.now()
): Promise<{ ok: boolean; rateLimited: boolean; fromCache: boolean; events: any[] }> {
  const cached = seasonEventsCache.get(season);
  if (cached && nowMs - cached.fetchedAt < 120_000) {
    return { ok: true, rateLimited: false, fromCache: true, events: cached.events };
  }
  const res = await fetchJsonWith429Retry(
    `https://www.thesportsdb.com/api/v1/json/123/eventsseason.php?id=4959&s=${encodeURIComponent(season)}`,
    doFetch
  );
  if (!res.ok) {
    return { ok: false, rateLimited: res.rateLimited, fromCache: false, events: cached?.events || [] };
  }
  const events = Array.isArray(res.data?.events) ? res.data.events : [];
  if (events.length > 0) {
    seasonEventsCache.set(season, { events, fetchedAt: nowMs });
  }
  return { ok: true, rateLimited: false, fromCache: false, events };
}

async function fetchPastLeagueEventsWithCache(
  doFetch: typeof fetch,
  nowMs: number = Date.now()
): Promise<{ ok: boolean; rateLimited: boolean; fromCache: boolean; events: any[] }> {
  if (pastLeagueEventsCache && nowMs - pastLeagueEventsCache.fetchedAt < 60_000) {
    return { ok: true, rateLimited: false, fromCache: true, events: pastLeagueEventsCache.events };
  }
  const res = await fetchJsonWith429Retry(
    'https://www.thesportsdb.com/api/v1/json/123/eventspastleague.php?id=4959',
    doFetch
  );
  if (!res.ok) {
    return {
      ok: false,
      rateLimited: res.rateLimited,
      fromCache: false,
      events: pastLeagueEventsCache?.events || [],
    };
  }
  const events = Array.isArray(res.data?.events) ? res.data.events : [];
  if (events.length > 0) {
    pastLeagueEventsCache = { events, fetchedAt: nowMs };
  }
  return { ok: true, rateLimited: false, fromCache: false, events };
}

async function fetchRoundEventsWithCache(
  roundNum: number,
  season: string,
  doFetch: typeof fetch,
  nowMs: number = Date.now()
): Promise<{ ok: boolean; rateLimited: boolean; fromCache: boolean; events: any[] }> {
  const cacheKey = `${season}::${roundNum}`;
  const cached = roundEventsCache.get(cacheKey);
  const ttlMs = cached?.hasLive ? 25_000 : cached?.allFinished ? 3_600_000 : 120_000;
  if (cached && nowMs - cached.fetchedAt < ttlMs) {
    return { ok: true, rateLimited: false, fromCache: true, events: cached.events };
  }

  const res = await fetchJsonWith429Retry(
    `https://www.thesportsdb.com/api/v1/json/123/eventsround.php?id=4959&r=${roundNum}&s=${encodeURIComponent(season)}`,
    doFetch
  );
  if (!res.ok) {
    return {
      ok: false,
      rateLimited: res.rateLimited,
      fromCache: false,
      events: cached?.events || [],
    };
  }

  const events = Array.isArray(res.data?.events) ? res.data.events : [];
  const hasLive = events.some((ev: any) => {
    const s = String(ev?.strStatus || '').trim().toUpperCase();
    return EXPLICIT_LIVE_STATUSES.has(s);
  });
  const allFinished =
    events.length >= 9 &&
    events.every((ev: any) => {
      const s = String(ev?.strStatus || '').trim().toUpperCase();
      return EXPLICIT_FINISHED_STATUSES.has(s);
    });
  roundEventsCache.set(cacheKey, {
    events,
    hasLive,
    allFinished,
    fetchedAt: nowMs,
  });
  return { ok: true, rateLimited: false, fromCache: false, events };
}

export interface ParsedSportsDbMatchState {
  status: 'UPCOMING' | 'LIVE' | 'FINISHED';
  score?: { home: number; away: number };
  liveMinute?: number;
  livePeriod?: string;
}

const EXPLICIT_FINISHED_STATUSES = new Set([
  'FT',
  'AOT',
  'AET',
  'AP',
  'FINISHED',
  'MATCH FINISHED',
  'AWARDED',
  'AWD',
]);

const EXPLICIT_NOT_STARTED_STATUSES = new Set([
  'NS',
  'NOT STARTED',
  'TBD',
  'PST',
  'POSTPONED',
  'CANC',
  'CANCELLED',
  'ABD',
  'ABANDONED',
  'SUSP',
  'SUSPENDED',
]);

const EXPLICIT_LIVE_STATUSES = new Set([
  '1H',
  '2H',
  'HT',
  'ET',
  'BT',
  'PT',
  'LIVE',
  'INPLAY',
  'IN PLAY',
  'INT',
  'PAUSED',
  'PEN',
  'EXTRA TIME',
  'HALFTIME',
  'HALF TIME',
]);

function parseKickoffUtcMs(dateEvent?: string, strTime?: string): number | null {
  if (!dateEvent || typeof dateEvent !== 'string') return null;
  const cleanDate = dateEvent.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return null;
  const cleanTime =
    strTime && /^\d{2}:\d{2}/.test(strTime.trim())
      ? `${strTime.trim().slice(0, 5)}:00`
      : '12:00:00';
  const parsed = Date.parse(`${cleanDate}T${cleanTime}Z`);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseSportsDbMatchStatus(
  ev: {
    strStatus?: string | null;
    strProgress?: string | null;
    intHomeScore?: string | number | null;
    intAwayScore?: string | number | null;
    dateEvent?: string | null;
    strTime?: string | null;
  },
  nowMs: number = Date.now()
): ParsedSportsDbMatchState {
  const rawStatus = String(ev?.strStatus || '').trim().toUpperCase();
  const rawProgress = String(ev?.strProgress || '').trim().toUpperCase();

  const hStr = ev?.intHomeScore === null || ev?.intHomeScore === undefined ? '' : String(ev.intHomeScore).trim();
  const aStr = ev?.intAwayScore === null || ev?.intAwayScore === undefined ? '' : String(ev.intAwayScore).trim();
  const homeScore = hStr !== '' ? Number.parseInt(hStr, 10) : Number.NaN;
  const awayScore = aStr !== '' ? Number.parseInt(aStr, 10) : Number.NaN;
  const hasValidScores = Number.isFinite(homeScore) && Number.isFinite(awayScore);

  const isMinuteString = (val: string) => /^\d{1,3}(\+\d{1,2})?'?$/.test(val);
  const extractMinute = (val: string): number | undefined => {
    const m = val.match(/^(\d{1,3})/);
    if (!m) return undefined;
    const parsed = Number.parseInt(m[1], 10);
    return Number.isFinite(parsed) ? parsed : undefined;
  };

  const explicitLive =
    EXPLICIT_LIVE_STATUSES.has(rawStatus) ||
    isMinuteString(rawStatus) ||
    (!EXPLICIT_FINISHED_STATUSES.has(rawStatus) &&
      !EXPLICIT_NOT_STARTED_STATUSES.has(rawStatus) &&
      (EXPLICIT_LIVE_STATUSES.has(rawProgress) || isMinuteString(rawProgress)));

  if (explicitLive) {
    let livePeriod: string | undefined;
    if (rawStatus === 'HT' || rawStatus === 'HALFTIME' || rawStatus === 'HALF TIME' || rawProgress === 'HT') {
      livePeriod = 'HT';
    } else if (rawStatus === '1H' || rawProgress === '1H') {
      livePeriod = '1H';
    } else if (rawStatus === '2H' || rawProgress === '2H') {
      livePeriod = '2H';
    } else if (rawStatus === 'ET' || rawStatus === 'EXTRA TIME' || rawProgress === 'ET') {
      livePeriod = 'ET';
    } else if (rawStatus === 'PEN' || rawProgress === 'PEN') {
      livePeriod = 'PEN';
    } else {
      livePeriod = 'LIVE';
    }

    const liveMinute = extractMinute(rawProgress) ?? extractMinute(rawStatus);
    return {
      status: 'LIVE',
      score: hasValidScores ? { home: homeScore, away: awayScore } : { home: 0, away: 0 },
      ...(liveMinute !== undefined ? { liveMinute } : {}),
      ...(livePeriod ? { livePeriod } : {}),
    };
  }

  if (EXPLICIT_FINISHED_STATUSES.has(rawStatus)) {
    return {
      status: 'FINISHED',
      score: hasValidScores ? { home: homeScore, away: awayScore } : undefined,
    };
  }

  if (!hasValidScores) {
    return { status: 'UPCOMING' };
  }

  const kickoffMs = parseKickoffUtcMs(ev?.dateEvent || undefined, ev?.strTime || undefined);
  const LIVE_WINDOW_MS = 135 * 60 * 1000; // 2h 15m from scheduled kickoff

  if (kickoffMs !== null) {
    if (nowMs < kickoffMs) {
      return { status: 'UPCOMING' };
    }
    if (nowMs < kickoffMs + LIVE_WINDOW_MS) {
      const elapsedMins = Math.max(1, Math.min(90, Math.floor((nowMs - kickoffMs) / 60000)));
      return {
        status: 'LIVE',
        score: { home: homeScore, away: awayScore },
        liveMinute: elapsedMins,
        livePeriod: elapsedMins <= 45 ? '1H' : elapsedMins <= 60 ? 'HT' : '2H',
      };
    }
    return {
      status: 'FINISHED',
      score: { home: homeScore, away: awayScore },
    };
  }

  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
  if (ev?.dateEvent && String(ev.dateEvent).slice(0, 10) >= todayUtc) {
    return {
      status: 'LIVE',
      score: { home: homeScore, away: awayScore },
      livePeriod: 'LIVE',
    };
  }

  return {
    status: 'FINISHED',
    score: { home: homeScore, away: awayScore },
  };
}

const ADDIS_ABABA_CLUBS = new Set([
  'bunna',
  'electric',
  'saintgeorge',
  'defence',
  'cbe_sa',
  'insurance',
]);

export function resolveAuthoritativeEplVenue(
  homeTeamId: string,
  sportsDbVenue?: string | null,
  existingVenue?: string | null
): string {
  if (homeTeamId === 'halaba') {
    return 'Halaba Stadium, Halaba Kulito';
  }
  if (ADDIS_ABABA_CLUBS.has(homeTeamId)) {
    return 'Addis Ababa Stadium';
  }
  if (homeTeamId === 'hosaena') {
    return existingVenue || 'Abiy Hersamo Stadium, Hossana';
  }
  if (homeTeamId === 'hawassa' || homeTeamId === 'sidama') {
    return 'Hawassa University Stadium';
  }
  if (homeTeamId === 'gamochencha') {
    return existingVenue || 'Arba Minch University Stadium';
  }
  return existingVenue || sportsDbVenue || 'Hawassa University Stadium';
}

export async function fetchOfficialSportsDbStandings(options?: {
  season?: string;
  requireLiveSuccess?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<FetchSportsDbStandingsResult> {
  const season = options?.season || '2026-2027';
  const requireLiveSuccess = Boolean(options?.requireLiveSuccess);
  const doFetch = options?.fetchImpl || fetch;

  const standingsMap = new Map<string, StandingTeamRecord>();
  BASE_EPL_STANDINGS.forEach((fb, idx) => {
    standingsMap.set(fb.teamId, { ...fb, form: [...fb.form], position: idx + 1 });
  });

  let data: any = null;
  let fetchError: string | undefined;

  try {
    const response = await doFetch(
      `https://www.thesportsdb.com/api/v1/json/123/lookuptable.php?l=4959&s=${encodeURIComponent(season)}`
    );
    if (!response.ok) {
      fetchError = `Upstream league feed returned HTTP ${response.status}.`;
    } else {
      data = await parseSafeJson(response);
      if (!data) {
        fetchError = 'Upstream league feed returned a non-JSON response.';
      }
    }
  } catch (err: unknown) {
    fetchError = err instanceof Error ? err.message : 'Network error reaching upstream league feed.';
  }

  const hasLiveTable = Boolean(data && Array.isArray(data.table) && data.table.length > 0);
  if (!hasLiveTable) {
    if (requireLiveSuccess) {
      return {
        ok: false,
        liveFetched: false,
        source: 'Official League Feed',
        standings: [],
        error: fetchError || 'Upstream league feed returned an empty standings table; existing standings preserved.',
      };
    }

    const fallbackList = Array.from(standingsMap.values())
      .filter((t) => t.teamId !== 'diredawa')
      .sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor)
      .slice(0, 18)
      .map((item, idx) => ({ ...item, position: idx + 1 }));

    return {
      ok: true,
      liveFetched: false,
      source: 'Official League Baseline',
      standings: fallbackList,
      error: fetchError,
    };
  }

  // When TheSportsDB free tier truncates lookuptable to Top 5 teams,
  // also pull recent & makeup finished matches beyond BASE_EPL_CUTOFF_DATE so all 18 clubs stay accurate.
  if (data.table.length <= 5) {
    let roundSyncIncomplete = false;
    let roundSyncError: string | undefined;

    try {
      const seenEvents = new Map<string, any>();
      const [seasonRes, pastRes] = await Promise.all([
        fetchSeasonEventsWithCache(season, doFetch),
        fetchPastLeagueEventsWithCache(doFetch),
      ]);

      for (const ev of seasonRes.events) {
        if (ev?.idEvent) seenEvents.set(String(ev.idEvent), ev);
      }
      for (const ev of pastRes.events) {
        if (ev?.idEvent) seenEvents.set(String(ev.idEvent), ev);
      }

      const hasFullSeasonFeed = seasonRes.ok && seasonRes.events.length >= 25;

      if (!hasFullSeasonFeed) {
        if (!pastRes.ok) {
          roundSyncIncomplete = true;
          roundSyncError = pastRes.rateLimited
            ? 'Upstream league feed rate-limited recent matches (HTTP 429).'
            : 'Upstream league feed failed while fetching recent matches.';
        }

        if (!roundSyncIncomplete) {
          let madeRoundNetworkCall = !seasonRes.fromCache || !pastRes.fromCache;

          // Check early rounds with known postponed/makeup fixtures (Rounds 2, 3, 4)
          for (const makeupRound of [2, 3, 4]) {
            if (madeRoundNetworkCall) {
              await sleepMs(120);
            }
            const rResult = await fetchRoundEventsWithCache(makeupRound, season, doFetch);
            if (!rResult.fromCache) {
              madeRoundNetworkCall = true;
            }
            if (!rResult.ok || rResult.rateLimited) {
              roundSyncIncomplete = true;
              roundSyncError = rResult.rateLimited
                ? `Upstream league feed rate-limited Round ${makeupRound} makeup sync (HTTP 429).`
                : `Upstream league feed failed while syncing Round ${makeupRound}.`;
              break;
            }
            for (const ev of rResult.events) {
              if (ev?.idEvent) seenEvents.set(String(ev.idEvent), ev);
            }
          }

          // Inspect Round 10 onward incrementally, stopping as soon as a round has no finished events
          if (!roundSyncIncomplete) {
            for (let r = 10; r <= 34; r++) {
              if (madeRoundNetworkCall) {
                await sleepMs(120);
              }
              const rResult = await fetchRoundEventsWithCache(r, season, doFetch);
              if (!rResult.fromCache) {
                madeRoundNetworkCall = true;
              }
              if (!rResult.ok || rResult.rateLimited) {
                roundSyncIncomplete = true;
                roundSyncError = rResult.rateLimited
                  ? `Upstream league feed rate-limited Round ${r} sync (HTTP 429).`
                  : `Upstream league feed failed while syncing Round ${r}.`;
                break;
              }
              const events = rResult.events;
              let roundHasFinished = false;
              for (const ev of events) {
                if (ev?.idEvent) seenEvents.set(String(ev.idEvent), ev);
                if (parseSportsDbMatchStatus(ev).status === 'FINISHED') {
                  roundHasFinished = true;
                }
              }
              if (!roundHasFinished) break;
            }
          }
        }
      }

      if (roundSyncIncomplete) {
        return {
          ok: false,
          liveFetched: false,
          source: 'Official League Feed',
          standings: [],
          error: roundSyncError || 'Upstream league feed returned incomplete match data; existing standings preserved.',
        };
      }

      const newlyCompletedRaw = Array.from(seenEvents.values())
        .filter((ev: any) => {
          const parsedState = parseSportsDbMatchStatus(ev);
          const eventDate = String(ev.dateEvent || '');
          const evSeason = String(ev.strSeason || season);
          return parsedState.status === 'FINISHED' && evSeason === season && eventDate > BASE_EPL_CUTOFF_DATE;
        })
        .sort((a: any, b: any) => String(a.dateEvent || '').localeCompare(String(b.dateEvent || '')));

      const appliedMatchSigs = new Set<string>();
      for (const ev of newlyCompletedRaw) {
        const homeCId = normalizeEplId(ev.strHomeTeam, ev.idHomeTeam);
        const awayCId = normalizeEplId(ev.strAwayTeam, ev.idAwayTeam);
        const homeScore = Number.parseInt(String(ev.intHomeScore ?? ''), 10);
        const awayScore = Number.parseInt(String(ev.intAwayScore ?? ''), 10);
        if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) continue;

        const sig = `${String(ev.dateEvent || '').slice(0, 10)}::${homeCId}::${awayCId}`;
        if (appliedMatchSigs.has(sig)) continue;
        appliedMatchSigs.add(sig);

        const homeRec = standingsMap.get(homeCId);
        const awayRec = standingsMap.get(awayCId);

        if (homeRec) {
          homeRec.played += 1;
          homeRec.goalsFor += homeScore;
          homeRec.goalsAgainst += awayScore;
          homeRec.goalDifference = homeRec.goalsFor - homeRec.goalsAgainst;
          if (homeScore > awayScore) {
            homeRec.won += 1;
            homeRec.points += 3;
            homeRec.form = [...homeRec.form, 'W' as const].slice(-5);
          } else if (homeScore < awayScore) {
            homeRec.lost += 1;
            homeRec.form = [...homeRec.form, 'L' as const].slice(-5);
          } else {
            homeRec.drawn += 1;
            homeRec.points += 1;
            homeRec.form = [...homeRec.form, 'D' as const].slice(-5);
          }
          if (ev.strHomeTeamBadge && !homeRec.isHalaba && !homeRec.badgeUrl?.includes('/api/club-badge')) {
            homeRec.badgeUrl = toProxiedBadgeUrl(String(ev.strHomeTeamBadge));
          }
        }

        if (awayRec) {
          awayRec.played += 1;
          awayRec.goalsFor += awayScore;
          awayRec.goalsAgainst += homeScore;
          awayRec.goalDifference = awayRec.goalsFor - awayRec.goalsAgainst;
          if (awayScore > homeScore) {
            awayRec.won += 1;
            awayRec.points += 3;
            awayRec.form = [...awayRec.form, 'W' as const].slice(-5);
          } else if (awayScore < homeScore) {
            awayRec.lost += 1;
            awayRec.form = [...awayRec.form, 'L' as const].slice(-5);
          } else {
            awayRec.drawn += 1;
            awayRec.points += 1;
            awayRec.form = [...awayRec.form, 'D' as const].slice(-5);
          }
          if (ev.strAwayTeamBadge && !awayRec.isHalaba && !awayRec.badgeUrl?.includes('/api/club-badge')) {
            awayRec.badgeUrl = toProxiedBadgeUrl(String(ev.strAwayTeamBadge));
          }
        }
      }
    } catch (err: unknown) {
      return {
        ok: false,
        liveFetched: false,
        source: 'Official League Feed',
        standings: [],
        error: err instanceof Error ? err.message : 'Failed to reconcile round matches for standings.',
      };
    }
  }

  // Overlay authoritative live lookuptable rows
  data.table.forEach((item: any) => {
    const canonicalId = normalizeEplId(item.strTeam, item.idTeam);
    if (!canonicalId || canonicalId === 'diredawa') return;
    const isHalaba = canonicalId === 'halaba';
    const formLetters = String(item.strForm || 'DWD')
      .split('')
      .filter((c: string): c is 'W' | 'D' | 'L' => c === 'W' || c === 'D' || c === 'L');

    const existing: StandingTeamRecord = standingsMap.get(canonicalId) || {
      position: 1,
      teamId: canonicalId,
      teamName: item.strTeam || 'Team',
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      goalDifference: 0,
      points: 0,
      form: ['D', 'W', 'D'],
      isHalaba,
      badgeUrl: undefined,
    };

    const parsedGf = Number.parseInt(String(item.intGoalsFor ?? ''), 10);
    const parsedGa = Number.parseInt(String(item.intGoalsAgainst ?? ''), 10);
    const goalsFor = Number.isFinite(parsedGf) ? parsedGf : existing.goalsFor;
    const goalsAgainst = Number.isFinite(parsedGa) ? parsedGa : existing.goalsAgainst;
    const parsedGd = Number.parseInt(String(item.intGoalDifference ?? ''), 10);

    const parsedPlayed = Number.parseInt(String(item.intPlayed ?? ''), 10);
    const parsedWon = Number.parseInt(String(item.intWin ?? ''), 10);
    const parsedDrawn = Number.parseInt(String(item.intDraw ?? ''), 10);
    const parsedLost = Number.parseInt(String(item.intLoss ?? ''), 10);
    const parsedPts = Number.parseInt(String(item.intPoints ?? ''), 10);

    standingsMap.set(canonicalId, {
      ...existing,
      teamId: canonicalId,
      teamName: canonicalizeTeamName(canonicalId, item.strTeam),
      played: Number.isFinite(parsedPlayed) ? parsedPlayed : existing.played,
      won: Number.isFinite(parsedWon) ? parsedWon : existing.won,
      drawn: Number.isFinite(parsedDrawn) ? parsedDrawn : existing.drawn,
      lost: Number.isFinite(parsedLost) ? parsedLost : existing.lost,
      goalsFor,
      goalsAgainst,
      goalDifference: Number.isFinite(parsedGd) ? parsedGd : goalsFor - goalsAgainst,
      points: Number.isFinite(parsedPts) ? parsedPts : existing.points,
      form: formLetters.length > 0 ? formLetters : existing.form,
      isHalaba,
      badgeUrl: isHalaba
        ? existing.badgeUrl
        : item.strBadge
        ? toProxiedBadgeUrl(String(item.strBadge))
        : existing.badgeUrl,
    });
  });

  const list = Array.from(standingsMap.values())
    .filter((t) => t.teamId !== 'diredawa')
    .sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor);

  const rankedStandings = list.slice(0, 18).map((item, idx) => ({
    ...item,
    position: idx + 1,
  }));

  return {
    ok: true,
    liveFetched: true,
    source: `Official EPL Live Feed (${season})`,
    standings: rankedStandings,
  };
}

export interface FixtureTeamInfo {
  id: string;
  name: string;
  isHalaba: boolean;
  logo?: string;
}

export interface MatchFixtureRecord {
  id: string;
  competition: string;
  competitionName: string;
  date: string;
  kickoffTime: string;
  venue: string;
  homeTeam: FixtureTeamInfo;
  awayTeam: FixtureTeamInfo;
  status: 'UPCOMING' | 'LIVE' | 'FINISHED' | 'POSTPONED';
  score?: { home: number; away: number };
  halftimeScore?: { home: number; away: number };
  liveMinute?: number;
  livePeriod?: string;
  scorers?: { player: string; minute: number; team: 'home' | 'away' }[];
  round?: string;
  attendance?: string;
  referee?: string;
  summary?: string;
}

export interface FetchHalabaFixturesResult {
  ok: boolean;
  liveFetched: boolean;
  source: string;
  fixtures: MatchFixtureRecord[];
}

export const HALABA_UPSTREAM_TEAM_ID = '157333';

export const BASELINE_HALABA_MATCHES: MatchFixtureRecord[] = [
  {
    id: 'm-epl-rd1',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2026-10-09',
    kickoffTime: '15:00',
    venue: 'Halaba Stadium, Halaba Kulito',
    homeTeam: { id: 'halaba', name: 'Halaba Ketema', isHalaba: true },
    awayTeam: { id: 'welwalo', name: 'Welwalo Adigrat University', isHalaba: false },
    status: 'FINISHED',
    score: { home: 1, away: 1 },
    halftimeScore: { home: 1, away: 0 },
    round: 'Round 1',
    summary: 'Round 1 opener: Halaba Ketema earned their first Ethiopian Premier League point in a hard-fought 1-1 draw with Welwalo Adigrat University at Halaba Stadium.',
  },
  {
    id: 'm-epl-rd2',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2026-10-16',
    kickoffTime: '15:00',
    venue: 'Halaba Stadium, Halaba Kulito',
    homeTeam: { id: 'halaba', name: 'Halaba Ketema', isHalaba: true },
    awayTeam: { id: 'bahirdar', name: 'Bahir Dar Kenema', isHalaba: false },
    status: 'FINISHED',
    score: { home: 1, away: 0 },
    halftimeScore: { home: 0, away: 0 },
    round: 'Round 2',
    summary: 'Historic Round 2 triumph: Halaba Ketema defeated Bahir Dar Kenema 1-0 at Halaba Stadium to capture their first ever victory in the Ethiopian Premier League.',
  },
  {
    id: 'm-epl-rd3',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2026-10-20',
    kickoffTime: '15:00',
    venue: 'Halaba Stadium, Halaba Kulito',
    homeTeam: { id: 'halaba', name: 'Halaba Ketema', isHalaba: true },
    awayTeam: { id: 'fasil', name: 'Fasil Kenema', isHalaba: false },
    status: 'FINISHED',
    score: { home: 1, away: 1 },
    halftimeScore: { home: 1, away: 0 },
    round: 'Round 3',
    summary: 'Round 3: Halaba Ketema maintained their undefeated home record at Halaba Stadium in an electric 1-1 thriller against Fasil Kenema.',
  },
  {
    id: 'm-epl-rd4',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2026-10-26',
    kickoffTime: '15:00',
    venue: 'Adama Science and Technology University Stadium',
    homeTeam: { id: 'wolaitta', name: 'Wolaitta Dicha', isHalaba: false },
    awayTeam: { id: 'halaba', name: 'Halaba Ketema', isHalaba: true },
    status: 'FINISHED',
    score: { home: 6, away: 0 },
    round: 'Round 4',
    summary: 'Round 4 away trip against Wolaitta Dicha.',
  },
  {
    id: 'm-epl-rd5',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2026-10-30',
    kickoffTime: '15:00',
    venue: 'Halaba Stadium, Halaba Kulito',
    homeTeam: { id: 'halaba', name: 'Halaba Ketema', isHalaba: true },
    awayTeam: { id: 'hosaena', name: 'Hadiya Hosaena', isHalaba: false },
    status: 'FINISHED',
    score: { home: 2, away: 1 },
    round: 'Round 5',
    summary: 'Round 5 victory: The Berberewochu secured a 2-1 win over Hadiya Hosaena at Halaba Stadium.',
  },
  {
    id: 'm-epl-rd6',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2026-11-22',
    kickoffTime: '15:30',
    venue: 'Addis Ababa Stadium',
    homeTeam: { id: 'electric', name: 'Ethio Electric', isHalaba: false },
    awayTeam: { id: 'halaba', name: 'Halaba Ketema', isHalaba: true },
    status: 'FINISHED',
    score: { home: 1, away: 0 },
    round: 'Round 6',
    summary: 'Ethio Electric 1 - 0 Halaba Ketema (November 22, 2026). Tightly contested Round 6 clash at Addis Ababa Stadium.',
  },
  {
    id: 'm-epl-rd7',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2026-11-27',
    kickoffTime: '15:30',
    venue: 'Addis Ababa Stadium',
    homeTeam: { id: 'bunna', name: 'Ethiopian Coffee SC', isHalaba: false },
    awayTeam: { id: 'halaba', name: 'Halaba Ketema', isHalaba: true },
    status: 'FINISHED',
    score: { home: 1, away: 1 },
    scorers: [
      { player: 'Taiba Mbonyumwami', minute: 49, team: 'home' },
      { player: 'Shimekt Gugsa', minute: 55, team: 'away' },
    ],
    round: 'Round 7',
    summary: 'Ethiopian Coffee SC 1 - 1 Halaba Ketema (November 27, 2026). Shimekt Gugsa converted a 55th-minute penalty to earn a valuable point at Addis Ababa Stadium.',
  },
  {
    id: 'm-epl-rd8',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2026-12-06',
    kickoffTime: '15:30',
    venue: 'Addis Ababa Stadium',
    homeTeam: { id: 'saintgeorge', name: 'Saint George SC', isHalaba: false },
    awayTeam: { id: 'halaba', name: 'Halaba Ketema (በርበሬዎቹ)', isHalaba: true },
    status: 'FINISHED',
    score: { home: 1, away: 1 },
    round: 'Round 8',
    summary: 'Saint George SC 1 - 1 Halaba Ketema (2026-12-06) — Ethiopian Premier League Round 8.',
  },
  {
    id: 'm-epl-rd9',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2026-12-11',
    kickoffTime: '15:30',
    venue: 'Addis Ababa Stadium',
    homeTeam: { id: 'cbe_sa', name: 'Ethiopia Nigd Bank (CBE SA)', isHalaba: false },
    awayTeam: { id: 'halaba', name: 'Halaba Ketema (በርበሬዎቹ)', isHalaba: true },
    status: 'FINISHED',
    score: { home: 1, away: 0 },
    round: 'Round 9',
    summary: 'Ethiopia Nigd Bank (CBE SA) 1 - 0 Halaba Ketema (2026-12-11) — Ethiopian Premier League Round 9.',
  },
  {
    id: 'm-epl-rd10',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2026-12-20',
    kickoffTime: '15:30',
    venue: 'Addis Ababa Stadium',
    homeTeam: { id: 'defence', name: 'Mechal (Defence Force)', isHalaba: false },
    awayTeam: { id: 'halaba', name: 'Halaba Ketema (በርበሬዎቹ)', isHalaba: true },
    status: 'FINISHED',
    score: { home: 1, away: 1 },
    round: 'Round 10',
    summary: 'Mechal (Defence Force) 1 - 1 Halaba Ketema (2026-12-20) — Ethiopian Premier League Round 10.',
  },
  {
    id: 'm-epl-rd11',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2026-12-28',
    kickoffTime: '15:30',
    venue: 'Addis Ababa Stadium',
    homeTeam: { id: 'insurance', name: 'Ethiopian Medhin (Insurance)', isHalaba: false },
    awayTeam: { id: 'halaba', name: 'Halaba Ketema (በርበሬዎቹ)', isHalaba: true },
    status: 'UPCOMING',
    round: 'Round 11',
  },
  {
    id: 'm-epl-rd12',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2027-01-01',
    kickoffTime: '16:00',
    venue: 'Halaba Stadium, Halaba Kulito',
    homeTeam: { id: 'halaba', name: 'Halaba Ketema (በርበሬዎቹ)', isHalaba: true },
    awayTeam: { id: 'hawassa', name: 'Hawassa Kenema SC', isHalaba: false },
    status: 'UPCOMING',
    round: 'Round 12',
  },
  {
    id: 'm-epl-rd13',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2027-01-08',
    kickoffTime: '16:00',
    venue: 'Halaba Stadium, Halaba Kulito',
    homeTeam: { id: 'halaba', name: 'Halaba Ketema (በርበሬዎቹ)', isHalaba: true },
    awayTeam: { id: 'gamochencha', name: 'Gamo Chencha', isHalaba: false },
    status: 'UPCOMING',
    round: 'Round 13',
  },
  {
    id: 'm-epl-rd14',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2027-01-15',
    kickoffTime: '16:00',
    venue: 'Halaba Stadium, Halaba Kulito',
    homeTeam: { id: 'halaba', name: 'Halaba Ketema (በርበሬዎቹ)', isHalaba: true },
    awayTeam: { id: 'sidama', name: 'Sidama Coffee SC', isHalaba: false },
    status: 'UPCOMING',
    round: 'Round 14',
  },
  {
    id: 'm-epl-rd15',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2027-01-23',
    kickoffTime: '15:00',
    venue: 'Hawassa University Stadium',
    homeTeam: { id: 'shaggar', name: 'Shaggar City FC', isHalaba: false },
    awayTeam: { id: 'halaba', name: 'Halaba Ketema (በርበሬዎቹ)', isHalaba: true },
    status: 'UPCOMING',
    round: 'Round 15',
  },
  {
    id: 'm-epl-rd16',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2027-01-30',
    kickoffTime: '18:00',
    venue: 'Adama Science and Technology University Stadium',
    homeTeam: { id: 'adama', name: 'Adama Kenema SC', isHalaba: false },
    awayTeam: { id: 'halaba', name: 'Halaba Ketema (በርበሬዎቹ)', isHalaba: true },
    status: 'UPCOMING',
    round: 'Round 16',
  },
  {
    id: 'm-epl-rd17',
    competition: 'ETHIOPIAN_PREMIER_LEAGUE',
    competitionName: 'Ethiopian Premier League',
    date: '2027-02-06',
    kickoffTime: '16:00',
    venue: 'Hawassa University Stadium',
    homeTeam: { id: 'negelle', name: 'Negelle Arsi FC', isHalaba: false },
    awayTeam: { id: 'halaba', name: 'Halaba Ketema (በርበሬዎቹ)', isHalaba: true },
    status: 'UPCOMING',
    round: 'Round 17',
  },
];

function utcTimeToEat(strTime?: string, fallback = '15:00'): string {
  if (!strTime || typeof strTime !== 'string') return fallback;
  const match = strTime.trim().match(/^(\d{2}):(\d{2})/);
  if (!match) return fallback;
  const utcH = Number.parseInt(match[1], 10);
  const m = match[2];
  if (!Number.isFinite(utcH)) return fallback;
  const eatH = (utcH + 3) % 24;
  return `${String(eatH).padStart(2, '0')}:${m}`;
}

export function normalizeHalabaFixtureTeam(name: string, id?: string): FixtureTeamInfo {
  const canonicalId = normalizeEplId(name, id);
  switch (canonicalId) {
    case 'halaba':
      return { id: 'halaba', name: 'Halaba Ketema (በርበሬዎቹ)', isHalaba: true };
    case 'cbe_sa':
      return { id: 'cbe_sa', name: 'Ethiopia Nigd Bank (CBE SA)', isHalaba: false };
    case 'insurance':
      return { id: 'insurance', name: 'Ethiopian Medhin (Insurance)', isHalaba: false };
    case 'adama':
      return { id: 'adama', name: 'Adama Kenema SC', isHalaba: false };
    case 'electric':
      return { id: 'electric', name: 'Ethio Electric', isHalaba: false };
    case 'bahirdar':
      return { id: 'bahirdar', name: 'Bahir Dar Kenema', isHalaba: false };
    case 'fasil':
      return { id: 'fasil', name: 'Fasil Kenema', isHalaba: false };
    case 'bunna':
      return { id: 'bunna', name: 'Ethiopian Coffee SC', isHalaba: false };
    case 'saintgeorge':
      return { id: 'saintgeorge', name: 'Saint George SC', isHalaba: false };
    case 'defence':
      return { id: 'defence', name: 'Mechal (Defence Force)', isHalaba: false };
    case 'welwalo':
      return { id: 'welwalo', name: 'Welwalo Adigrat University', isHalaba: false };
    case 'wolaitta':
      return { id: 'wolaitta', name: 'Wolaitta Dicha', isHalaba: false };
    case 'hosaena':
      return { id: 'hosaena', name: 'Hadiya Hosaena', isHalaba: false };
    case 'gamochencha':
      return { id: 'gamochencha', name: 'Gamo Chencha', isHalaba: false };
    case 'sidama':
      return { id: 'sidama', name: 'Sidama Coffee SC', isHalaba: false };
    case 'hawassa':
      return { id: 'hawassa', name: 'Hawassa Kenema SC', isHalaba: false };
    case 'shaggar':
      return { id: 'shaggar', name: 'Shaggar City FC', isHalaba: false };
    case 'negelle':
      return { id: 'negelle', name: 'Negelle Arsi FC', isHalaba: false };
    default:
      return {
        id: canonicalId || (name || 'team').toLowerCase().replace(/[^a-z0-9]/g, ''),
        name: name || 'Team',
        isHalaba: false,
      };
  }
}

function hasValidFixtureScore(score?: { home?: number; away?: number } | null): boolean {
  return Boolean(
    score &&
      typeof score.home === 'number' &&
      Number.isFinite(score.home) &&
      typeof score.away === 'number' &&
      Number.isFinite(score.away)
  );
}

function extractMatchRoundNumber(match: { id?: string; round?: string }): number | null {
  const roundStr = String(match.round || '').trim();
  const roundMatch = roundStr.match(/(\d+)/);
  if (roundMatch) {
    const parsed = Number.parseInt(roundMatch[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const idMatch = String(match.id || '').match(/^m-epl-rd(\d+)$/i);
  if (idMatch) {
    const parsed = Number.parseInt(idMatch[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function isHalabaEventPayload(e: any): boolean {
  const homeId = String(e?.idHomeTeam || '');
  const awayId = String(e?.idAwayTeam || '');
  const homeName = String(e?.strHomeTeam || '').toLowerCase();
  const awayName = String(e?.strAwayTeam || '').toLowerCase();
  const evName = String(e?.strEvent || '').toLowerCase();
  return (
    homeId === HALABA_UPSTREAM_TEAM_ID ||
    awayId === HALABA_UPSTREAM_TEAM_ID ||
    homeName.includes('halaba') ||
    awayName.includes('halaba') ||
    evName.includes('halaba')
  );
}

function isHalabaFixtureRecord(m: MatchFixtureRecord): boolean {
  return Boolean(
    m.homeTeam?.isHalaba ||
      m.awayTeam?.isHalaba ||
      m.homeTeam?.id === 'halaba' ||
      m.awayTeam?.id === 'halaba' ||
      m.homeTeam?.name?.toLowerCase().includes('halaba') ||
      m.awayTeam?.name?.toLowerCase().includes('halaba')
  );
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const SUPERSEDED_LEGACY_FIXTURES: Record<string, { homeId: string; awayId: string }> = {
  'm-epl-rd10': { homeId: 'insurance', awayId: 'halaba' },
  'm-epl-rd11': { homeId: 'halaba', awayId: 'adama' },
  'm-epl-rd12': { homeId: 'sidama', awayId: 'halaba' },
  'm-epl-rd13': { homeId: 'halaba', awayId: 'hawassa' },
  'm-epl-rd14': { homeId: 'defence', awayId: 'halaba' },
  'm-epl-rd15': { homeId: 'halaba', awayId: 'shaggar' },
  'm-epl-rd16': { homeId: 'negelle', awayId: 'halaba' },
  'm-epl-rd17': { homeId: 'halaba', awayId: 'gamochencha' },
};

/**
 * Identifies pre-correction legacy fixture seeds that are still UPCOMING without scores.
 * Legitimate FINISHED/LIVE/POSTPONED records, scored matches, and admin edits with
 * updated opponents are never treated as superseded.
 */
export function isSupersededLegacyFixture(match: MatchFixtureRecord): boolean {
  const legacy = SUPERSEDED_LEGACY_FIXTURES[match.id];
  if (!legacy) return false;
  if (match.status === 'FINISHED' || match.status === 'LIVE' || match.status === 'POSTPONED') {
    return false;
  }
  if (hasValidFixtureScore(match.score)) {
    return false;
  }
  const homeId = normalizeEplId(match.homeTeam?.name || '', match.homeTeam?.id);
  const awayId = normalizeEplId(match.awayTeam?.name || '', match.awayTeam?.id);
  return homeId === legacy.homeId && awayId === legacy.awayId;
}

export async function fetchOfficialHalabaFixtures(options?: {
  season?: string;
  nowMs?: number;
  fetchImpl?: typeof fetch;
  seedMatches?: MatchFixtureRecord[];
}): Promise<FetchHalabaFixturesResult> {
  const season = options?.season || '2026-2027';
  const nowMs = options?.nowMs ?? Date.now();
  const doFetch = options?.fetchImpl || fetch;

  const fixturesMap = new Map<string, MatchFixtureRecord>();
  BASELINE_HALABA_MATCHES.forEach((m) => fixturesMap.set(m.id, { ...m }));

  // Merge any pre-existing seed matches (e.g. D1 rows or warm in-memory cache)
  if (Array.isArray(options?.seedMatches)) {
    for (const seed of options.seedMatches) {
      if (!seed || !seed.id || !isHalabaFixtureRecord(seed)) continue;
      if (isSupersededLegacyFixture(seed)) continue;
      const existing = fixturesMap.get(seed.id);
      if (!existing) {
        fixturesMap.set(seed.id, { ...seed });
        continue;
      }
      const seedFinishedWithScore = seed.status === 'FINISHED' && hasValidFixtureScore(seed.score);
      const existingFinishedWithScore = existing.status === 'FINISHED' && hasValidFixtureScore(existing.score);
      if (existingFinishedWithScore && !seedFinishedWithScore) {
        fixturesMap.set(seed.id, {
          ...existing,
          scorers: existing.scorers && existing.scorers.length > 0 ? existing.scorers : seed.scorers,
          halftimeScore: existing.halftimeScore ?? seed.halftimeScore,
          attendance: existing.attendance || seed.attendance,
          referee: existing.referee || seed.referee,
          summary: existing.summary || seed.summary,
        });
        continue;
      }
      fixturesMap.set(seed.id, {
        ...existing,
        ...seed,
        scorers: seed.scorers && seed.scorers.length > 0 ? seed.scorers : existing.scorers,
        halftimeScore: seed.halftimeScore ?? existing.halftimeScore,
        attendance: seed.attendance || existing.attendance,
        referee: seed.referee || existing.referee,
        summary: seed.summary || existing.summary,
      });
    }
  }

  let liveFixturesFetched = false;
  const directlyFinishedRounds = new Set<number>();
  let nextRoundNum: number | null = null;

  const mergeSportsDbEvent = (e: any): number | null => {
    const roundNum = e?.intRound ? Number.parseInt(String(e.intRound), 10) : NaN;
    const validRound = Number.isFinite(roundNum) && roundNum > 0 ? roundNum : null;
    const matchKey = validRound ? `m-epl-rd${validRound}` : `m-ev-${e.idEvent}`;
    const existing = fixturesMap.get(matchKey);

    const homeTeam = normalizeHalabaFixtureTeam(String(e.strHomeTeam || ''), e.idHomeTeam);
    const awayTeam = normalizeHalabaFixtureTeam(String(e.strAwayTeam || ''), e.idAwayTeam);

    const parsedState = parseSportsDbMatchStatus(e, nowMs);
    const teamsChanged = Boolean(
      existing &&
        (normalizeEplId(existing.homeTeam?.name || '', existing.homeTeam?.id) !== homeTeam.id ||
          normalizeEplId(existing.awayTeam?.name || '', existing.awayTeam?.id) !== awayTeam.id)
    );
    const authoritativeVenue = resolveAuthoritativeEplVenue(
      homeTeam.id,
      e.strVenue,
      existing && !teamsChanged ? existing.venue : undefined
    );
    const matchDate = String(e.dateEvent || existing?.date || '');

    const transitionedToFinished =
      parsedState.status === 'FINISHED' &&
      existing?.status !== 'FINISHED' &&
      hasValidFixtureScore(parsedState.score);

    const generatedSummary =
      parsedState.status === 'FINISHED' && hasValidFixtureScore(parsedState.score)
        ? `${homeTeam.name.replace(' (በርበሬዎቹ)', '')} ${parsedState.score!.home} - ${parsedState.score!.away} ${awayTeam.name.replace(' (በርበሬዎቹ)', '')}${matchDate ? ` (${matchDate})` : ''} — Ethiopian Premier League${validRound ? ` Round ${validRound}` : ''}.`
        : `${homeTeam.name} vs ${awayTeam.name} in Ethiopian Premier League${validRound ? ` Round ${validRound}` : ''}`;

    const mergedSummary =
      transitionedToFinished || teamsChanged
        ? generatedSummary
        : existing?.summary || generatedSummary;

    fixturesMap.set(matchKey, {
      ...(existing || {}),
      id: matchKey,
      competition: 'ETHIOPIAN_PREMIER_LEAGUE',
      competitionName: String(e.strLeague || existing?.competitionName || 'Ethiopian Premier League'),
      date: matchDate,
      kickoffTime: utcTimeToEat(e.strTime, existing?.kickoffTime || '15:00'),
      venue: authoritativeVenue,
      homeTeam: {
        ...homeTeam,
        logo: e.strHomeTeamBadge
          ? toProxiedBadgeUrl(String(e.strHomeTeamBadge))
          : toProxiedBadgeUrl(existing?.homeTeam?.logo),
      },
      awayTeam: {
        ...awayTeam,
        logo: e.strAwayTeamBadge
          ? toProxiedBadgeUrl(String(e.strAwayTeamBadge))
          : toProxiedBadgeUrl(existing?.awayTeam?.logo),
      },
      status: parsedState.status,
      ...(parsedState.score ? { score: parsedState.score } : {}),
      ...(existing?.halftimeScore ? { halftimeScore: existing.halftimeScore } : {}),
      ...(parsedState.liveMinute !== undefined ? { liveMinute: parsedState.liveMinute } : {}),
      ...(parsedState.livePeriod ? { livePeriod: parsedState.livePeriod } : {}),
      ...(existing?.scorers ? { scorers: existing.scorers } : {}),
      ...(existing?.attendance ? { attendance: existing.attendance } : {}),
      ...(existing?.referee ? { referee: existing.referee } : {}),
      round: validRound ? `Round ${validRound}` : existing?.round,
      summary: mergedSummary,
    });

    if (validRound !== null && parsedState.status === 'FINISHED' && hasValidFixtureScore(parsedState.score)) {
      directlyFinishedRounds.add(validRound);
    }

    return validRound;
  };

  try {
    // Step 1: Parallel fetch of next match, last match, and recent finished league matches
    const [nextRes, lastRes, pastLeagueRes] = await Promise.allSettled([
      doFetch(`https://www.thesportsdb.com/api/v1/json/123/eventsnext.php?id=${HALABA_UPSTREAM_TEAM_ID}`).then(
        parseSafeJson
      ),
      doFetch(`https://www.thesportsdb.com/api/v1/json/123/eventslast.php?id=${HALABA_UPSTREAM_TEAM_ID}`).then(
        parseSafeJson
      ),
      doFetch('https://www.thesportsdb.com/api/v1/json/123/eventspastleague.php?id=4959').then(parseSafeJson),
    ]);

    const step1Events = new Map<string, any>();

    if (nextRes.status === 'fulfilled' && Array.isArray(nextRes.value?.events)) {
      for (const ev of nextRes.value.events) {
        if (!ev?.idEvent || !isHalabaEventPayload(ev)) continue;
        step1Events.set(String(ev.idEvent), ev);
        const evSeason = String(ev.strSeason || season);
        const rNum = ev.intRound ? Number.parseInt(String(ev.intRound), 10) : NaN;
        if (evSeason === season && Number.isFinite(rNum) && rNum > 0) {
          nextRoundNum = nextRoundNum === null ? rNum : Math.min(nextRoundNum, rNum);
        }
      }
    }

    if (lastRes.status === 'fulfilled' && Array.isArray(lastRes.value?.results)) {
      for (const ev of lastRes.value.results) {
        if (!ev?.idEvent || !isHalabaEventPayload(ev)) continue;
        step1Events.set(String(ev.idEvent), ev);
      }
    }

    if (pastLeagueRes.status === 'fulfilled' && Array.isArray(pastLeagueRes.value?.events)) {
      for (const ev of pastLeagueRes.value.events) {
        if (!ev?.idEvent || !isHalabaEventPayload(ev)) continue;
        const evSeason = String(ev.strSeason || season);
        if (evSeason === season) {
          step1Events.set(String(ev.idEvent), ev);
        }
      }
    }

    if (step1Events.size > 0) {
      liveFixturesFetched = true;
      for (const ev of step1Events.values()) {
        mergeSportsDbEvent(ev);
      }
    }

    // Step 2: Automatically detect any un-finished rounds whose date is due/past or between
    // the latest completed round and nextRoundNum (so completed rounds like Round 8, 9, 10...
    // are ALWAYS synced even when upstream eventslast/eventspastleague truncate or lag).
    const todayIso = new Date(nowMs).toISOString().slice(0, 10);
    const cutoffIso = new Date(nowMs + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    let highestFinishedRound = 0;
    let highestKnownRound = 0;
    const finishedRoundSet = new Set<number>();

    for (const m of fixturesMap.values()) {
      const rNum = extractMatchRoundNumber(m);
      if (rNum === null) continue;
      if (rNum > highestKnownRound) highestKnownRound = rNum;
      if (m.status === 'FINISHED' && hasValidFixtureScore(m.score)) {
        finishedRoundSet.add(rNum);
        if (rNum > highestFinishedRound) highestFinishedRound = rNum;
      }
    }

    const candidateRounds = new Set<number>();

    for (const m of fixturesMap.values()) {
      const rNum = extractMatchRoundNumber(m);
      if (rNum === null || finishedRoundSet.has(rNum)) continue;
      if (m.status === 'LIVE' || !m.date || m.date <= cutoffIso) {
        candidateRounds.add(rNum);
      }
    }

    if (nextRoundNum !== null) {
      const startRound = Math.max(8, highestFinishedRound + 1);
      for (let r = startRound; r < nextRoundNum; r++) {
        if (!finishedRoundSet.has(r)) {
          candidateRounds.add(r);
        }
      }
      const nextFixture = fixturesMap.get(`m-epl-rd${nextRoundNum}`);
      if (!finishedRoundSet.has(nextRoundNum) && (!nextFixture || nextFixture.date <= todayIso)) {
        candidateRounds.add(nextRoundNum);
      }
      // Also probe upcoming rounds after nextRoundNum so future fixtures stay aligned
      // with the live league schedule even if baseline or D1 seeds are outdated.
      const maxUpcomingProbe = Math.min(34, Math.max(highestKnownRound, nextRoundNum + 6));
      for (let r = nextRoundNum + 1; r <= maxUpcomingProbe; r++) {
        if (!finishedRoundSet.has(r)) {
          candidateRounds.add(r);
        }
      }
    } else if (highestFinishedRound + 1 <= 34) {
      // Upstream eventsnext returned nothing: inspect the next un-finished round(s)
      const nextProbe = Math.max(8, highestFinishedRound + 1);
      candidateRounds.add(nextProbe);
    }

    for (const r of directlyFinishedRounds) {
      candidateRounds.delete(r);
    }

    // Prioritize most recent rounds first (descending) so Latest Result is always updated first,
    // followed by upcoming rounds in ascending order so schedule updates propagate cleanly.
    const orderedRecentRounds = Array.from(candidateRounds)
      .filter((r) => (nextRoundNum !== null ? r <= nextRoundNum : r <= highestKnownRound))
      .sort((a, b) => b - a);
    const orderedUpcomingRounds = Array.from(candidateRounds)
      .filter((r) => (nextRoundNum !== null ? r > nextRoundNum : r > highestKnownRound))
      .sort((a, b) => a - b);

    const roundsQueue = [...orderedRecentRounds, ...orderedUpcomingRounds].slice(0, 8);

    let madeUpstreamCall = false;
    for (const r of roundsQueue) {
      if (madeUpstreamCall) {
        await sleepMs(120);
      }
      const roundRes = await fetchRoundEventsWithCache(r, season, doFetch, nowMs);
      if (!roundRes.fromCache) {
        madeUpstreamCall = true;
      }
      if (roundRes.rateLimited) {
        break;
      }

      const halabaRoundEvents = roundRes.events.filter((ev: any) => isHalabaEventPayload(ev));
      if (halabaRoundEvents.length > 0) {
        liveFixturesFetched = true;
        halabaRoundEvents.forEach((ev: any) => mergeSportsDbEvent(ev));
      } else if (
        roundRes.events.length === 0 &&
        (nextRoundNum !== null ? r > nextRoundNum : r > highestKnownRound)
      ) {
        // Stop probing higher future rounds once upstream returns no events
        break;
      }
    }
  } catch (err: unknown) {
    console.warn('[League Fixtures Fetch Notice]:', err instanceof Error ? err.message : err);
  }

  const allHalabaFixtures = Array.from(fixturesMap.values()).filter(isHalabaFixtureRecord);
  allHalabaFixtures.sort((a, b) => {
    const dateDiff = new Date(a.date).getTime() - new Date(b.date).getTime();
    if (Number.isFinite(dateDiff) && dateDiff !== 0) return dateDiff;
    return (extractMatchRoundNumber(a) ?? 999) - (extractMatchRoundNumber(b) ?? 999);
  });

  return {
    ok: true,
    liveFetched: liveFixturesFetched,
    source: liveFixturesFetched ? 'Official League Live Feed' : 'Official League Baseline',
    fixtures: allHalabaFixtures,
  };
}
