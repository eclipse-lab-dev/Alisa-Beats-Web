import React, { useEffect, useState } from 'react';
import { BrandMark } from './BrandMark';

interface SplashOverlayProps {
  visible: boolean;
  onFinish: () => void;
}

export const SplashOverlay: React.FC<SplashOverlayProps> = ({ visible, onFinish }) => {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (!visible) {
      setFading(false);
      return;
    }

    const fadeTimer = window.setTimeout(() => {
      setFading(true);
    }, 980);

    const endTimer = window.setTimeout(() => {
      onFinish();
    }, 1300);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(endTimer);
    };
  }, [visible, onFinish]);

  if (!visible) return null;

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#05060f] transition-opacity duration-300 ease-out ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      aria-label="Alisa Beats launch splash"
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(520px 520px at 50% 46%, rgba(249,168,212,0.16), rgba(192,132,252,0.08) 42%, transparent 72%)',
        }}
      />

      <div className="relative flex items-center justify-center">
        <span
          className="absolute w-32 h-32 rounded-[36px] border border-pink-300/45 animate-ab-ring-1 pointer-events-none"
          aria-hidden="true"
        />
        <span
          className="absolute w-40 h-40 rounded-[44px] border border-sky-300/35 animate-ab-ring-2 pointer-events-none"
          aria-hidden="true"
        />
        <div className="relative animate-ab-emblem rounded-[26px] shadow-[0_0_48px_rgba(249,168,212,0.32)]">
          <BrandMark size={88} />
        </div>
      </div>

      <div className="mt-7 text-center animate-ab-wordmark px-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-[0.14em] text-white">
          ALISA BEATS
        </h1>
        <p className="mt-1.5 text-sm text-pink-200/80 tracking-wide">
          Pure Music, Zero Noise
        </p>
      </div>
    </div>
  );
};
