import React, { useEffect } from 'react';
import {
  Check,
  Copy,
  Disc3,
  ExternalLink,
  Heart,
  Play,
  Radio,
  Smartphone,
  X,
} from 'lucide-react';
import type { Track } from '../types/music';
import { buildPlatformLinks } from '../utils/deepLinks';
import { TrackArtwork } from './TrackArtwork';

interface TrackOptionsModalProps {
  track: Track | null;
  isFavorite: boolean;
  openInAppEnabled: boolean;
  onClose: () => void;
  onPlayTrack: (track: Track) => void;
  onOpenInApp: (track: Track) => void;
  onToggleFavorite: (track: Track) => void;
  onCopyLink: (track: Track) => void;
  copiedTrackId: string | null;
}

export const TrackOptionsModal: React.FC<TrackOptionsModalProps> = ({
  track,
  isFavorite,
  openInAppEnabled,
  onClose,
  onPlayTrack,
  onOpenInApp,
  onToggleFavorite,
  onCopyLink,
  copiedTrackId,
}) => {
  useEffect(() => {
    if (!track) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [track, onClose]);

  if (!track) return null;

  const links = buildPlatformLinks(track);
  const isCopied = copiedTrackId === track.id;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Options for ${track.title}`}
    >
      <div
        className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl ab-modal-surface p-5 text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <TrackArtwork
              src={track.artwork}
              fallbackSrc={track.fallbackArtwork}
              alt={track.title}
              className="w-12 h-12"
              roundedClass="rounded-xl"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{track.title}</p>
              <p className="text-xs text-slate-300 truncate">{track.artist}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close track options"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 flex flex-col gap-2">
          {openInAppEnabled && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenInApp(track);
              }}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl ab-accent-gradient text-[#090814] font-semibold text-sm flex items-center justify-between gap-3 shadow-[0_8px_22px_rgba(249,168,212,0.24)] hover:opacity-95 transition-opacity"
            >
              <span className="flex items-center gap-2.5">
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>Open in Alisa Beats App</span>
              </span>
              <ExternalLink className="w-4 h-4 shrink-0 opacity-80" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onPlayTrack(track);
              onClose();
            }}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1b1833] hover:bg-[#242044] text-sm font-medium text-white flex items-center gap-3 transition-colors"
          >
            <Play className="w-4 h-4 text-pink-300 shrink-0" />
            <span>Play Now</span>
          </button>

          <div className="my-1 border-t border-white/10 pt-2">
            <p className="px-1 pb-1.5 text-[11px] font-medium tracking-wider uppercase text-slate-400">
              Listen on external platforms
            </p>
            <div className="flex flex-col gap-1.5">
              <a
                href={links.spotify}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#19162f] hover:bg-[#231f42] text-sm text-slate-200 flex items-center justify-between transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Disc3 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Listen on Spotify</span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
              </a>
              <a
                href={links.youtubeMusic}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#19162f] hover:bg-[#231f42] text-sm text-slate-200 flex items-center justify-between transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Play className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>Listen on YouTube Music</span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
              </a>
              <a
                href={links.jiosaavn}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#19162f] hover:bg-[#231f42] text-sm text-slate-200 flex items-center justify-between transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Radio className="w-4 h-4 text-sky-300 shrink-0" />
                  <span>Listen on JioSaavn</span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onToggleFavorite(track)}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                isFavorite
                  ? 'bg-pink-500/15 border-pink-300/40 text-pink-200'
                  : 'bg-[#1b1833] border-white/10 text-slate-200 hover:bg-[#242044]'
              }`}
            >
              <Heart className={`w-4 h-4 ${isFavorite ? 'fill-pink-300 text-pink-300' : ''}`} />
              <span>{isFavorite ? 'Favorited' : 'Favorite'}</span>
            </button>

            <button
              type="button"
              onClick={() => onCopyLink(track)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#1b1833] hover:bg-[#242044] border border-white/10 text-sm font-medium text-slate-200 flex items-center justify-center gap-2 transition-colors"
            >
              {isCopied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-300" />
                  <span className="text-emerald-200">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-sky-300" />
                  <span>Copy Link</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
