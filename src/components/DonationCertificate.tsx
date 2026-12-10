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

// Portrait A4 (210mm x 297mm at 96dpi)
const CARD_WIDTH = 794;
const CARD_HEIGHT = 1123;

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
    backgroundColor: '#7F1D1D',
    cacheBust: false,
    skipFonts: true,
    fontEmbedCSS: '',
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
  });

  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pdf.addImage(imageDataUrl, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');

  const safeId = certificateId.replace(/[^a-zA-Z0-9_-]/g, '_') || 'THANK_YOU_CARD';
  pdf.save(`HALABA-City-FC-Thank-You-Card-${safeId}.pdf`);
}

function formatDisplayDate(raw?: string): string {
  const parsed = raw ? new Date(raw) : new Date();
  const validDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  try {
    return validDate.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return validDate.toISOString().slice(0, 10);
  }
}

interface ThankYouCardSheetProps {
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

const CornerConicalHat: React.FC<{ flip?: boolean }> = ({ flip = false }) => (
  <svg
    viewBox="0 0 120 96"
    width="84"
    height="68"
    style={{ transform: flip ? 'scaleX(-1) rotate(-18deg)' : 'rotate(-18deg)' }}
    xmlns="http://www.w3.org/2000/svg"
  >
    {/* Wide straw brim */}
    <ellipse cx="60" cy="64" rx="52" ry="18" fill="#E9CFA0" stroke="#9A7138" strokeWidth="2.5" />
    <ellipse cx="60" cy="62" rx="46" ry="13" fill="none" stroke="#C59852" strokeWidth="1.2" />
    {/* Crown cone */}
    <path
      d="M 33 60 C 37 32, 46 12, 60 12 C 74 12, 83 32, 87 60 Z"
      fill="#F3DFB8"
      stroke="#9A7138"
      strokeWidth="2.2"
    />
    {/* Traditional Halaba colorful woven bands */}
    <path d="M 41 36 Q 60 40 79 36 L 81 44 Q 60 48 39 44 Z" fill="#0D9488" />
    <path d="M 38 45 Q 60 49 82 45 L 84 53 Q 60 57 36 53 Z" fill="#DB2777" />
    <path d="M 35 54 Q 60 58 85 54 L 87 60 Q 60 64 33 60 Z" fill="#D97706" />
    <path d="M 47 22 Q 60 25 73 22 L 75 29 Q 60 32 45 29 Z" fill="#991B1B" />
  </svg>
);

const CornerChiliPepper: React.FC<{ flip?: boolean }> = ({ flip = false }) => (
  <svg
    viewBox="0 0 110 88"
    width="78"
    height="62"
    style={{ transform: flip ? 'scaleX(-1)' : undefined }}
    xmlns="http://www.w3.org/2000/svg"
  >
    {/* Green calyx & stem */}
    <path
      d="M 18 22 C 12 16, 10 10, 15 8 C 20 7, 23 13, 27 19"
      fill="none"
      stroke="#15803D"
      strokeWidth="5"
      strokeLinecap="round"
    />
    <path
      d="M 19 26 C 20 17, 28 15, 34 22 C 29 27, 24 29, 19 26 Z"
      fill="#16A34A"
      stroke="#14532D"
      strokeWidth="1.5"
    />
    {/* Glossy red Berbere chili body */}
    <path
      d="M 24 23 C 39 18, 63 32, 81 56 C 89 67, 94 75, 98 78 C 82 77, 63 66, 46 53 C 33 43, 22 33, 24 23 Z"
      fill="#DC2626"
      stroke="#7F1D1D"
      strokeWidth="2"
    />
    {/* Specular highlight */}
    <path
      d="M 33 27 C 47 28, 64 41, 78 58"
      fill="none"
      stroke="#FCA5A5"
      strokeWidth="3.5"
      strokeLinecap="round"
      opacity="0.72"
    />
  </svg>
);

const GoldRosetteSeal: React.FC = () => (
  <svg viewBox="0 0 140 155" width="112" height="124" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="sealGoldOuter" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#F9E596" />
        <stop offset="45%" stopColor="#D4A23E" />
        <stop offset="100%" stopColor="#9A6B19" />
      </linearGradient>
      <radialGradient id="sealGoldInner" cx="38%" cy="32%" r="68%">
        <stop offset="0%" stopColor="#FFF2B2" />
        <stop offset="55%" stopColor="#D7A742" />
        <stop offset="100%" stopColor="#8F6014" />
      </radialGradient>
    </defs>
    {/* Left & right notched ribbon tails */}
    <polygon points="48,88 30,144 48,133 62,147 70,96" fill="url(#sealGoldOuter)" stroke="#7C5310" strokeWidth="1.5" />
    <polygon points="92,88 110,144 92,133 78,147 70,96" fill="url(#sealGoldOuter)" stroke="#7C5310" strokeWidth="1.5" />
    {/* Scalloped 20-point starburst seal */}
    <polygon
      points={Array.from({ length: 40 })
        .map((_, i) => {
          const angle = (i * Math.PI) / 20;
          const r = i % 2 === 0 ? 48 : 42;
          return `${(70 + Math.cos(angle) * r).toFixed(1)},${(56 + Math.sin(angle) * r).toFixed(1)}`;
        })
        .join(' ')}
      fill="url(#sealGoldOuter)"
      stroke="#7C5310"
      strokeWidth="1.8"
    />
    {/* Embossed rings */}
    <circle cx="70" cy="56" r="35" fill="url(#sealGoldInner)" stroke="#FFF3C4" strokeWidth="1.8" />
    <circle cx="70" cy="56" r="28" fill="none" stroke="#9A6B19" strokeWidth="1.2" strokeDasharray="3 2.5" />
    <circle cx="70" cy="56" r="22" fill="none" stroke="#FFF3C4" strokeWidth="1" opacity="0.8" />
    <text
      x="70"
      y="53"
      textAnchor="middle"
      fill="#6B4408"
      fontSize="9"
      fontWeight="900"
      fontFamily="sans-serif"
      letterSpacing="1"
    >
      OFFICIAL
    </text>
    <text
      x="70"
      y="65"
      textAnchor="middle"
      fill="#6B4408"
      fontSize="8"
      fontWeight="800"
      fontFamily="sans-serif"
      letterSpacing="0.8"
    >
      VERIFIED
    </text>
  </svg>
);

const ThankYouCardSheet: React.FC<ThankYouCardSheetProps> = ({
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
        background: 'radial-gradient(circle at 50% 42%, #C11E24 0%, #94111B 58%, #5E0910 100%)',
        color: '#FFFFFF',
        fontFamily: '"Noto Sans Ethiopic", Georgia, "Times New Roman", serif',
      }}
    >
      {/* Full-bleed decorative SVG: corner geometric patterns, flowing tricolor ribbons, inner gold frame & pitch lines */}
      <svg
        viewBox={`0 0 ${CARD_WIDTH} ${CARD_HEIGHT}`}
        width={CARD_WIDTH}
        height={CARD_HEIGHT}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id="halabaGoldLattice" width="28" height="28" patternUnits="userSpaceOnUse">
            <rect width="28" height="28" fill="#6F0C14" />
            <polygon points="14,2 26,14 14,26 2,14" fill="none" stroke="#C7963A" strokeWidth="1.2" opacity="0.55" />
            <polygon points="14,7 21,14 14,21 7,14" fill="none" stroke="#E5C068" strokeWidth="0.9" opacity="0.45" />
            <line x1="0" y1="0" x2="28" y2="28" stroke="#C7963A" strokeWidth="0.6" opacity="0.3" />
            <line x1="28" y1="0" x2="0" y2="28" stroke="#C7963A" strokeWidth="0.6" opacity="0.3" />
          </pattern>
          <linearGradient id="goldFrameGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F4DA88" />
            <stop offset="50%" stopColor="#C89738" />
            <stop offset="100%" stopColor="#F4DA88" />
          </linearGradient>
          <linearGradient id="ribbonGold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F7DF94" />
            <stop offset="50%" stopColor="#D09E3A" />
            <stop offset="100%" stopColor="#9A6D1C" />
          </linearGradient>
        </defs>

