import React, { useEffect, useState } from 'react';
import { LumoLogo } from './LumoLogo';

interface Props {
  onComplete: () => void;
  onUserInteraction?: () => void;
  statusText?: string;
}

export const BootScreen: React.FC<Props> = ({ onComplete, onUserInteraction }) => {
  const [isFading, setIsFading] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => {
      setIsFading(true);
    }, 680);

    const doneTimer = setTimeout(() => {
      onComplete();
    }, 940);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onComplete]);

  return (
    <div
      onClick={() => onUserInteraction?.()}
      className={`fixed inset-0 w-full h-full z-[120] flex flex-col items-center justify-between px-6 py-10 pb-safe lumo-overlay-bg transition-opacity duration-300 select-none ${
        isFading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="h-6 shrink-0" aria-hidden="true" />

      {/* Clean flagship splash: centered emblem with soft crystal glow */}
      <div className="flex flex-col items-center justify-center lumo-boot-rise">
        <div className="relative flex items-center justify-center">
          <div
            className="absolute w-32 h-32 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(56, 189, 248, 0.28) 0%, transparent 72%)',
            }}
            aria-hidden="true"
          />
          <LumoLogo size="xl" className="!w-24 !h-24 !rounded-[28px] shadow-xl border-white/90" />
        </div>
      </div>

      {/* Quiet bottom brand signature */}
      <div className="flex flex-col items-center gap-0.5 text-center">
        <span className="text-base font-extrabold tracking-tight opacity-90">Lyinqi Chat</span>
      </div>
    </div>
  );
};
