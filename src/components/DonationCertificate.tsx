import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { toCanvas } from 'html-to-image';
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

async function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), 2000);
    const finish = (result: HTMLImageElement | null) => {
      clearTimeout(timer);
      resolve(result);
    };
    img.crossOrigin = 'anonymous';
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

function isCanvasBlankRed(canvas: HTMLCanvasElement): boolean {
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx || canvas.width < 10 || canvas.height < 10) return true;
    // Sample points inside the bright cream center card & white QR footer;
    // a properly rendered card has bright cream/white pixels (>= 200 RGB), never uniform dark red.
    const samplePoints: Array<[number, number]> = [
      [Math.floor(canvas.width * 0.5), Math.floor(canvas.height * 0.45)],
      [Math.floor(canvas.width * 0.5), Math.floor(canvas.height * 0.52)],
      [Math.floor(canvas.width * 0.35), Math.floor(canvas.height * 0.87)],
      [Math.floor(canvas.width * 0.82), Math.floor(canvas.height * 0.87)],
    ];
    for (const [x, y] of samplePoints) {
      const pixel = ctx.getImageData(x, y, 1, 1).data;
      if (pixel[1] > 180 && pixel[2] > 170) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

interface FallbackCardRenderData {
  certificateId: string;
  donorText: string;
  amountText: string;
  purposeText: string;
  formattedDate: string;
  donationNumber?: string;
  clubHeading: string;
  subtitle: string;
  donorColon: string;
  amountColon: string;
  purposeLabel: string;
  dateLabel: string;
  scanVerify: string;
  crestSrc: string;
}

async function renderThankYouCardToCanvas2D(
  sourceElement: HTMLElement,
  data: FallbackCardRenderData
): Promise<HTMLCanvasElement> {
  const scale = 2;
  const w = CARD_WIDTH;
  const h = CARD_HEIGHT;
  const canvas = document.createElement('canvas');
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.scale(scale, scale);
  const fontStack = '"Noto Sans Ethiopic", system-ui, -apple-system, "Segoe UI", sans-serif';

  // 1. Crimson club gradient background
  const bgGrad = ctx.createLinearGradient(0, 0, w * 0.3, h);
  bgGrad.addColorStop(0, '#991B1B');
  bgGrad.addColorStop(0.55, '#7F1D1D');
  bgGrad.addColorStop(1, '#5C0A10');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Top & bottom tri-color bars
  const topBar = ctx.createLinearGradient(0, 0, w, 0);
  topBar.addColorStop(0, '#DC2626');
  topBar.addColorStop(0.5, '#D4AF37');
  topBar.addColorStop(1, '#059669');
  ctx.fillStyle = topBar;
  ctx.fillRect(0, 0, w, 8);

  const botBar = ctx.createLinearGradient(0, 0, w, 0);
  botBar.addColorStop(0, '#059669');
  botBar.addColorStop(0.5, '#D4AF37');
  botBar.addColorStop(1, '#DC2626');
  ctx.fillStyle = botBar;
  ctx.fillRect(0, h - 8, w, 8);

  // Inner gold border
  drawRoundedRect(ctx, 22, 22, w - 44, h - 44, 18);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#D4AF37';
  ctx.stroke();

  // 2. Crest + Headings
  const crestImg = await loadImageElement(data.crestSrc);
  if (crestImg) {
    ctx.drawImage(crestImg, (w - 120) / 2, 52, 120, 120);
  } else {
    ctx.beginPath();
    ctx.arc(w / 2, 112, 52, 0, Math.PI * 2);
    ctx.fillStyle = '#991B1B';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#D4AF37';
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 32px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HC', w / 2, 114);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#F5D57A';
  ctx.font = `900 34px ${fontStack}`;
  ctx.fillText(data.clubHeading, w / 2, 186, w - 96);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 25px ${fontStack}`;
  ctx.fillText(data.subtitle, w / 2, 232, w - 96);

  // 3. Cream Center Card
  const cardX = 56;
  const cardY = 296;
  const cardW = w - 112;
  const cardH = 420;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 18);
  ctx.fillStyle = '#FAF7F0';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#D4AF37';
  ctx.stroke();

  ctx.fillStyle = '#57534E';
  ctx.font = `700 22px ${fontStack}`;
  ctx.fillText(data.donorColon, w / 2, cardY + 28, cardW - 60);

  const donorFontSize = data.donorText.length > 20 ? 34 : 42;
  ctx.fillStyle = '#111827';
  ctx.font = `900 ${donorFontSize}px ${fontStack}`;
  const donorLines = wrapTextLines(ctx, data.donorText, cardW - 64).slice(0, 2);
  donorLines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, cardY + 64 + idx * (donorFontSize + 6), cardW - 64);
  });

  // Divider
  ctx.fillStyle = '#E5DEC9';
  ctx.fillRect(cardX + cardW * 0.14, cardY + 178, cardW * 0.72, 2);

  // Gold + Crimson Amount Box
  const amtW = 360;
  const amtX = (w - amtW) / 2;
  const amtY = cardY + 202;
  const amtH = 114;
  ctx.save();
  drawRoundedRect(ctx, amtX, amtY, amtW, amtH, 14);
  ctx.clip();
  ctx.fillStyle = '#E8C568';
  ctx.fillRect(amtX, amtY, amtW, 40);
  ctx.fillStyle = '#88131B';
  ctx.fillRect(amtX, amtY + 40, amtW, amtH - 40);
  ctx.fillStyle = '#B58524';
  ctx.fillRect(amtX, amtY + 39, amtW, 2);
  ctx.restore();

  drawRoundedRect(ctx, amtX, amtY, amtW, amtH, 14);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#D4AF37';
  ctx.stroke();

  ctx.fillStyle = '#1C1917';
  ctx.font = `800 20px ${fontStack}`;
  ctx.fillText(data.amountColon, w / 2, amtY + 9, amtW - 24);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 40px ${fontStack}`;
  ctx.fillText(data.amountText, w / 2, amtY + 52, amtW - 28);

  // Purpose & Date Row inside Cream Card
  ctx.fillStyle = '#E5DEC9';
  ctx.fillRect(cardX + 32, cardY + 344, cardW - 64, 1.5);

  const innerW = cardW - 64;
  ctx.font = `800 18px ${fontStack}`;
  const dateDisplay = `${data.dateLabel}: ${data.formattedDate}`;
  const dateMaxW = innerW * 0.44;
  const dateActualW = Math.min(ctx.measureText(dateDisplay).width, dateMaxW);

  ctx.textAlign = 'left';
  ctx.font = `700 18px ${fontStack}`;
  ctx.fillStyle = '#78716C';
  const purposePrefix = `${data.purposeLabel}: `;
  ctx.fillText(purposePrefix, cardX + 32, cardY + 368);
  const prefixW = ctx.measureText(purposePrefix).width;
  const purposeMaxW = Math.max(80, innerW - dateActualW - prefixW - 16);
  ctx.font = `800 18px ${fontStack}`;
  ctx.fillStyle = '#065F46';
  ctx.fillText(data.purposeText, cardX + 32 + prefixW, cardY + 368, purposeMaxW);

  ctx.textAlign = 'right';
  ctx.font = `800 18px ${fontStack}`;
  ctx.fillStyle = '#111827';
  ctx.fillText(dateDisplay, cardX + cardW - 32, cardY + 368, dateMaxW);

  // 4. White QR Footer Box
  const qrBoxX = 56;
  const qrBoxY = 746;
  const qrBoxW = w - 112;
  const qrBoxH = 160;
  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxW, qrBoxH, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#D4AF37';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#065F46';
  ctx.font = `900 19px ${fontStack}`;
  ctx.fillText(data.scanVerify, qrBoxX + 24, qrBoxY + 30, qrBoxW - 196);

  ctx.fillStyle = '#991B1B';
  ctx.font = '900 20px "Courier New", Courier, monospace';
  ctx.fillText(data.certificateId, qrBoxX + 24, qrBoxY + 66, qrBoxW - 196);

  ctx.fillStyle = '#57534E';
  ctx.font = `700 15px ${fontStack}`;
  const subUrl = `halabacitysc.com/verify-certificate${
    data.donationNumber ? ` • #${data.donationNumber}` : ''
  }`;
  ctx.fillText(subUrl, qrBoxX + 24, qrBoxY + 102, qrBoxW - 196);

  // Serialize live QR <svg> cleanly onto the 2D canvas
  const qrFrameSize = 136;
  const qrFrameX = qrBoxX + qrBoxW - qrFrameSize - 20;
  const qrFrameY = qrBoxY + (qrBoxH - qrFrameSize) / 2;
  drawRoundedRect(ctx, qrFrameX, qrFrameY, qrFrameSize, qrFrameSize, 10);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#111827';
  ctx.stroke();

  const qrSvg = sourceElement.querySelector('svg[data-qr-code="true"]') || sourceElement.querySelector('svg:last-of-type');
  if (qrSvg) {
    try {
      const svgXml = new XMLSerializer().serializeToString(qrSvg);
      const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgXml)}`;
      const qrImage = await loadImageElement(svgDataUrl);
      if (qrImage) {
        ctx.drawImage(qrImage, qrFrameX + 6, qrFrameY + 6, qrFrameSize - 12, qrFrameSize - 12);
      }
    } catch {
      // Fallback handled by printed verification ID & URL
    }
  }

  return canvas;
}

