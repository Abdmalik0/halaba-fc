import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Heart,
  Loader2,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  X,
} from 'lucide-react';
import { DonationRecord, Language, ShopOrder } from '../types';
import { PaymentFlowType } from '../utils/paymentSession';
import { DonationCertificate } from './DonationCertificate';
import { HalabaCrest } from './HalabaCrest';

export interface PaymentReturnModalState {
  status: 'VERIFYING' | 'PAID' | 'PENDING' | 'FAILED' | 'CANCELLED' | 'ERROR';
  txRef: string;
  paymentType?: PaymentFlowType;
  referenceNumber?: string;
  amount?: number;
  message?: string;
  order?: ShopOrder;
  donation?: DonationRecord;
}

interface PaymentReturnModalProps {
  state: PaymentReturnModalState;
  language: Language;
  isRechecking: boolean;
  onRecheck: (txRef: string) => void;
  onClose: () => void;
  onRetryShopOrDonation?: () => void;
  onOpenVerifyPage?: (certificateId: string) => void;
}

export const PaymentReturnModal: React.FC<PaymentReturnModalProps> = ({
  state,
  language,
  isRechecking,
  onRecheck,
  onClose,
  onRetryShopOrDonation,
  onOpenVerifyPage,
}) => {
  const isDonation = state.paymentType === 'DONATION';
  const isShop = state.paymentType === 'SHOP_ORDER';
  const hasCertificate =
    state.status === 'PAID' && isDonation && Boolean(state.donation?.certificateId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <div
        className={`bg-neutral-900 border border-neutral-800 rounded-3xl ${
          hasCertificate ? 'max-w-2xl' : 'max-w-md'
        } w-full p-6 shadow-2xl relative animate-in fade-in zoom-in-95 my-6`}
      >
        <button
          type="button"
          onClick={onClose}
          className="no-print absolute top-4 right-4 p-1.5 rounded-lg bg-neutral-800 text-neutral-400 hover:text-white transition-colors cursor-pointer"
          aria-label="Close payment result"
        >
          <X className="w-5 h-5" />
        </button>

        {state.status === 'VERIFYING' && (
          <div className="py-8 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center mx-auto">
              <Loader2 className="w-8 h-8 text-amber-400 animate-spin" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-sports font-black text-2xl text-white uppercase tracking-wider">
                {language === 'am' ? 'ክፍያ በመረጋገጥ ላይ ነው' : 'Verifying Chapa Payment'}
              </h3>
              <p className="text-xs text-neutral-400">
                {language === 'am'
                  ? 'እባክዎ ትንሽ ይጠብቁ፣ ክፍያዎ በሰርቨር በኩል እየተረጋገጠ ነው...'
                  : 'Please wait while we confirm your transaction directly with Chapa...'}
              </p>
              <p className="text-xxs font-mono text-neutral-500 pt-1">TX: {state.txRef}</p>
            </div>
          </div>
        )}

        {state.status === 'PAID' && (
          <div className="space-y-5 pt-2">
            <div className="no-print text-center space-y-2">
              <div className="w-16 h-16 rounded-full bg-emerald-950 border border-emerald-600 text-emerald-400 flex items-center justify-center mx-auto shadow-lg shadow-emerald-950/60">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xxs font-mono font-bold uppercase tracking-wider">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {language === 'am' ? 'በቻፓ የተረጋገጠ ክፍያ' : 'CHAPA VERIFIED PAYMENT'}
                </span>
              </div>
              <h3 className="font-sports font-black text-2xl text-white uppercase tracking-wider">
                {isDonation
                  ? language === 'am'
                    ? 'ልገሳዎ ተሳክቷል!'
                    : 'Donation Confirmed!'
                  : language === 'am'
                  ? 'ትዕዛዝዎ ተረጋግጧል!'
                  : 'Shop Order Confirmed!'}
              </h3>
              <p className="text-xs text-neutral-300">
                {isDonation
                  ? language === 'am'
                    ? 'ለሀላባ ከተማ እግርኳስ ክለብ ላደረጉት ልግስና እናመሰግናለን!'
                    : 'Thank you for supporting Halaba City FC!'
                  : language === 'am'
                  ? 'ትዕዛዝዎ ተመዝግቧል። የመላኪያ ዝርዝሮች ከዚህ በታች ቀርበዋል።'
                  : 'Your merchandise order is confirmed and queued for fulfillment.'}
              </p>
            </div>

            <div className="no-print p-4 rounded-2xl bg-neutral-950 border border-neutral-800 space-y-2.5 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-neutral-800/80">
                <span className="text-neutral-400 flex items-center gap-1.5">
                  {isDonation ? (
                    <Heart className="w-3.5 h-3.5 text-red-400" />
                  ) : (
                    <ShoppingBag className="w-3.5 h-3.5 text-amber-400" />
                  )}
                  <span>{language === 'am' ? 'የደረሰኝ ቁጥር' : 'Reference'}</span>
                </span>
                <span className="font-mono font-bold text-amber-400">
                  {state.referenceNumber || state.order?.orderNumber || state.donation?.donationNumber}
                </span>
              </div>

              {isShop && state.order && (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-neutral-400">{language === 'am' ? 'ምርት' : 'Item'}</span>
                    <span className="font-semibold text-white text-right">
                      {state.order.itemName} ({state.order.size} × {state.order.quantity || 1})
                    </span>
                  </div>
                  {state.order.streetAddress && (
                    <div className="flex items-center justify-between">
                      <span className="text-neutral-400">{language === 'am' ? 'መላኪያ አድራሻ' : 'Delivery'}</span>
                      <span className="text-neutral-200 text-right truncate max-w-[200px]">
                        {state.order.streetAddress}, {state.order.city}
                      </span>
                    </div>
                  )}
                </>
              )}

              {isDonation && state.donation && (
                <div className="flex items-center justify-between">
                  <span className="text-neutral-400">{language === 'am' ? 'ዓላማ' : 'Purpose'}</span>
                  <span className="text-emerald-300 font-semibold text-right">
                    {state.donation.purpose}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between">
                <span className="text-neutral-400">{language === 'am' ? 'የተከፈለ መጠን' : 'Amount Paid'}</span>
                <span className="font-mono font-black text-emerald-400">
                  {(state.amount || state.order?.amount || state.donation?.amount || 0).toLocaleString()} ETB
                </span>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-neutral-800/80 text-xxs font-mono text-neutral-500">
                <span>TX Ref</span>
                <span>{state.txRef}</span>
              </div>
            </div>

            {hasCertificate && state.donation?.certificateId && (
              <div className="pt-2 border-t border-neutral-800">
                <DonationCertificate
                  certificateId={state.donation.certificateId}
                  verificationUrl={state.donation.certificateUrl}
                  donorName={state.donation.fullName}
                  amount={state.donation.amount}
                  purpose={state.donation.purpose}
                  donationDate={state.donation.verifiedAt || state.donation.createdAt}
                  donationNumber={state.donation.donationNumber}
                  onOpenVerifyPage={(certId) => {
                    onClose();
                    onOpenVerifyPage?.(certId);
                  }}
                />
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              className="no-print w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-sports font-bold text-sm uppercase tracking-wider transition-colors cursor-pointer"
            >
              {language === 'am' ? 'ጨርስ' : 'Done'}
            </button>
          </div>
        )}

        {(state.status === 'PENDING' ||
          state.status === 'FAILED' ||
          state.status === 'CANCELLED' ||
          state.status === 'ERROR') && (
          <div className="space-y-5 pt-2 text-center">
            <div className="flex items-center justify-center">
              <HalabaCrest size={48} />
            </div>
            <div
              className={`p-4 rounded-2xl border space-y-2 ${
                state.status === 'PENDING'
                  ? 'bg-amber-950/50 border-amber-600/60 text-amber-200'
                  : 'bg-red-950/60 border-red-600/60 text-red-200'
              }`}
            >
              <AlertCircle className="w-7 h-7 mx-auto" />
              <h3 className="font-sports font-black text-xl uppercase tracking-wider text-white">
                {state.status === 'PENDING'
                  ? language === 'am'
                    ? 'ክፍያ በመጠባበቅ ላይ'
                    : 'Payment Pending'
                  : state.status === 'CANCELLED'
                  ? language === 'am'
                    ? 'ክፍያው ተሰርዟል'
                    : 'Payment Cancelled'
                  : language === 'am'
                  ? 'ክፍያው አልተሳካም'
                  : 'Payment Not Completed'}
              </h3>
              <p className="text-xs leading-relaxed">
                {state.message ||
                  (state.status === 'PENDING'
                    ? language === 'am'
                      ? 'ክፍያው ገና አልተረጋገጠም። ከቻፓ መልዕክት ሲደርስ እንደገና ይፈትሹ።'
                      : 'Chapa has not finalized this transaction yet. You can re-check shortly.'
                    : language === 'am'
                    ? 'ክፍያው ስላልተጠናቀቀ ምንም ትዕዛዝ ወይም ልገሳ አልተመዘገበም።'
                    : 'No paid order or donation was recorded because payment was not completed.')}
              </p>
              <p className="text-xxs font-mono opacity-80">TX Ref: {state.txRef}</p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              {(state.status === 'PENDING' || state.status === 'ERROR') && (
                <button
                  type="button"
                  disabled={isRechecking}
                  onClick={() => onRecheck(state.txRef)}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-sports font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isRechecking ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                  <span>{language === 'am' ? 'እንደገና ይፈትሹ' : 'Re-check Status'}</span>
                </button>
              )}
              {(state.status === 'FAILED' || state.status === 'CANCELLED') && onRetryShopOrDonation && (
                <button
                  type="button"
                  onClick={onRetryShopOrDonation}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-sports font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
                >
                  {language === 'am' ? 'እንደገና ይሞክሩ' : 'Try Again'}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 px-4 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-sports font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
              >
                {language === 'am' ? 'ዝጋ' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
