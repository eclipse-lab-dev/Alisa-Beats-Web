import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Info,
  RotateCcw,
  Share,
  Sliders,
  Smartphone,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { AudioQuality } from '../types/music';
import { ALISA_APK_URL } from '../utils/deepLinks';
import { BrandMark } from './BrandMark';

interface AccountDrawerProps {
  open: boolean;
  displayName: string;
  quality: AudioQuality;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onClose: () => void;
  onSaveDisplayName: (name: string) => void;
  onChangeQuality: (quality: AudioQuality) => void;
  onReplaySplash: () => void;
  onInstallPWA: () => Promise<boolean>;
  onClearHistory: () => void;
}

export const AccountDrawer: React.FC<AccountDrawerProps> = ({
  open,
  displayName,
  quality,
  isInstallable,
  isInstalled,
  isIOS,
  onClose,
  onSaveDisplayName,
  onChangeQuality,
  onReplaySplash,
  onInstallPWA,
  onClearHistory,
}) => {
  const [draftName, setDraftName] = useState(displayName);
  const [savedFlag, setSavedFlag] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    setDraftName(displayName);
  }, [displayName, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftName.trim() || 'Listener';
    onSaveDisplayName(trimmed);
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Account, Settings, and About Alisa Beats"
    >
      <aside
        className="w-full max-w-md h-full bg-[#131126] border-l border-[rgba(244,180,224,0.22)] shadow-2xl flex flex-col text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <img
              src="./icon.png?v=2"
              alt={displayName}
              className="w-10 h-10 rounded-xl object-cover border border-[rgba(244,180,224,0.38)] shadow-[0_0_18px_rgba(249,168,212,0.25)] shrink-0 bg-[#1b1833]"
            />
            <div>
              <h2 className="font-display text-base font-bold text-white">Account & Settings</h2>
              <p className="text-xs text-slate-400">Personalize Alisa Beats</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto ab-scrollbar px-6 py-5 space-y-6">
          {/* Account */}
          <section>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-pink-200/85 mb-3">
              <User className="w-3.5 h-3.5" />
              <span>Account Profile</span>
            </div>
            <form
              onSubmit={handleSaveName}
              className="rounded-2xl bg-[#1b1833] border border-white/10 p-4 space-y-3"
            >
              <label htmlFor="alisa-display-name" className="block text-xs text-slate-300">
                Display Name
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="alisa-display-name"
                  type="text"
                  maxLength={32}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="flex-1 min-w-0 h-10 rounded-xl bg-[#121024] border border-white/15 px-3 text-sm text-white focus:outline-none focus:border-pink-300/60"
                  placeholder="Enter display name"
                />
                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl ab-accent-gradient text-[#090814] font-semibold text-xs flex items-center gap-1.5 shrink-0"
                >
                  {savedFlag ? <Check className="w-3.5 h-3.5" /> : null}
                  <span>{savedFlag ? 'Saved' : 'Save'}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Settings */}
          <section>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-pink-200/85 mb-3">
              <Sliders className="w-3.5 h-3.5" />
              <span>Settings</span>
            </div>
            <div className="rounded-2xl bg-[#1b1833] border border-white/10 p-4 space-y-4">
              <div>
                <p className="text-xs text-slate-300 mb-2">Playback Quality Preference</p>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#121024]">
                  {(['balanced', '320kbps', 'lossless'] as AudioQuality[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => onChangeQuality(opt)}
                      className={`py-2 px-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        quality === opt
                          ? 'ab-accent-gradient text-[#090814] font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {opt === 'balanced'
                        ? 'Balanced'
                        : opt === '320kbps'
                          ? '320 kbps'
                          : 'Lossless'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-white/10 pt-3 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onReplaySplash();
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#121024] hover:bg-white/10 border border-white/10 text-sm text-slate-200 flex items-center justify-between transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <RotateCcw className="w-4 h-4 text-pink-300" />
                    <span>Replay Launch Animation</span>
                  </span>
                </button>

                {!isInstalled && (isInstallable || isIOS) && (
                  <button
                    type="button"
                    onClick={() => {
                      if (isInstallable) {
                        void onInstallPWA();
                      } else if (isIOS) {
                        setShowIOSGuide((prev) => !prev);
                      }
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-pink-500/15 hover:bg-pink-500/25 border border-pink-300/35 text-sm font-medium text-pink-100 flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-2.5">
                      <Smartphone className="w-4 h-4 text-pink-300" />
                      <span>Install Web App</span>
                    </span>
                  </button>
                )}

                {showIOSGuide && isIOS && !isInstalled && (
                  <div className="rounded-xl bg-[#121024] border border-pink-300/25 p-3 text-xs text-slate-300 space-y-1">
                    <p className="font-semibold text-pink-200 flex items-center gap-1.5">
                      <Share className="w-3.5 h-3.5" /> Install on iPhone / iPad
                    </p>
                    <p>1. Tap Share in Safari toolbar.</p>
                    <p>2. Tap Add to Home Screen.</p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={onClearHistory}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#121024] hover:bg-rose-500/15 border border-white/10 hover:border-rose-400/35 text-sm text-slate-200 hover:text-rose-200 flex items-center gap-2.5 transition-colors"
                >
                  <Trash2 className="w-4 h-4 text-rose-300" />
                  <span>Clear Listening History</span>
                </button>
              </div>
            </div>
          </section>

          {/* About Alisa Beats */}
          <section>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-pink-200/85 mb-3">
              <Info className="w-3.5 h-3.5" />
              <span>About Alisa Beats</span>
            </div>
            <div className="rounded-2xl bg-[#1b1833] border border-white/10 p-4 space-y-4">
              <div className="flex items-center gap-3">
                <BrandMark size={44} />
                <div>
                  <h3 className="font-display text-base font-bold text-white">Alisa Beats</h3>
                  <p className="text-xs text-slate-400">Version 1.0.0 · Sakura-Frost PWA</p>
                </div>
              </div>
              <p className="text-sm text-slate-300">
                Built by <span className="text-white font-medium">Rahul Debnath</span> ·{' '}
                <span className="text-pink-200">@eclipse-lab-dev</span>
              </p>
              <a
                href={ALISA_APK_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl ab-accent-gradient text-[#090814] font-semibold text-sm flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(249,168,212,0.25)] hover:opacity-95 transition-opacity"
              >
                <Download className="w-4 h-4" />
                <span>Download Android APK</span>
              </a>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
};
