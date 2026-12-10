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

const CERTIFICATE_WIDTH = 1123;
const CERTIFICATE_HEIGHT = 794;

async function waitForCertificateAssets(element: HTMLElement): Promise<void> {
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

export async function downloadDonationCertificatePdf(
  element: HTMLElement,
  certificateId: string
): Promise<void> {
  await waitForCertificateAssets(element);

  const imageDataUrl = await toJpeg(element, {
    quality: 0.95,
    pixelRatio: 2,
    backgroundColor: '#FAF8F3',
    cacheBust: false,
    skipFonts: true,
    fontEmbedCSS: '',
    width: CERTIFICATE_WIDTH,
    height: CERTIFICATE_HEIGHT,
  });

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pdf.addImage(imageDataUrl, 'JPEG', 0, 0, 297, 210, undefined, 'FAST');

  const safeId = certificateId.replace(/[^a-zA-Z0-9_-]/g, '_') || 'CERTIFICATE';
  pdf.save(`HALABA-City-FC-Donation-Certificate-${safeId}.pdf`);
}

function formatDisplayDate(raw?: string, language: string = 'en'): string {
  const parsed = raw ? new Date(raw) : new Date();
  const validDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  try {
    return validDate.toLocaleDateString(
      language === 'am' ? 'en-US' : language === 'om' ? 'en-US' : 'en-US',
      { year: 'numeric', month: 'long', day: 'numeric' }
    );
  } catch {
    return validDate.toISOString().slice(0, 10);
  }
}

interface CertificateSheetProps {
  certificateId: string;
  verificationUrl: string;
  donorName?: string;
  amount: number;
  currency: string;
  purpose: string;
  formattedDate: string;
  donationNumber?: string;
  logoFailed: boolean;
  onLogoError: () => void;
  copy: {
    title: string;
    subtitle: string;
    presentedTo: string;
    valuedSupporter: string;
    messagePrefix: string;
    messageSuffix: string;
    closing: string;
    idLabel: string;
    dateLabel: string;
    purposeLabel: string;
    scanVerify: string;
  };
}

const CertificateA4Sheet: React.FC<CertificateSheetProps> = ({
  certificateId,
  verificationUrl,
  donorName,
  amount,
  currency,
  purpose,
  formattedDate,
  donationNumber,
  logoFailed,
  onLogoError,
  copy,
}) => {
  const cleanDonorName = (donorName || '').trim();
  const displayDonor = cleanDonorName || copy.valuedSupporter;
  const formattedAmount = `${Number(amount || 0).toLocaleString('en-US')} ${currency}`;

  return (
    <div
      style={{
        width: `${CERTIFICATE_WIDTH}px`,
        height: `${CERTIFICATE_HEIGHT}px`,
        backgroundColor: '#FAF8F3',
        color: '#1C1917',
        position: 'relative',
        overflow: 'hidden',
        boxSizing: 'border-box',
        padding: '26px',
        fontFamily: 'Georgia, "Times New Roman", "Noto Sans Ethiopic", serif',
      }}
    >
      {/* Top & bottom subtle heritage color ribbon */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '8px',
          background: 'linear-gradient(90deg, #991B1B 0%, #B45309 50%, #065F46 100%)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: '8px',
          background: 'linear-gradient(90deg, #065F46 0%, #B45309 50%, #991B1B 100%)',
        }}
      />

      {/* Outer ornamental crimson frame */}
      <div
        style={{
          width: '100%',
          height: '100%',
          border: '3px solid #991B1B',
          boxSizing: 'border-box',
          padding: '8px',
          position: 'relative',
          backgroundColor: '#FAF8F3',
        }}
      >
        {/* Inner fine emerald frame */}
        <div
          style={{
            width: '100%',
            height: '100%',
            border: '1.5px solid #065F46',
            boxSizing: 'border-box',
            padding: '26px 40px 24px 40px',
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            backgroundColor: '#FFFEFB',
          }}
        >
          {/* Corner geometric gold ornaments */}
          {[
            { top: '6px', left: '6px', borderTop: '3px solid #B45309', borderLeft: '3px solid #B45309' },
            { top: '6px', right: '6px', borderTop: '3px solid #B45309', borderRight: '3px solid #B45309' },
            { bottom: '6px', left: '6px', borderBottom: '3px solid #B45309', borderLeft: '3px solid #B45309' },
            { bottom: '6px', right: '6px', borderBottom: '3px solid #B45309', borderRight: '3px solid #B45309' },
          ].map((cornerStyle, idx) => (
            <div
              key={idx}
              style={{
                position: 'absolute',
                width: '24px',
                height: '24px',
                pointerEvents: 'none',
                ...cornerStyle,
              }}
            />
          ))}

          {/* Header Band: Official Club Identity & Crest */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '1px solid #E5DEC9',
              paddingBottom: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
              <div
                style={{
                  width: '74px',
                  height: '74px',
                  borderRadius: '50%',
                  border: '2px solid #B45309',
                  backgroundColor: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '4px',
                  boxSizing: 'border-box',
                }}
              >
                {!logoFailed ? (
                  <img
                    src={HALABA_CREST_URL}
                    alt="HALABA City FC Official Crest"
                    onError={onLogoError}
                    style={{
                      width: '62px',
                      height: '62px',
                      objectFit: 'contain',
                      display: 'block',
                    }}
                  />
                ) : (
                  <svg viewBox="0 0 100 112" width="56" height="62" xmlns="http://www.w3.org/2000/svg">
                    <path
                      d="M50 4 L92 18 L86 64 C83 84 68 98 50 108 C32 98 17 84 14 64 L8 18 Z"
                      fill="#991B1B"
                      stroke="#B45309"
                      strokeWidth="4"
                    />
                    <path
                      d="M50 10 L86 22 L81 62 C78 79 65 92 50 100 Z"
                      fill="#065F46"
                    />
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

              <div>
                <div
                  style={{
                    fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
                    fontSize: '23px',
                    fontWeight: 900,
                    letterSpacing: '0.1em',
                    color: '#991B1B',
                    textTransform: 'uppercase',
                    lineHeight: 1.1,
                  }}
                >
                  HALABA CITY FC
                </div>
                <div
                  style={{
                    fontFamily: '"Noto Sans Ethiopic", Georgia, serif',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: '#065F46',
                    marginTop: '3px',
                  }}
                >
                  ሀላባ ከተማ እግርኳስ ክለብ • BERBEREWOCHU
                </div>
                <div
                  style={{
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.18em',
                    color: '#78716C',
                    textTransform: 'uppercase',
                    marginTop: '3px',
                  }}
                >
                  HALABA KULITO, CENTRAL ETHIOPIA • EST. 1966 E.C.
                </div>
              </div>
            </div>

            {/* Official Certificate Registry Block */}
            <div style={{ textAlign: 'right' }}>
              <div
                style={{
                  fontFamily: 'system-ui, -apple-system, sans-serif',
                  fontSize: '10px',
                  fontWeight: 700,
                  letterSpacing: '0.16em',
                  color: '#78716C',
                  textTransform: 'uppercase',
                }}
              >
                {copy.idLabel}
              </div>
              <div
                style={{
                  fontFamily: '"Courier New", Courier, monospace',
                  fontSize: '15px',
                  fontWeight: 700,
                  color: '#1C1917',
                  marginTop: '2px',
                  letterSpacing: '0.04em',
                }}
              >
                {certificateId}
              </div>
              {donationNumber && (
                <div
                  style={{
                    fontFamily: '"Courier New", Courier, monospace',
                    fontSize: '11px',
                    color: '#57534E',
                    marginTop: '3px',
                  }}
                >
                  Ref: {donationNumber}
                </div>
              )}
            </div>
          </div>

          {/* Central Tribute Area */}
          <div
            style={{
              textAlign: 'center',
              padding: '8px 24px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '11px',
                fontWeight: 800,
                letterSpacing: '0.26em',
                color: '#B45309',
                textTransform: 'uppercase',
                marginBottom: '6px',
              }}
            >
              {copy.subtitle}
            </div>

            <h2
              style={{
                margin: 0,
                fontSize: '40px',
                fontWeight: 700,
                letterSpacing: '0.07em',
                color: '#1C1917',
                textTransform: 'uppercase',
                lineHeight: 1.12,
              }}
            >
              {copy.title}
            </h2>

            <div
              style={{
                width: '180px',
                height: '2px',
                background: 'linear-gradient(90deg, transparent, #B45309, transparent)',
                margin: '12px auto 14px auto',
              }}
            />

            <div
              style={{
                fontFamily: 'system-ui, -apple-system, sans-serif',
                fontSize: '12px',
                fontWeight: 600,
                letterSpacing: '0.14em',
                color: '#57534E',
                textTransform: 'uppercase',
              }}
            >
              {copy.presentedTo}
            </div>

            <div
              style={{
                fontSize: '36px',
                fontWeight: 700,
                color: '#991B1B',
                marginTop: '8px',
                marginBottom: '12px',
                paddingBottom: '6px',
                borderBottom: '1.5px solid #D6CEBE',
                minWidth: '460px',
                maxWidth: '820px',
                lineHeight: 1.2,
              }}
            >
              {displayDonor}
            </div>

            <p
              style={{
                margin: '0 auto',
                maxWidth: '780px',
                fontSize: '16px',
                lineHeight: 1.55,
                color: '#292524',
              }}
            >
              {copy.messagePrefix}{' '}
              <strong
                style={{
                  color: '#065F46',
                  fontFamily: 'system-ui, -apple-system, sans-serif',
                  fontWeight: 800,
                  fontSize: '18px',
                  padding: '2px 8px',
                  backgroundColor: '#ECFDF5',
                  border: '1px solid #A7F3D0',
                  borderRadius: '4px',
                  display: 'inline-block',
                }}
              >
                {formattedAmount}
              </strong>{' '}
              {copy.messageSuffix}
            </p>

            {/* Key Contribution Details Strip */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '34px',
                marginTop: '18px',
                padding: '10px 28px',
                backgroundColor: '#F5F2EA',
                border: '1px solid #E5DEC9',
                borderRadius: '6px',
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.14em',
                    color: '#78716C',
                    textTransform: 'uppercase',
                  }}
                >
                  {copy.purposeLabel}
                </div>
                <div
                  style={{
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: '#1C1917',
                    marginTop: '2px',
                  }}
                >
                  {purpose}
                </div>
              </div>

              <div style={{ width: '1px', height: '28px', backgroundColor: '#D6CEBE' }} />

              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.14em',
                    color: '#78716C',
                    textTransform: 'uppercase',
                  }}
                >
                  {copy.dateLabel}
                </div>
                <div
                  style={{
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '13px',
                    fontWeight: 700,
                    color: '#1C1917',
                    marginTop: '2px',
                  }}
                >
                  {formattedDate}
                </div>
              </div>

              <div style={{ width: '1px', height: '28px', backgroundColor: '#D6CEBE' }} />

              <div style={{ textAlign: 'center' }}>
                <div
                  style={{
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.14em',
                    color: '#78716C',
                    textTransform: 'uppercase',
                  }}
                >
                  Amount (ETB)
                </div>
                <div
                  style={{
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '14px',
                    fontWeight: 900,
                    color: '#065F46',
                    marginTop: '2px',
                  }}
                >
                  {formattedAmount}
                </div>
              </div>
            </div>
          </div>

          {/* Footer Band: Official Closing, Stamp Seal, and QR Authenticity Verification */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              borderTop: '1px solid #E5DEC9',
              paddingTop: '14px',
              gap: '24px',
            }}
          >
            {/* Left: Official Club Closing Message & Signatory */}
            <div style={{ flex: 1 }}>
              <p
                style={{
                  margin: 0,
                  fontSize: '13px',
                  fontStyle: 'italic',
                  color: '#44403C',
                  lineHeight: 1.45,
                  maxWidth: '470px',
                }}
              >
                “{copy.closing}”
              </p>
              <div style={{ display: 'flex', gap: '42px', marginTop: '18px' }}>
                <div>
                  <div
                    style={{
                      width: '185px',
                      borderBottom: '1px solid #78716C',
                      paddingBottom: '3px',
                      fontSize: '13px',
                      fontWeight: 700,
                      color: '#1C1917',
                    }}
                  >
                    HALABA City FC Management
                  </div>
                  <div
                    style={{
                      fontFamily: 'system-ui, -apple-system, sans-serif',
                      fontSize: '10px',
                      color: '#78716C',
                      textTransform: 'uppercase',
                      letterSpacing: '0.1em',
                      marginTop: '3px',
                    }}
                  >
                    Official Club Executive Board
                  </div>
                </div>
                <div>
                  <div
                    style={{
                      width: '145px',
                      borderBottom: '1px solid #78716C',
                      paddingBottom: '3px',
                      fontSize: '13px',
                      fontWeight: 700,
                      color: '#065F46',
                    }}
                  >
                    Chapa Verified
                  </div>
                  <div
                    style={{
                      fontFamily: 'system-ui, -apple-system, sans-serif',
                      fontSize: '10px',
                      color: '#78716C',
                      textTransform: 'uppercase',
                      letterSpacing: '0.1em',
                      marginTop: '3px',
                    }}
                  >
                    Authorized Payment Ledger
                  </div>
                </div>
              </div>
            </div>

            {/* Center: Official Vector Gold Seal */}
            <div
              style={{
                width: '92px',
                height: '92px',
                borderRadius: '50%',
                border: '2px dashed #B45309',
                backgroundColor: '#FFFBEB',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                flexShrink: 0,
                padding: '6px',
                boxSizing: 'border-box',
              }}
            >
              <div
                style={{
                  fontFamily: 'system-ui, -apple-system, sans-serif',
                  fontSize: '8px',
                  fontWeight: 800,
                  letterSpacing: '0.12em',
                  color: '#991B1B',
                  textTransform: 'uppercase',
                }}
              >
                HALABA CITY FC
              </div>
              <div
                style={{
                  fontSize: '14px',
                  fontWeight: 900,
                  color: '#B45309',
                  margin: '2px 0',
                  fontFamily: 'system-ui, sans-serif',
                }}
              >
                ★ OFFICIAL ★
              </div>
              <div
                style={{
                  fontFamily: 'system-ui, -apple-system, sans-serif',
                  fontSize: '7.5px',
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  color: '#065F46',
                  textTransform: 'uppercase',
                }}
              >
                VERIFIED DONATION
              </div>
            </div>

            {/* Right: QR Code Verification Block */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                backgroundColor: '#FFFFFF',
                border: '1px solid #D6CEBE',
                borderRadius: '6px',
                padding: '8px 12px',
                flexShrink: 0,
              }}
            >
              <div style={{ textAlign: 'right', maxWidth: '148px' }}>
                <div
                  style={{
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                    fontSize: '9.5px',
                    fontWeight: 800,
                    letterSpacing: '0.08em',
                    color: '#065F46',
                    textTransform: 'uppercase',
                  }}
                >
                  {copy.scanVerify}
                </div>
                <div
                  style={{
                    fontFamily: '"Courier New", Courier, monospace',
                    fontSize: '9.5px',
                    color: '#44403C',
                    marginTop: '3px',
                    wordBreak: 'break-all',
                  }}
                >
                  halabacitysc.com/verify-certificate
                </div>
                <div
                  style={{
                    fontFamily: '"Courier New", Courier, monospace',
                    fontSize: '9px',
                    color: '#78716C',
                    marginTop: '2px',
                  }}
                >
                  ID: {certificateId}
                </div>
              </div>
              <div
                style={{
                  padding: '4px',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #E5DEC9',
                  borderRadius: '4px',
                }}
              >
                <QRCodeSVG
                  value={verificationUrl}
                  size={80}
                  level="M"
                  bgColor="#FFFFFF"
                  fgColor="#111827"
                />
              </div>
            </div>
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
  const [previewScale, setPreviewScale] = useState(0.55);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const resolvedVerificationUrl =
    verificationUrl || buildDonationCertificateUrl(certificateId);
  const resolvedPurpose = (purpose || '').trim() || t.purposeGeneral;
  const formattedDate = formatDisplayDate(donationDate, language);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;

    const updateScale = () => {
      const width = el.clientWidth;
      if (width > 0) {
        setPreviewScale(width / CERTIFICATE_WIDTH);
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
    title: t.certTitle,
    subtitle: t.certSubtitle,
    presentedTo: t.certPresentedTo,
    valuedSupporter: t.certValuedSupporter,
    messagePrefix: t.certMessagePrefix,
    messageSuffix: t.certMessageSuffix,
    closing: t.certClosing,
    idLabel: t.certIdLabel,
    dateLabel: t.certDateLabel,
    purposeLabel: t.certPurposeLabel,
    scanVerify: t.certScanVerify,
  };

  const handleDownloadPdf = async () => {
    if (!exportSheetRef.current || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    setPdfError(null);
    try {
      await downloadDonationCertificatePdf(exportSheetRef.current, certificateId);
    } catch (err: any) {
      console.error('Failed to generate donation certificate PDF:', err);
      setPdfError(
        language === 'am'
          ? 'ፒዲኤፍ ማዘጋጀት አልተቻለም። እባክዎ Print A4 ይጠቀሙ።'
          : 'Could not generate PDF in this browser. You can still print as A4 Landscape.'
      );
    } finally {
      setIsDownloadingPdf(false);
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
      {/* Header strip above certificate preview */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 text-xs text-emerald-300 font-semibold">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{t.certTitle}</span>
        </div>
        <span className="text-xxs font-mono text-amber-300">{certificateId}</span>
      </div>

      {/* Responsive Landscape A4 Certificate Preview */}
      <div
        ref={previewContainerRef}
        className="no-print w-full relative overflow-hidden rounded-xl border border-amber-500/40 bg-[#FAF8F3] shadow-2xl"
        style={{ aspectRatio: '297 / 210' }}
      >
        <div
          style={{
            width: `${CERTIFICATE_WIDTH}px`,
            height: `${CERTIFICATE_HEIGHT}px`,
            transform: `scale(${previewScale})`,
            transformOrigin: 'top left',
            pointerEvents: 'none',
          }}
        >
          <CertificateA4Sheet
            certificateId={certificateId}
            verificationUrl={resolvedVerificationUrl}
            donorName={donorName}
            amount={amount}
            currency={currency}
            purpose={resolvedPurpose}
            formattedDate={formattedDate}
            donationNumber={donationNumber}
            logoFailed={logoFailed}
            onLogoError={() => setLogoFailed(true)}
            copy={copyPayload}
          />
        </div>
      </div>

      {pdfError && (
        <div className="no-print px-3 py-2 rounded-lg bg-red-950/70 border border-red-700/70 text-red-200 text-xs">
          {pdfError}
        </div>
      )}

      {/* Action Toolbar */}
      <div className="no-print flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleDownloadPdf()}
          disabled={isDownloadingPdf}
          className="flex-1 min-w-[190px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-neutral-950 font-sports font-black uppercase tracking-wider text-xs shadow-lg flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          {isDownloadingPdf ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          <span>{isDownloadingPdf ? t.certGeneratingPdf : t.certDownloadPdf}</span>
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
          className="py-2.5 px-4 rounded-xl bg-neutral-950 hover:bg-neutral-800 border border-neutral-800 text-neutral-200 font-sports font-bold uppercase tracking-wider text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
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

      {/* Offscreen full-resolution A4 landscape surface for high-DPI PDF export & native A4 landscape print */}
      <div
        id="printable-donation-certificate"
        ref={exportSheetRef}
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-12000px',
          top: 0,
          width: `${CERTIFICATE_WIDTH}px`,
          height: `${CERTIFICATE_HEIGHT}px`,
          pointerEvents: 'none',
          zIndex: -1,
        }}
      >
        <CertificateA4Sheet
          certificateId={certificateId}
          verificationUrl={resolvedVerificationUrl}
          donorName={donorName}
          amount={amount}
          currency={currency}
          purpose={resolvedPurpose}
          formattedDate={formattedDate}
          donationNumber={donationNumber}
          logoFailed={logoFailed}
          onLogoError={() => setLogoFailed(true)}
          copy={copyPayload}
        />
      </div>
    </div>
  );
};
