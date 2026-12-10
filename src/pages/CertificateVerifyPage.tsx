import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Coins,
  FileBadge2,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Target,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import { HalabaCrest } from '../components/HalabaCrest';
import { DonationCertificateVerification } from '../types';
import { verifyDonationCertificate } from '../utils/paymentSession';

function readInitialCertIdFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (
    params.get('id') ||
    params.get('verify_cert') ||
    params.get('certificate_id') ||
    ''
  ).trim();
}

function formatVerifiedDate(raw?: string): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export const CertificateVerifyPage: React.FC = () => {
  const { t, language, setCurrentPage } = useClub();
  const [inputCertId, setInputCertId] = useState<string>(readInitialCertIdFromUrl);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [result, setResult] = useState<DonationCertificateVerification | null>(null);
  const [searchedId, setSearchedId] = useState<string>('');

  const runVerification = useCallback(async (rawId: string, syncUrl = false) => {
    const clean = rawId.trim().toUpperCase();
    if (!clean) {
      setResult(null);
      setSearchedId('');
      return;
    }

    setInputCertId(clean);
    setSearchedId(clean);
    setIsLoading(true);

    if (syncUrl && typeof window !== 'undefined') {
      try {
        const nextUrl = `/verify-certificate?id=${encodeURIComponent(clean)}`;
        window.history.replaceState({}, document.title, nextUrl);
      } catch {
        // Ignore history errors
      }
    }

    try {
      const response = await verifyDonationCertificate(clean);
      setResult(response);
    } catch (err: any) {
      setResult({
        success: false,
        valid: false,
        error: err?.message || 'Unable to verify certificate at this moment.',
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialId = readInitialCertIdFromUrl();
    if (initialId) {
      void runVerification(initialId, false);
    }
  }, [runVerification]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runVerification(inputCertId, true);
  };

  return (
    <div className="min-h-[82vh] bg-neutral-950 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <button
          type="button"
          onClick={() => setCurrentPage('home')}
          className="inline-flex items-center gap-2 text-xs font-sports font-bold uppercase tracking-wider text-neutral-400 hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t.navHome}</span>
        </button>

        {/* Official Club Verification Header */}
        <section className="rounded-3xl bg-neutral-900 border border-neutral-800 p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-b border-neutral-800 pb-6">
            <div className="shrink-0">
              <HalabaCrest size={56} />
            </div>
            <div className="space-y-1">
              <div className="text-xxs font-mono uppercase tracking-widest text-amber-400 font-bold">
                HALABA CITY FC · OFFICIAL PUBLIC REGISTRY
              </div>
              <h1 className="font-sports font-black text-2xl sm:text-3xl text-white uppercase tracking-wide">
                {t.certVerifyPageTitle}
              </h1>
              <p className="text-xs sm:text-sm text-neutral-400 leading-relaxed max-w-2xl">
                {t.certVerifyPageSubtitle}
              </p>
            </div>
          </div>

          {/* Search Form */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <label
              htmlFor="certificate-id-input"
              className="block text-xs font-sports font-bold uppercase tracking-wider text-neutral-300"
            >
              {t.certIdLabel}
            </label>
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="certificate-id-input"
                  type="text"
                  value={inputCertId}
                  onChange={(e) => setInputCertId(e.target.value)}
                  placeholder="HCFC-CERT-XXXXXXXXXXXX"
                  className="w-full pl-10 pr-4 py-3 rounded-xl bg-neutral-950 border border-neutral-800 text-white placeholder-neutral-500 text-sm font-mono focus:outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={isLoading || !inputCertId.trim()}
                className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-sports font-black uppercase tracking-wider text-xs shadow-lg flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {isLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                <span>{t.certVerifyBtn}</span>
              </button>
            </div>
          </form>

          {/* Loading State */}
          {isLoading && (
            <div className="py-8 text-center space-y-3 border border-neutral-800 rounded-2xl bg-neutral-950">
              <Loader2 className="w-8 h-8 text-emerald-400 animate-spin mx-auto" />
              <p className="text-xs text-neutral-400 font-mono">
                {language === 'am'
                  ? 'የምስክር ወረቀቱን በክለቡ ቋት ውስጥ በማረጋገጥ ላይ...'
                  : `Checking HALABA City FC payment registry for ${searchedId}...`}
              </p>
            </div>
          )}

          {/* Verified Authentic Result */}
          {!isLoading && result?.valid && (
            <div className="rounded-2xl bg-emerald-950/35 border border-emerald-600/60 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-800/50 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-emerald-900/80 border border-emerald-500/60 text-emerald-300 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-xs font-sports font-black uppercase tracking-wider text-emerald-300">
                      {t.certVerifyValidBadge}
                    </div>
                    <div className="text-xs text-neutral-300">
                      {result.clubName || 'HALABA City FC'} · Official Chapa-Verified Donation
                    </div>
                  </div>
                </div>
                <span className="font-mono text-xs font-bold text-amber-300">
                  {result.certificateId}
                </span>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-1">
                  <dt className="text-neutral-400 flex items-center gap-1.5 uppercase tracking-wider text-xxs font-bold">
                    <FileBadge2 className="w-3.5 h-3.5 text-amber-400" />
                    <span>{t.certIdLabel}</span>
                  </dt>
                  <dd className="font-mono font-bold text-sm text-white">
                    {result.certificateId}
                  </dd>
                </div>

                <div className="p-4 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-1">
                  <dt className="text-neutral-400 flex items-center gap-1.5 uppercase tracking-wider text-xxs font-bold">
                    <Coins className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Contribution Amount</span>
                  </dt>
                  <dd className="font-sports font-black text-lg text-emerald-400 tabular-nums">
                    {Number(result.amount || 0).toLocaleString('en-US')} {result.currency || 'ETB'}
                  </dd>
                </div>

                <div className="p-4 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-1">
                  <dt className="text-neutral-400 flex items-center gap-1.5 uppercase tracking-wider text-xxs font-bold">
                    <Calendar className="w-3.5 h-3.5 text-amber-400" />
                    <span>{t.certDateLabel}</span>
                  </dt>
                  <dd className="font-semibold text-sm text-white">
                    {formatVerifiedDate(result.donationDate || result.verifiedAt)}
                  </dd>
                </div>

                <div className="p-4 rounded-xl bg-neutral-950/80 border border-neutral-800 space-y-1">
                  <dt className="text-neutral-400 flex items-center gap-1.5 uppercase tracking-wider text-xxs font-bold">
                    <Target className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{t.certPurposeLabel}</span>
                  </dt>
                  <dd className="font-semibold text-sm text-neutral-100">
                    {result.purpose || t.purposeGeneral}
                  </dd>
                </div>
              </dl>

              <p className="text-xxs text-neutral-400 leading-relaxed">
                {language === 'am'
                  ? 'የለጋሾችን ግላዊነት ለመጠበቅ ስልክ ቁጥር፣ ኢሜይል እና ሌሎች የግል መረጃዎች በሕዝብ ማረጋገጫ ገጽ ላይ አይታዩም።'
                  : 'For supporter privacy protection, phone numbers, email addresses, and internal payment references are omitted from public verification.'}
              </p>
            </div>
          )}

          {/* Rejected / Invalid Result */}
          {!isLoading && result && !result.valid && (
            <div className="rounded-2xl bg-red-950/40 border border-red-700/60 p-6 space-y-2 text-center">
              <ShieldAlert className="w-9 h-9 text-red-400 mx-auto" />
              <h2 className="font-sports font-black text-lg uppercase tracking-wider text-white">
                {t.certVerifyInvalidBadge}
              </h2>
              <p className="text-xs text-red-200 max-w-md mx-auto">
                {result.error ||
                  (language === 'am'
                    ? 'ይህ የምስክር ወረቀት መለያ በተረጋገጠ ልገሳ መዝገብ ውስጥ አልተገኘም።'
                    : 'No verified HALABA City FC donation matched this Certificate ID.')}
              </p>
              {searchedId && (
                <p className="text-xxs font-mono text-neutral-400 pt-1">
                  Queried ID: {searchedId}
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
