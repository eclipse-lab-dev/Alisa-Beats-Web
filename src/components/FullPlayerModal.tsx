import React, { useEffect, useMemo, useRef } from 'react';
import {
  ChevronDown,
  Heart,
  MoreVertical,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Smartphone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { LyricLine, RepeatMode, Track } from '../types/music';
import { formatDuration } from '../utils/deepLinks';
import { TrackArtwork } from './TrackArtwork';

interface FullPlayerModalProps {
  open: boolean;
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  isFavorite: boolean;
  lyrics: LyricLine[];
  lyricsLoading: boolean;
  lyricsEnabled: boolean;
  openInAppEnabled: boolean;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleFavorite: (track: Track) => void;
  onOpenOptions: (track: Track) => void;
  onOpenInApp: (track: Track) => void;
}

export const FullPlayerModal: React.FC<FullPlayerModalProps> = ({
  open,
  track,
  isPlaying,
  currentTime,
  duration,
  volume,
  shuffle,
  repeat,
  isFavorite,
  lyrics,
  lyricsLoading,
  lyricsEnabled,
  openInAppEnabled,
  onClose,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavorite,
  onOpenOptions,
  onOpenInApp,
}) => {
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const activeIndex = useMemo(() => {
    if (lyrics.length === 0) return -1;
    let idx = 0;
    for (let i = 0; i < lyrics.length; i++) {
      if (currentTime >= lyrics[i].time) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics, currentTime]);

  useEffect(() => {
    if (open && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIndex, open]);

  if (!open || !track) return null;

  const safeDuration = Math.max(duration || track.duration || 30, 1);
  const progressPct = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#131126] text-slate-100 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Full screen music player"
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(720px 540px at 20% 18%, rgba(249,168,212,0.14), transparent 60%), radial-gradient(640px 540px at 84% 76%, rgba(147,197,253,0.12), transparent 62%)',
        }}
      />

      {/* Header */}
      <div className="relative z-10 flex items-center justify-between px-4 sm:px-8 py-4 border-b border-white/10">
        <button
          type="button"
          onClick={onClose}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          aria-label="Minimize full player"
        >
          <ChevronDown className="w-6 h-6" />
        </button>

        <div className="text-center min-w-0 px-2">
          <p className="text-[11px] uppercase tracking-[0.18em] text-pink-200/80 font-medium">
            Now Playing ·{' '}
            {track.qualityTag ||
              (track.source === 'local'
                ? 'Local Audio'
                : track.isFullLength
                  ? '320 kbps • Full'
                  : '30s Preview')}
          </p>
          <p className="text-xs text-slate-400 truncate max-w-[220px] sm:max-w-md">
            {track.album}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {openInAppEnabled && (
            <button
              type="button"
              onClick={() => onOpenInApp(track)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1e1b38] hover:bg-[#272347] border border-[rgba(244,180,224,0.22)] text-xs font-medium text-pink-100 transition-colors whitespace-nowrap"
            >
              <Smartphone className="w-3.5 h-3.5 text-pink-300" />
              <span>Open in App</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenOptions(track)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="More track options"
          >
            <MoreVertical className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="relative z-10 flex-1 overflow-y-auto ab-scrollbar px-4 sm:px-8 py-6">
        <div
          className={`mx-auto max-w-6xl h-full grid gap-8 items-center ${
            lyricsEnabled ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1 max-w-xl'
          }`}
        >
          {/* Left: Artwork + Controls */}
          <div className={`${lyricsEnabled ? 'lg:col-span-6' : ''} flex flex-col items-center`}>
            <div className="w-full max-w-[320px] sm:max-w-[360px] aspect-square rounded-3xl p-1.5 bg-gradient-to-br from-pink-300/25 via-purple-400/20 to-sky-300/25 shadow-[0_24px_60px_rgba(0,0,0,0.6)]">
              <TrackArtwork
                src={track.artwork}
                fallbackSrc={track.fallbackArtwork}
                alt={`${track.title} album art`}
                className="w-full h-full"
                roundedClass="rounded-[20px]"
              />
            </div>

            <div className="w-full max-w-[400px] mt-6 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white truncate">
                  {track.title}
                </h2>
                <p className="text-sm sm:text-base text-slate-300 truncate mt-0.5">
                  {track.artist}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onToggleFavorite(track)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/10 transition-colors"
                aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              >
                <Heart
                  className={`w-5 h-5 ${
                    isFavorite ? 'fill-pink-300 text-pink-300' : 'text-slate-300'
                  }`}
                />
              </button>
            </div>

            {/* Scrubber */}
            <div className="w-full max-w-[400px] mt-5">
              <div className="relative h-5 flex items-center">
                <div className="w-full h-1.5 rounded-full bg-white/12 overflow-hidden">
                  <div
                    className="h-full ab-accent-gradient rounded-full"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={safeDuration}
                  step={0.1}
                  value={Math.min(currentTime, safeDuration)}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  aria-label="Seek track position"
                  className="ab-range absolute inset-0 w-full opacity-0 hover:opacity-100 focus:opacity-100"
                />
              </div>
              <div className="flex items-center justify-between text-xs font-mono-tabular text-slate-400 mt-1">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(safeDuration)}</span>
              </div>
            </div>

            {/* Transport */}
            <div className="w-full max-w-[400px] mt-4 flex items-center justify-between">
              <button
                type="button"
                onClick={onToggleShuffle}
                className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors ${
                  shuffle ? 'text-pink-300 bg-pink-300/15' : 'text-slate-400 hover:text-white'
                }`}
                aria-label="Toggle shuffle"
              >
                <Shuffle className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={onPrev}
                className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full text-white hover:bg-white/10 transition-colors"
                aria-label="Previous track"
              >
                <SkipBack className="w-6 h-6 fill-current" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                className="w-16 h-16 rounded-full ab-accent-gradient text-[#090814] flex items-center justify-center shadow-[0_10px_30px_rgba(249,168,212,0.4)] hover:scale-105 active:scale-95 transition-transform"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <Pause className="w-7 h-7 fill-current" />
                ) : (
                  <Play className="w-7 h-7 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full text-white hover:bg-white/10 transition-colors"
                aria-label="Next track"
              >
                <SkipForward className="w-6 h-6 fill-current" />
              </button>

              <button
                type="button"
                onClick={onCycleRepeat}
                className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors ${
                  repeat !== 'off' ? 'text-pink-300 bg-pink-300/15' : 'text-slate-400 hover:text-white'
                }`}
                aria-label={`Repeat mode: ${repeat}`}
              >
                {repeat === 'one' ? (
                  <Repeat1 className="w-5 h-5" />
                ) : (
                  <Repeat className="w-5 h-5" />
                )}
              </button>
            </div>

            {/* Volume */}
            <div className="w-full max-w-[320px] mt-5 flex items-center gap-3">
              <button
                type="button"
                onClick={() => onVolumeChange(volume > 0 ? 0 : 0.8)}
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-300 hover:text-white"
                aria-label={volume === 0 ? 'Unmute' : 'Mute'}
              >
                {volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <div className="relative flex-1 h-5 flex items-center">
                <div className="w-full h-1.5 rounded-full bg-white/12 overflow-hidden">
                  <div
                    className="h-full ab-accent-gradient rounded-full"
                    style={{ width: `${volume * 100}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  aria-label="Volume"
                  className="ab-range absolute inset-0 w-full opacity-0 hover:opacity-100 focus:opacity-100"
                />
              </div>
            </div>
          </div>

          {/* Right: Synced Lyrics */}
          {lyricsEnabled && (
            <div className="lg:col-span-6 h-[340px] lg:h-[480px] rounded-2xl bg-[#191632] border border-[rgba(244,180,224,0.18)] p-5 sm:p-6 flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <h3 className="font-display text-sm font-semibold tracking-wide text-pink-200">
                  Synced Lyrics
                </h3>
                <span className="text-xs text-slate-400">Tap any line to seek</span>
              </div>

              <div className="flex-1 overflow-y-auto ab-scrollbar py-6 space-y-3 pr-2">
                {lyricsLoading ? (
                  <div className="space-y-3 pt-4">
                    <div className="h-5 w-3/4 rounded bg-white/10 animate-pulse" />
                    <div className="h-5 w-2/3 rounded bg-white/10 animate-pulse" />
                    <div className="h-5 w-4/5 rounded bg-white/10 animate-pulse" />
                  </div>
                ) : lyrics.length === 0 ? (
                  <p className="text-sm text-slate-400 pt-6">
                    Lyrics unavailable for this track.
                  </p>
                ) : (
                  lyrics.map((line, idx) => {
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={`${line.time}-${idx}`}
                        ref={isActive ? activeLineRef : null}
                        type="button"
                        onClick={() => onSeek(line.time)}
                        className={`block w-full text-left rounded-xl px-3 py-2 transition-all duration-200 ${
                          isActive
                            ? 'text-lg sm:text-xl font-bold text-white bg-white/10 shadow-[0_0_24px_rgba(249,168,212,0.12)]'
                            : 'text-base text-slate-400 hover:text-slate-200 hover:bg-white/5'
                        }`}
                      >
                        {line.text}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
