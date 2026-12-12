import React, { useState, useEffect, useRef } from 'react';
import { useClub } from '../context/ClubContext';
import { Sponsor } from '../types';
import {
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Pencil,
  ExternalLink,
} from 'lucide-react';
import { NetVibeSvgEmblem } from './NetVibeLogo';
import { getSafeExternalUrl, getSafeImageUrl } from '../utils/url';

interface SponsorAutoSliderProps {
  className?: string;
  autoPlayInterval?: number;
}

export const SponsorAutoSlider: React.FC<SponsorAutoSliderProps> = ({
  className = '',
  autoPlayInterval = 4500,
}) => {
  const { t, sponsors, language, setCurrentPage, isAdminLoggedIn } = useClub();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [imageErrorMap, setImageErrorMap] = useState<Record<string, boolean>>({});
  const timerRef = useRef<number | null>(null);

  const activeSponsors = sponsors
    .filter((s) => s.active !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const totalSponsors = activeSponsors.length;

  const handleNext = () => {
    if (totalSponsors <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % totalSponsors);
  };

  const handlePrev = () => {
    if (totalSponsors <= 1) return;
    setCurrentIndex((prev) => (prev - 1 + totalSponsors) % totalSponsors);
  };

  useEffect(() => {
    if (isPaused || totalSponsors <= 1) return;

    timerRef.current = window.setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % totalSponsors);
    }, autoPlayInterval);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
    };
  }, [isPaused, totalSponsors, autoPlayInterval]);

  useEffect(() => {
    if (currentIndex >= totalSponsors && totalSponsors > 0) {
      setCurrentIndex(0);
    }
  }, [totalSponsors, currentIndex]);

  if (totalSponsors === 0) {
    return null;
  }

  const currentSponsor: Sponsor = activeSponsors[currentIndex] || activeSponsors[0];

  const isNetVibe =
    currentSponsor.id.includes('netvibe') ||
    currentSponsor.name.toLowerCase().includes('netvibe');

  const localizedName =
    language === 'am' && currentSponsor.nameAm
      ? currentSponsor.nameAm
      : language === 'om' && currentSponsor.nameOm
      ? currentSponsor.nameOm
      : currentSponsor.name;

  const localizedTier =
    language === 'am' && currentSponsor.tierAm
      ? currentSponsor.tierAm
      : currentSponsor.tier;

  const hasImageError = Boolean(imageErrorMap[currentSponsor.id]);
  const safeImageUrl = getSafeImageUrl(currentSponsor.imageUrl);
  const safeWebsiteUrl = getSafeExternalUrl(currentSponsor.websiteUrl);

  const sponsorCardContent = (
    <div className="flex items-center justify-center gap-3 sm:gap-4 px-2 py-1 rounded-xl hover:bg-white/5 transition-colors min-w-0 max-w-full">
      {hasImageError || !safeImageUrl ? (
        isNetVibe ? (
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-neutral-900 border border-neutral-700/80 flex items-center justify-center shrink-0">
            <NetVibeSvgEmblem sizePx={30} />
          </div>
        ) : (
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center text-amber-400 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
        )
      ) : (
        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-neutral-900/90 border border-neutral-700/70 overflow-hidden flex items-center justify-center shrink-0 shadow-md">
          <img
            key={currentSponsor.id}
            src={safeImageUrl}
            alt={localizedName}
            width={56}
            height={56}
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
            onError={() => {
              setImageErrorMap((prev) => ({ ...prev, [currentSponsor.id]: true }));
            }}
          />
        </div>
      )}

      <div className="min-w-0 text-left">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-sports font-black text-base sm:text-xl text-white uppercase tracking-wide leading-tight truncate">
            {localizedName}
          </span>
          {safeWebsiteUrl && (
            <ExternalLink className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
          )}
        </div>
        {localizedTier && (
          <span className="block text-[11px] sm:text-xs font-semibold text-emerald-400 truncate mt-0.5">
            {localizedTier}
          </span>
        )}
      </div>
    </div>
  );

  return (
    <div
      className={`w-full max-w-4xl mx-auto select-none ${className}`}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      role="region"
      aria-label={t.ourSponsorsTitle || 'Our Sponsors & Partners'}
    >
      <div className="sponsor-strip-border p-[1px] rounded-2xl shadow-2xl">
        <div className="sponsor-strip-inner backdrop-blur-md rounded-[15px] px-2.5 sm:px-5 py-3 sm:py-3.5 relative">
          {/* Centered Gold Title + Optional Admin Edit Posters Button */}
          <div className="relative flex items-center justify-center mb-2 sm:mb-2.5 min-h-[20px]">
            <h2 className="text-xs sm:text-sm font-sports font-black uppercase tracking-[0.16em] text-[#f5c542] text-center">
              {t.ourSponsorsTitle || 'Our Sponsors & Partners'}
            </h2>

            {isAdminLoggedIn && (
              <button
                type="button"
                onClick={() => setCurrentPage('admin')}
                className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-900/90 hover:bg-neutral-800 border border-amber-500/40 text-amber-300 text-[10px] font-sports font-bold uppercase tracking-wider transition-colors cursor-pointer"
              >
                <Pencil className="w-2.5 h-2.5" />
                <span className="hidden sm:inline">
                  {language === 'am' ? 'አርትዕ' : 'Edit Posters'}
                </span>
              </button>
            )}
          </div>

          {/* Single Sponsor Slide Row */}
          <div className="flex items-center justify-between gap-2 sm:gap-4">
            <button
              type="button"
              onClick={handlePrev}
              disabled={totalSponsors <= 1}
              aria-label="Previous sponsor"
              className="w-8 h-9 sm:w-9 sm:h-10 rounded-lg flex items-center justify-center text-neutral-200 hover:text-white hover:bg-white/10 transition-colors shrink-0 disabled:opacity-30 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="flex-1 min-w-0 flex items-center justify-center">
              {safeWebsiteUrl ? (
                <a
                  href={safeWebsiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={localizedName}
                  className="max-w-full min-w-0"
                >
                  {sponsorCardContent}
                </a>
              ) : (
                <div title={localizedName} className="max-w-full min-w-0">
                  {sponsorCardContent}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleNext}
              disabled={totalSponsors <= 1}
              aria-label="Next sponsor"
              className="w-8 h-9 sm:w-9 sm:h-10 rounded-lg flex items-center justify-center text-neutral-200 hover:text-white hover:bg-white/10 transition-colors shrink-0 disabled:opacity-30 cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Subtle Slide Indicator Dots */}
          {totalSponsors > 1 && (
            <div className="mt-2 flex items-center justify-center gap-1.5">
              {activeSponsors.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  aria-label={`Show sponsor ${idx + 1}: ${s.name}`}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    idx === currentIndex
                      ? 'w-5 bg-[#f5c542]'
                      : 'w-1.5 bg-neutral-600 hover:bg-neutral-400'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
