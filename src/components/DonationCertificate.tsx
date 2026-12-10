import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { toJpeg } from 'html-to-image';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { useClub } from '../context/ClubContext';
import { HALABA_CREST_URL } from './HalabaCrest';
import { buildDonationCertificateUrl } from '../utils/paymentSession';

export interface DonationCertificateProps {
  certificateId: string;
  verificationUrl?: string;
  donorName?: string;
  amount: number;
  currency?: string;
  purpose?: string;
  donationDate?: string;
  donationNumber?: string;
  onOpenVerifyPage?: (certificateId: string) => void;
}

// Clean 3:4 portrait Thank-You Card canvas (compact base width so typography & QR remain large on mobile preview)
const CARD_WIDTH = 720;
const CARD_HEIGHT = 960;

async function waitForCardAssets(element: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font loading errors
    }
  }

  const images = Array.from(element.querySelectorAll('img'));
  await Promise.all(
    images.map((img) => {
      if (img.complete && img.naturalHeight !== 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        setTimeout(done, 1800);
      });
    })
  );

  await new Promise((resolve) => setTimeout(resolve, 120));
}

async function captureThankYouCardJpeg(element: HTMLElement): Promise<string> {
  await waitForCardAssets(element);

  return toJpeg(element, {
    quality: 0.96,
    pixelRatio: 2,
    backgroundColor: '#7F1D1D',
    cacheBust: false,
    skipFonts: true,
    fontEmbedCSS: '',
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
  });
}

export async function downloadDonationThankYouJpeg(
  element: HTMLElement,
  certificateId: string
): Promise<void> {
  const dataUrl = await captureThankYouCardJpeg(element);

  const byteCharacters = atob(dataUrl.split(',')[1]);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const blob = new Blob([new Uint8Array(byteNumbers)], { type: 'image/jpeg' });
  const blobUrl = URL.createObjectURL(blob);

  const safeId = certificateId.replace(/[^a-zA-Z0-9_-]/g, '_') || 'THANK_YOU_CARD';
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = `HALABA-City-FC-Thank-You-Card-${safeId}.jpg`;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();

  setTimeout(() => {
    document.body.removeChild(link);
    URL.revokeObjectURL(blobUrl);
  }, 3000);
}

function formatDisplayDate(raw?: string): string {
  const parsed = raw ? new Date(raw) : new Date();
  const validDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  try {
    return validDate.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return validDate.toISOString().slice(0, 10);
  }
}

interface SimpleThankYouSheetProps {
  certificateId: string;
  verificationUrl: string;
  donorName?: string;
  amount: number;
  currency: string;
  purpose: string;
  formattedDate: string;
  donationNumber?: string;
  language: string;
  logoFailed: boolean;
  onLogoError: () => void;
  copy: {
    clubHeading: string;
    subtitle: string;
    donorColon: string;
    valuedSupporter: string;
    amountColon: string;
    idLabel: string;
    dateLabel: string;
    purposeLabel: string;
    scanVerify: string;
  };
}

