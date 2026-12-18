import React from 'react';

interface PlayingEqualizerProps {
  isPlaying: boolean;
  compact?: boolean;
}

export const PlayingEqualizer: React.FC<PlayingEqualizerProps> = ({
  isPlaying,
  compact = false,
}) => {
  return (
    <span
      className="absolute inset-0 flex items-center justify-center bg-[#090814]/55 backdrop-blur-[1px] pointer-events-none"
      aria-hidden="true"
    >
      <span
        className={`flex items-end ${compact ? 'gap-[2px] h-3.5' : 'gap-[3px] h-4'}`}
      >
        <span
          className={`w-[3px] h-full rounded-full bg-gradient-to-t from-pink-300 via-purple-300 to-sky-300 shadow-[0_0_8px_rgba(249,168,212,0.7)] ab-eq-bar ${
            isPlaying ? 'ab-eq-bar-playing-1' : 'scale-y-[0.35] opacity-75'
          }`}
        />
        <span
          className={`w-[3px] h-full rounded-full bg-gradient-to-t from-pink-300 via-purple-300 to-sky-300 shadow-[0_0_8px_rgba(192,132,252,0.7)] ab-eq-bar ${
            isPlaying ? 'ab-eq-bar-playing-2' : 'scale-y-[0.55] opacity-75'
          }`}
        />
        <span
          className={`w-[3px] h-full rounded-full bg-gradient-to-t from-pink-300 via-purple-300 to-sky-300 shadow-[0_0_8px_rgba(147,197,253,0.7)] ab-eq-bar ${
            isPlaying ? 'ab-eq-bar-playing-3' : 'scale-y-[0.3] opacity-75'
          }`}
        />
      </span>
    </span>
  );
};
