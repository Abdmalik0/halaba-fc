/**
 * Cloudflare Pages Function: /api/fixtures/live
 * Fetches official Halaba City FC fixtures and results from the upstream league feed
 * (Ethiopian Premier League, Season 2026-2027).
 * Strictly filters and delivers ONLY fixtures and results involving Halaba City FC.
 */

import { PagesContext, ensureDb, safeJsonParse } from '../../../cf-lib/d1';
import { VENUE_TBC, publicMatchSummary, correctKnownHistoricalVenue } from '../../../cf-lib/matchVenues';
import { withPublicEdgeCache } from '../../../cf-lib/cache';
import { enforceApiRateLimit } from '../../../cf-lib/rateLimit';
import {
  fetchOfficialHalabaFixtures,
  isSupersededLegacyFixture,
  MatchFixtureRecord,
  toProxiedBadgeUrl,
} from '../../../cf-lib/sportsdb';

const LIVE_FIXTURES_CACHE_CONTROL = 'public, max-age=45, s-maxage=90, stale-while-revalidate=180';

// In-isolate cache (3-minute default TTL, 30-second TTL while a match is LIVE)
let cachedHalabaFixtures: MatchFixtureRecord[] | null = null;
let lastFixturesSyncTime = 0;

async function readD1SeedMatches(context?: PagesContext): Promise<MatchFixtureRecord[]> {
  try {
    const db = ensureDb(context?.env);
    if (!db) return [];
    const res = await db
      .prepare(
        `SELECT id, competition, competition_name, match_date, kickoff_time, venue,
                home_team_json, away_team_json, status, score_json, halftime_score_json,
                round, attendance, referee, scorers_json, summary
         FROM matches
         WHERE id LIKE 'm-epl-rd%'
         ORDER BY match_date ASC
         LIMIT 40`
      )
      .all<Record<string, unknown>>();

    const rows = res.results || [];
    const seeded: MatchFixtureRecord[] = [];
    for (const row of rows) {
      const homeTeam = safeJsonParse<MatchFixtureRecord['homeTeam']>(row.home_team_json, {
        id: 'halaba',
        name: 'Halaba Ketema',
        isHalaba: true,
      });
      const awayTeam = safeJsonParse<MatchFixtureRecord['awayTeam']>(row.away_team_json, {
        id: 'away',
        name: 'Away Team',
        isHalaba: false,
      });
      if (homeTeam.logo) homeTeam.logo = toProxiedBadgeUrl(homeTeam.logo);
      if (awayTeam.logo) awayTeam.logo = toProxiedBadgeUrl(awayTeam.logo);

      const score = safeJsonParse<MatchFixtureRecord['score']>(row.score_json, undefined);
      const halftimeScore = safeJsonParse<MatchFixtureRecord['halftimeScore']>(
        row.halftime_score_json,
        undefined
      );
      const scorers = safeJsonParse<MatchFixtureRecord['scorers']>(row.scorers_json, undefined);
      const statusRaw = String(row.status || 'UPCOMING').toUpperCase();
      const status: MatchFixtureRecord['status'] =
        statusRaw === 'FINISHED' || statusRaw === 'LIVE' || statusRaw === 'POSTPONED'
          ? statusRaw
          : 'UPCOMING';

      const seedRecord: MatchFixtureRecord = {
        id: String(row.id || ''),
        competition: String(row.competition || 'ETHIOPIAN_PREMIER_LEAGUE'),
        competitionName: String(row.competition_name || 'Ethiopian Premier League'),
        date: String(row.match_date || ''),
        kickoffTime: String(row.kickoff_time || '15:00'),
        venue: String(row.venue || VENUE_TBC),
        homeTeam,
        awayTeam,
        status,
        ...(score ? { score } : {}),
        ...(halftimeScore ? { halftimeScore } : {}),
        ...(Array.isArray(scorers) ? { scorers } : {}),
        ...(row.round ? { round: String(row.round) } : {}),
        ...(row.attendance ? { attendance: String(row.attendance) } : {}),
        ...(row.referee ? { referee: String(row.referee) } : {}),
        ...(row.summary ? { summary: String(row.summary) } : {}),
      };
      if (!isSupersededLegacyFixture(seedRecord)) {
        seeded.push({ ...seedRecord, venue: correctKnownHistoricalVenue(seedRecord) || VENUE_TBC, ...(seedRecord.summary ? { summary: publicMatchSummary(seedRecord) } : {}) });
      }
    }
    return seeded;
  } catch {
    return [];
  }
}

