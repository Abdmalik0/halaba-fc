/** Public venue confidence: preserve stored/admin data, never silently invent a stadium.
 * Exact legacy seed values below lack independent confirmation or have conflicting sources.
 * Round 4 is independently verified by ENA and Pan Africa Football (26–27 Oct 2026).
 * The league programme and Soccer Ethiopia confirm other Halaba rounds 1–3, 5–12.
 * No future venue is inferred from the home team. Different stored values are untouched.
 */
export const VENUE_TBC = 'Venue to be confirmed';
export const VENUE_UNVERIFIED = 'Venue unverified';

type VenueMatch = {
  id: string;
  competition?: string;
  date: string;
  homeTeam?: { id?: string };
  awayTeam?: { id?: string };
  status?: string;
  venue?: string | null;
  summary?: string | null;
};

const UNVERIFIED_LEGACY_SEEDS: Record<string, [string, string, string, string]> = {
  'm-epl-rd13': ['2027-01-08', 'halaba', 'gamochencha', 'Halaba Stadium, Halaba Kulito'],
  'm-epl-rd14': ['2027-01-15', 'halaba', 'sidama', 'Halaba Stadium, Halaba Kulito'],
  'm-epl-rd15': ['2027-01-23', 'shaggar', 'halaba', 'Hawassa University Stadium'],
  'm-epl-rd16': ['2027-01-30', 'adama', 'halaba', 'Adama Science and Technology University Stadium'],
  'm-epl-rd17': ['2027-02-06', 'negelle', 'halaba', 'Hawassa University Stadium'],
};

function isExactEplMatch(m: VenueMatch, id: string, date: string, home: string, away: string): boolean {
  return m.competition === 'ETHIOPIAN_PREMIER_LEAGUE' &&
    m.id === id && m.date === date && m.homeTeam?.id === home && m.awayTeam?.id === away;
}

/** Only replace the known legacy Round 4 value; preserve distinct admin-entered venues.
 * https://www.ena.et/web/amh/w/amh_9819201
 * https://panafricafootball.com/article/ethiopian-premier-league-mechal-top
 */
export function correctKnownHistoricalVenue(m: VenueMatch): string | null | undefined {
  const venue = m.venue?.trim();
  if (m.status === 'FINISHED' && isExactEplMatch(m, 'm-epl-rd4', '2026-10-26', 'wolaitta', 'halaba') &&
      (!venue || venue === VENUE_TBC || venue === VENUE_UNVERIFIED ||
       venue === 'Adama Science and Technology University Stadium')) {
    return 'Hawassa University Stadium';
  }
  return m.venue;
}

export function publicMatchVenue(m: VenueMatch): string {
  const venue = correctKnownHistoricalVenue(m)?.trim();
  const legacy = UNVERIFIED_LEGACY_SEEDS[m.id];
  if (!venue || venue === VENUE_TBC || venue === VENUE_UNVERIFIED ||
      (legacy && isExactEplMatch(m, m.id, legacy[0], legacy[1], legacy[2]) && venue === legacy[3])) {
    return m.status === 'FINISHED' ? VENUE_UNVERIFIED : VENUE_TBC;
  }
  return venue;
}

export function publicMatchSummary(m: VenueMatch): string {
  const summary = m.summary || '';
  if (isExactEplMatch(m, 'm-epl-rd7', '2026-11-27', 'bunna', 'halaba') &&
      summary === 'Round 7: Halaba Ketema travel to Hawassa University Stadium to face Ethiopian Coffee SC (Bunna).' &&
      m.venue === 'Addis Ababa Stadium') {
    return 'Round 7: Halaba Ketema travelled to Addis Ababa Stadium to face Ethiopian Coffee SC (Bunna).';
  }
  if (isExactEplMatch(m, 'm-epl-rd4', '2026-10-26', 'wolaitta', 'halaba') &&
      (summary === 'Round 4 away trip against Wolaitta Dicha at Adama Science and Technology Stadium.' ||
       summary === 'Round 4 away trip against Wolaitta Dicha.') &&
      publicMatchVenue(m) === 'Hawassa University Stadium') {
    return 'Round 4 away trip against Wolaitta Dicha at Hawassa University Stadium.';
  }
  return summary;
}