        {/* Outer inset lattice frame borders along sides */}
        <rect x="0" y="0" width="46" height={CARD_HEIGHT} fill="url(#halabaGoldLattice)" />
        <rect x={CARD_WIDTH - 46} y="0" width="46" height={CARD_HEIGHT} fill="url(#halabaGoldLattice)" />

        {/* Corner lattice triangles tucked behind ribbons */}
        <polygon points="0,0 245,0 0,315" fill="url(#halabaGoldLattice)" />
        <polygon points={`${CARD_WIDTH},0 ${CARD_WIDTH - 245},0 ${CARD_WIDTH},315`} fill="url(#halabaGoldLattice)" />
        <polygon points={`0,${CARD_HEIGHT} 245,${CARD_HEIGHT} 0,${CARD_HEIGHT - 315}`} fill="url(#halabaGoldLattice)" />
        <polygon points={`${CARD_WIDTH},${CARD_HEIGHT} ${CARD_WIDTH - 245},${CARD_HEIGHT} ${CARD_WIDTH},${CARD_HEIGHT - 315}`} fill="url(#halabaGoldLattice)" />

        {/* TOP-LEFT FLOWING TRICOLOR RIBBON (Red, Gold, Emerald, Cream) */}
        <path d="M 0,250 Q 120,145 205,0 L 250,0 Q 155,175 0,295 Z" fill="#991B1B" />
        <path d="M 0,272 Q 132,162 228,0 L 244,0 Q 145,172 0,290 Z" fill="#065F46" />
        <path d="M 0,290 Q 145,172 244,0 L 254,0 Q 152,182 0,305 Z" fill="#FAF6EE" />
        <path d="M 0,245 Q 116,142 198,0 L 208,0 Q 124,148 0,256 Z" fill="url(#ribbonGold)" />
        <path d="M 0,304 Q 152,182 254,0 L 263,0 Q 158,188 0,314 Z" fill="url(#ribbonGold)" />

