import React from 'react';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ size = 36, className = '' }) => {
  const uid = React.useId().replace(/:/g, '');
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`ab-bg-${uid}`} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1e1740" />
          <stop offset="55%" stopColor="#101028" />
          <stop offset="100%" stopColor="#070816" />
        </linearGradient>
        <linearGradient id={`ab-grad-${uid}`} x1="12" y1="12" x2="52" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f9a8d4" />
          <stop offset="52%" stopColor="#c084fc" />
          <stop offset="100%" stopColor="#93c5fd" />
        </linearGradient>
      </defs>
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="16"
        fill={`url(#ab-bg-${uid})`}
        stroke={`url(#ab-grad-${uid})`}
        strokeOpacity="0.48"
        strokeWidth="1.5"
      />
      <circle
        cx="32"
        cy="32"
        r="19"
        stroke={`url(#ab-grad-${uid})`}
        strokeOpacity="0.22"
        strokeWidth="1"
      />
      <rect x="17.5" y="27" width="3.8" height="10" rx="1.9" fill={`url(#ab-grad-${uid})`} />
      <rect x="23.8" y="20" width="3.8" height="24" rx="1.9" fill={`url(#ab-grad-${uid})`} />
      <rect x="30.1" y="15.5" width="3.8" height="33" rx="1.9" fill={`url(#ab-grad-${uid})`} />
      <rect x="36.4" y="21.5" width="3.8" height="21" rx="1.9" fill={`url(#ab-grad-${uid})`} />
      <rect x="42.7" y="26" width="3.8" height="12" rx="1.9" fill={`url(#ab-grad-${uid})`} />
    </svg>
  );
};
