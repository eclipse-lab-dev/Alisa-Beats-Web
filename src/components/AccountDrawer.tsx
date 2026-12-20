import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Cloud,
  CloudDownload,
  Download,
  FileDown,
  FileUp,
  Info,
  LogOut,
  RotateCcw,
  Share,
  Sliders,
  Smartphone,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useAnimatedMount } from '../hooks/useAnimatedMount';
import { isGoogleSignInConfigured } from '../services/googleSync';
import type { AudioQuality, GoogleUserProfile } from '../types/music';
import { ALISA_APK_URL } from '../utils/deepLinks';
import { BrandMark } from './BrandMark';

export type AccountSubView = 'main' | 'settings' | 'about';

interface AccountDrawerProps {
  open: boolean;
  subView: AccountSubView;
  displayName: string;
  quality: AudioQuality;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  googleUser: GoogleUserProfile | null;
  isSyncingDrive: boolean;
  lastSyncedAt: number | null;
  onChangeSubView: (view: AccountSubView) => void;
  onClose: () => void;
  onSaveDisplayName: (name: string) => void;
  onChangeQuality: (quality: AudioQuality) => void;
  onReplaySplash: () => void;
  onInstallPWA: () => Promise<boolean>;
  onClearHistory: () => void;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => void;
  onSyncToDrive: () => Promise<void>;
  onRestoreFromDrive: () => Promise<void>;
  onExportBackup: () => void;
  onImportBackupFile: (file: File) => Promise<void>;
}

