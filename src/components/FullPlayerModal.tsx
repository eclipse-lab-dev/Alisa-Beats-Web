import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  Heart,
  Loader2,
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
import { useAnimatedMount } from '../hooks/useAnimatedMount';
import type { LyricLine, RepeatMode, Track } from '../types/music';
import { formatDuration } from '../utils/deepLinks';
import { TrackArtwork } from './TrackArtwork';

interface FullPlayerModalProps {
  open: boolean;
  track: Track | null;
  isPlaying: boolean;
  isBuffering?: boolean;
  playbackError?: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted?: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  isFavorite: boolean;
  lyrics: LyricLine[];
  lyricsSynced?: boolean;
  lyricsError?: string | null;
  lyricsLoading: boolean;
  lyricsEnabled: boolean;
  openInAppEnabled: boolean;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (val: number) => void;
  onToggleMute?: () => void;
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
  isBuffering = false,
  playbackError = null,
  currentTime,
  duration,
  volume,
  isMuted = false,
  shuffle,
  repeat,
  isFavorite,
  lyrics,
  lyricsSynced = false,
  lyricsError = null,
  lyricsLoading,
  lyricsEnabled,
  openInAppEnabled,
  onClose,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleFavorite,
  onOpenOptions,
  onOpenInApp,
}) => {
  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const [renderedTrack, setRenderedTrack] = useState<Track | null>(track);
  const isOpen = open && Boolean(track);
  const { mounted, visible } = useAnimatedMount(isOpen, 280);

  useEffect(() => {
    if (track) setRenderedTrack(track);
  }, [track]);

  // Reset lyrics scroll cleanly when track changes
  useEffect(() => {
    if (lyricsScrollRef.current) {
      lyricsScrollRef.current.scrollTop = 0;
    }
  }, [track?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const activeIndex = useMemo(() => {
    if (!lyricsSynced || lyrics.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.length; i++) {
      if (lyrics[i].time >= 0 && currentTime >= lyrics[i].time) {
        idx = i;
      } else if (lyrics[i].time > currentTime) {
        break;
      }
    }
    return idx;
  }, [lyrics, lyricsSynced, currentTime]);

  useEffect(() => {
    if (isOpen && lyricsSynced && activeIndex >= 0 && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeIndex, isOpen, lyricsSynced]);

  if (!mounted || !renderedTrack) return null;

  const activeTrack = track || renderedTrack;
  const safeDuration = Math.max(duration || activeTrack.duration || 0, 1);
  const displayDuration = duration > 0 ? duration : activeTrack.duration || 0;
  const progressPct =
    displayDuration > 0 ? Math.min(100, Math.max(0, (currentTime / displayDuration) * 100)) : 0;
  const effectiveVolume = isMuted ? 0 : volume;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col bg-[#131126] text-slate-100 overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1.08,0.36,1)] ${
        visible ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0'
      }`}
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
          className="ab-ripple-host ab-tactile min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10"
          aria-label="Minimize full player"
        >
          <ChevronDown className="w-6 h-6" />
        </button>

        <div className="text-center min-w-0 px-2">
          <p className="text-[11px] uppercase tracking-[0.18em] text-pink-200/80 font-medium">
            {isBuffering ? 'Buffering · ' : 'Now Playing · '}
            {activeTrack.qualityTag ||
              (activeTrack.source === 'local'
                ? 'Local Audio'
                : activeTrack.source === 'youtube'
                  ? 'YouTube • Full'
                  : activeTrack.source === 'curated'
                    ? 'Stream'
                    : activeTrack.isFullLength
                      ? 'Full Stream'
                      : '30s Preview')}
          </p>
          <p className="text-xs text-slate-400 truncate max-w-[220px] sm:max-w-md">
            {activeTrack.album}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {openInAppEnabled && (
            <button
              type="button"
              onClick={() => onOpenInApp(activeTrack)}
              className="ab-ripple-host ab-tactile hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1e1b38] hover:bg-[#272347] border border-[rgba(244,180,224,0.22)] text-xs font-medium text-pink-100 whitespace-nowrap"
            >
              <Smartphone className="w-3.5 h-3.5 text-pink-300" />
              <span>Open in App</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenOptions(activeTrack)}
            className="ab-ripple-host ab-tactile min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10"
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
            <div
              key={activeTrack.id}
              className={`animate-ab-art-crossfade w-full max-w-[290px] sm:max-w-[360px] aspect-square rounded-3xl p-1.5 bg-gradient-to-br from-pink-300/30 via-purple-400/20 to-sky-300/30 transition-all duration-500 ease-out ${
                isPlaying
                  ? 'scale-100 shadow-[0_24px_64px_rgba(249,168,212,0.24),0_16px_40px_rgba(0,0,0,0.62)]'
                  : 'scale-[0.92] opacity-90 shadow-[0_14px_34px_rgba(0,0,0,0.5)]'
              }`}
            >
              <TrackArtwork
                src={activeTrack.artwork}
                fallbackSrc={activeTrack.fallbackArtwork}
                alt={`${activeTrack.title} album art`}
                className="w-full h-full"
                roundedClass="rounded-[20px]"
              />
            </div>

            <div className="w-full max-w-[400px] mt-6 flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white truncate">
                  {activeTrack.title}
                </h2>
                <p className="text-sm sm:text-base text-slate-300 truncate mt-0.5">
                  {activeTrack.artist}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onToggleFavorite(activeTrack)}
                className="ab-ripple-host ab-tactile min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/10"
                aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              >
                <Heart
                  className={`w-5 h-5 transition-transform duration-200 ${
                    isFavorite ? 'fill-pink-300 text-pink-300 scale-110' : 'text-slate-300'
                  }`}
                />
              </button>
            </div>

            {playbackError && (
              <div
                role="alert"
                className="w-full max-w-[400px] mt-3 px-3.5 py-2 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-300" />
                <span className="truncate">{playbackError}</span>
              </div>
            )}

            {/* Scrubber */}
            <div className="w-full max-w-[400px] mt-5">
              <div className="relative h-5 flex items-center">
                <div className="w-full h-1.5 rounded-full bg-white/12 overflow-hidden">
                  <div
                    className="h-full ab-accent-gradient rounded-full transition-[width] duration-150 ease-linear"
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
                <span>{displayDuration > 0 ? formatDuration(displayDuration) : '--:--'}</span>
              </div>
            </div>

            {/* Transport */}
            <div className="w-full max-w-[400px] mt-4 flex items-center justify-between">
              <button
                type="button"
                onClick={onToggleShuffle}
                className={`ab-ripple-host ab-tactile min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full ${
                  shuffle ? 'text-pink-300 bg-pink-300/15' : 'text-slate-400 hover:text-white'
                }`}
                aria-label="Toggle shuffle"
              >
                <Shuffle className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={onPrev}
                className="ab-ripple-host ab-tactile min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full text-white hover:bg-white/10"
                aria-label="Previous track"
              >
                <SkipBack className="w-6 h-6 fill-current" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                className={`ab-ripple-host ab-tactile w-16 h-16 rounded-full ab-accent-gradient text-[#090814] flex items-center justify-center hover:scale-105 active:scale-90 transition-transform duration-150 ${
                  isPlaying ? 'ab-play-halo' : 'shadow-[0_10px_28px_rgba(249,168,212,0.34)]'
                }`}
                aria-label={isBuffering && !isPlaying ? 'Loading audio' : isPlaying ? 'Pause' : 'Play'}
              >
                {isBuffering && !isPlaying ? (
                  <Loader2 className="w-7 h-7 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-7 h-7 fill-current" />
                ) : (
                  <Play className="w-7 h-7 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                className="ab-ripple-host ab-tactile min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full text-white hover:bg-white/10"
                aria-label="Next track"
              >
                <SkipForward className="w-6 h-6 fill-current" />
              </button>

              <button
                type="button"
                onClick={onCycleRepeat}
                className={`ab-ripple-host ab-tactile min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full ${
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
                onClick={() => (onToggleMute ? onToggleMute() : onVolumeChange(effectiveVolume > 0 ? 0 : 0.82))}
                className="ab-ripple-host ab-tactile min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-300 hover:text-white"
                aria-label={effectiveVolume === 0 ? 'Unmute' : 'Mute'}
              >
                {effectiveVolume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <div className="relative flex-1 h-5 flex items-center">
                <div className="w-full h-1.5 rounded-full bg-white/12 overflow-hidden">
                  <div
                    className="h-full ab-accent-gradient rounded-full"
                    style={{ width: `${effectiveVolume * 100}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={effectiveVolume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  aria-label="Volume"
                  className="ab-range absolute inset-0 w-full opacity-0 hover:opacity-100 focus:opacity-100"
                />
              </div>
            </div>
          </div>

          {/* Right: Lyrics (Synced or Plain — never faked) */}
          {lyricsEnabled && (
            <div className="lg:col-span-6 h-[320px] lg:h-[480px] rounded-2xl bg-[#191632] border border-[rgba(244,180,224,0.18)] p-5 sm:p-6 flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <h3 className="font-display text-sm font-semibold tracking-wide text-pink-200">
                  {lyricsSynced ? 'Synced Lyrics' : 'Lyrics'}
                </h3>
                <span className="text-xs text-slate-400">
                  {lyricsLoading
                    ? 'Loading lyrics...'
                    : lyricsSynced
                      ? 'Tap any line to seek'
                      : lyrics.length > 0
                        ? 'Plain lyrics'
                        : 'Unavailable'}
                </span>
              </div>

              <div
                ref={lyricsScrollRef}
                className="flex-1 overflow-y-auto ab-scrollbar py-6 space-y-2.5 pr-2"
              >
                {lyricsLoading ? (
                  <div className="space-y-3 pt-4">
                    <div className="h-5 w-3/4 rounded bg-white/10 animate-pulse" />
                    <div className="h-5 w-2/3 rounded bg-white/10 animate-pulse" />
                    <div className="h-5 w-4/5 rounded bg-white/10 animate-pulse" />
                  </div>
                ) : lyricsError ? (
                  <div className="pt-6 space-y-1.5">
                    <p className="text-sm font-medium text-rose-200">{lyricsError}</p>
                    <p className="text-xs text-slate-400">Lyrics unavailable</p>
                  </div>
                ) : lyrics.length === 0 ? (
                  <p className="text-sm text-slate-400 pt-6">
                    Lyrics unavailable
                  </p>
                ) : lyricsSynced ? (
                  lyrics.map((line, idx) => {
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={`${line.time}-${idx}`}
                        ref={isActive ? activeLineRef : null}
                        type="button"
                        onClick={() => onSeek(line.time)}
                        className={`ab-ripple-host block w-full text-left rounded-xl px-3.5 py-2 origin-left transition-all duration-300 ease-out leading-relaxed ${
                          isActive
                            ? 'text-lg sm:text-xl font-bold text-white scale-[1.02] bg-pink-400/12 border border-pink-300/25 shadow-[0_0_26px_rgba(249,168,212,0.18)]'
                            : 'text-base text-slate-400/85 hover:text-slate-200 hover:bg-white/5 scale-100 border border-transparent'
                        }`}
                      >
                        {line.text}
                      </button>
                    );
                  })
                ) : (
                  <div className="space-y-2.5">
                    {lyrics.map((line, idx) => (
                      <p
                        key={`plain-${idx}`}
                        className="text-base leading-relaxed text-slate-200/90 px-2"
                      >
                        {line.text}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
