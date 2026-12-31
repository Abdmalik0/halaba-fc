/** Fixtures store local East Africa Time (EAT, UTC+3) in 24-hour notation. */
export function formatEthiopianKickoff(timeStr: string | undefined, language: 'en' | 'am' | 'om'): string {
  if (!timeStr) return 'TBD';
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return timeStr;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return timeStr;
  const localHour = ((hour + 6) % 12) || 12;
  const daytime = hour >= 6 && hour < 18;
  const period = language === 'am' ? (daytime ? 'ቀን' : 'ሌሊት') :
    language === 'om' ? (daytime ? 'guyyaa' : 'halkan') : (daytime ? 'day' : 'night');
  const label = language === 'am' ? 'የኢትዮጵያ ሰዓት' :
    language === 'om' ? 'sa’aatii Itoophiyaa' : 'Ethiopian time';
  return `${localHour}:${match[2]} ${period} (${label})`;
}
