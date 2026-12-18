import React, { useEffect } from 'react';
import { Download, ExternalLink, Smartphone, X } from 'lucide-react';
import { useAnimatedMount } from '../hooks/useAnimatedMount';
import type { Track } from '../types/music';
import { ALISA_APK_URL, buildAndroidIntentUrl, isAndroidBrowser } from '../utils/deepLinks';
import { BrandMark } from './BrandMark';
import { TrackArtwork } from './TrackArtwork';

interface OpenInAppModalProps {
  open: boolean;
  track: Track | null;
  onClose: () => void;
}

export const OpenInAppModal: React.FC<OpenInAppModalProps> = ({ open, track, onClose }) => {
  const { mounted, visible } = useAnimatedMount(open, 240);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!mounted) return null;

  const intentUrl = buildAndroidIntentUrl(track);
  const onAndroid = isAndroidBrowser();

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center p-4 transition-all duration-200 ${
        visible ? 'bg-black/75 backdrop-blur-sm opacity-100' : 'bg-black/0 backdrop-blur-none opacity-0'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="open-in-app-title"
    >
      <div
        className={`w-full max-w-md rounded-2xl ab-modal-surface p-6 text-slate-100 transition-all duration-250 ease-[cubic-bezier(0.22,1.08,0.36,1)] ${
          visible ? 'scale-100 translate-y-0 opacity-100' : 'scale-95 translate-y-4 opacity-0'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark size={42} />
            <div className="min-w-0">
              <h2 id="open-in-app-title" className="font-display text-lg font-bold text-white truncate">
                Alisa Beats App
              </h2>
              <p className="text-xs text-slate-400">Android Native Companion</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ab-ripple-host ab-tactile min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {track && (
          <div className="mt-5 flex items-center gap-3.5 rounded-xl bg-[#1b1833] border border-[rgba(244,180,224,0.16)] p-3">
            <TrackArtwork
              src={track.artwork}
              fallbackSrc={track.fallbackArtwork}
              alt={track.title}
              className="w-12 h-12"
              roundedClass="rounded-lg"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white truncate">{track.title}</p>
              <p className="text-xs text-slate-300 truncate">{track.artist}</p>
            </div>
          </div>
        )}

        <p className="mt-4 text-sm text-slate-300 leading-relaxed">
          {onAndroid
            ? 'Launch this track directly inside the Alisa Beats Android app, or download the latest APK if it is not installed yet.'
            : 'Open this track in the Alisa Beats Android app on your phone, or download the official Android APK release.'}
        </p>

        <div className="mt-5 flex flex-col gap-2.5">
          <a
            href={intentUrl}
            className="ab-ripple-host ab-tactile w-full min-h-[46px] px-4 py-2.5 rounded-xl ab-accent-gradient text-[#090814] font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_8px_24px_rgba(249,168,212,0.28)] hover:opacity-95 whitespace-nowrap"
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span>Open in Alisa Beats App</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-80" />
          </a>

          <a
            href={ALISA_APK_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="ab-ripple-host ab-tactile w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1e1b38] hover:bg-[#272347] border border-[rgba(244,180,224,0.24)] text-pink-100 font-medium text-sm flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0 text-pink-300" />
            <span>Download Alisa Beats APK</span>
          </a>

          <button
            type="button"
            onClick={onClose}
            className="ab-ripple-host ab-tactile w-full min-h-[42px] px-4 py-2 rounded-xl text-sm font-medium text-slate-300 hover:text-white hover:bg-white/5"
          >
            Continue in Web Player
          </button>
        </div>
      </div>
    </div>
  );
};
