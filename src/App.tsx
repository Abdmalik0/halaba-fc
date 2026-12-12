import React, { useEffect, useState, useRef, useCallback, lazy, Suspense } from 'react';
import { ClubProvider, useClub } from './context/ClubContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { MobileFixedFooter } from './components/MobileFixedFooter';
import { HomePage } from './pages/HomePage';
import { LiveNotificationToast } from './components/LiveNotificationToast';
import { usePWAInstall } from './hooks/usePWAInstall';
import { OfflineInterruptedOverlay } from './components/pwa/OfflineInterruptedOverlay';
import { AppStartupLoader } from './components/AppStartupLoader';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PageFallbackLoader } from './components/PageFallbackLoader';
import { AppStoreInstallCard } from './components/pwa/AppStoreInstallCard';
import type { PaymentReturnModalState } from './components/PaymentReturnModal';
import { DonationRecord, ShopOrder } from './types';
import {
  clearPendingPaymentSession,
  getBackendPaymentStatus,
  hasProcessedVerifiedTx,
  markVerifiedTxProcessed,
  PaymentFlowType,
  readPendingPaymentSession,
  verifyBackendPayment,
  VerifyPaymentResponse,
} from './utils/paymentSession';

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      const mod = await factory();
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem('halaba_chunk_reload_attempt');
        } catch {
          // Ignore storage errors
        }
      }
      return mod;
    } catch (firstError) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      try {
        return await factory();
      } catch (secondError) {
        if (
          typeof window !== 'undefined' &&
          typeof navigator !== 'undefined' &&
          navigator.onLine !== false
        ) {
          try {
            const reloadKey = 'halaba_chunk_reload_attempt';
            const lastAttempt = sessionStorage.getItem(reloadKey);
            if (!lastAttempt || Date.now() - Number(lastAttempt) > 15000) {
              sessionStorage.setItem(reloadKey, String(Date.now()));
              window.location.reload();
              return await new Promise<{ default: T }>(() => {
                // Keep Suspense boundary pending until browser reload completes
              });
            }
          } catch {
            // Ignore storage errors
          }
        }
        throw secondError ?? firstError;
      }
    }
  });
}