        {/* TOP-RIGHT FLOWING TRICOLOR RIBBON */}
        <path d={`M ${CARD_WIDTH},250 Q ${CARD_WIDTH - 120},145 ${CARD_WIDTH - 205},0 L ${CARD_WIDTH - 250},0 Q ${CARD_WIDTH - 155},175 ${CARD_WIDTH},295 Z`} fill="#991B1B" />
        <path d={`M ${CARD_WIDTH},272 Q ${CARD_WIDTH - 132},162 ${CARD_WIDTH - 228},0 L ${CARD_WIDTH - 244},0 Q ${CARD_WIDTH - 145},172 ${CARD_WIDTH},290 Z`} fill="#065F46" />
        <path d={`M ${CARD_WIDTH},290 Q ${CARD_WIDTH - 145},172 ${CARD_WIDTH - 244},0 L ${CARD_WIDTH - 254},0 Q ${CARD_WIDTH - 152},182 ${CARD_WIDTH},305 Z`} fill="#FAF6EE" />
        <path d={`M ${CARD_WIDTH},245 Q ${CARD_WIDTH - 116},142 ${CARD_WIDTH - 198},0 L ${CARD_WIDTH - 208},0 Q ${CARD_WIDTH - 124},148 ${CARD_WIDTH},256 Z`} fill="url(#ribbonGold)" />
        <path d={`M ${CARD_WIDTH},304 Q ${CARD_WIDTH - 152},182 ${CARD_WIDTH - 254},0 L ${CARD_WIDTH - 263},0 Q ${CARD_WIDTH - 158},188 ${CARD_WIDTH},314 Z`} fill="url(#ribbonGold)" />

