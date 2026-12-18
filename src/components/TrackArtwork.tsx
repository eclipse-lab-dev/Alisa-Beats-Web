import React, { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';

interface TrackArtworkProps {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  roundedClass?: string;
}

export const TrackArtwork: React.FC<TrackArtworkProps> = ({
  src,
  fallbackSrc,
  alt,
  className = 'w-12 h-12',
  roundedClass = 'rounded-xl',
}) => {
  const [activeSrc, setActiveSrc] = useState<string | undefined>(src || fallbackSrc);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(src || fallbackSrc);
    setFailed(false);
  }, [src, fallbackSrc]);

  if (!activeSrc || failed) {
    return (
      <div
        className={`${className} ${roundedClass} shrink-0 flex items-center justify-center bg-gradient-to-br from-[#231942] via-[#171430] to-[#0b0d1f] border border-[rgba(244,180,224,0.22)]`}
        aria-label={alt}
      >
        <Disc3 className="w-1/2 h-1/2 text-pink-200/75" strokeWidth={1.6} />
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => {
        if (fallbackSrc && activeSrc !== fallbackSrc) {
          setActiveSrc(fallbackSrc);
        } else {
          setFailed(true);
        }
      }}
      className={`${className} ${roundedClass} shrink-0 object-cover bg-[#131126] border border-[rgba(244,180,224,0.16)]`}
    />
  );
};