async function captureThankYouCardJpeg(
  element: HTMLElement,
  fallbackData: FallbackCardRenderData
): Promise<string> {
  await waitForCardAssets(element);

  try {
    const domCanvas = await toCanvas(element, {
      pixelRatio: 2,
      backgroundColor: '#7F1D1D',
      cacheBust: false,
      skipFonts: true,
      fontEmbedCSS: '',
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      style: {
        position: 'relative',
        left: '0px',
        top: '0px',
        margin: '0px',
        transform: 'none',
      },
    });

    if (!isCanvasBlankRed(domCanvas)) {
      return domCanvas.toDataURL('image/jpeg', 0.96);
    }
  } catch {
    // Fall back to direct Canvas 2D rendering below
  }

  const fallbackCanvas = await renderThankYouCardToCanvas2D(element, fallbackData);
  return fallbackCanvas.toDataURL('image/jpeg', 0.96);
}

export async function downloadDonationThankYouJpeg(
  element: HTMLElement,
  certificateId: string,
  fallbackData: FallbackCardRenderData
): Promise<void> {
  const dataUrl = await captureThankYouCardJpeg(element, fallbackData);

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
  crestSrc: string;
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
  crestSrc,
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
                src={crestSrc}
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
              data-qr-code="true"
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
  const [crestDataUrl, setCrestDataUrl] = useState<string>(HALABA_CREST_URL);

  const resolvedVerificationUrl =
    verificationUrl || buildDonationCertificateUrl(certificateId);
  const resolvedPurpose = (purpose || '').trim() || t.purposeGeneral;
  const formattedDate = formatDisplayDate(donationDate);

  // Pre-inline the club crest as a PNG data URL so JPEG export never drops the logo inside SVG foreignObject
  useEffect(() => {
    let active = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!active) return;
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || 260;
        c.height = img.naturalHeight || 260;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          setCrestDataUrl(c.toDataURL('image/png'));
        }
      } catch {
        // Keep HALABA_CREST_URL fallback
      }
    };
    img.src = HALABA_CREST_URL;
    return () => {
      active = false;
    };
  }, []);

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

  const cleanDonorName = (donorName || '').trim();
  const displayDonor = cleanDonorName || copyPayload.valuedSupporter;
  const formattedNumber = Number(amount || 0).toLocaleString('en-US');
  const displayCurrency = language === 'am' ? 'ብር' : currency;
  const displayAmount = `${formattedNumber} ${displayCurrency}`;

  const handleDownloadJpeg = async () => {
    if (!exportSheetRef.current || isDownloadingJpeg) return;
    setIsDownloadingJpeg(true);
    setDownloadError(null);
    try {
      await downloadDonationThankYouJpeg(exportSheetRef.current, certificateId, {
        certificateId,
        donorText: displayDonor,
        amountText: displayAmount,
        purposeText: resolvedPurpose,
        formattedDate,
        donationNumber,
        clubHeading: copyPayload.clubHeading,
        subtitle: copyPayload.subtitle,
        donorColon: copyPayload.donorColon,
        amountColon: copyPayload.amountColon,
        purposeLabel: copyPayload.purposeLabel,
        dateLabel: copyPayload.dateLabel,
        scanVerify: copyPayload.scanVerify,
        crestSrc: crestDataUrl,
      });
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
            crestSrc={crestDataUrl}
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

      {/* Offscreen full-resolution container for JPEG export & native print.
          exportSheetRef sits on the clean unpositioned inner node (not the fixed left:-12000px wrapper)
          so html-to-image never clones left:-12000px inside the SVG foreignObject viewport. */}
      <div
        id="printable-donation-certificate"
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
        <div
          ref={exportSheetRef}
          style={{
            position: 'relative',
            width: `${CARD_WIDTH}px`,
            height: `${CARD_HEIGHT}px`,
            margin: 0,
            padding: 0,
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
            crestSrc={crestDataUrl}
            logoFailed={logoFailed}
            onLogoError={() => setLogoFailed(true)}
            copy={copyPayload}
          />
        </div>
      </div>
    </div>
  );
};