        {/* BOTTOM-LEFT FLOWING TRICOLOR RIBBON */}
        <path d={`M 0,${CARD_HEIGHT - 250} Q 120,${CARD_HEIGHT - 145} 205,${CARD_HEIGHT} L 250,${CARD_HEIGHT} Q 155,${CARD_HEIGHT - 175} 0,${CARD_HEIGHT - 295} Z`} fill="#991B1B" />
        <path d={`M 0,${CARD_HEIGHT - 272} Q 132,${CARD_HEIGHT - 162} 228,${CARD_HEIGHT} L 244,${CARD_HEIGHT} Q 145,${CARD_HEIGHT - 172} 0,${CARD_HEIGHT - 290} Z`} fill="#065F46" />
        <path d={`M 0,${CARD_HEIGHT - 290} Q 145,${CARD_HEIGHT - 172} 244,${CARD_HEIGHT} L 254,${CARD_HEIGHT} Q 152,${CARD_HEIGHT - 182} 0,${CARD_HEIGHT - 305} Z`} fill="#FAF6EE" />
        <path d={`M 0,${CARD_HEIGHT - 245} Q 116,${CARD_HEIGHT - 142} 198,${CARD_HEIGHT} L 208,${CARD_HEIGHT} Q 124,${CARD_HEIGHT - 148} 0,${CARD_HEIGHT - 256} Z`} fill="url(#ribbonGold)" />
        <path d={`M 0,${CARD_HEIGHT - 304} Q 152,${CARD_HEIGHT - 182} 254,${CARD_HEIGHT} L 263,${CARD_HEIGHT} Q 158,${CARD_HEIGHT - 188} 0,${CARD_HEIGHT - 314} Z`} fill="url(#ribbonGold)" />

        {/* BOTTOM-RIGHT FLOWING TRICOLOR RIBBON */}
        <path d={`M ${CARD_WIDTH},${CARD_HEIGHT - 250} Q ${CARD_WIDTH - 120},${CARD_HEIGHT - 145} ${CARD_WIDTH - 205},${CARD_HEIGHT} L ${CARD_WIDTH - 250},${CARD_HEIGHT} Q ${CARD_WIDTH - 155},${CARD_HEIGHT - 175} ${CARD_WIDTH},${CARD_HEIGHT - 295} Z`} fill="#991B1B" />
        <path d={`M ${CARD_WIDTH},${CARD_HEIGHT - 272} Q ${CARD_WIDTH - 132},${CARD_HEIGHT - 162} ${CARD_WIDTH - 228},${CARD_HEIGHT} L ${CARD_WIDTH - 244},${CARD_HEIGHT} Q ${CARD_WIDTH - 145},${CARD_HEIGHT - 172} ${CARD_WIDTH},${CARD_HEIGHT - 290} Z`} fill="#065F46" />
        <path d={`M ${CARD_WIDTH},${CARD_HEIGHT - 290} Q ${CARD_WIDTH - 145},${CARD_HEIGHT - 172} ${CARD_WIDTH - 244},${CARD_HEIGHT} L ${CARD_WIDTH - 254},${CARD_HEIGHT} Q ${CARD_WIDTH - 152},${CARD_HEIGHT - 182} ${CARD_WIDTH},${CARD_HEIGHT - 305} Z`} fill="#FAF6EE" />
        <path d={`M ${CARD_WIDTH},${CARD_HEIGHT - 245} Q ${CARD_WIDTH - 116},${CARD_HEIGHT - 142} ${CARD_WIDTH - 198},${CARD_HEIGHT} L ${CARD_WIDTH - 208},${CARD_HEIGHT} Q ${CARD_WIDTH - 124},${CARD_HEIGHT - 148} ${CARD_WIDTH},${CARD_HEIGHT - 256} Z`} fill="url(#ribbonGold)" />
        <path d={`M ${CARD_WIDTH},${CARD_HEIGHT - 304} Q ${CARD_WIDTH - 152},${CARD_HEIGHT - 182} ${CARD_WIDTH - 254},${CARD_HEIGHT} L ${CARD_WIDTH - 263},${CARD_HEIGHT} Q ${CARD_WIDTH - 158},${CARD_HEIGHT - 188} ${CARD_WIDTH},${CARD_HEIGHT - 314} Z`} fill="url(#ribbonGold)" />