export const AccountDrawer: React.FC<AccountDrawerProps> = ({
  open,
  subView,
  displayName,
  quality,
  isInstallable,
  isInstalled,
  isIOS,
  googleUser,
  isSyncingDrive,
  lastSyncedAt,
  onChangeSubView,
  onClose,
  onSaveDisplayName,
  onChangeQuality,
  onReplaySplash,
  onInstallPWA,
  onClearHistory,
  onGoogleSignIn,
  onGoogleSignOut,
  onSyncToDrive,
  onRestoreFromDrive,
  onExportBackup,
  onImportBackupFile,
}) => {
  const [draftName, setDraftName] = useState(displayName);
  const [savedFlag, setSavedFlag] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const googleConfigured = isGoogleSignInConfigured();
  const { mounted, visible } = useAnimatedMount(open, 260);

  useEffect(() => {
    setDraftName(displayName);
  }, [displayName, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (subView !== 'main') {
          onChangeSubView('main');
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, subView, onChangeSubView, onClose]);

  if (!mounted) return null;

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftName.trim() || 'Alisa Listener';
    onSaveDisplayName(trimmed);
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 1800);
  };

  const handleBackupInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await onImportBackupFile(file);
  };

  const headerTitle =
    subView === 'settings'
      ? 'Settings & Backup'
      : subView === 'about'
        ? 'About Alisa Beats'
        : 'Account & Settings';

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-end transition-all duration-250 ${
        visible ? 'bg-black/75 backdrop-blur-sm opacity-100' : 'bg-black/0 backdrop-blur-none opacity-0'
      }`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Account, Settings, and About Alisa Beats"
    >
      <aside
        className={`w-full max-w-md h-full bg-[#131126] border-l border-[rgba(244,180,224,0.22)] shadow-2xl flex flex-col text-slate-100 transition-transform duration-300 ease-[cubic-bezier(0.22,1.08,0.36,1)] ${
          visible ? 'translate-x-0' : 'translate-x-full'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={importInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleBackupInput}
          className="hidden"
          aria-label="Import library backup JSON"
        />

        {/* Drawer Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            {subView !== 'main' ? (
              <button
                type="button"
                onClick={() => onChangeSubView('main')}
                className="ab-ripple-host ab-tactile min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/10"
                aria-label="Back to account menu"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <img
                src={googleUser?.picture || './icon.png?v=2'}
                referrerPolicy="no-referrer"
                alt={displayName}
                onError={(e) => {
                  if (!e.currentTarget.src.endsWith('icon.png?v=2')) {
                    e.currentTarget.src = './icon.png?v=2';
                  }
                }}
                className="w-10 h-10 rounded-xl object-cover border border-[rgba(244,180,224,0.38)] shadow-[0_0_18px_rgba(249,168,212,0.25)] shrink-0 bg-[#1b1833]"
              />
            )}
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-white truncate">{headerTitle}</h2>
              <p className="text-xs text-slate-400 truncate">
                {googleUser?.email || 'Personalize & Sync Alisa Beats'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ab-ripple-host ab-tactile min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10"
            aria-label="Close drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Drawer Body */}
        <div key={subView} className="flex-1 overflow-y-auto ab-scrollbar px-5 sm:px-6 py-5 space-y-6 animate-ab-view-enter">
          {subView === 'main' && (
            <>
              {/* Google Account & Drive AppData Sync */}
              <section>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-pink-200/85 mb-3">
                  <Cloud className="w-3.5 h-3.5" />
                  <span>Cloud Sync (Google Drive)</span>
                </div>

                <div className="rounded-2xl bg-[#1b1833] border border-white/10 p-4 space-y-3">
                  {googleUser ? (
                    <>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={googleUser.picture || './icon.png?v=2'}
                            referrerPolicy="no-referrer"
                            alt={googleUser.name}
                            onError={(e) => {
                              if (!e.currentTarget.src.endsWith('icon.png?v=2')) {
                                e.currentTarget.src = './icon.png?v=2';
                              }
                            }}
                            className="w-10 h-10 rounded-full object-cover border border-pink-300/35 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">
                              {googleUser.name}
                            </p>
                            <p className="text-xs text-slate-400 truncate">{googleUser.email}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={onGoogleSignOut}
                          className="min-h-[40px] px-3 rounded-xl bg-[#121024] hover:bg-rose-500/15 border border-white/10 text-xs font-medium text-slate-300 hover:text-rose-200 flex items-center gap-1.5 shrink-0 transition-colors"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Sign out</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isSyncingDrive}
                          onClick={() => void onSyncToDrive()}
                          className="min-h-[44px] px-3 py-2 rounded-xl ab-accent-gradient text-[#090814] font-semibold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          <Cloud className="w-4 h-4 shrink-0" />
                          <span>{isSyncingDrive ? 'Syncing...' : 'Sync Now'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isSyncingDrive}
                          onClick={() => void onRestoreFromDrive()}
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-[#121024] hover:bg-white/10 border border-white/15 text-xs font-medium text-slate-200 flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          <CloudDownload className="w-4 h-4 text-sky-300 shrink-0" />
                          <span>Restore</span>
                        </button>
                      </div>

                      {lastSyncedAt && (
                        <p className="text-[11px] text-slate-400">
                          Last synced to Drive appDataFolder at{' '}
                          {new Date(lastSyncedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        Sign in with Google to back up your playlists, favorites, history, and taste
                        profile privately inside your Google Drive app folder. Local audio files
                        added from your device stay on-device and are not uploaded.
                      </p>
                      {googleConfigured ? (
                        <button
                          type="button"
                          disabled={isSyncingDrive}
                          onClick={() => void onGoogleSignIn()}
                          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white text-[#090814] font-semibold text-sm flex items-center justify-center gap-2.5 hover:bg-slate-100 transition-colors disabled:opacity-60"
                        >
                          <Cloud className="w-4 h-4 text-[#090814]" />
                          <span>
                            {isSyncingDrive ? 'Connecting...' : 'Sign in with Google'}
                          </span>
                        </button>
                      ) : (
                        <p className="text-[11px] text-slate-400 leading-relaxed rounded-xl bg-[#121024] border border-white/10 p-3">
                          Google Sign-In requires <span className="font-mono-tabular">VITE_GOOGLE_CLIENT_ID</span>{' '}
                          in your build environment. Guest Profile and JSON Backup below work
                          immediately offline & online.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </section>

              {/* Editable Guest Profile */}
              <section>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-pink-200/85 mb-3">
                  <User className="w-3.5 h-3.5" />
                  <span>Guest Profile</span>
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
                      className="flex-1 min-w-0 h-11 rounded-xl bg-[#121024] border border-white/15 px-3 text-sm text-white focus:outline-none focus:border-pink-300/60"
                      placeholder="Enter display name"
                    />
                    <button
                      type="submit"
                      className="h-11 px-4 rounded-xl ab-accent-gradient text-[#090814] font-semibold text-xs flex items-center gap-1.5 shrink-0"
                    >
                      {savedFlag ? <Check className="w-3.5 h-3.5" /> : null}
                      <span>{savedFlag ? 'Saved' : 'Save'}</span>
                    </button>
                  </div>
                </form>
              </section>

              {/* Sub-view Navigation Buttons */}
              <section className="space-y-2">
                <button
                  type="button"
                  onClick={() => onChangeSubView('settings')}
                  className="ab-ripple-host ab-tactile w-full min-h-[54px] px-4 py-3 rounded-2xl bg-[#1b1833] hover:bg-[#231f42] border border-white/10 flex items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-3">
                    <Sliders className="w-4 h-4 text-pink-300 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-white">Settings & Library Backup</p>
                      <p className="text-xs text-slate-400">
                        Audio quality, JSON export/import, PWA install
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => onChangeSubView('about')}
                  className="ab-ripple-host ab-tactile w-full min-h-[54px] px-4 py-3 rounded-2xl bg-[#1b1833] hover:bg-[#231f42] border border-white/10 flex items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-3">
                    <Info className="w-4 h-4 text-sky-300 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-white">About Alisa Beats</p>
                      <p className="text-xs text-slate-400">
                        App info, Eclipse Lab & Android APK download
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              </section>
            </>
          )}

          {subView === 'settings' && (
            <div className="space-y-5">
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
                            ? 'High (320)'
                            : 'Best Avail.'}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-[11px] text-slate-400 leading-relaxed">
                    Balanced prefers 160 kbps when available; High prefers up to 320 kbps from
                    JioSaavn. Actual bitrate depends on the source provider (lossless applies only
                    to local FLAC/WAV files).
                  </p>
                </div>

                {/* Library Backup (.json) */}
                <div className="border-t border-white/10 pt-4 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-pink-200/85">
                    Library Backup (.json)
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={onExportBackup}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#121024] hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 flex items-center justify-center gap-2 transition-colors"
                    >
                      <FileDown className="w-4 h-4 text-pink-300 shrink-0" />
                      <span>Export JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#121024] hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 flex items-center justify-center gap-2 transition-colors"
                    >
                      <FileUp className="w-4 h-4 text-sky-300 shrink-0" />
                      <span>Import JSON</span>
                    </button>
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
            </div>
          )}

          {subView === 'about' && (
            <div className="rounded-2xl bg-[#1b1833] border border-white/10 p-5 space-y-4">
              <div className="flex items-center gap-3">
                <BrandMark size={48} />
                <div>
                  <h3 className="font-display text-base font-bold text-white">Alisa Beats</h3>
                  <p className="text-xs text-slate-400">Pure Music, Zero Noise · Sakura-Frost PWA</p>
                </div>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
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
          )}
        </div>
      </aside>
    </div>
  );
};