async function produceLiveFixturesResponse(
  bypassCache: boolean,
  context?: PagesContext
): Promise<Response> {
  const jsonHeaders = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': LIVE_FIXTURES_CACHE_CONTROL,
    'X-Content-Type-Options': 'nosniff',
  };

  try {
    const now = Date.now();
    const hasLiveCached = Boolean(cachedHalabaFixtures?.some((m) => m.status === 'LIVE'));
    const cacheTtlMs = hasLiveCached ? 30000 : 180000;
    if (!bypassCache && cachedHalabaFixtures && cachedHalabaFixtures.length > 0 && now - lastFixturesSyncTime < cacheTtlMs) {
      return new Response(
        JSON.stringify({
          success: true,
          source: 'Official League Feed (Cached)',
          season: '2026-2027',
          league: 'Ethiopian Premier League',
          count: cachedHalabaFixtures.length,
          fixtures: cachedHalabaFixtures,
        }),
        { status: 200, headers: jsonHeaders }
      );
    }

    const d1Seeds = await readD1SeedMatches(context);
    const seedMatches =
      d1Seeds.length > 0
        ? d1Seeds
        : cachedHalabaFixtures && cachedHalabaFixtures.length > 0
        ? cachedHalabaFixtures
        : undefined;

    const result = await fetchOfficialHalabaFixtures({
      season: '2026-2027',
      nowMs: now,
      seedMatches,
    });

    if (!result.liveFetched && cachedHalabaFixtures && cachedHalabaFixtures.length > 0) {
      return new Response(
        JSON.stringify({
          success: true,
          liveFetched: false,
          source: 'Official League Feed (Cached)',
          season: '2026-2027',
          league: 'Ethiopian Premier League',
          count: cachedHalabaFixtures.length,
          fixtures: cachedHalabaFixtures,
        }),
        { status: 200, headers: jsonHeaders }
      );
    }

    if (result.liveFetched || !cachedHalabaFixtures || cachedHalabaFixtures.length === 0) {
      cachedHalabaFixtures = result.fixtures;
      lastFixturesSyncTime = Date.now();
    }

    return new Response(
      JSON.stringify({
        success: true,
        liveFetched: result.liveFetched,
        source: result.source,
        season: '2026-2027',
        league: 'Ethiopian Premier League',
        count: result.fixtures.length,
        fixtures: result.fixtures,
      }),
      { status: 200, headers: jsonHeaders }
    );
  } catch (err: any) {
    console.warn('[Error in /api/fixtures/live]:', err?.message || err);
    if (cachedHalabaFixtures && cachedHalabaFixtures.length > 0) {
      return new Response(
        JSON.stringify({
          success: true,
          source: 'Official League Feed (Cached)',
          season: '2026-2027',
          league: 'Ethiopian Premier League',
          count: cachedHalabaFixtures.length,
          fixtures: cachedHalabaFixtures,
        }),
        { status: 200, headers: jsonHeaders }
      );
    }
    return new Response(
      JSON.stringify({
        success: false,
        error: 'Failed to sync Halaba fixtures from live feed',
      }),
      { status: 500, headers: { ...jsonHeaders, 'Cache-Control': 'no-store' } }
    );
  }
}

export async function onRequestGet(context?: PagesContext): Promise<Response> {
  if (context?.request) {
    const rateLimited = enforceApiRateLimit(context.request, 'fixtures-live', 120, 60_000, {
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    });
    if (rateLimited) return rateLimited;
  }

  const url = context?.request ? new URL(context.request.url) : null;
  const bypassCache = url?.searchParams.get('refresh') === '1';

  if (context?.request) {
    const canonicalUrl = `${url!.origin}/api/fixtures/live`;
    const { response } = await withPublicEdgeCache(
      {
        request: context.request,
        cacheControl: LIVE_FIXTURES_CACHE_CONTROL,
        bypassCache,
        cacheKeyUrl: canonicalUrl,
      },
      () => produceLiveFixturesResponse(bypassCache, context)
    );
    return response;
  }

  return produceLiveFixturesResponse(bypassCache, context);
}

export const onRequest = onRequestGet;