        {/* Double gold architectural inner perimeter */}
        <rect
          x="32"
          y="32"
          width={CARD_WIDTH - 64}
          height={CARD_HEIGHT - 64}
          fill="none"
          stroke="url(#goldFrameGrad)"
          strokeWidth="2.5"
        />
        <rect
          x="46"
          y="46"
          width={CARD_WIDTH - 92}
          height={CARD_HEIGHT - 92}
          fill="none"
          stroke="url(#goldFrameGrad)"
          strokeWidth="1.2"
          opacity="0.85"
        />

        {/* Bottom Football Pitch Penalty Box architectural linework */}
        <g stroke="#E5C068" strokeWidth="2" fill="none" opacity="0.82">
          <rect x="275" y={CARD_HEIGHT - 116} width="244" height="70" />
          <rect x="335" y={CARD_HEIGHT - 84} width="124" height="38" />
          <path d={`M 332,${CARD_HEIGHT - 116} A 65,42 0 0,1 462,${CARD_HEIGHT - 116}`} />
        </g>
      </svg>

      {/* Four Cultural Corner Motifs */}
      <div style={{ position: 'absolute', top: '42px', left: '42px', zIndex: 2 }}>
        <CornerConicalHat />
      </div>
      <div style={{ position: 'absolute', top: '42px', right: '42px', zIndex: 2 }}>
        <CornerConicalHat flip />
      </div>
      <div style={{ position: 'absolute', bottom: '42px', left: '42px', zIndex: 2 }}>
        <CornerChiliPepper />
      </div>
      <div style={{ position: 'absolute', bottom: '42px', right: '42px', zIndex: 2 }}>
        <CornerChiliPepper flip />
      </div>