// Code-split heavy routes to keep initial bundle tiny (<250KB) on low-RAM phones & 3G networks
const FixturesPage = lazyWithRetry(() => import('./pages/FixturesPage').then((m) => ({ default: m.FixturesPage })));
const StandingsPage = lazyWithRetry(() => import('./pages/StandingsPage').then((m) => ({ default: m.StandingsPage })));
const NewsPage = lazyWithRetry(() => import('./pages/NewsPage').then((m) => ({ default: m.NewsPage })));
const MembershipPage = lazyWithRetry(() => import('./pages/MembershipPage').then((m) => ({ default: m.MembershipPage })));
const AboutPage = lazyWithRetry(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })));
const ContactPage = lazyWithRetry(() => import('./pages/ContactPage').then((m) => ({ default: m.ContactPage })));
const AdminPage = lazyWithRetry(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const SalesPage = lazyWithRetry(() => import('./pages/SalesPage').then((m) => ({ default: m.SalesPage })));
const ShopPage = lazyWithRetry(() => import('./pages/ShopPage').then((m) => ({ default: m.ShopPage })));
const CertificateVerifyPage = lazyWithRetry(() => import('./pages/CertificateVerifyPage').then((m) => ({ default: m.CertificateVerifyPage })));

// Code-split modals so they only load when requested
const MatchDetailsModal = lazyWithRetry(() => import('./components/MatchDetailsModal').then((m) => ({ default: m.MatchDetailsModal })));
const ArticleModal = lazyWithRetry(() => import('./components/ArticleModal').then((m) => ({ default: m.ArticleModal })));
const ClubDossierModal = lazyWithRetry(() => import('./components/ClubDossierModal').then((m) => ({ default: m.ClubDossierModal })));
const DonationModal = lazyWithRetry(() => import('./components/DonationModal').then((m) => ({ default: m.DonationModal })));
const JerseyCheckoutModal = lazyWithRetry(() => import('./components/JerseyCheckoutModal').then((m) => ({ default: m.JerseyCheckoutModal })));
const PaymentReturnModal = lazyWithRetry(() => import('./components/PaymentReturnModal').then((m) => ({ default: m.PaymentReturnModal })));

const MainApp: React.FC = () => {
  const {
    language,
    currentPage,
    setCurrentPage,
    matches,
    news,
    selectedMatchId,
    setSelectedMatchId,
    selectedArticleId,
    setSelectedArticleId,
    isDossierOpen,
    closeDossier,
    isDonationModalOpen,
    openDonationModal,
    isCheckoutModalOpen,
    recordShopOrder,
    recordDonation,
  } = useClub();
  const { isInstalled, isInstallModalOpen, openInstallModal, closeInstallModal } = usePWAInstall();
  const [paymentReturnState, setPaymentReturnState] = useState<PaymentReturnModalState | null>(null);
  const [isRecheckingReturn, setIsRecheckingReturn] = useState(false);
  const handledTxRef = useRef<string | null>(null);

  const applyVerificationOutcome = useCallback(
    (
      txRef: string,
      result: VerifyPaymentResponse,
      fallbackType?: PaymentFlowType | ''
    ): 'MEMBERSHIP_REDIRECT' | 'DONE' => {
      const resolvedType = (
        result.paymentType ||
        result.type ||
        fallbackType ||
        ''
      ) as PaymentFlowType | '';

      if (resolvedType === 'MEMBERSHIP') {
        setPaymentReturnState(null);
        setCurrentPage('membership');
        return 'MEMBERSHIP_REDIRECT';
      }

      const session = readPendingPaymentSession(txRef);

      if (result.verified && result.status === 'PAID') {
        if (resolvedType === 'DONATION') {
          const donationData: DonationRecord = {
            id:
              result.donation?.donationNumber ||
              result.referenceNumber ||
              `DON-${txRef.slice(-6).toUpperCase()}`,
            donationNumber:
              result.donation?.donationNumber ||
              result.referenceNumber ||
              `DON-${txRef.slice(-6).toUpperCase()}`,
            fullName: result.donation?.fullName || session?.fullName || 'HALABA Supporter',
            email: result.donation?.email || session?.email,
            phone: result.donation?.phone || session?.phone || '',
            amount: result.donation?.amount ?? result.expectedAmount ?? session?.amount ?? 0,
            purpose: result.donation?.purpose || session?.purpose || 'Club Development Fund',
            status: 'COMPLETED',
            tx_ref: txRef,
            createdAt: result.verifiedAt || new Date().toISOString(),
            verifiedAt: result.donation?.verifiedAt || result.verifiedAt,
            certificateId: result.donation?.certificateId || result.certificateId,
            certificateUrl: result.donation?.certificateUrl || result.certificateUrl,
          };
          if (!hasProcessedVerifiedTx(txRef)) {
            recordDonation(donationData);
            markVerifiedTxProcessed(txRef);
          }
          clearPendingPaymentSession(txRef);
          setPaymentReturnState({
            status: 'PAID',
            txRef,
            paymentType: 'DONATION',
            referenceNumber: donationData.donationNumber,
            amount: donationData.amount,
            donation: donationData,
          });
        } else {
          const orderData: ShopOrder = {
            id:
              result.order?.orderNumber ||
              result.referenceNumber ||
              `ORD-${txRef.slice(-6).toUpperCase()}`,
            orderNumber:
              result.order?.orderNumber ||
              result.referenceNumber ||
              `ORD-${txRef.slice(-6).toUpperCase()}`,
            itemId: result.order?.itemId || session?.itemId || 'official-merch',
            itemName:
              result.order?.itemName || session?.itemName || 'HALABA City FC Merchandise',
            quantity: result.order?.quantity || session?.quantity || 1,
            size: result.order?.size || session?.size || 'L',
            amount: result.order?.amount ?? result.expectedAmount ?? session?.amount ?? 0,
            fullName: result.order?.fullName || session?.fullName || 'Supporter',
            email: result.order?.email || session?.email,
            phone: result.order?.phone || session?.phone || '',
            streetAddress: result.order?.streetAddress || session?.streetAddress || '',
            city: result.order?.city || session?.city || 'Halaba Kulito',
            subcityOrRegion: result.order?.subcityOrRegion || session?.subcityOrRegion || '',
            status: result.order?.status || 'PAID',
            tx_ref: txRef,
            createdAt: result.verifiedAt || new Date().toISOString(),
          };
          if (!hasProcessedVerifiedTx(txRef)) {
            recordShopOrder(orderData);
            markVerifiedTxProcessed(txRef);
          }
          clearPendingPaymentSession(txRef);
          setPaymentReturnState({
            status: 'PAID',
            txRef,
            paymentType: 'SHOP_ORDER',
            referenceNumber: orderData.orderNumber,
            amount: orderData.amount,
            order: orderData,
          });
        }
        return 'DONE';
      }

      if (result.status === 'FAILED' || result.status === 'CANCELLED') {
        clearPendingPaymentSession(txRef);
        setPaymentReturnState({
          status: result.status,
          txRef,
          paymentType: resolvedType || undefined,
        });
        return 'DONE';
      }

      setPaymentReturnState({
        status: 'PENDING',
        txRef,
        paymentType: resolvedType || undefined,
      });
      return 'DONE';
    },
    [recordDonation, recordShopOrder, setCurrentPage]
  );

  // Intercept Chapa redirect return parameters on any route and route or verify cleanly
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const txRef = params.get('tx_ref') || params.get('trx_ref');
    if (!txRef || handledTxRef.current === txRef) return;

    handledTxRef.current = txRef;
    const urlType = (params.get('payment_type') || '').toUpperCase() as PaymentFlowType | '';
    const session = readPendingPaymentSession(txRef);
    const initialFlowType = (urlType || session?.paymentType || '') as PaymentFlowType | '';

    if (initialFlowType === 'MEMBERSHIP') {
      // Preserve query params so MembershipPage verifies and renders the Digital Membership Card
      setCurrentPage('membership');
      return;
    }

    let cancelled = false;
    let settled = false;

    const processReturn = async () => {
      let resolvedType = initialFlowType;
      if (!resolvedType) {
        const statusInfo = await getBackendPaymentStatus(txRef);
        if (cancelled) return;
        if (statusInfo?.paymentType === 'MEMBERSHIP') {
          settled = true;
          setCurrentPage('membership');
          return;
        }
        resolvedType = statusInfo?.paymentType || '';
      }

      setPaymentReturnState({
        status: 'VERIFYING',
        txRef,
        paymentType: resolvedType || undefined,
      });

      try {
        const result = await verifyBackendPayment(txRef, session?.verify_token);
        if (cancelled) return;

        settled = true;
        const outcome = applyVerificationOutcome(txRef, result, resolvedType);
        if (outcome !== 'MEMBERSHIP_REDIRECT') {
          window.history.replaceState(
            {},
            document.title,
            window.location.pathname + window.location.hash
          );
        }
      } catch (err: any) {
        if (cancelled) return;
        settled = true;
        setPaymentReturnState({
          status: 'ERROR',
          txRef,
          paymentType: resolvedType || undefined,
          message: err?.message,
        });
      }
    };

    void processReturn();

    return () => {
      cancelled = true;
      if (!settled && handledTxRef.current === txRef) {
        handledTxRef.current = null;
      }
    };
  }, [applyVerificationOutcome, setCurrentPage]);

  const handleRecheckReturn = async (txRef: string) => {
    if (!txRef || isRecheckingReturn) return;
    setIsRecheckingReturn(true);
    try {
      const session = readPendingPaymentSession(txRef);
      const result = await verifyBackendPayment(txRef, session?.verify_token);
      applyVerificationOutcome(txRef, result, paymentReturnState?.paymentType);
    } catch (err: any) {
      setPaymentReturnState((prev) =>
        prev
          ? {
              ...prev,
              status: 'ERROR',
              message: err?.message,
            }
          : null
      );
    } finally {
      setIsRecheckingReturn(false);
    }
  };

  // Free Over-The-Air Update: Confirm update stability upon successful mount in native Capacitor apps
  useEffect(() => {
    const isCapacitorNative =
      typeof window !== 'undefined' &&
      Boolean((window as any).Capacitor?.isNativePlatform?.());
    if (!isCapacitorNative) return;

    const confirmAppReady = async () => {
      try {
        const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
        await CapacitorUpdater.notifyAppReady();
      } catch {
        // Ignored outside native runtime
      }
    };
    confirmAppReady();
  }, []);

  const activeMatch = selectedMatchId ? matches.find((m) => m.id === selectedMatchId) || null : null;
  const activeArticle = selectedArticleId ? news.find((n) => n.id === selectedArticleId) || null : null;

  return (
    <div className="min-h-screen w-full flex flex-col bg-neutral-950 text-neutral-100 selection:bg-red-600 selection:text-white font-sans">
      {/* App Opening Splash Screen with loading icon and translucent backdrop */}
      <AppStartupLoader minDurationMs={1200} />

      {/* Top Navigation */}
      <div className="no-print">
        <Navbar onOpenInstallModal={openInstallModal} isInstalled={isInstalled} />
      </div>

      {/* Floating Live Goal & Standings Notifications */}
      <div className="no-print">
        <LiveNotificationToast />
      </div>

      {/* Graceful Offline Interruption Layer */}
      <div className="no-print">
        <OfflineInterruptedOverlay />
      </div>

      {/* Main Page Body with Suspense Fallback */}
      <main className="flex-1 w-full pb-28 sm:pb-0">
        <Suspense fallback={<PageFallbackLoader />}>
          {currentPage === 'home' && (
            <HomePage
              onOpenMatchModal={(id) => setSelectedMatchId(id)}
              onOpenArticleModal={(id) => setSelectedArticleId(id)}
            />
          )}
          {currentPage === 'fixtures' && (
            <FixturesPage onOpenMatchModal={(id) => setSelectedMatchId(id)} />
          )}
          {currentPage === 'standings' && <StandingsPage />}
          {currentPage === 'news' && (
            <NewsPage onOpenArticleModal={(id) => setSelectedArticleId(id)} />
          )}
          {currentPage === 'membership' && <MembershipPage />}
          {currentPage === 'shop' && <ShopPage />}
          {currentPage === 'about' && <AboutPage />}
          {currentPage === 'contact' && <ContactPage />}
          {currentPage === 'admin' && <AdminPage />}
          {currentPage === 'sales' && <SalesPage />}
          {currentPage === 'verify-certificate' && <CertificateVerifyPage />}
        </Suspense>
      </main>

      {/* Mobile Fixed Footer */}
      <div className="no-print">
        <MobileFixedFooter />
      </div>

      {/* Footer */}
      <div className="no-print">
        <Footer />
      </div>

      {/* Suspense-guarded Modals */}
      <Suspense fallback={null}>
        {/* App Store Style Download Modal */}
        {isInstallModalOpen && !isInstalled && (
          <AppStoreInstallCard mode="modal" onClose={closeInstallModal} />
        )}

        {/* Dynamic Modals */}
        {activeMatch && (
          <MatchDetailsModal
            match={activeMatch}
            onClose={() => setSelectedMatchId(null)}
          />
        )}
        {activeArticle && (
          <ArticleModal
            article={activeArticle}
            onClose={() => setSelectedArticleId(null)}
          />
        )}
        {isDossierOpen && (
          <ClubDossierModal
            isOpen={isDossierOpen}
            onClose={closeDossier}
          />
        )}
        {isDonationModalOpen && <DonationModal />}
        {isCheckoutModalOpen && <JerseyCheckoutModal />}
        {paymentReturnState && (
          <PaymentReturnModal
            state={paymentReturnState}
            language={language}
            isRechecking={isRecheckingReturn}
            onRecheck={(txRef) => void handleRecheckReturn(txRef)}
            onClose={() => setPaymentReturnState(null)}
            onOpenVerifyPage={(certId) => {
              setPaymentReturnState(null);
              if (typeof window !== 'undefined') {
                window.history.pushState(
                  {},
                  document.title,
                  `/verify-certificate?id=${encodeURIComponent(certId)}`
                );
              }
              setCurrentPage('verify-certificate');
            }}
            onRetryShopOrDonation={() => {
              const type = paymentReturnState.paymentType;
              setPaymentReturnState(null);
              if (type === 'DONATION') {
                openDonationModal();
              } else {
                setCurrentPage('shop');
              }
            }}
          />
        )}
      </Suspense>
    </div>
  );
};

export default function App() {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const bootEl = document.getElementById('halaba-boot-screen');
    if (!bootEl) return;

    let rafId: number | null = null;
    let removeTimer: number | null = null;

    rafId = window.requestAnimationFrame(() => {
      bootEl.classList.add('halaba-boot-exit');
      removeTimer = window.setTimeout(() => {
        bootEl.remove();
      }, 240);
    });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (removeTimer !== null) window.clearTimeout(removeTimer);
    };
  }, []);

  return (
    <ErrorBoundary>
      <ClubProvider>
        <MainApp />
      </ClubProvider>
    </ErrorBoundary>
  );
}