const SimpleThankYouSheet: React.FC<SimpleThankYouSheetProps> = ({
  certificateId,
  verificationUrl,
  donorName,
  amount,
  currency,
  purpose,
  formattedDate,
  donationNumber,
  language,
  logoFailed,
  onLogoError,
  copy,
}) => {
  const cleanDonorName = (donorName || '').trim();
  const displayDonor = cleanDonorName || copy.valuedSupporter;
  const formattedNumber = Number(amount || 0).toLocaleString('en-US');
  const displayCurrency = language === 'am' ? 'ብር' : currency;
  const displayAmount = `${formattedNumber} ${displayCurrency}`;

  return (
    <div
      style={{
        width: `${CARD_WIDTH}px`,
        height: `${CARD_HEIGHT}px`,
        position: 'relative',
        overflow: 'hidden',
        boxSizing: 'border-box',
        background: 'linear-gradient(165deg, #991B1B 0%, #7F1D1D 55%, #5C0A10 100%)',
        padding: '22px',
        fontFamily: '"Noto Sans Ethiopic", system-ui, -apple-system, "Segoe UI", sans-serif',
      }}
    >
      {/* Simple top/bottom emerald-gold-red club accent bars */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '8px',
          background: 'linear-gradient(90deg, #DC2626 0%, #D4AF37 50%, #059669 100%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: '8px',
          background: 'linear-gradient(90deg, #059669 0%, #D4AF37 50%, #DC2626 100%)',
        }}
      />

      {/* Inner gold frame container */}
      <div
        style={{
          width: '100%',
          height: '100%',
          border: '2.5px solid #D4AF37',
          borderRadius: '18px',
          boxSizing: 'border-box',
          padding: '28px 34px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'radial-gradient(circle at 50% 18%, rgba(220, 38, 38, 0.25) 0%, rgba(0, 0, 0, 0.14) 100%)',
        }}
      >
        {/* 1. Header: Crest + Club Title + Thank You Message */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: '126px',
              height: '126px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {!logoFailed ? (
              <img
                src={HALABA_CREST_URL}
                alt="HALABA City FC Official Crest"
                onError={onLogoError}
                style={{
                  width: '120px',
                  height: '120px',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            ) : (
              <svg viewBox="0 0 100 112" width="108" height="120" xmlns="http://www.w3.org/2000/svg">
                <path
                  d="M50 4 L92 18 L86 64 C83 84 68 98 50 108 C32 98 17 84 14 64 L8 18 Z"
                  fill="#991B1B"
                  stroke="#D4AF37"
                  strokeWidth="4"
                />
                <path d="M50 10 L86 22 L81 62 C78 79 65 92 50 100 Z" fill="#065F46" />
                <text
                  x="50"
                  y="64"
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="26"
                  fontWeight="bold"
                  fontFamily="sans-serif"
                >
                  HC
                </text>
              </svg>
            )}
          </div>

          <h2
            style={{
              margin: '12px 0 0 0',
              fontSize: language === 'am' ? '34px' : '36px',
              fontWeight: 900,
              letterSpacing: language === 'am' ? '0.02em' : '0.06em',
              color: '#F5D57A',
              lineHeight: 1.15,
            }}
          >
            {copy.clubHeading}
          </h2>

          <div
            style={{
              marginTop: '6px',
              fontSize: '26px',
              fontWeight: 800,
              color: '#FFFFFF',
              lineHeight: 1.2,
            }}
          >
            {copy.subtitle}
          </div>
        </div>

        {/* 2. Simple High-Contrast Cream Center Card */}
        <div
          style={{
            width: '100%',
            backgroundColor: '#FAF7F0',
            border: '2.5px solid #D4AF37',
            borderRadius: '18px',
            padding: '28px 32px',
            boxSizing: 'border-box',
            textAlign: 'center',
            color: '#111827',
            boxShadow: '0 12px 26px rgba(0, 0, 0, 0.32)',
          }}
        >
          <div
            style={{
              fontSize: '22px',
              fontWeight: 700,
              color: '#57534E',
            }}
          >
            {copy.donorColon}
          </div>

          <div
            style={{
              marginTop: '8px',
              fontSize: cleanDonorName.length > 20 ? '36px' : '44px',
              fontWeight: 900,
              color: '#111827',
              lineHeight: 1.15,
              wordBreak: 'break-word',
            }}
          >
            {displayDonor}
          </div>

          <div
            style={{
              width: '72%',
              height: '2px',
              backgroundColor: '#E5DEC9',
              margin: '18px auto',
            }}
          />

          {/* Clean Gold + Crimson Amount Box */}
          <div
            style={{
              display: 'inline-block',
              minWidth: '340px',
              borderRadius: '14px',
              border: '2.5px solid #D4AF37',
              overflow: 'hidden',
              backgroundColor: '#88131B',
            }}
          >
            <div
              style={{
                backgroundColor: '#E8C568',
                color: '#1C1917',
                padding: '7px 20px',
                fontSize: '20px',
                fontWeight: 800,
                borderBottom: '2px solid #B58524',
              }}
            >
              {copy.amountColon}
            </div>
            <div
              style={{
                backgroundColor: '#88131B',
                color: '#FFFFFF',
                padding: '12px 24px',
                fontSize: '42px',
                fontWeight: 900,
                lineHeight: 1.15,
              }}
            >
              {displayAmount}
            </div>
          </div>

          {/* Large Readable Date & Purpose Row */}
          <div
            style={{
              marginTop: '20px',
              paddingTop: '16px',
              borderTop: '1.5px solid #E5DEC9',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '16px',
              textAlign: 'left',
              fontSize: '18px',
              color: '#292524',
            }}
          >
            <div style={{ flex: 1 }}>
              <span style={{ fontWeight: 700, color: '#78716C' }}>{copy.purposeLabel}: </span>
              <span style={{ fontWeight: 800, color: '#065F46' }}>{purpose}</span>
            </div>
            <div style={{ whiteSpace: 'nowrap' }}>
              <span style={{ fontWeight: 700, color: '#78716C' }}>{copy.dateLabel}: </span>
              <span style={{ fontWeight: 800, color: '#111827' }}>{formattedDate}</span>
            </div>
          </div>
        </div>

        {/* 3. Large, Prominent QR Code Verification Footer */}
        <div
          style={{
            width: '100%',
            backgroundColor: '#FFFFFF',
            border: '2.5px solid #D4AF37',
            borderRadius: '16px',
            padding: '16px 22px',
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '20px',
            color: '#111827',
          }}
        >
          <div style={{ textAlign: 'left', flex: 1 }}>
            <div
              style={{
                fontSize: '19px',
                fontWeight: 900,
                color: '#065F46',
                lineHeight: 1.2,
              }}
            >
              {copy.scanVerify}
            </div>
            <div
              style={{
                marginTop: '6px',
                fontFamily: '"Courier New", Courier, monospace',
                fontSize: '20px',
                fontWeight: 900,
                color: '#991B1B',
                letterSpacing: '0.03em',
              }}
            >
              {certificateId}
            </div>
            <div
              style={{
                marginTop: '4px',
                fontSize: '15px',
                fontWeight: 700,
                color: '#57534E',
              }}
            >
              halabacitysc.com/verify-certificate
              {donationNumber ? ` • #${donationNumber}` : ''}
            </div>
          </div>

          <div
            style={{
              padding: '8px',
              backgroundColor: '#FFFFFF',
              border: '2px solid #111827',
              borderRadius: '10px',
              flexShrink: 0,
            }}
          >
            <QRCodeSVG
              value={verificationUrl}
              size={128}
              level="M"
              bgColor="#FFFFFF"
              fgColor="#111827"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export const DonationCertificate: React.FC<DonationCertificateProps> = ({
  certificateId,
  verificationUrl,
  donorName,
  amount,
  currency = 'ETB',
  purpose,
  donationDate,
  donationNumber,
  onOpenVerifyPage,
}) => {
  const { t, language } = useClub();
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const exportSheetRef = useRef<HTMLDivElement>(null);
  const [previewScale, setPreviewScale] = useState(0.65);
  const [isDownloadingJpeg, setIsDownloadingJpeg] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const resolvedVerificationUrl =
    verificationUrl || buildDonationCertificateUrl(certificateId);
  const resolvedPurpose = (purpose || '').trim() || t.purposeGeneral;
  const formattedDate = formatDisplayDate(donationDate);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;

    const updateScale = () => {
      const width = el.clientWidth;
      if (width > 0) {
        setPreviewScale(width / CARD_WIDTH);
      }
    };

    updateScale();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateScale);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, []);

  const copyPayload = {
    clubHeading: t.certClubHeading,
    subtitle: t.certSubtitle,
    donorColon: t.certDonorColon,
    valuedSupporter: t.certValuedSupporter,
    amountColon: t.certAmountColon,
    idLabel: t.certIdLabel,
    dateLabel: t.certDateLabel,
    purposeLabel: t.certPurposeLabel,
    scanVerify: t.certScanVerify,
  };

  const handleDownloadJpeg = async () => {
    if (!exportSheetRef.current || isDownloadingJpeg) return;
    setIsDownloadingJpeg(true);
    setDownloadError(null);
    try {
      await downloadDonationThankYouJpeg(exportSheetRef.current, certificateId);
    } catch (err: any) {
      console.error('Failed to generate thank-you card JPEG:', err);
      setDownloadError(
        language === 'am'
          ? 'ምስሉን ማውረድ አልተቻለም። እባክዎ እንደገና ይሞክሩ።'
          : 'Could not download JPEG image in this browser. You can still print the card.'
      );
    } finally {
      setIsDownloadingJpeg(false);
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const handleCopyLink = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(resolvedVerificationUrl);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2500);
      }
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  return (
    <div className="space-y-4 text-left">
      {/* Header strip above Thank-You Card preview */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 text-xs text-amber-300 font-semibold">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{t.certTitle}</span>
        </div>
        <span className="text-xs font-mono font-bold text-amber-300">{certificateId}</span>
      </div>

      {/* Large Responsive 3:4 Portrait Thank-You Card Preview */}
      <div
        ref={previewContainerRef}
        className="no-print w-full max-w-[500px] mx-auto relative overflow-hidden rounded-2xl border border-amber-500/40 bg-[#7F1D1D] shadow-2xl"
        style={{ aspectRatio: '3 / 4' }}
      >
        <div
          style={{
            width: `${CARD_WIDTH}px`,
            height: `${CARD_HEIGHT}px`,
            transform: `scale(${previewScale})`,
            transformOrigin: 'top left',
            pointerEvents: 'none',
          }}
        >
          <SimpleThankYouSheet
            certificateId={certificateId}
            verificationUrl={resolvedVerificationUrl}
            donorName={donorName}
            amount={amount}
            currency={currency}
            purpose={resolvedPurpose}
            formattedDate={formattedDate}
            donationNumber={donationNumber}
            language={language}
            logoFailed={logoFailed}
            onLogoError={() => setLogoFailed(true)}
            copy={copyPayload}
          />
        </div>
      </div>

      {downloadError && (
        <div className="no-print px-3 py-2 rounded-lg bg-red-950/70 border border-red-700/70 text-red-200 text-xs">
          {downloadError}
        </div>
      )}

      {/* Action Toolbar */}
      <div className="no-print flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleDownloadJpeg()}
          disabled={isDownloadingJpeg}
          className="flex-1 min-w-[200px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-neutral-950 font-sports font-black uppercase tracking-wider text-xs shadow-lg flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          {isDownloadingJpeg ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          <span>{isDownloadingJpeg ? t.certGeneratingJpeg : t.certDownloadJpeg}</span>
        </button>

        <button
          type="button"
          onClick={handlePrint}
          className="py-2.5 px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-white font-sports font-bold uppercase tracking-wider text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Printer className="w-4 h-4 text-emerald-400" />
          <span>{t.certPrint}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="py-2.5 px-3.5 rounded-xl bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-neutral-200 font-sports font-bold uppercase tracking-wider text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
        >
          {copiedLink ? (
            <Check className="w-4 h-4 text-emerald-400" />
          ) : (
            <Copy className="w-4 h-4 text-amber-400" />
          )}
          <span>{copiedLink ? (language === 'am' ? 'ተቀድቷል' : 'Copied!') : t.certCopyLink}</span>
        </button>

        {onOpenVerifyPage && (
          <button
            type="button"
            onClick={() => onOpenVerifyPage(certificateId)}
            className="py-2.5 px-3.5 rounded-xl bg-emerald-950/70 hover:bg-emerald-900/70 border border-emerald-700/60 text-emerald-200 font-sports font-bold uppercase tracking-wider text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{t.certVerifyBtn}</span>
          </button>
        )}
      </div>

      {/* Offscreen full-resolution surface for JPEG / PDF export & native print */}
      <div
        id="printable-donation-certificate"
        ref={exportSheetRef}
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-12000px',
          top: 0,
          width: `${CARD_WIDTH}px`,
          height: `${CARD_HEIGHT}px`,
          pointerEvents: 'none',
          zIndex: -1,
        }}
      >
        <SimpleThankYouSheet
          certificateId={certificateId}
          verificationUrl={resolvedVerificationUrl}
          donorName={donorName}
          amount={amount}
          currency={currency}
          purpose={resolvedPurpose}
          formattedDate={formattedDate}
          donationNumber={donationNumber}
          language={language}
          logoFailed={logoFailed}
          onLogoError={() => setLogoFailed(true)}
          copy={copyPayload}
        />
      </div>
    </div>
  );
};