      {/* Main Content Stack */}
      <div
        style={{
          position: 'relative',
          zIndex: 4,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '54px 66px 34px 66px',
          boxSizing: 'border-box',
        }}
      >
        {/* Top Club Crest + Gold Heading + Warm Subheading */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            marginTop: '6px',
          }}
        >
          <div
            style={{
              width: '154px',
              height: '154px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              filter: 'drop-shadow(0 8px 18px rgba(0,0,0,0.45))',
            }}
          >
            {!logoFailed ? (
              <img
                src={HALABA_CREST_URL}
                alt="HALABA City FC Official Crest"
                onError={onLogoError}
                style={{
                  width: '146px',
                  height: '146px',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            ) : (
              <svg viewBox="0 0 100 112" width="132" height="146" xmlns="http://www.w3.org/2000/svg">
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
              margin: '16px 0 0 0',
              fontSize: language === 'am' ? '39px' : '40px',
              fontWeight: 900,
              letterSpacing: language === 'am' ? '0.02em' : '0.07em',
              color: '#F3D27A',
              textShadow: '0 3px 8px rgba(0, 0, 0, 0.5)',
              lineHeight: 1.15,
            }}
          >
            {copy.clubHeading}
          </h2>

          <div
            style={{
              marginTop: '8px',
              fontSize: '25px',
              fontWeight: 800,
              color: '#FFFFFF',
              letterSpacing: language === 'am' ? '0.02em' : '0.04em',
              textShadow: '0 2px 6px rgba(0, 0, 0, 0.45)',
            }}
          >
            {copy.subtitle}
          </div>

          {language !== 'am' && (
            <div
              style={{
                marginTop: '4px',
                fontSize: '15px',
                fontWeight: 700,
                color: '#F5E4B3',
                opacity: 0.92,
              }}
            >
              ሀላባ ከተማ እግር ኳስ ክለብ • ለልገሳዎ እናመሰግናለን
            </div>
          )}
        </div>

        {/* Centerpiece Cream Parchment Plaque with Notched Corners & Double Gold Frame */}
        <div
          style={{
            position: 'relative',
            width: '630px',
            height: '470px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '44px 48px 28px 48px',
            boxSizing: 'border-box',
            filter: 'drop-shadow(0 14px 28px rgba(0, 0, 0, 0.42))',
          }}
        >
          {/* Notched Corner SVG Plaque Shape */}
          <svg
            viewBox="0 0 630 470"
            width="630"
            height="470"
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M 34 4 L 596 4 Q 596 34 626 34 L 626 436 Q 596 436 596 466 L 34 466 Q 34 436 4 436 L 4 34 Q 34 34 34 4 Z"
              fill="#FAF6EE"
              stroke="#C59334"
              strokeWidth="4"
            />
            <path
              d="M 41 13 L 589 13 Q 589 41 617 41 L 617 429 Q 589 429 589 457 L 41 457 Q 41 429 13 429 L 13 41 Q 41 41 41 13 Z"
              fill="none"
              stroke="#DFBC68"
              strokeWidth="1.6"
            />
          </svg>

          {/* Donor Name Section */}
          <div style={{ position: 'relative', zIndex: 2, textAlign: 'center', width: '100%' }}>
            <div
              style={{
                fontSize: '23px',
                fontWeight: 700,
                color: '#292524',
                letterSpacing: '0.02em',
              }}
            >
              {copy.donorColon}
            </div>

            <div
              style={{
                marginTop: '10px',
                fontSize: cleanDonorName.length > 22 ? '34px' : '44px',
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
                width: '360px',
                height: '1.5px',
                background: 'linear-gradient(90deg, transparent, #C59334 20%, #C59334 80%, transparent)',
                margin: '18px auto 0 auto',
              }}
            />
          </div>

          {/* Gold & Crimson Ribbon Amount Banner */}
          <div
            style={{
              position: 'relative',
              zIndex: 2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              margin: '6px 0',
            }}
          >
            {/* Left notched ribbon wing */}
            <svg width="56" height="92" viewBox="0 0 56 92" style={{ marginRight: '-12px' }}>
              <polygon
                points="0,12 56,12 56,82 0,82 18,47"
                fill="#991B1B"
                stroke="#D4AF37"
                strokeWidth="2.5"
              />
            </svg>

            {/* Center Gold Header + Deep Crimson Amount Plaque */}
            <div
              style={{
                width: '332px',
                borderRadius: '12px',
                border: '3px solid #D4AF37',
                overflow: 'hidden',
                boxShadow: '0 8px 18px rgba(0, 0, 0, 0.25)',
                backgroundColor: '#7F1D1D',
                zIndex: 3,
              }}
            >
              <div
                style={{
                  background: 'linear-gradient(180deg, #F5DA87 0%, #CFA03B 100%)',
                  color: '#1C1917',
                  padding: '8px 16px',
                  textAlign: 'center',
                  fontSize: '21px',
                  fontWeight: 800,
                  borderBottom: '2px solid #9A6B19',
                }}
              >
                {copy.amountColon}
              </div>
              <div
                style={{
                  background: 'linear-gradient(180deg, #A3141E 0%, #6A0A12 100%)',
                  color: '#FFFFFF',
                  padding: '13px 16px',
                  textAlign: 'center',
                  fontSize: '36px',
                  fontWeight: 900,
                  letterSpacing: '0.02em',
                  lineHeight: 1.15,
                }}
              >
                {displayAmount}
              </div>
            </div>

            {/* Right notched ribbon wing */}
            <svg width="56" height="92" viewBox="0 0 56 92" style={{ marginLeft: '-12px' }}>
              <polygon
                points="56,12 0,12 0,82 56,82 38,47"
                fill="#991B1B"
                stroke="#D4AF37"
                strokeWidth="2.5"
              />
            </svg>
          </div>

          {/* Subtle Verification & Metadata Footer inside Cream Plaque */}
          <div
            style={{
              position: 'relative',
              zIndex: 2,
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '16px',
              borderTop: '1px solid #E5DEC9',
              paddingTop: '14px',
            }}
          >
            <div style={{ textAlign: 'left', color: '#44403C', fontSize: '12px', lineHeight: 1.45 }}>
              <div>
                <span style={{ fontWeight: 700, color: '#78716C', textTransform: 'uppercase', fontSize: '10px', letterSpacing: '0.08em' }}>
                  {copy.purposeLabel}:
                </span>{' '}
                <span style={{ fontWeight: 700, color: '#1C1917' }}>{purpose}</span>
              </div>
              <div style={{ marginTop: '2px' }}>
                <span style={{ fontWeight: 700, color: '#78716C', textTransform: 'uppercase', fontSize: '10px', letterSpacing: '0.08em' }}>
                  {copy.dateLabel}:
                </span>{' '}
                <span style={{ fontWeight: 600, color: '#292524' }}>{formattedDate}</span>
                {donationNumber && (
                  <span style={{ marginLeft: '10px', color: '#78716C', fontFamily: '"Courier New", monospace', fontSize: '11px' }}>
                    #{donationNumber}
                  </span>
                )}
              </div>
              <div style={{ marginTop: '3px', fontFamily: '"Courier New", monospace', fontSize: '11.5px', fontWeight: 700, color: '#991B1B' }}>
                {copy.idLabel}: {certificateId}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', shrink: 0 } as React.CSSProperties}>
              <div style={{ textAlign: 'right' }}>
                <div
                  style={{
                    fontSize: '9px',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    color: '#065F46',
                  }}
                >
                  {copy.scanVerify}
                </div>
                <div style={{ fontSize: '9px', color: '#78716C', fontFamily: '"Courier New", monospace' }}>
                  halabacitysc.com
                </div>
              </div>
              <div
                style={{
                  padding: '4px',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #D6CEBE',
                  borderRadius: '4px',
                }}
              >
                <QRCodeSVG
                  value={verificationUrl}
                  size={56}
                  level="M"
                  bgColor="#FFFFFF"
                  fgColor="#111827"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Center Gold Medallion Rosette */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '2px',
          }}
        >
          <GoldRosetteSeal />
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
  const [previewScale, setPreviewScale] = useState(0.5);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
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

  const handleDownloadPdf = async () => {
    if (!exportSheetRef.current || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    setPdfError(null);
    try {
      await downloadDonationCertificatePdf(exportSheetRef.current, certificateId);
    } catch (err: any) {
      console.error('Failed to generate donation thank-you card PDF:', err);
      setPdfError(
        language === 'am'
          ? 'ፒዲኤፍ ማዘጋጀት አልተቻለም። እባክዎ ካርዱን አትም ይጠቀሙ።'
          : 'Could not generate PDF in this browser. You can still print the card.'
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
      {/* Header strip above Thank-You Card preview */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 text-xs text-amber-300 font-semibold">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{t.certTitle}</span>
        </div>
        <span className="text-xxs font-mono text-amber-300">{certificateId}</span>
      </div>

      {/* Responsive Portrait A4 Thank-You Card Preview */}
      <div
        ref={previewContainerRef}
        className="no-print w-full max-w-[420px] mx-auto relative overflow-hidden rounded-2xl border border-amber-500/40 bg-[#7F1D1D] shadow-2xl"
        style={{ aspectRatio: '210 / 297' }}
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
          <ThankYouCardSheet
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
          className="flex-1 min-w-[200px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-neutral-950 font-sports font-black uppercase tracking-wider text-xs shadow-lg flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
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

      {/* Offscreen full-resolution portrait A4 surface for PDF export & native print */}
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
        <ThankYouCardSheet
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
