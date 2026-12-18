import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Disc3,
  ExternalLink,
  Heart,
  ListMusic,
  ListPlus,
  Play,
  Plus,
  Radio,
  Smartphone,
  X,
} from 'lucide-react';
import { useAnimatedMount } from '../hooks/useAnimatedMount';
import type { Track, UserPlaylist } from '../types/music';
import { buildPlatformLinks } from '../utils/deepLinks';
import { TrackArtwork } from './TrackArtwork';

interface TrackOptionsModalProps {
  track: Track | null;
  isFavorite: boolean;
  openInAppEnabled: boolean;
  playlists: UserPlaylist[];
  onClose: () => void;
  onPlayTrack: (track: Track) => void;
  onOpenInApp: (track: Track) => void;
  onToggleFavorite: (track: Track) => void;
  onCopyLink: (track: Track) => void;
  onToggleTrackInPlaylist: (playlistId: string, track: Track) => void;
  onOpenCreatePlaylistWithTrack: (track: Track) => void;
  copiedTrackId: string | null;
}

export const TrackOptionsModal: React.FC<TrackOptionsModalProps> = ({
  track,
  isFavorite,
  openInAppEnabled,
  playlists,
  onClose,
  onPlayTrack,
  onOpenInApp,
  onToggleFavorite,
  onCopyLink,
  onToggleTrackInPlaylist,
  onOpenCreatePlaylistWithTrack,
  copiedTrackId,
}) => {
  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [renderedTrack, setRenderedTrack] = useState<Track | null>(track);
  const { mounted, visible } = useAnimatedMount(Boolean(track), 240);

  useEffect(() => {
    if (track) {
      setRenderedTrack(track);
      setShowPlaylistPicker(false);
    }
  }, [track]);

  useEffect(() => {
    if (!track) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [track, onClose]);

  if (!mounted || !renderedTrack) return null;

  const activeTrack = track || renderedTrack;
  const links = buildPlatformLinks(activeTrack);
  const isCopied = copiedTrackId === activeTrack.id;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 transition-all duration-200 ${
        visible ? 'bg-black/75 backdrop-blur-sm opacity-100' : 'bg-black/0 backdrop-blur-none opacity-0'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Options for ${activeTrack.title}`}
    >
      <div
        className={`w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl ab-modal-surface p-5 text-slate-100 max-h-[90vh] overflow-y-auto ab-scrollbar transition-all duration-250 ease-[cubic-bezier(0.22,1.08,0.36,1)] ${
          visible
            ? 'translate-y-0 sm:scale-100 opacity-100'
            : 'translate-y-8 sm:translate-y-3 sm:scale-95 opacity-0'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <TrackArtwork
              src={activeTrack.artwork}
              fallbackSrc={activeTrack.fallbackArtwork}
              alt={activeTrack.title}
              className="w-12 h-12"
              roundedClass="rounded-xl"
            />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{activeTrack.title}</p>
              <p className="text-xs text-slate-300 truncate">{activeTrack.artist}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ab-ripple-host ab-tactile min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10"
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
                onOpenInApp(activeTrack);
              }}
              className="ab-ripple-host ab-tactile w-full min-h-[46px] px-4 py-2.5 rounded-xl ab-accent-gradient text-[#090814] font-semibold text-sm flex items-center justify-between gap-3 shadow-[0_8px_22px_rgba(249,168,212,0.24)] hover:opacity-95"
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
              onPlayTrack(activeTrack);
              onClose();
            }}
            className="ab-ripple-host ab-tactile w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1b1833] hover:bg-[#242044] text-sm font-medium text-white flex items-center gap-3"
          >
            <Play className="w-4 h-4 text-pink-300 shrink-0" />
            <span>Play Now</span>
          </button>

          {/* Add to Playlist expandable section */}
          <div className="rounded-xl bg-[#1b1833] border border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowPlaylistPicker((prev) => !prev)}
              className="ab-ripple-host ab-tactile w-full min-h-[44px] px-3.5 py-2 text-sm font-medium text-white flex items-center justify-between hover:bg-[#242044]"
            >
              <span className="flex items-center gap-3">
                <ListPlus className="w-4 h-4 text-purple-300 shrink-0" />
                <span>Add to Playlist</span>
              </span>
              {showPlaylistPicker ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>

            {showPlaylistPicker && (
              <div className="border-t border-white/10 bg-[#15122b] p-2 space-y-1 animate-ab-view-enter">
                {playlists.map((pl) => {
                  const inPlaylist = pl.tracks.some((t) => t.id === activeTrack.id);
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => onToggleTrackInPlaylist(pl.id, activeTrack)}
                      className="ab-ripple-host ab-tactile w-full min-h-[40px] px-3 py-1.5 rounded-lg hover:bg-white/[0.06] text-xs text-slate-200 flex items-center justify-between gap-2"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ListMusic className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate font-medium">{pl.name}</span>
                      </span>
                      {inPlaylist ? (
                        <Check className="w-4 h-4 text-pink-300 shrink-0" />
                      ) : (
                        <Plus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    const target = activeTrack;
                    onClose();
                    onOpenCreatePlaylistWithTrack(target);
                  }}
                  className="ab-ripple-host ab-tactile w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-pink-500/10 hover:bg-pink-500/20 border border-pink-300/25 text-xs font-semibold text-pink-200 flex items-center gap-2"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Create New Playlist</span>
                </button>
              </div>
            )}
          </div>

          <div className="my-1 border-t border-white/10 pt-2">
            <p className="px-1 pb-1.5 text-[11px] font-medium tracking-wider uppercase text-slate-400">
              Listen on external platforms
            </p>
            <div className="flex flex-col gap-1.5">
              <a
                href={links.spotify}
                target="_blank"
                rel="noopener noreferrer"
                className="ab-ripple-host ab-tactile w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#19162f] hover:bg-[#231f42] text-sm text-slate-200 flex items-center justify-between"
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
                className="ab-ripple-host ab-tactile w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#19162f] hover:bg-[#231f42] text-sm text-slate-200 flex items-center justify-between"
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
                className="ab-ripple-host ab-tactile w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#19162f] hover:bg-[#231f42] text-sm text-slate-200 flex items-center justify-between"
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
              onClick={() => onToggleFavorite(activeTrack)}
              className={`ab-ripple-host ab-tactile min-h-[44px] px-3 py-2 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 ${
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
              onClick={() => onCopyLink(activeTrack)}
              className="ab-ripple-host ab-tactile min-h-[44px] px-3 py-2 rounded-xl bg-[#1b1833] hover:bg-[#242044] border border-white/10 text-sm font-medium text-slate-200 flex items-center justify-center gap-2"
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
