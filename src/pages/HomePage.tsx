import React, { useState } from 'react';
import { useClub } from '../context/ClubContext';
import { HalabaCrest } from '../components/HalabaCrest';
import { EthiopianClubLogo } from '../components/EthiopianClubLogo';
import { ClubImages } from '../assets/images';
import {
  Calendar,
  Clock,
  MapPin,
  ChevronRight,
  UserPlus,
  Flame,
  ArrowRight,
  Heart,
  ShoppingBag,
  Smartphone,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { SponsorAutoSlider } from '../components/SponsorAutoSlider';
import { AppStoreInstallCard } from '../components/pwa/AppStoreInstallCard';
import {
  getLocalizedTeamName,
  getLocalizedVenue,
  getLocalizedCategory,
  getLocalizedPersonName,
} from '../utils/localization';
import { formatTeamName } from '../utils/formatTeamName';
import { getSafeImageUrl } from '../utils/url';
import { getPageHref } from '../utils/seo';
import { Language } from '../types';

interface HomePageProps {
  onOpenMatchModal: (matchId: string) => void;
  onOpenArticleModal: (articleId: string) => void;
}

function formatFixtureDateDisplay(dateStr: string, language: Language): string {
  if (!dateStr) return 'TBD';
  const parsed = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  if (language === 'am') {
    return parsed.toLocaleDateString('am-ET', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  return parsed
    .toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    })
    .toUpperCase();
}

function formatKickoffDisplay(timeStr?: string): string {
  if (!timeStr) return 'TBD';
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return timeStr;
  const hour24 = Number(match[1]);
  const minutes = match[2];
  if (Number.isNaN(hour24) || hour24 > 23) return timeStr;
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minutes} ${period}`;
}

export const HomePage: React.FC<HomePageProps> = ({
  onOpenMatchModal,
  onOpenArticleModal,
}) => {
  const {
    t,
    language,
    setCurrentPage,
    matches,
    standings,
    news,
    clubInfo,
    openDonationModal,
    shopItems,
    openCheckoutModal,
    lastSyncTime,
  } = useClub();
  const { isInstalled } = usePWAInstall();
  const [showAllStandings, setShowAllStandings] = useState(false);

  // Identify Halaba City FC matches
  const isHalabaMatch = (m: any) =>
    Boolean(
      m &&
        (m.homeTeam?.isHalaba ||
          m.awayTeam?.isHalaba ||
          m.homeTeam?.id === 'halaba' ||
          m.awayTeam?.id === 'halaba' ||
          m.homeTeam?.name?.toLowerCase().includes('halaba') ||
          m.awayTeam?.name?.toLowerCase().includes('halaba'))
    );

  const getMatchSortMs = (m: { date?: string; kickoffTime?: string }): number => {
    const time = m.kickoffTime ? `${m.kickoffTime.slice(0, 5)}:00` : '15:00:00';
    const ms = new Date(`${m.date || ''}T${time}`).getTime();
    return Number.isNaN(ms) ? new Date(m.date || 0).getTime() : ms;
  };
  const yesterdayCutoffMs = Date.now() - 24 * 60 * 60 * 1000;
  const allOpenHalabaMatches = matches
    .filter((m) => (m.status === 'UPCOMING' || m.status === 'LIVE') && isHalabaMatch(m))
    .sort((a, b) => getMatchSortMs(a) - getMatchSortMs(b));

  const currentOrFutureOpenMatches = allOpenHalabaMatches.filter((m) => {
    if (m.status === 'LIVE') return true;
    const matchMs = new Date(`${m.date}T${(m.kickoffTime || '23:59').slice(0, 5)}:00`).getTime();
    return Number.isNaN(matchMs) ? true : matchMs >= yesterdayCutoffMs;
  });

  const upcomingHalabaMatches =
    currentOrFutureOpenMatches.length > 0 ? currentOrFutureOpenMatches : allOpenHalabaMatches;

  const nextMatch = upcomingHalabaMatches[0] || null;

  // Latest finished Halaba match
  const finishedHalabaMatches = matches
    .filter((m) => m.status === 'FINISHED' && isHalabaMatch(m))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const latestResult = finishedHalabaMatches[0] || null;
  const recentNews = news.slice(0, 3);
  const displayedStandings = showAllStandings ? standings : standings.slice(0, 5);
  const halabaStanding = standings.find((team) => team.isHalaba);

  const homeNextTeam = nextMatch
    ? getLocalizedTeamName(nextMatch.homeTeam?.id, nextMatch.homeTeam?.name, language)
    : '';
  const awayNextTeam = nextMatch
    ? getLocalizedTeamName(nextMatch.awayTeam?.id, nextMatch.awayTeam?.name, language)
    : '';
  const homeNextShort = nextMatch
    ? formatTeamName(nextMatch.homeTeam?.id, homeNextTeam, language)
    : '';
  const awayNextShort = nextMatch
    ? formatTeamName(nextMatch.awayTeam?.id, awayNextTeam, language)
    : '';
  const nextVenue = nextMatch ? getLocalizedVenue(nextMatch.venue, language) : '';

  const homeLatestTeam = latestResult
    ? getLocalizedTeamName(latestResult.homeTeam?.id, latestResult.homeTeam?.name, language)
    : '';
  const awayLatestTeam = latestResult
    ? getLocalizedTeamName(latestResult.awayTeam?.id, latestResult.awayTeam?.name, language)
    : '';
  const homeLatestShort = latestResult
    ? formatTeamName(latestResult.homeTeam?.id, homeLatestTeam, language)
    : '';
  const awayLatestShort = latestResult
    ? formatTeamName(latestResult.awayTeam?.id, awayLatestTeam, language)
    : '';

  const isNextMatchLive = nextMatch?.status === 'LIVE';
  const formattedNextDate = nextMatch ? formatFixtureDateDisplay(nextMatch.date, language) : '';
  const formattedNextTime = nextMatch ? formatKickoffDisplay(nextMatch.kickoffTime) : '';

  return (
    <div className="space-y-14 sm:space-y-16 pb-16">
      {/* 1. Official Real Halaba Stadium Hero Showcase */}
      <section className="relative overflow-hidden border-b border-neutral-800/80 bg-[#08090b]">
        {/* Preloaded Real Halaba Stadium Photograph with Responsive Cover Positioning */}
        <picture className="absolute inset-0 w-full h-full pointer-events-none z-0" aria-hidden="true">
          <source media="(max-width: 767px)" srcSet="./images/halaba_stadium_hero_mobile.webp" type="image/webp" />
          <source srcSet="./images/halaba_stadium_hero.webp" type="image/webp" />
          <img
            src="./images/halaba_stadium_hero.jpg"
            alt=""
            width={1318}
            height={736}
            loading="eager"
            decoding="sync"
            {...({ fetchpriority: 'high' } as React.ImgHTMLAttributes<HTMLImageElement>)}
            className="hero-stadium-img w-full h-full object-cover"
          />
        </picture>
        <div className="hero-background" aria-hidden="true" />

        {/* Centered Hero Content */}
        <div className="relative z-10 max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 pt-6 sm:pt-10 pb-8 sm:pb-12 flex flex-col items-center text-center">
          {/* Official Halaba City FC Crest */}
          <div className="mb-3 sm:mb-4 transform hover:scale-105 transition-transform duration-300">
            <HalabaCrest size={0} className="w-[112px] h-[112px] sm:w-[138px] sm:h-[138px]" showGlow priority />
          </div>

          {/* Official Club Portal Pill with Flanking Lines */}
          <div className="flex items-center justify-center gap-3 w-full max-w-md mb-2.5 sm:mb-3">
            <span className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-red-500/70" aria-hidden="true" />
            <span className="inline-flex items-center justify-center px-4 sm:px-5 py-1 rounded-full bg-red-950/85 border border-red-500/60 text-white text-[11px] sm:text-xs font-sports font-bold tracking-[0.2em] uppercase shadow-lg shadow-red-950/60 backdrop-blur-sm whitespace-nowrap">
              {t.heroTag}
            </span>
            <span className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-red-500/70" aria-hidden="true" />
          </div>

          {/* Club Title */}
          <h1 className="text-4xl sm:text-6xl md:text-7xl font-black text-white tracking-wider uppercase font-sports leading-[0.96] drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)]">
            {language === 'am' ? 'ሀላባ ከተማ እግርኳስ ክለብ' : 'HALABA CITY FC'}
          </h1>

          {/* Gold Amharic Nickname */}
          {clubInfo.nickname?.am && (
            <p className="mt-1 sm:mt-1.5 text-2xl sm:text-3xl md:text-4xl font-ethiopic font-extrabold text-[#f5c542] drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
              {clubInfo.nickname.am}
            </p>
          )}

          {/* Slogan + Red/Green Club Divider Bar */}
          <p className="mt-2 sm:mt-2.5 max-w-2xl text-neutral-100 italic text-xs sm:text-base md:text-lg font-medium leading-snug drop-shadow px-2">
            {t.heroSubtitle}
          </p>
          <div className="mt-2.5 w-32 sm:w-44 h-[2px] flex rounded-full overflow-hidden shadow-sm" aria-hidden="true">
            <span className="w-1/2 bg-red-600" />
            <span className="w-1/2 bg-emerald-500" />
          </div>

          {/* 3 Main Action Buttons (Green Donate, Orange Become a Member, Black Shop) */}
          <div className="mt-5 sm:mt-7 grid grid-cols-3 gap-2 sm:gap-3.5 w-full max-w-2xl">
            <button
              type="button"
              onClick={openDonationModal}
              className="btn-hero-green rounded-xl sm:rounded-2xl px-2 sm:px-5 py-2.5 sm:py-3.5 min-h-[54px] sm:min-h-[60px] flex items-center justify-center gap-1.5 sm:gap-2.5 font-sports font-black text-[11px] sm:text-sm md:text-base uppercase tracking-wide leading-tight shadow-xl cursor-pointer active:scale-95 transition-transform"
            >
              <Heart className="w-4 h-4 sm:w-5 sm:h-5 fill-white text-white shrink-0" />
              <span className="line-clamp-2 text-center">{t.heroDonateBtn}</span>
            </button>

            <a
              href={getPageHref('membership')}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                setCurrentPage('membership');
              }}
              className="btn-hero-orange rounded-xl sm:rounded-2xl px-2 sm:px-5 py-2.5 sm:py-3.5 min-h-[54px] sm:min-h-[60px] flex items-center justify-center gap-1.5 sm:gap-2.5 font-sports font-black text-[11px] sm:text-sm md:text-base uppercase tracking-wide leading-tight shadow-xl cursor-pointer active:scale-95 transition-transform"
            >
              <UserPlus className="w-4 h-4 sm:w-5 sm:h-5 text-white shrink-0" />
              <span className="line-clamp-2 text-center">{t.heroBtnJoin}</span>
            </a>

            <a
              href={getPageHref('shop')}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                setCurrentPage('shop');
              }}
              className="btn-hero-black rounded-xl sm:rounded-2xl px-2 sm:px-5 py-2.5 sm:py-3.5 min-h-[54px] sm:min-h-[60px] flex items-center justify-center gap-1.5 sm:gap-2.5 font-sports font-black text-[11px] sm:text-sm md:text-base uppercase tracking-wide leading-tight shadow-xl cursor-pointer active:scale-95 transition-transform"
            >
              <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5 text-red-500 shrink-0" />
              <span className="line-clamp-2 text-center">{t.navShop}</span>
            </a>
          </div>

          {/* 2. Our Sponsors & Partners Horizontal Carousel */}
          <div className="w-full mt-5 sm:mt-7">
            <SponsorAutoSlider />
          </div>

          {/* 3. Next Match Card Directly Below Sponsors */}
          <div className="w-full max-w-4xl mt-4 sm:mt-6 text-left">
            {nextMatch ? (
              <div
                className={`next-match-card-shell rounded-2xl border shadow-2xl overflow-hidden relative ${
                  isNextMatchLive ? 'border-red-500/80' : 'border-neutral-700/70'
                }`}
              >
                <div className="flex items-center justify-between pr-4">
                  <div className="next-match-ribbon bg-red-600 inline-flex items-center gap-1.5 px-5 sm:px-6 py-1 sm:py-1.5 shadow-md">
                    {isNextMatchLive && <span className="w-2 h-2 rounded-full bg-white animate-pulse" />}
                    <span className="font-sports font-black italic text-xs sm:text-sm uppercase tracking-wider text-white">
                      {isNextMatchLive ? t.liveNow : t.nextMatchTag}
                    </span>
                  </div>
                  <span className="text-[11px] sm:text-xs font-sports font-semibold text-neutral-300 uppercase tracking-wider truncate max-w-[55%]">
                    {nextMatch.round || (language === 'am' ? 'የኢትዮጵያ ፕሪሚየር ሊግ' : nextMatch.competitionName.split('-')[0])}
                  </span>
                </div>

                <div className="px-3 sm:px-6 pb-4 sm:pb-5 pt-2 sm:pt-3 grid grid-cols-1 md:grid-cols-12 gap-3.5 md:gap-4 items-center">
                  <div className="md:col-span-8 flex items-center justify-between gap-2 sm:gap-4 min-w-0">
                    <div className="flex-1 min-w-0 flex flex-col items-center text-center">
                      <EthiopianClubLogo
                        teamId={nextMatch.homeTeam.id}
                        teamName={homeNextTeam}
                        badgeUrl={nextMatch.homeTeam.logo}
                        size={48}
                        priority
                        className="shrink-0"
                      />
                      <span
                        className="mt-1.5 font-sports font-bold text-xs sm:text-sm md:text-base text-white uppercase tracking-wide line-clamp-2 leading-tight"
                        title={homeNextTeam}
                      >
                        {homeNextShort}
                      </span>
                    </div>

                    <div className="shrink-0 flex flex-col items-center justify-center px-1 sm:px-2">
                      {isNextMatchLive ? (
                        <div className="font-sports font-black text-xl sm:text-2xl text-[#f5c542] bg-neutral-950/90 px-3 py-1 rounded-xl border border-red-600/70 whitespace-nowrap">
                          {nextMatch.score?.home ?? 0} - {nextMatch.score?.away ?? 0}
                        </div>
                      ) : (
                        <span className="font-sports font-black italic text-2xl sm:text-3xl text-[#f5c542] tracking-wider drop-shadow select-none">
                          {t.vs}
                        </span>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col items-center text-center">
                      <EthiopianClubLogo
                        teamId={nextMatch.awayTeam.id}
                        teamName={awayNextTeam}
                        badgeUrl={nextMatch.awayTeam.logo}
                        size={48}
                        priority
                        className="shrink-0"
                      />
                      <span
                        className="mt-1.5 font-sports font-bold text-xs sm:text-sm md:text-base text-white uppercase tracking-wide line-clamp-2 leading-tight"
                        title={awayNextTeam}
                      >
                        {awayNextShort}
                      </span>
                    </div>
                  </div>

                  <div className="md:col-span-4 md:border-l md:border-neutral-700/60 md:pl-5 flex flex-row md:flex-col items-center md:items-stretch justify-between gap-2.5 pt-2.5 md:pt-0 border-t border-neutral-800/80 md:border-t-0">
                    <div className="space-y-1 text-xs sm:text-sm text-neutral-100 min-w-0">
                      <div className="flex items-center gap-2 font-sports font-bold uppercase tracking-wide whitespace-nowrap">
                        <Calendar className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
                        <span>{formattedNextDate}</span>
                      </div>
                      <div className="flex items-center gap-2 font-sports font-semibold text-neutral-200 whitespace-nowrap">
                        <Clock className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
                        <span>{formattedNextTime}</span>
                      </div>
                      <div className="hidden md:flex items-center gap-1.5 text-[11px] text-neutral-400 min-w-0">
                        <MapPin className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span className="truncate">{nextVenue}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenMatchModal(nextMatch.id)}
                      className="btn-primary-red rounded-full px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-sports font-black uppercase tracking-wider text-white shadow-lg flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer active:scale-95 transition-transform shrink-0"
                    >
                      <span>{t.viewFixtureBtn}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="next-match-card-shell rounded-2xl border border-neutral-700/70 shadow-2xl overflow-hidden">
                <div className="next-match-ribbon bg-red-600 inline-flex items-center px-5 py-1.5 shadow-md">
                  <span className="font-sports font-black italic text-xs sm:text-sm uppercase tracking-wider text-white">
                    {t.nextMatchTag}
                  </span>
                </div>
                <div className="px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <HalabaCrest size={42} />
                    <div>
                      <p className="font-sports font-bold text-base sm:text-lg text-white uppercase tracking-wide">
                        {t.noUpcomingFixture}
                      </p>
                      <p className="text-xs text-neutral-400">{t.leagueValue}</p>
                    </div>
                  </div>
                  <a
                    href={getPageHref('fixtures')}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      setCurrentPage('fixtures');
                    }}
                    className="btn-primary-red self-start sm:self-auto rounded-full px-5 py-2 text-xs sm:text-sm font-sports font-black uppercase tracking-wider text-white shadow-lg inline-flex items-center gap-1.5"
                  >
                    <span>{t.allFixturesBtn}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. Latest Result & Full Match Schedule Shortcut */}
      {latestResult && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-gradient-to-br from-neutral-900 to-neutral-950 border border-neutral-800 p-5 sm:p-7 shadow-xl relative overflow-hidden">
            <div className="flex items-center justify-between pb-4 border-b border-neutral-800">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <h2 className="font-sports font-bold text-lg sm:text-xl text-white uppercase tracking-wider">
                  {t.latestResultTitle}
                </h2>
              </div>
              <span className="text-xs font-bold text-emerald-400 uppercase bg-emerald-950/60 border border-emerald-800/60 px-2.5 py-0.5 rounded">
                {t.fullTime}
              </span>
            </div>

            <div className="py-5 sm:py-6 flex items-center justify-between gap-2 w-full min-w-0 max-w-3xl mx-auto">
              <div className="flex-1 min-w-0 flex flex-col items-center text-center">
                <EthiopianClubLogo
                  teamId={latestResult.homeTeam.id}
                  teamName={homeLatestTeam}
                  badgeUrl={latestResult.homeTeam.logo}
                  size={56}
                  priority
                  className="shrink-0"
                />
                <span
                  className="font-sports font-bold text-sm sm:text-base text-white mt-2 truncate max-w-full block"
                  title={homeLatestTeam}
                >
                  {homeLatestShort}
                </span>
              </div>

              <div className="shrink-0 flex flex-col items-center justify-center px-1.5 sm:px-4">
                <div className="font-sports font-black text-2xl sm:text-3xl md:text-4xl text-emerald-400 whitespace-nowrap bg-neutral-950 px-4 sm:px-6 py-1 sm:py-1.5 rounded-xl border border-neutral-800 tracking-wider flex items-center justify-center gap-2 select-none shadow-md">
                  <span>{latestResult.score?.home ?? 0}</span>
                  <span className="text-neutral-400 font-normal text-xl sm:text-2xl">-</span>
                  <span>{latestResult.score?.away ?? 0}</span>
                </div>
                <span className="text-xxs text-neutral-400 mt-1 font-medium whitespace-nowrap">
                  {latestResult.date} • {t.fullTime}
                </span>
              </div>

              <div className="flex-1 min-w-0 flex flex-col items-center text-center">
                <EthiopianClubLogo
                  teamId={latestResult.awayTeam.id}
                  teamName={awayLatestTeam}
                  badgeUrl={latestResult.awayTeam.logo}
                  size={56}
                  priority
                  className="shrink-0"
                />
                <span
                  className="font-sports font-bold text-sm sm:text-base text-white mt-2 truncate max-w-full block"
                  title={awayLatestTeam}
                >
                  {awayLatestShort}
                </span>
              </div>
            </div>

            {latestResult.scorers && latestResult.scorers.length > 0 && (
              <div className="bg-neutral-950/60 p-3 rounded-xl border border-neutral-800/80 text-xs text-neutral-300 max-w-3xl mx-auto">
                <span className="text-neutral-400 font-bold block mb-1 uppercase text-xxs tracking-wider">
                  {language === 'am' ? 'ጎል ያስቆጠሩ፡' : 'Scorers:'}
                </span>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {latestResult.scorers.map((s, idx) => (
                    <span key={idx} className="flex items-center gap-1 font-medium">
                      <span>⚽</span>
                      <span className="text-white">{getLocalizedPersonName(s.player, language)}</span>
                      <span className="text-neutral-400">({s.minute}')</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-5 pt-4 border-t border-neutral-800 flex items-center justify-between">
              <button
                type="button"
                onClick={() => onOpenMatchModal(latestResult.id)}
                className="text-xs font-bold text-red-400 hover:text-red-300 flex items-center gap-1 uppercase tracking-wider cursor-pointer"
              >
                <span>{t.viewMatchDetails}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>

              <a
                href={getPageHref('fixtures')}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  setCurrentPage('fixtures');
                }}
                className="text-xs text-neutral-400 hover:text-white transition-colors underline"
              >
                {t.allFixturesBtn}
              </a>
            </div>
          </div>
        </section>
      )}

      {/* 5. Latest News Highlights */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between mb-8 pb-3 border-b border-neutral-800">
          <div>
            <h2 className="font-sports font-black text-3xl sm:text-4xl text-white uppercase tracking-wider">
              {t.latestClubNews}
            </h2>
            <p className="text-xs sm:text-sm text-neutral-400 mt-1">{t.newsSubtitle}</p>
          </div>
          <a
            href={getPageHref('news')}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              setCurrentPage('news');
            }}
            className="flex items-center gap-1 text-xs sm:text-sm font-bold text-red-400 hover:text-red-300 uppercase tracking-wider font-sports"
          >
            <span>{language === 'am' ? 'ሁሉንም ይመልከቱ' : 'View All'}</span>
            <ArrowRight className="w-4 h-4" />
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {recentNews.map((article) => {
            const title = article.title[language] || article.title.en;
            const summary = article.summary[language] || article.summary.en;

            return (
              <div
                key={article.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenArticleModal(article.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenArticleModal(article.id);
                  }
                }}
                className="group cursor-pointer rounded-2xl bg-neutral-900 border border-neutral-800 hover:border-red-600/50 overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-1 shadow-lg"
              >
                <div className="relative aspect-video overflow-hidden bg-neutral-950">
                  <img
                    src={getSafeImageUrl(article.imageUrl) || ClubImages.matchAction}
                    alt={title}
                    width={840}
                    height={472}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = ClubImages.matchAction;
                    }}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md text-xs font-bold uppercase bg-black/70 text-emerald-400 backdrop-blur-md">
                    {getLocalizedCategory(article.category, language)}
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <span className="text-xs text-neutral-400 font-medium block">
                      {article.date} • {article.readTime}
                    </span>
                    <h3 className="font-bold text-lg text-white group-hover:text-red-400 transition-colors mt-1 line-clamp-2">
                      {title}
                    </h3>
                    <p className="text-xs sm:text-sm text-neutral-400 line-clamp-2 mt-2 leading-relaxed">
                      {summary}
                    </p>
                  </div>

                  <span className="text-xs font-bold text-red-400 flex items-center gap-1 uppercase tracking-wider font-sports pt-2">
                    <span>{t.readArticle}</span>
                    <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 6. League Standings Teaser */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl bg-gradient-to-b from-neutral-900 to-neutral-950 border border-neutral-800 p-6 sm:p-8 shadow-2xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-neutral-800 gap-3">
            <div>
              <h2 className="font-sports font-black text-2xl sm:text-3xl text-white uppercase tracking-wider">
                {t.standingsPreviewTitle}
              </h2>
              <p className="text-xs text-neutral-400 mt-1">
                {language === 'am'
                  ? `የኢትዮጵያ ፕሪሚየር ሊግ (ከፍተኛ ዲቪዚዮን) • የ2026/27 የውድድር ዘመን (ሀላባ ከተማ በ${halabaStanding?.position || 5}ኛ ደረጃ • ${halabaStanding?.points || 8} ነጥብ)`
                  : `Ethiopian Premier League (Top Tier) • 2026/27 Season (Halaba Ketema in #${halabaStanding?.position || 5} • ${halabaStanding?.points || 8} Pts)`}
              </p>
              {lastSyncTime && (
                <p className="text-[11px] text-neutral-400/90 mt-1 flex items-center gap-1.5">
                  <Clock className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span>
                    {t.lastUpdatedLabel}{' '}
                    {lastSyncTime.toLocaleString(language === 'am' ? 'am-ET' : 'en-US', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
              <div className="inline-flex rounded-xl bg-neutral-950 p-1 border border-neutral-800">
                <button
                  type="button"
                  onClick={() => setShowAllStandings(false)}
                  className={`px-3 py-1 rounded-lg text-xs font-sports font-bold uppercase tracking-wider transition-all cursor-pointer ${
                    !showAllStandings
                      ? 'bg-neutral-800 text-white shadow-sm'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {language === 'am' ? 'ምርጥ 5 (Top 5)' : 'Top 5'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllStandings(true)}
                  className={`px-3 py-1 rounded-lg text-xs font-sports font-bold uppercase tracking-wider transition-all cursor-pointer ${
                    showAllStandings
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-neutral-400 hover:text-white'
                  }`}
                >
                  {language === 'am' ? 'ሁሉንም 18 ክለቦች' : 'All 18 Clubs'}
                </button>
              </div>

              <a
                href={getPageHref('standings')}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  setCurrentPage('standings');
                }}
                className="text-xs sm:text-sm font-bold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 uppercase tracking-wider font-sports px-2 py-1 cursor-pointer"
              >
                <span>{t.fullStandingsBtn}</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </div>

          <div
            className="mt-4 overflow-x-auto max-w-full rounded-xl touch-pan-y touch-pan-x overscroll-x-contain"
            style={{ overscrollBehaviorY: 'auto', touchAction: 'pan-y pan-x' }}
          >
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead>
                <tr className="border-b border-neutral-800 text-xs font-bold uppercase text-neutral-400">
                  <th className="py-3 px-3 text-center w-10">{t.pos}</th>
                  <th className="py-3 px-3 min-w-[140px]">{t.club}</th>
                  <th className="py-3 px-2 text-center w-10">{t.played}</th>
                  <th className="py-3 px-2 text-center w-10">{t.won}</th>
                  <th className="py-3 px-2 text-center w-10">{t.drawn}</th>
                  <th className="py-3 px-2 text-center w-10">{t.lost}</th>
                  <th className="py-3 px-2 text-center w-12 hidden sm:table-cell">{t.gd}</th>
                  <th className="py-3 px-3 text-right font-black w-12">{t.pts}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/60">
                {displayedStandings.map((team) => {
                  const localizedTeam = getLocalizedTeamName(team.teamId, team.teamName, language);
                  const shortName = formatTeamName(team.teamId, localizedTeam, language);
                  return (
                    <tr
                      key={team.teamId}
                      className={`transition-colors ${
                        team.isHalaba
                          ? 'bg-red-950/40 border-l-4 border-l-red-500 font-semibold'
                          : 'hover:bg-neutral-800/30'
                      }`}
                    >
                      <td className="py-3 px-3 text-center font-bold">
                        <span
                          className={`inline-block w-6 text-center text-xs py-0.5 rounded ${
                            team.position <= 2
                              ? 'bg-emerald-950 text-emerald-400 border border-emerald-800 font-bold'
                              : 'text-neutral-400'
                          }`}
                        >
                          {team.position}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <EthiopianClubLogo
                            teamId={team.teamId}
                            teamName={localizedTeam}
                            size={28}
                            badgeUrl={team.badgeUrl}
                            className="shrink-0"
                          />
                          <span
                            className={`font-sports text-sm sm:text-base tracking-wide truncate max-w-[130px] sm:max-w-none block ${
                              team.isHalaba ? 'text-red-300 font-black' : 'text-neutral-200'
                            }`}
                            title={localizedTeam}
                          >
                            {shortName}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-2 text-center text-neutral-400">{team.played}</td>
                      <td className="py-3 px-2 text-center text-neutral-400">{team.won}</td>
                      <td className="py-3 px-2 text-center text-neutral-400">{team.drawn}</td>
                      <td className="py-3 px-2 text-center text-neutral-400">{team.lost}</td>
                      <td className="py-3 px-2 text-center text-neutral-400 hidden sm:table-cell">
                        {team.goalDifference > 0 ? `+${team.goalDifference}` : team.goalDifference}
                      </td>
                      <td className="py-3 px-3 text-right font-sports font-black text-lg text-white">
                        {team.points}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {!showAllStandings && standings.length > 5 && (
            <div className="mt-4 pt-3 border-t border-neutral-800/80 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-neutral-400">
              <span>
                {language === 'am'
                  ? 'ከላይ 5ቱ ክለቦች ይታያሉ። አጠቃላይ ሊጉ 18 ክለቦችን ያካትታል።'
                  : 'Showing Top 5 clubs across all 18 Ethiopian Premier League teams.'}
              </span>
              <button
                type="button"
                onClick={() => setShowAllStandings(true)}
                className="text-emerald-400 hover:text-emerald-300 font-sports font-bold uppercase tracking-wider cursor-pointer"
              >
                {language === 'am' ? 'ሁሉንም 18 ክለቦች ዘርጋ' : 'Expand All 18 Clubs'}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 7. Official Club Jersey Showcase */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-600/20 border border-red-500/30 text-red-400 text-xs font-bold uppercase tracking-wider mb-2">
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>{t.shopBadge}</span>
            </div>
            <h2 className="text-2xl sm:text-4xl font-sports font-black text-white uppercase tracking-wider">
              {language === 'am' ? 'የበርበሬዎቹን ማሊያ ይልበሱ' : 'Wear the Berberewochu Colors'}
            </h2>
            <p className="text-xs sm:text-sm text-neutral-400 mt-1">
              {language === 'am'
                ? 'በኢትዮጵያ ፕሪሚየር ሊግ የሚለበሱ ይፋዊ ማሊያዎች። በቻፓ ፈጣን ክፍያ ይግዙ።'
                : 'Official Ethiopian Premier League kits manufactured with breathable athletic fabric. Direct Chapa checkout.'}
            </p>
          </div>

          <a
            href={getPageHref('shop')}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              setCurrentPage('shop');
            }}
            className="self-start sm:self-auto inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-white font-sports font-bold uppercase text-xs tracking-wider transition-all hover:border-red-600"
          >
            <span>
              {language === 'am'
                ? `ሙሉውን ሱቅ ይመልከቱ (${shopItems.length} እቃዎች)`
                : `Visit Full Shop (${shopItems.length} Items)`}
            </span>
            <ArrowRight className="w-4 h-4 text-red-400" />
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {shopItems.slice(0, 3).map((item) => {
            const name =
              typeof item.name === 'object' ? item.name[language] || item.name.en : item.name;
            const desc =
              typeof item.description === 'object'
                ? item.description[language] || item.description.en
                : item.description;

            return (
              <div
                key={item.id}
                className="group rounded-3xl bg-neutral-900/80 border border-neutral-800 hover:border-red-900/50 flex flex-col overflow-hidden shadow-xl transition-all duration-300 hover:-translate-y-1"
              >
                <div className="relative aspect-square w-full bg-neutral-950 overflow-hidden flex items-center justify-center p-4">
                  <img
                    src={
                      getSafeImageUrl(item.imageUrl) ||
                      'https://images.unsplash.com/photo-1577212017184-80cc0da11082?auto=format&fit=crop&w=800&q=80'
                    }
                    alt={name}
                    width={640}
                    height={640}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover object-center rounded-2xl group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute top-6 left-6">
                    <span className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xxs font-sports font-black uppercase tracking-wider shadow-md">
                      {t.officialTag}
                    </span>
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div>
                    <h3 className="font-sports font-black text-lg text-white uppercase tracking-wide group-hover:text-red-400 transition-colors">
                      {name}
                    </h3>
                    <p className="mt-1 text-xs text-neutral-400 line-clamp-2">{desc}</p>
                    <div className="mt-3 flex items-center gap-1.5">
                      <span className="text-xxs uppercase font-bold text-neutral-400">
                        {t.sizeGuide}:
                      </span>
                      <div className="flex gap-1">
                        {item.availableSizes.map((s) => (
                          <span
                            key={s}
                            className="px-1.5 py-0.5 rounded bg-neutral-950 border border-neutral-800 text-neutral-300 text-xxs font-sports font-bold uppercase"
                          >
                            {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-neutral-800/80 flex items-center justify-between">
                    <span className="font-sports font-black text-xl text-emerald-400">
                      {item.price.toLocaleString()} {t.etbCurrency}
                    </span>
                    <button
                      type="button"
                      onClick={() => openCheckoutModal(item)}
                      className="px-4 py-2 rounded-xl btn-primary-red font-sports font-black uppercase tracking-wider text-xs shadow-md shadow-red-950/40 flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>{t.buyNowBtn}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 8. Supporter Contribution & Donation Callout */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-emerald-950/70 via-neutral-900 to-neutral-950 border border-emerald-800/40 p-8 sm:p-10 shadow-2xl">
          <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-600/10 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="max-w-xl space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 text-xs font-bold uppercase tracking-wider font-sports">
                <Heart className="w-3.5 h-3.5 fill-emerald-400" />
                <span>
                  {language === 'am'
                    ? 'ክለቡን ያጠናክሩ • በቻፓ ፈጣን ክፍያ'
                    : 'Empower the Club • Chapa Payment Integration'}
                </span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-sports font-black text-white uppercase tracking-wider">
                {t.donateTitle}
              </h2>
              <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                {t.donateSubtitle}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xxs text-neutral-400">
                <span className="px-2.5 py-1 rounded-lg bg-neutral-950 border border-neutral-800 text-emerald-400 font-bold">
                  100 {t.etbCurrency}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-neutral-950 border border-neutral-800 text-emerald-400 font-bold">
                  500 {t.etbCurrency}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-neutral-950 border border-neutral-800 text-emerald-400 font-bold">
                  1,000 {t.etbCurrency}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-neutral-950 border border-neutral-800 text-amber-400 font-bold">
                  {t.customAmountLabel}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0">
              <button
                type="button"
                onClick={openDonationModal}
                className="px-8 py-4 rounded-2xl btn-donate-emerald text-white font-sports font-black text-base uppercase tracking-wider shadow-xl shadow-emerald-950/60 flex items-center justify-center gap-2.5 transition-all transform active:scale-95 hover:scale-102 cursor-pointer"
              >
                <Heart className="w-5 h-5 fill-white text-white" />
                <span>{t.donateBtn}</span>
              </button>
              <span className="text-xxs text-center text-neutral-400 font-medium">
                {language === 'am'
                  ? 'ፈጣን ዲጂታል ደረሰኝ እና የተረጋገጠ የክፍያ መለያ'
                  : 'Instant digital receipt & verified transaction reference'}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 9. Official Mobile App Download Section */}
      {!isInstalled && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-neutral-800 pb-4">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-400 text-xs font-sports font-bold uppercase tracking-wider mb-2">
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>{language === 'am' ? 'ይፋዊ የሞባይል መተግበሪያ' : 'Official Mobile App'}</span>
                </div>
                <h2 className="text-2xl sm:text-4xl font-sports font-black text-white uppercase tracking-wider">
                  {language === 'am' ? 'የክለቡን መተግበሪያ ያውርዱ' : 'Download Club App'}
                </h2>
              </div>
              <p className="text-xs text-neutral-400 max-w-md">
                {language === 'am'
                  ? 'ለአንድሮይድ በቀጥታ APK ያውርዱ፤ ለአይፎን ደግሞ በሳፋሪ በቀላሉ ወደ ዋና ገጽ (Home Screen) ይጨምሩ።'
                  : 'Download the official Android APK file directly or add to iOS home screen for instant access.'}
              </p>
            </div>

            <AppStoreInstallCard mode="embedded" />
          </div>
        </section>
      )}

      {/* 10. Membership CTA Card */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative rounded-3xl overflow-hidden bg-gradient-to-r from-red-950 via-neutral-900 to-green-950 border border-red-800/40 p-8 sm:p-12 shadow-2xl">
          <div className="relative z-10 max-w-2xl space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-red-600/30 border border-red-500/50 text-red-300 text-xs font-bold uppercase tracking-wider">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              <span>{language === 'am' ? 'ይፋዊ የደጋፊዎች ማህበር' : 'Official Supporter Club'}</span>
            </div>

            <h2 className="font-sports font-black text-3xl sm:text-5xl text-white uppercase tracking-wider leading-tight">
              {t.membershipCtaTitle}
            </h2>

            <p className="text-neutral-300 text-sm sm:text-base leading-relaxed">
              {t.membershipCtaDesc}
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-4">
              <a
                href={getPageHref('membership')}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  setCurrentPage('membership');
                }}
                className="px-6 py-3.5 rounded-xl btn-secondary-amber text-white font-bold text-sm sm:text-base uppercase tracking-wider font-sports shadow-xl flex items-center gap-2 transform active:scale-95 transition-all"
              >
                <UserPlus className="w-5 h-5" />
                <span>{t.joinNowBtn}</span>
              </a>

              <a
                href={getPageHref('about')}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  setCurrentPage('about');
                }}
                className="px-6 py-3.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-neutral-200 border border-neutral-700 font-bold text-sm sm:text-base uppercase tracking-wider font-sports transition-colors"
              >
                <span>{language === 'am' ? 'የክለቡን ታሪክ ይወቁ' : 'Learn Club History'}</span>
              </a>
            </div>
          </div>

          <div className="hidden lg:block absolute right-12 top-1/2 -translate-y-1/2 opacity-25 hover:opacity-40 transition-opacity">
            <HalabaCrest size={280} />
          </div>
        </div>
      </section>
    </div>
  );
};
