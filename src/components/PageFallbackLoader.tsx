import React from 'react';
import { HalabaCrest } from './HalabaCrest';
import { Loader2 } from 'lucide-react';

export const PageFallbackLoader: React.FC = () => {
  return (
    <div
      className="min-h-[60vh] w-full flex flex-col items-center justify-center p-6 text-center select-none bg-neutral-950"
      role="status"
      aria-live="polite"
      aria-label="Loading page"
    >
      <div className="relative flex flex-col items-center rounded-3xl bg-neutral-900/90 border border-neutral-800/80 px-8 py-7 shadow-2xl max-w-xs w-full">
        <div className="relative mb-4 flex items-center justify-center">
          <div className="absolute -inset-2.5 rounded-full border border-dashed border-red-500/45 animate-[spin_6s_linear_infinite]" />
          <HalabaCrest size={56} showGlow />
        </div>
        <p className="font-sports font-black text-base uppercase tracking-wider text-white">
          HALABA CITY FC
        </p>
        <div className="mt-2 flex items-center gap-2 text-xs font-sports font-bold uppercase tracking-wider text-neutral-300">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-red-500" />
          <span>በመጫን ላይ... / Loading...</span>
        </div>
      </div>
    </div>
  );
};
