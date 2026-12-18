import React, { useEffect, useState } from 'react';
import { ListPlus, X } from 'lucide-react';
import { useAnimatedMount } from '../hooks/useAnimatedMount';
import type { Track } from '../types/music';
import { TrackArtwork } from './TrackArtwork';

interface CreatePlaylistModalProps {
  open: boolean;
  seedTrack?: Track | null;
  onClose: () => void;
  onCreate: (name: string, description: string, seedTrack?: Track | null) => void;
}

export const CreatePlaylistModal: React.FC<CreatePlaylistModalProps> = ({
  open,
  seedTrack,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const { mounted, visible } = useAnimatedMount(open, 240);

  useEffect(() => {
    if (!open) return;
    setName('');
    setDescription('');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!mounted) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onCreate(trimmed, description.trim(), seedTrack);
    onClose();
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 transition-all duration-200 ${
        visible ? 'bg-black/75 backdrop-blur-sm opacity-100' : 'bg-black/0 backdrop-blur-none opacity-0'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Create new playlist"
    >
      <div
        className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl ab-modal-surface p-5 sm:p-6 text-slate-100 transition-all duration-250 ease-[cubic-bezier(0.22,1.08,0.36,1)] ${
          visible
            ? 'translate-y-0 sm:scale-100 opacity-100'
            : 'translate-y-8 sm:translate-y-3 sm:scale-95 opacity-0'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl ab-accent-gradient text-[#090814] flex items-center justify-center shrink-0">
              <ListPlus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">New Playlist</h2>
              <p className="text-xs text-slate-400">Saved automatically to your library</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ab-ripple-host ab-tactile min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="Close new playlist modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {seedTrack && (
            <div className="flex items-center gap-3 rounded-xl bg-[#1b1833] border border-white/10 p-2.5">
              <TrackArtwork
                src={seedTrack.artwork}
                fallbackSrc={seedTrack.fallbackArtwork}
                alt={seedTrack.title}
                className="w-10 h-10"
                roundedClass="rounded-lg"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-pink-200 font-medium">Adding first track</p>
                <p className="text-xs font-semibold text-white truncate">
                  {seedTrack.title} · {seedTrack.artist}
                </p>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="playlist-name-input" className="block text-xs font-medium text-slate-300 mb-1.5">
              Playlist Name
            </label>
            <input
              id="playlist-name-input"
              type="text"
              maxLength={48}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Late Night Rotation"
              autoFocus
              required
              className="w-full h-11 rounded-xl bg-[#1b1833] border border-white/15 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-pink-300/60"
            />
          </div>

          <div>
            <label htmlFor="playlist-desc-input" className="block text-xs font-medium text-slate-300 mb-1.5">
              Description (optional)
            </label>
            <input
              id="playlist-desc-input"
              type="text"
              maxLength={90}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Acoustic and mellow tracks"
              className="w-full h-11 rounded-xl bg-[#1b1833] border border-white/15 px-3.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-pink-300/60"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="ab-ripple-host ab-tactile min-h-[44px] px-4 py-2 rounded-xl bg-[#1b1833] hover:bg-[#242044] border border-white/10 text-sm font-medium text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="ab-ripple-host ab-tactile min-h-[44px] px-4 py-2 rounded-xl ab-accent-gradient text-[#090814] font-semibold text-sm disabled:opacity-45"
            >
              Create Playlist
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
