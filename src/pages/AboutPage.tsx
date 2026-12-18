import React, { useMemo, useState } from 'react';
import { useClub } from '../context/ClubContext';
import { HalabaCrest } from '../components/HalabaCrest';
import { ClubImages } from '../assets/images';
import { Player, StaffMember } from '../types';
import {
  Trophy,
  History,
  Shield,
  Target,
  Flame,
  Search,
  X,
} from 'lucide-react';
import {
  getLocalizedPersonName,
  getLocalizedPosition,
  getLocalizedRole,
  getLocalizedDepartment,
} from '../utils/localization';

const POSITION_ORDER: Array<'Goalkeeper' | 'Defender' | 'Midfielder' | 'Forward'> = [
  'Goalkeeper',
  'Defender',
  'Midfielder',
  'Forward',
];

const POSITION_ACCENT: Record<string, string> = {
  Goalkeeper: 'text-amber-400 border-amber-500/30 bg-amber-500/10',
  Defender: 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10',
  Midfielder: 'text-red-400 border-red-500/30 bg-red-500/10',
  Forward: 'text-white border-red-500/40 bg-red-600/20',
};

function getInitials(name: string): string {
  const parts = name
    .replace(/^Dr\.\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'HC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function localizeNationality(nationality: string | undefined, lang: 'en' | 'am' | 'om'): string {
  const nat = (nationality || 'Ethiopian').trim();
  const map: Record<string, { en: string; am: string; om: string }> = {
    Ethiopian: { en: 'Ethiopian', am: 'ኢትዮጵያዊ', om: 'Itoophiyaa' },
    Ivorian: { en: 'Ivorian', am: 'አይቮሪኮስታዊ', om: 'Aayivoorii Koost' },
    Ghanaian: { en: 'Ghanaian', am: 'ጋናዊ', om: 'Gaanaa' },
    Senegalese: { en: 'Senegalese', am: 'ሴኔጋላዊ', om: 'Senegaal' },
  };
  return map[nat]?.[lang] || nat;
}

export const AboutPage: React.FC = () => {
  const { t, language, clubInfo, players, staff } = useClub();
  const [squadFilter, setSquadFilter] = useState<string>('ALL');
  const [squadQuery, setSquadQuery] = useState<string>('');

  const normalizedQuery = squadQuery.trim().toLowerCase();

  const positionCounts = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: players.length,
      Goalkeeper: 0,
      Defender: 0,
      Midfielder: 0,
      Forward: 0,
    };
    for (const p of players) {
      if (counts[p.position] !== undefined) {
        counts[p.position] += 1;
      }
    }
    return counts;
  }, [players]);

  const filteredPlayers = useMemo(() => {
    return players
      .filter((p) => {
        if (squadFilter !== 'ALL' && p.position !== squadFilter) return false;
        if (!normalizedQuery) return true;
        const localized = getLocalizedPersonName(p.name, language).toLowerCase();
        return (
          p.name.toLowerCase().includes(normalizedQuery) ||
          localized.includes(normalizedQuery) ||
          String(p.number).includes(normalizedQuery.replace('#', ''))
        );
      })
      .sort((a, b) => a.number - b.number);
  }, [players, squadFilter, normalizedQuery, language]);

  const groupedPlayers = useMemo(() => {
    return POSITION_ORDER.map((pos) => ({
      position: pos,
      items: filteredPlayers.filter((p) => p.position === pos),
    })).filter((group) => group.items.length > 0);
  }, [filteredPlayers]);

  // Prioritize Head Coach Khalid Mohammed and Club President in featured row
  const { featuredStaff, supportingStaff } = useMemo(() => {
    const sorted = [...staff].sort((a, b) => {
      const rank = (m: StaffMember) => {
        const r = (m.role || '').toLowerCase();
        if (r.includes('head coach')) return 0;
        if (r.includes('president')) return 1;
        if (r.includes('assistant coach')) return 2;
        if (r.includes('goalkeeping')) return 3;
        if (r.includes('academy')) return 4;
        return 5;
      };
      return rank(a) - rank(b);
    });
    return {
      featuredStaff: sorted.slice(0, 2),
      supportingStaff: sorted.slice(2),
    };
  }, [staff]);

  const stadiumDisplayTitle = useMemo(() => {
    if (language === 'en' && clubInfo?.stadium?.name) {
      return `Home Ground: ${clubInfo.stadium.name}`;
    }
    return t.stadiumTitle;
  }, [language, clubInfo?.stadium?.name, t.stadiumTitle]);

  const turfDisplayValue = useMemo(() => {
    if (language === 'en') {
      const surface = (clubInfo?.stadium?.surface || '').trim();
      if (surface && surface !== 'Natural Grass') return surface;
    }
    return t.naturalGrass;
  }, [language, clubInfo?.stadium?.surface, t.naturalGrass]);

  const renderPlayerCard = (player: Player) => {
    const displayName = getLocalizedPersonName(player.name, language);
    const displayPosition = getLocalizedPosition(player.position, language);
    const displayNationality = localizeNationality(player.nationality, language);
    const numStyle = POSITION_ACCENT[player.position] || 'text-white border-neutral-700 bg-neutral-800';

    return (
      <article
        key={player.id}
        className="group bg-neutral-900/95 border border-neutral-800 hover:border-red-600/60 rounded-2xl p-5 flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 shadow-lg"
      >
        <div className="flex items-start justify-between gap-3">
          <div
            className={`w-12 h-12 rounded-xl border flex items-center justify-center font-sports font-black text-2xl tabular-nums shrink-0 transition-transform duration-200 group-hover:scale-105 ${numStyle}`}
          >
            {player.number}
          </div>

          <div className="text-right min-w-0">
            {player.isCaptain && (
              <span className="block text-xs font-semibold text-amber-400 tracking-wide">
                ★ {t.captain}
              </span>
            )}
            <span className="text-xs font-medium text-neutral-400">
              {displayNationality}
            </span>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-neutral-800/80">
          <h4 className="font-bold text-lg text-white group-hover:text-red-400 transition-colors leading-snug truncate">
            {displayName}
          </h4>
          <p className="text-xs text-emerald-400/90 font-medium mt-1">
            {displayPosition}
            <span className="text-neutral-600 mx-1.5" aria-hidden="true">·</span>
            <span className="text-neutral-400 font-mono tabular-nums">#{player.number}</span>
          </p>
        </div>
      </article>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-16">
      {/* 1. Header Banner */}
      <div className="bg-gradient-to-r from-neutral-900 via-neutral-900 to-neutral-950 p-6 sm:p-10 rounded-3xl border border-neutral-800 shadow-xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8 space-y-4">
            <p className="text-xs font-bold uppercase tracking-widest text-red-400">
              {t.heritageBadge}
              <span className="text-neutral-600 mx-2" aria-hidden="true">·</span>
              <span className="text-neutral-400 font-medium">{t.centralEthiopia}</span>
            </p>
            <h1 className="font-sports font-black text-4xl sm:text-6xl text-white uppercase tracking-wider text-balance">
              {t.aboutTitle}
            </h1>
            <p className="text-neutral-300 text-base sm:text-lg leading-relaxed max-w-2xl">
              {t.aboutSubtitle}
            </p>
          </div>
          <div className="lg:col-span-4 flex justify-center">
            <HalabaCrest size={150} showGlow />
          </div>
        </div>
      </div>

      {/* 2. Club History & The Berbere Identity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* History */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-6 sm:p-8 space-y-4 shadow-xl flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-950 text-red-400 border border-red-800 flex items-center justify-center shrink-0">
                <History className="w-5 h-5" />
              </div>
              <h2 className="font-sports font-black text-2xl sm:text-3xl text-white uppercase tracking-wider">
                {t.clubHistoryTitle}
              </h2>
            </div>
            <p className="text-neutral-300 text-sm sm:text-base leading-relaxed">
              {t.historyP1}
            </p>
            <p className="text-neutral-300 text-sm sm:text-base leading-relaxed">
              {t.historyP2}
            </p>
          </div>

          <div className="pt-4 border-t border-neutral-800 flex items-center justify-between text-xs text-neutral-400">
            <span>{t.foundedEc}</span>
            <span className="text-amber-400 font-bold font-mono">{t.centralEthiopia}</span>
          </div>
        </div>

        {/* The Berberewochu Identity */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-3xl p-6 sm:p-8 space-y-4 shadow-xl flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-950 text-emerald-400 border border-emerald-800 flex items-center justify-center shrink-0">
                <Flame className="w-5 h-5" />
              </div>
              <h2 className="font-sports font-black text-2xl sm:text-3xl text-white uppercase tracking-wider">
                {t.identityTitle}
              </h2>
            </div>
            <p className="text-neutral-300 text-sm sm:text-base leading-relaxed">
              {t.identityDesc}
            </p>
            <p className="text-neutral-400 text-xs sm:text-sm leading-relaxed bg-neutral-950/70 p-4 rounded-xl border border-neutral-800">
              <strong className="text-neutral-200 block mb-1">
                {language === 'am' ? 'የአርማው ምልክት፡' : 'Crest Symbolism:'}
              </strong>
              {t.crestSymbolism}
            </p>
          </div>

          <div className="pt-4 border-t border-neutral-800 flex items-center justify-between text-xs text-neutral-400">
            <span>{t.officialColorsDesc}</span>
            <span className="text-emerald-400 font-bold">{t.prideOfHalaba}</span>
          </div>
        </div>
      </div>

      {/* 3. Mission, Vision, and Club Honors */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-amber-950/60 border border-amber-800/60 text-amber-400 flex items-center justify-center">
            <Target className="w-5 h-5" />
          </div>
          <h3 className="font-sports font-bold text-xl text-white uppercase">{t.ourMission}</h3>
          <p className="text-neutral-400 text-xs sm:text-sm leading-relaxed">
            {t.missionDesc}
          </p>
        </div>

        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-950/60 border border-emerald-800/60 text-emerald-400 flex items-center justify-center">
            <Shield className="w-5 h-5" />
          </div>
          <h3 className="font-sports font-bold text-xl text-white uppercase">{t.ourVision}</h3>
          <p className="text-neutral-400 text-xs sm:text-sm leading-relaxed">
            {t.visionDesc}
          </p>
        </div>

        <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-6 space-y-3">
          <div className="w-10 h-10 rounded-lg bg-red-950/60 border border-red-800/60 text-red-400 flex items-center justify-center">
            <Trophy className="w-5 h-5" />
          </div>
          <h3 className="font-sports font-bold text-xl text-white uppercase">{t.honorsTitle}</h3>
          <ul className="space-y-1.5 text-xs text-neutral-300">
            <li className="flex items-center gap-1.5">
              <span className="text-amber-400">★</span>
              <span>{t.honor1}</span>
            </li>
            <li className="flex items-center gap-1.5">
              <span className="text-amber-400">★</span>
              <span>{t.honor2}</span>
            </li>
            <li className="flex items-center gap-1.5">
              <span className="text-amber-400">★</span>
              <span>{t.honor3}</span>
            </li>
            <li className="flex items-center gap-1.5">
              <span className="text-amber-400">★</span>
              <span>{t.honor4}</span>
            </li>
          </ul>
        </div>
      </div>

      {/* 4. Home Stadium Guide */}
      <div className="rounded-3xl overflow-hidden bg-neutral-900 border border-neutral-800 shadow-2xl">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 items-stretch">
          <div className="lg:col-span-7 relative min-h-[300px] overflow-hidden">
            <img
              src={ClubImages.heroStadium}
              alt="Halaba International Stadium"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-transparent to-transparent lg:hidden" />
          </div>

          <div className="lg:col-span-5 p-6 sm:p-10 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                {t.stadiumFortress}
                <span className="text-neutral-600 mx-2" aria-hidden="true">·</span>
                <span className="text-neutral-400 font-medium">
                  {language === 'am' ? 'ሀላባ ቁሊቶ' : clubInfo.stadium.city}
                </span>
              </p>
              <h2 className="font-sports font-black text-3xl sm:text-4xl text-white uppercase tracking-wider text-balance">
                {stadiumDisplayTitle}
              </h2>
              <p className="text-neutral-300 text-sm sm:text-base leading-relaxed">
                {t.stadiumDesc}
              </p>

              <div className="grid grid-cols-2 gap-3 text-xs pt-2">
                <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                  <span className="text-neutral-500 block uppercase tracking-wider">{t.capacityLabel}</span>
                  <span className="font-bold text-white text-base font-sports tabular-nums">
                    {language === 'am' ? '15,000 ተመልካች' : clubInfo.stadium.capacity}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                  <span className="text-neutral-500 block uppercase tracking-wider">{t.pitchSurfaceLabel}</span>
                  <span className="font-bold text-emerald-400 text-base font-sports">
                    {turfDisplayValue}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                  <span className="text-neutral-500 block uppercase tracking-wider">{t.locationLabel}</span>
                  <span className="font-bold text-white text-base font-sports">
                    {language === 'am' ? 'ሀላባ ቁሊቶ' : clubInfo.stadium.city}
                  </span>
                </div>
                <div className="p-3.5 rounded-xl bg-neutral-950 border border-neutral-800">
                  <span className="text-neutral-500 block uppercase tracking-wider">{t.atmosphereLabel}</span>
                  <span className="font-bold text-red-400 text-base font-sports">
                    {t.electrifying}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Club Leadership & Coaching Staff */}
      <section id="coaching-staff" className="space-y-6 scroll-mt-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-neutral-800">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-400 mb-1">
              {language === 'am'
                ? 'አመራር እና የቴክኒክ ቡድን'
                : language === 'om'
                ? 'Hoggansa fi Garee Teeknikaa'
                : 'Technical & Executive Leadership'}
            </p>
            <h2 className="font-sports font-black text-3xl sm:text-4xl text-white uppercase tracking-wider">
              {t.managementTitle}
            </h2>
          </div>
          <p className="text-xs text-neutral-400 tabular-nums">
            {staff.length}{' '}
            {language === 'am' ? 'አመራሮችና አሰልጣኞች' : language === 'om' ? 'Hoggantoota & Leenjistoota' : 'Officials & Coaches'}
          </p>
        </div>

        {/* Header count & spotlight row */}
        <div className={featuredStaff.length === 1 ? 'max-w-xl' : 'grid grid-cols-1 md:grid-cols-2 gap-5'}>
          {featuredStaff.map((member) => {
            const isHeadCoach = (member.role || '').toLowerCase().includes('head coach');
            const localizedName = getLocalizedPersonName(member.name, language);
            const localizedRole = getLocalizedRole(member.role, language);
            const localizedDept = getLocalizedDepartment(member.department, language);
            const localizedNat = localizeNationality(member.nationality, language);

            return (
              <div
                key={member.id}
                className="bg-neutral-900 border border-neutral-800 hover:border-red-600/50 rounded-2xl p-6 flex items-center gap-5 transition-colors shadow-lg"
              >
                {member.photoUrl ? (
                  <img
                    src={member.photoUrl}
                    alt={localizedName}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-2xl object-cover border border-neutral-700 shrink-0"
                  />
                ) : (
                  <div
                    className={`w-16 h-16 rounded-2xl flex items-center justify-center font-sports font-black text-2xl shrink-0 border ${
                      isHeadCoach
                        ? 'bg-red-600/15 border-red-500/40 text-red-400'
                        : 'bg-emerald-600/15 border-emerald-500/40 text-emerald-400'
                    }`}
                  >
                    {getInitials(member.name)}
                  </div>
                )}

                <div className="min-w-0 space-y-1">
                  <p className={`text-xs font-bold uppercase tracking-wider ${isHeadCoach ? 'text-red-400' : 'text-emerald-400'}`}>
                    {localizedRole}
                  </p>
                  <h3 className="font-sports font-black text-2xl text-white tracking-wide truncate">
                    {localizedName}
                  </h3>
                  <p className="text-xs text-neutral-400">
                    {localizedDept}
                    <span className="text-neutral-600 mx-1.5" aria-hidden="true">·</span>
                    <span>{localizedNat}</span>
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Supporting Technical & Medical Staff */}
        {supportingStaff.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {supportingStaff.map((member) => {
              const localizedName = getLocalizedPersonName(member.name, language);
              const localizedRole = getLocalizedRole(member.role, language);
              const localizedDept = getLocalizedDepartment(member.department, language);

              return (
                <div
                  key={member.id}
                  className="bg-neutral-900/80 border border-neutral-800 rounded-2xl p-5 flex items-start gap-3.5 hover:border-neutral-700 transition-colors"
                >
                  {member.photoUrl ? (
                    <img
                      src={member.photoUrl}
                      alt={localizedName}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-xl object-cover border border-neutral-700 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-neutral-950 border border-neutral-800 text-neutral-300 flex items-center justify-center font-sports font-bold text-base shrink-0">
                      {getInitials(member.name)}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm text-white leading-snug truncate">
                      {localizedName}
                    </h4>
                    <p className="text-xs text-neutral-400 mt-0.5 leading-snug">
                      {localizedRole}
                    </p>
                    <p className="text-xxs text-neutral-500 mt-1">
                      {localizedDept}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 6. First Team Squad Roster */}
      <section id="squad-roster" className="space-y-8 scroll-mt-24">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-5 border-b border-neutral-800">
          <div className="space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-widest text-red-400">
              {language === 'am'
                ? '2026/27 የኢትዮጵያ ፕሪሚየር ሊግ'
                : language === 'om'
                ? 'Liigii Piriimeeraa Itoophiyaa 2026/27'
                : '2026/27 Ethiopian Premier League'}
              <span className="text-neutral-600 mx-2" aria-hidden="true">·</span>
              <span className="text-neutral-400 tabular-nums">
                {players.length} {language === 'am' ? 'ተጫዋቾች' : language === 'om' ? 'Taphattoota' : 'Players'}
              </span>
            </p>
            <h2 className="font-sports font-black text-3xl sm:text-4xl text-white uppercase tracking-wider">
              {t.squadTitle}
            </h2>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Quick search */}
            <div className="relative">
              <Search className="w-4 h-4 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={squadQuery}
                onChange={(e) => setSquadQuery(e.target.value)}
                placeholder={
                  language === 'am'
                    ? 'ስም ወይም ቁጥር ፈልግ...'
                    : language === 'om'
                    ? 'Maqaa ykn lakkoofsa barbaadi...'
                    : 'Search player or #no...'
                }
                aria-label="Search squad players"
                className="w-full sm:w-52 pl-9 pr-8 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-red-500 transition-colors"
              />
              {squadQuery && (
                <button
                  type="button"
                  onClick={() => setSquadQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Position filter tabs */}
            <div className="flex flex-wrap gap-1.5 p-1 bg-neutral-900 border border-neutral-800 rounded-xl">
              {['ALL', 'Goalkeeper', 'Defender', 'Midfielder', 'Forward'].map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => setSquadFilter(pos)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider font-sports transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                    squadFilter === pos
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-neutral-400 hover:text-white hover:bg-neutral-800/70'
                  }`}
                >
                  {getLocalizedPosition(pos, language)}{' '}
                  <span className="opacity-75">({positionCounts[pos] ?? 0})</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredPlayers.length === 0 ? (
          <div className="bg-neutral-900 border border-neutral-800 rounded-2xl p-10 text-center space-y-3">
            <p className="text-neutral-300 text-sm">
              {language === 'am'
                ? 'ከፍለጋዎ ጋር የሚዛመድ ተጫዋች አልተገኘም።'
                : language === 'om'
                ? 'Taphataan barbaacha keessaniin walsimu hin argamne.'
                : 'No squad players match your current filter.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSquadFilter('ALL');
                setSquadQuery('');
              }}
              className="px-4 py-2 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              {language === 'am' ? 'ሁሉንም አሳይ' : language === 'om' ? 'Hunda Agarsiisi' : 'Show All Players'}
            </button>
          </div>
        ) : squadFilter === 'ALL' && !normalizedQuery ? (
          <div className="space-y-10">
            {groupedPlayers.map((group, idx) => (
              <div key={group.position} className="space-y-4">
                <div className="flex items-center gap-4">
                  <h3 className="font-sports font-black text-xl sm:text-2xl text-white uppercase tracking-wider whitespace-nowrap">
                    <span className="text-red-500 tabular-nums mr-2">
                      {String(idx + 1).padStart(2, '0')}.
                    </span>
                    {getLocalizedPosition(group.position, language)}
                  </h3>
                  <div className="h-px flex-1 bg-neutral-800" />
                  <span className="text-xs text-neutral-400 font-mono tabular-nums whitespace-nowrap">
                    {group.items.length}{' '}
                    {language === 'am' ? 'ተጫዋቾች' : language === 'om' ? 'Taphattoota' : 'Players'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {group.items.map(renderPlayerCard)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredPlayers.map(renderPlayerCard)}
          </div>
        )}
      </section>
    </div>
  );
};
