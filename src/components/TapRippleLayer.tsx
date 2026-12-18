import React, { useEffect } from 'react';

export const TapRippleLayer: React.FC = () => {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const host = target.closest<HTMLElement>('.ab-ripple-host');
      if (!host) return;
      if (host instanceof HTMLButtonElement && host.disabled) return;
      if (host.getAttribute('aria-disabled') === 'true') return;

      const rect = host.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const size = Math.max(rect.width, rect.height) * 2.1;

      const wave = document.createElement('span');
      wave.className = 'ab-ripple-wave';
      wave.style.left = `${x}px`;
      wave.style.top = `${y}px`;
      wave.style.width = `${size}px`;
      wave.style.height = `${size}px`;

      host.appendChild(wave);
      window.setTimeout(() => {
        wave.remove();
      }, 480);
    };

    document.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, []);

  return null;
};
