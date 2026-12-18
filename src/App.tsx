import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Compass,
  Disc3,
  ExternalLink,
  FolderPlus,
  Heart,
  Home,
  Library,
  ListMusic,
  ListPlus,
  Maximize2,
  MoreVertical,
  Music2,
  Pause,
  Play,
  Plus,
  Radio,
  Repeat,
  Repeat1,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  Smartphone,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { AccountDrawer, type AccountSubView } from './components/AccountDrawer';
import { BrandMark } from './components/BrandMark';
import { CreatePlaylistModal } from './components/CreatePlaylistModal';
import { FullPlayerModal } from './components/FullPlayerModal';
import { OpenInAppModal } from './components/OpenInAppModal';
import { PlayingEqualizer } from './components/PlayingEqualizer';
import { SplashOverlay } from './components/SplashOverlay';
import { TapRippleLayer } from './components/TapRippleLayer';
import { TrackArtwork } from './components/TrackArtwork';
import { TrackOptionsModal } from './components/TrackOptionsModal';
import {
  ARTWORK_ASSETS,
  CURATED_TRACKS,
  HERO_BANNER_IMAGE,
  SIDEBAR_PLAYLISTS,
} from './data/curatedTracks';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import {
  loadSavedGoogleUser,
  restoreLibraryFromGoogleDrive,
  signInWithGoogleDrive,
  signOutGoogleUser,
  syncLibraryToGoogleDrive,
} from './services/googleSync';
import { fetchSyncedLyrics, getAmbientLyricsFallback } from './services/lyricsService';
import {
  fetchRelatedVibeTracks,
  resolveFullLengthTrack,
  searchFullLengthTracks,
} from './services/musicApi';
import { DEFAULT_REMOTE_CONFIG, fetchRemoteAppConfig } from './services/remoteConfig';
import { YT_STATE, YouTubeAudioController } from './services/youtubePlayer';
import {
  buildDynamicHomePlan,
  createEmptyTasteProfile,
  getPersonalizedExploreChips,
  loadTasteProfile,
  mapDiscoveryChipToQuery,
  recordLikeInTaste,
  recordPlayInTaste,
  recordSearchInTaste,
  saveTasteProfile,
  sortQueueByVibe,
} from './services/tasteEngine';
import type {
  AudioQuality,
  GoogleUserProfile,
  LibraryBackupPayload,
  LibraryTab,
  LyricLine,
  MixCollection,
  NavSection,
  RecentPlayEntry,
  RemoteAppConfig,
  RepeatMode,
  TasteProfile,
  Track,
  UserPlaylist,
} from './types/music';
import { getAmbientFallbackAudioUrl } from './utils/audioFallback';
import { buildPlatformLinks, formatDuration, formatRelativeTime } from './utils/deepLinks';

const STORAGE_KEYS = {
  DISPLAY_NAME: 'alisa_beats_display_name',
  QUALITY: 'alisa_beats_audio_quality',
  FAVORITES: 'alisa_beats_favorites_v1',
  RECENT: 'alisa_beats_recent_v1',
  PLAYLISTS: 'alisa_beats_playlists_v1',
  LAST_SYNCED: 'alisa_beats_last_synced_v1',
};

function readStorageJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getQualityBadgeText(track: Track): string {
  if (track.qualityTag) return track.qualityTag;
  if (track.source === 'local') return 'Local Audio';
  if (track.source === 'youtube') return 'YouTube • Full';
  if (track.isFullLength || track.source === 'jiosaavn' || track.source === 'piped') {
    return '320 kbps • Full';
  }
  return '30s Preview';
}

function dedupeTracksUnique(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    if (t && t.id && !seen.has(t.id)) {
      seen.add(t.id);
      out.push(t);
    }
  }
  return out;
}

function parseLocalFilename(fileName: string): { title: string; artist: string } {
  const clean = fileName.replace(/\.[^/.]+$/, '').replace(/_/g, ' ').trim();
  const dashSplit = clean.split(' - ');
  if (dashSplit.length >= 2) {
    return {
      artist: dashSplit[0].trim() || 'Local Artist',
      title: dashSplit.slice(1).join(' - ').trim() || clean,
    };
  }
  return {
    title: clean || 'Local Track',
    artist: 'Local Audio File',
  };
}

function getAudioFileDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const probe = new Audio();
    probe.preload = 'metadata';
    probe.src = url;
    const done = (val: number) => {
      probe.removeAttribute('src');
      resolve(val);
    };
    probe.onloadedmetadata = () => {
      done(Number.isFinite(probe.duration) && probe.duration > 0 ? Math.round(probe.duration) : 180);
    };
    probe.onerror = () => done(180);
  });
}

export default function App() {
  // Splash & Remote Config
  const [showSplash, setShowSplash] = useState(true);
  const [remoteConfig, setRemoteConfig] = useState<RemoteAppConfig>(DEFAULT_REMOTE_CONFIG);
  const [announcementDismissed, setAnnouncementDismissed] = useState(false);

  // PWA & Connectivity
  const { isInstallable, isInstalled, isIOS, install: installPWA } = usePWAInstall();
  const isOnline = useOnlineStatus();

  // Library & Guest Taste Preferences (zero hardcoded default songs)
  const [displayName, setDisplayName] = useState<string>(
    () => localStorage.getItem(STORAGE_KEYS.DISPLAY_NAME) || 'Alisa Listener'
  );
  const [audioQuality, setAudioQuality] = useState<AudioQuality>(
    () => (localStorage.getItem(STORAGE_KEYS.QUALITY) as AudioQuality) || '320kbps'
  );
  const [favorites, setFavorites] = useState<Track[]>(() =>
    readStorageJson<Track[]>(STORAGE_KEYS.FAVORITES, [])
  );
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [recentPlays, setRecentPlays] = useState<RecentPlayEntry[]>(() =>
    readStorageJson<RecentPlayEntry[]>(STORAGE_KEYS.RECENT, [])
  );
  const [userPlaylists, setUserPlaylists] = useState<UserPlaylist[]>(() =>
    readStorageJson<UserPlaylist[]>(STORAGE_KEYS.PLAYLISTS, [])
  );
  const [tasteProfile, setTasteProfile] = useState<TasteProfile>(() => loadTasteProfile());
  const [googleUser, setGoogleUser] = useState<GoogleUserProfile | null>(() => loadSavedGoogleUser());
  const [isSyncingDrive, setIsSyncingDrive] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(() => {
    const raw = localStorage.getItem(STORAGE_KEYS.LAST_SYNCED);
    return raw ? Number(raw) || null : null;
  });
  const [relativeNow, setRelativeNow] = useState(() => Date.now());

  // Dynamic Home & Catalog State
  const initialPlan = useMemo(
    () => buildDynamicHomePlan(tasteProfile, recentPlays, favorites),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [quickMixes, setQuickMixes] = useState<MixCollection[]>(initialPlan.quickMixes);
  const [topMixes, setTopMixes] = useState<MixCollection[]>(initialPlan.topMixes);
  const [catalog, setCatalog] = useState<Track[]>([]);
  const [liveChartTracks, setLiveChartTracks] = useState<Track[]>([]);
  const [liveNewReleases, setLiveNewReleases] = useState<Track[]>([]);
  const [isHomeLoading, setIsHomeLoading] = useState<boolean>(true);
  const [navSection, setNavSection] = useState<NavSection>('overview');
  const [activePlaylistId, setActivePlaylistId] = useState<string>('all');
  const [chartTab, setChartTab] = useState<'global' | 'new'>('global');
  const [libraryTab, setLibraryTab] = useState<LibraryTab>('playlists');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);

  // Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Audio Playback State (starts from returning user's history or null until dynamic load)
  const initialTrack = recentPlays[0]?.track || favorites[0] || null;
  const [queue, setQueue] = useState<Track[]>(() =>
    initialTrack ? [initialTrack] : []
  );
  const [currentIndex, setCurrentIndex] = useState<number>(() => (initialTrack ? 0 : -1));
  const [currentTrack, setCurrentTrack] = useState<Track | null>(initialTrack);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(initialTrack?.duration || 0);
  const [volume, setVolume] = useState(0.82);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');

  // Synced Lyrics State
  const [lyrics, setLyrics] = useState<LyricLine[]>(() =>
    initialTrack ? getAmbientLyricsFallback(initialTrack.title, initialTrack.artist) : []
  );
  const [lyricsLoading, setLyricsLoading] = useState(false);

  // Modals & Drawers
  const [openInAppTrack, setOpenInAppTrack] = useState<Track | null>(null);
  const [showOpenInApp, setShowOpenInApp] = useState(false);
  const [optionsTrack, setOptionsTrack] = useState<Track | null>(null);
  const [showFullPlayer, setShowFullPlayer] = useState(false);
  const [showAccountDrawer, setShowAccountDrawer] = useState(false);
  const [accountSubView, setAccountSubView] = useState<AccountSubView>('main');
  const [showCreatePlaylist, setShowCreatePlaylist] = useState(false);
  const [createPlaylistSeedTrack, setCreatePlaylistSeedTrack] = useState<Track | null>(null);
  const [copiedTrackId, setCopiedTrackId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytControllerRef = useRef<YouTubeAudioController | null>(null);
  const activeEngineRef = useRef<'audio' | 'youtube'>('audio');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const activeTrackIdRef = useRef<string | null>(currentTrack?.id || null);
  activeTrackIdRef.current = currentTrack?.id || null;
  const queueRef = useRef<Track[]>(queue);
  queueRef.current = queue;
  const currentIndexRef = useRef<number>(currentIndex);
  currentIndexRef.current = currentIndex;
  const repeatRef = useRef<RepeatMode>(repeat);
  repeatRef.current = repeat;
  const volumeRef = useRef<number>(volume);
  volumeRef.current = volume;
  const handleNextRef = useRef<() => void>(() => {});
  const playedIdsRef = useRef<Set<string>>(new Set(initialTrack ? [initialTrack.id] : []));
  const isFetchingRelatedRef = useRef<boolean>(false);
  const pushedHistoryCountRef = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  // Refresh relative timestamps every 30s
  useEffect(() => {
    const id = window.setInterval(() => setRelativeNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // Fetch Eclipse Core Remote Control config
  useEffect(() => {
    let active = true;
    fetchRemoteAppConfig().then((cfg) => {
      if (active) setRemoteConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  // Sequential Home Screen Hydration (prevents mirror rate-limiting on startup)
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function loadDynamicHome() {
      setIsHomeLoading(true);
      const plan = buildDynamicHomePlan(tasteProfile, recentPlays, favorites);
      setQuickMixes(plan.quickMixes);
      setTopMixes(plan.topMixes);

      const dedupeMerge = (lists: Track[][]): Track[] => {
        const seen = new Set<string>();
        const out: Track[] = [];
        for (const list of lists) {
          for (const t of list) {
            if (!seen.has(t.id)) {
              seen.add(t.id);
              out.push(t);
            }
          }
        }
        return out;
      };

      try {
        // 1) Featured Hero pool first
        const heroPool = await searchFullLengthTracks(plan.heroSeedQuery, 14, controller.signal).catch(
          () => []
        );
        if (!active) return;

        if (heroPool.length > 0 && !isPlayingRef.current) {
          const topWindow = heroPool.slice(0, Math.min(6, heroPool.length));
          const freshPick = topWindow[Math.floor(Math.random() * topWindow.length)];
          if (freshPick) {
            setCurrentTrack((prev) => prev || freshPick);
            setDuration((prevDur) => (prevDur > 0 ? prevDur : freshPick.duration));
            setQueue((prevQueue) => {
              if (prevQueue.length > 1) return prevQueue;
              const nextQ = dedupeTracksUnique(sortQueueByVibe(freshPick, heroPool));
              setCurrentIndex(0);
              return nextQ;
            });
          }
        }

        // 2) Sequential Charts fetch
        const chartPool = await searchFullLengthTracks(plan.chartQuery, 12, controller.signal).catch(
          () => []
        );
        if (!active) return;

        // 3) Sequential New Releases fetch
        const releasePool = await searchFullLengthTracks(
          plan.newReleaseQuery,
          12,
          controller.signal
        ).catch(() => []);
        if (!active) return;

        const combined = dedupeMerge([heroPool, chartPool, releasePool]);
        const effectiveCatalog =
          combined.length > 0
            ? combined
            : [...CURATED_TRACKS].sort(() => Math.random() - 0.5);

        setCatalog(effectiveCatalog);
        setLiveChartTracks(
          chartPool.length > 0 ? chartPool.slice(0, 7) : effectiveCatalog.slice(0, 7)
        );
        setLiveNewReleases(releasePool.length > 0 ? releasePool : effectiveCatalog);

        setQuickMixes((prev) =>
          prev.map((m, i) => ({
            ...m,
            artwork: effectiveCatalog[i % effectiveCatalog.length]?.artwork || m.artwork,
          }))
        );
        setTopMixes((prev) =>
          prev.map((m, i) => ({
            ...m,
            artwork: effectiveCatalog[(i + 3) % effectiveCatalog.length]?.artwork || m.artwork,
          }))
        );

        if (!isPlayingRef.current) {
          const fallbackPick =
            effectiveCatalog[Math.floor(Math.random() * effectiveCatalog.length)];
          if (fallbackPick) {
            setCurrentTrack((prev) => prev || fallbackPick);
            setDuration((prevDur) => (prevDur > 0 ? prevDur : fallbackPick.duration));
            setQueue((prevQueue) => {
              if (prevQueue.length > 1) return prevQueue;
              const nextQ = dedupeTracksUnique(sortQueueByVibe(fallbackPick, effectiveCatalog));
              setCurrentIndex(0);
              return nextQ;
            });
          }
        }
      } catch {
        if (!active) return;
        const offlineShuffled = [...CURATED_TRACKS].sort(() => Math.random() - 0.5);
        setCatalog(offlineShuffled);
        setLiveChartTracks(offlineShuffled.slice(0, 7));
        setLiveNewReleases(offlineShuffled);
        setCurrentTrack((prev) => prev || offlineShuffled[0]);
        setQueue((prev) => {
          if (prev.length > 0) return prev;
          setCurrentIndex(0);
          return dedupeTracksUnique(offlineShuffled);
        });
      } finally {
        if (active) setIsHomeLoading(false);
      }
    }

    void loadDynamicHome();
    return () => {
      active = false;
      controller.abort();
    };
    // Run once on initial boot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist user preferences & library
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.DISPLAY_NAME, displayName);
    } catch {
      // Ignore storage quota issues
    }
  }, [displayName]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.QUALITY, audioQuality);
    } catch {
      // Ignore
    }
  }, [audioQuality]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.FAVORITES, JSON.stringify(favorites));
    } catch {
      // Ignore
    }
  }, [favorites]);

  useEffect(() => {
    try {
      const serializable = recentPlays.filter((r) => !r.track.source || r.track.source !== 'local');
      localStorage.setItem(STORAGE_KEYS.RECENT, JSON.stringify(serializable.slice(0, 40)));
    } catch {
      // Ignore
    }
  }, [recentPlays]);

  useEffect(() => {
    try {
      const sanitizedPlaylists = userPlaylists.map((pl) => ({
        ...pl,
        tracks: pl.tracks.filter((t) => t.source !== 'local'),
      }));
      localStorage.setItem(STORAGE_KEYS.PLAYLISTS, JSON.stringify(sanitizedPlaylists));
    } catch {
      // Ignore
    }
  }, [userPlaylists]);

  // Native Mobile Back-Button Navigation Stack (window.history.pushState + popstate)
  const pushHistoryLayer = useCallback((layer: string) => {
    try {
      window.history.pushState({ alisaLayer: layer, ts: Date.now() }, '');
      pushedHistoryCountRef.current += 1;
    } catch {
      // Ignore in restricted contexts
    }
  }, []);

  const navBackStateRef = useRef({
    showCreatePlaylist,
    showOpenInApp,
    optionsTrack,
    showAccountDrawer,
    accountSubView,
    showFullPlayer,
    selectedPlaylistId,
    searchQuery,
    navSection,
  });
  navBackStateRef.current = {
    showCreatePlaylist,
    showOpenInApp,
    optionsTrack,
    showAccountDrawer,
    accountSubView,
    showFullPlayer,
    selectedPlaylistId,
    searchQuery,
    navSection,
  };

  useEffect(() => {
    const onPopState = () => {
      if (pushedHistoryCountRef.current > 0) {
        pushedHistoryCountRef.current -= 1;
      }
      const s = navBackStateRef.current;
      if (s.showCreatePlaylist) {
        setShowCreatePlaylist(false);
        setCreatePlaylistSeedTrack(null);
        return;
      }
      if (s.showOpenInApp) {
        setShowOpenInApp(false);
        return;
      }
      if (s.optionsTrack) {
        setOptionsTrack(null);
        return;
      }
      if (s.showAccountDrawer) {
        if (s.accountSubView !== 'main') {
          setAccountSubView('main');
        } else {
          setShowAccountDrawer(false);
        }
        return;
      }
      if (s.showFullPlayer) {
        setShowFullPlayer(false);
        return;
      }
      if (s.selectedPlaylistId) {
        setSelectedPlaylistId(null);
        return;
      }
      if (s.searchQuery.trim()) {
        setSearchQuery('');
        return;
      }
      if (s.navSection !== 'overview') {
        setNavSection('overview');
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const closeOverlayCleanly = useCallback((directClose: () => void) => {
    if (pushedHistoryCountRef.current > 0) {
      window.history.back();
    } else {
      directClose();
    }
  }, []);

  const openFullPlayerModal = useCallback(() => {
    if (!showFullPlayer) pushHistoryLayer('fullPlayer');
    setShowFullPlayer(true);
  }, [showFullPlayer, pushHistoryLayer]);

  const openAccountDrawerPanel = useCallback(() => {
    if (!showAccountDrawer) pushHistoryLayer('account');
    setAccountSubView('main');
    setShowAccountDrawer(true);
  }, [showAccountDrawer, pushHistoryLayer]);

  const handleAccountSubViewChange = useCallback(
    (nextView: AccountSubView) => {
      if (nextView !== 'main' && accountSubView === 'main') {
        pushHistoryLayer(`account-${nextView}`);
        setAccountSubView(nextView);
      } else if (nextView === 'main' && accountSubView !== 'main') {
        closeOverlayCleanly(() => setAccountSubView('main'));
      } else {
        setAccountSubView(nextView);
      }
    },
    [accountSubView, pushHistoryLayer, closeOverlayCleanly]
  );

  const openOptionsModal = useCallback(
    (track: Track) => {
      if (!optionsTrack) pushHistoryLayer('options');
      setOptionsTrack(track);
    },
    [optionsTrack, pushHistoryLayer]
  );

  const openCreatePlaylistModal = useCallback(
    (seedTrack?: Track | null) => {
      setCreatePlaylistSeedTrack(seedTrack || null);
      if (!showCreatePlaylist) pushHistoryLayer('createPlaylist');
      setShowCreatePlaylist(true);
    },
    [showCreatePlaylist, pushHistoryLayer]
  );

  const navigateToSection = useCallback(
    (section: NavSection) => {
      if (section === navSection && !selectedPlaylistId) return;
      if (section !== 'overview' && navSection === 'overview') {
        pushHistoryLayer(`nav-${section}`);
      }
      setSelectedPlaylistId(null);
      setNavSection(section);
    },
    [navSection, selectedPlaylistId, pushHistoryLayer]
  );

  const openPlaylistDetail = useCallback(
    (playlistId: string) => {
      if (navSection !== 'library') {
        setNavSection('library');
        pushHistoryLayer('nav-library');
      }
      setLibraryTab('playlists');
      if (selectedPlaylistId !== playlistId) {
        pushHistoryLayer(`playlist-${playlistId}`);
      }
      setSelectedPlaylistId(playlistId);
    },
    [navSection, selectedPlaylistId, pushHistoryLayer]
  );

  // Live Full-Length Search API debounced query + guest taste search learning
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setIsSearching(false);
      setSearchError(null);
      return;
    }

    const effectiveQuery = mapDiscoveryChipToQuery(trimmed);
    const controller = new AbortController();
    setIsSearching(true);
    setSearchError(null);

    const timer = window.setTimeout(async () => {
      try {
        setTasteProfile((prev) => recordSearchInTaste(prev, trimmed));
        const results = await searchFullLengthTracks(effectiveQuery, 20, controller.signal);
        if (results.length > 0) {
          setSearchResults(results);
        } else {
          const lower = trimmed.toLowerCase();
          const localMatches = [...localTracks, ...catalog].filter(
            (t) =>
              t.title.toLowerCase().includes(lower) ||
              t.artist.toLowerCase().includes(lower) ||
              t.album.toLowerCase().includes(lower)
          );
          setSearchResults(localMatches);
          if (localMatches.length === 0) {
            setSearchError('No matching tracks found for that search.');
          }
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        const lower = trimmed.toLowerCase();
        const offlineMatches = [...localTracks, ...catalog].filter(
          (t) =>
            t.title.toLowerCase().includes(lower) ||
            t.artist.toLowerCase().includes(lower) ||
            t.album.toLowerCase().includes(lower)
        );
        setSearchResults(offlineMatches);
        if (offlineMatches.length === 0) {
          setSearchError('No matching tracks found. Showing offline catalog.');
        }
      } finally {
        setIsSearching(false);
      }
    }, 340);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, catalog, localTracks]);

  // Fetch synced lyrics whenever current track changes
  useEffect(() => {
    if (!currentTrack || !remoteConfig.features.lyrics_enabled) {
      setLyrics([]);
      return;
    }
    const controller = new AbortController();
    setLyricsLoading(true);

    fetchSyncedLyrics(currentTrack.title, currentTrack.artist, currentTrack.duration, controller.signal)
      .then((lines) => {
        if (!controller.signal.aborted) {
          setLyrics(lines);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLyricsLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    currentTrack?.id,
    currentTrack?.title,
    currentTrack?.artist,
    currentTrack?.duration,
    remoteConfig.features.lyrics_enabled,
  ]);

  // Record track play in Recent Played (with timestamp & play count) + Taste Profile
  const recordRecentPlay = useCallback((track: Track) => {
    setRecentPlays((prev) => {
      const existing = prev.find((item) => item.track.id === track.id);
      const nextCount = (existing?.playCount || (existing ? 1 : 0)) + 1;
      const filtered = prev.filter((item) => item.track.id !== track.id);
      return [{ track, playedAt: Date.now(), playCount: nextCount }, ...filtered].slice(0, 40);
    });
    setTasteProfile((prev) => recordPlayInTaste(prev, track));
  }, []);

  // Dynamically refresh personalized Quick Mixes & Top Mixes when taste evolves
  useEffect(() => {
    if (tasteProfile.playCount === 0 && favorites.length === 0) return;
    const plan = buildDynamicHomePlan(tasteProfile, recentPlays, favorites);
    setQuickMixes(plan.quickMixes);
    setTopMixes(plan.topMixes);
  }, [tasteProfile, recentPlays, favorites]);

  const engageTrackEngine = useCallback((targetTrack: Track, resumeOffset = 0) => {
    const audio = audioRef.current;
    const yt = ytControllerRef.current;

    if (targetTrack.source === 'youtube' && targetTrack.videoId) {
      activeEngineRef.current = 'youtube';
      if (audio) {
        audio.pause();
      }
      if (yt) {
        yt.setVolume(volumeRef.current);
        yt.loadAndPlay(targetTrack.videoId, resumeOffset);
      }
      return;
    }

    activeEngineRef.current = 'audio';
    yt?.pause();
    if (audio) {
      audio.src = targetTrack.audioUrl || getAmbientFallbackAudioUrl(1);
      audio.load();
      if (resumeOffset > 0.5) {
        const restorePos = () => {
          if (resumeOffset < (audio.duration || 999)) {
            audio.currentTime = resumeOffset;
          }
        };
        audio.addEventListener('loadedmetadata', restorePos, { once: true });
      }
      audio.play().catch(() => {
        audio.src = getAmbientFallbackAudioUrl(1);
        audio.load();
        audio.play().catch(() => setIsPlaying(false));
      });
    }
  }, []);

  // Internal helper: plays track at targetIndex inside an already-ordered deduplicated queue.
  // Never re-sorts or re-inserts previously played tracks, preventing any 2-song ping-pong loop.
  const startPlaybackAt = useCallback(
    (track: Track, activeQueue: Track[], targetIndex: number) => {
      activeTrackIdRef.current = track.id;
      playedIdsRef.current.add(track.id);
      currentIndexRef.current = targetIndex;

      engageTrackEngine(track, 0);

      setCurrentIndex(targetIndex);
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.duration || 210);
      setIsPlaying(true);
      recordRecentPlay(track);

      // Resolve full-length stream on demand if currently a 30s preview (JioSaavn 320kbps or YouTube full-length)
      if (
        track.source !== 'local' &&
        track.source !== 'youtube' &&
        (!track.isFullLength || track.source === 'itunes')
      ) {
        void resolveFullLengthTrack(track)
          .then((resolved) => {
            if (activeTrackIdRef.current !== track.id) return;
            const upgradedToYoutube = resolved.source === 'youtube' && Boolean(resolved.videoId);
            const upgradedToAudio = Boolean(resolved.audioUrl && resolved.audioUrl !== track.audioUrl);
            if (resolved.isFullLength && (upgradedToYoutube || upgradedToAudio)) {
              setCurrentTrack(resolved);
              setDuration(resolved.duration || track.duration);
              setSearchResults((prev) =>
                prev.map((item) => (item.id === track.id ? resolved : item))
              );
              setQueue((prev) =>
                prev.map((item) => (item.id === track.id ? resolved : item))
              );

              if (isPlayingRef.current) {
                const currentAudio = audioRef.current;
                const resumeOffset =
                  currentAudio &&
                  Number.isFinite(currentAudio.currentTime) &&
                  currentAudio.currentTime < 28
                    ? currentAudio.currentTime
                    : 0;
                engageTrackEngine(resolved, resumeOffset);
              }
            }
          })
          .catch(() => undefined);
      }

      // Append ONLY fresh, unplayed related tracks when queue has <= 2 songs remaining
      const remaining = activeQueue.length - 1 - targetIndex;
      if (track.source !== 'local' && remaining <= 2 && !isFetchingRelatedRef.current) {
        isFetchingRelatedRef.current = true;
        void fetchRelatedVibeTracks(track)
          .then((related) => {
            if (related.length === 0) return;
            setQueue((prev) => {
              const existingIds = new Set(prev.map((item) => item.id));
              const fresh = related.filter(
                (item) => !existingIds.has(item.id) && !playedIdsRef.current.has(item.id)
              );
              return fresh.length > 0 ? [...prev, ...fresh] : prev;
            });
          })
          .catch(() => undefined)
          .finally(() => {
            isFetchingRelatedRef.current = false;
          });
      }
    },
    [engageTrackEngine, recordRecentPlay]
  );

  // Core Play Track Handler when user explicitly taps a track or list:
  // Builds a clean deduplicated queue and sets explicit currentIndex.
  const playTrack = useCallback(
    (track: Track, customQueue?: Track[]) => {
      let cleanQueue: Track[];
      let targetIndex = 0;

      if (customQueue && customQueue.length > 0) {
        cleanQueue = dedupeTracksUnique(customQueue);
        const foundIdx = cleanQueue.findIndex((t) => t.id === track.id);
        if (foundIdx >= 0) {
          targetIndex = foundIdx;
        } else {
          cleanQueue = [track, ...cleanQueue];
          targetIndex = 0;
        }
      } else {
        const basePool = [...catalog, ...liveChartTracks, ...liveNewReleases, ...queueRef.current];
        const upcoming = sortQueueByVibe(
          track,
          basePool.filter((t) => t.id !== track.id && !playedIdsRef.current.has(t.id))
        );
        cleanQueue = dedupeTracksUnique([track, ...upcoming]);
        targetIndex = 0;
      }

      queueRef.current = cleanQueue;
      setQueue(cleanQueue);
      startPlaybackAt(track, cleanQueue, targetIndex);
    },
    [catalog, liveChartTracks, liveNewReleases, startPlaybackAt]
  );

  const togglePlayPause = useCallback(() => {
    if (!currentTrack) return;

    if (currentTrack.source === 'youtube' && currentTrack.videoId) {
      const yt = ytControllerRef.current;
      audioRef.current?.pause();
      activeEngineRef.current = 'youtube';

      if (isPlaying) {
        yt?.pause();
        setIsPlaying(false);
      } else {
        yt?.setVolume(volumeRef.current);
        if ((yt?.getDuration() || 0) > 0) {
          yt?.play();
        } else {
          yt?.loadAndPlay(currentTrack.videoId, currentTime);
        }
        setIsPlaying(true);
      }
      return;
    }

    const audio = audioRef.current;
    if (!audio) return;
    ytControllerRef.current?.pause();
    activeEngineRef.current = 'audio';

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      if (!audio.src) {
        audio.src = currentTrack.audioUrl || getAmbientFallbackAudioUrl(1);
        audio.load();
      }
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          audio.src = getAmbientFallbackAudioUrl(1);
          audio.load();
          audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
        });
    }
  }, [isPlaying, currentTrack, currentTime]);

  const handleNext = useCallback(() => {
    const activeQueue = queueRef.current;
    if (activeQueue.length === 0 || !currentTrack) return;

    if (repeat === 'one') {
      setCurrentTime(0);
      if (activeEngineRef.current === 'youtube' && currentTrack.videoId) {
        ytControllerRef.current?.seekTo(0);
        ytControllerRef.current?.play();
      } else if (audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.play().catch(() => undefined);
      }
      return;
    }

    const activeIdx =
      currentIndexRef.current >= 0 &&
      currentIndexRef.current < activeQueue.length &&
      activeQueue[currentIndexRef.current]?.id === currentTrack.id
        ? currentIndexRef.current
        : activeQueue.findIndex((t) => t.id === currentTrack.id);

    if (shuffle && activeQueue.length > 1) {
      const unplayedIndices = activeQueue
        .map((t, idx) => ({ t, idx }))
        .filter(({ t, idx }) => idx !== activeIdx && !playedIdsRef.current.has(t.id))
        .map(({ idx }) => idx);
      const fallbackIndices = activeQueue
        .map((_, idx) => idx)
        .filter((idx) => idx !== activeIdx);
      const pool = unplayedIndices.length > 0 ? unplayedIndices : fallbackIndices;
      const randomIdx = pool[Math.floor(Math.random() * pool.length)];
      if (typeof randomIdx === 'number' && activeQueue[randomIdx]) {
        startPlaybackAt(activeQueue[randomIdx], activeQueue, randomIdx);
      }
      return;
    }

    const nextIdx = activeIdx + 1;
    if (nextIdx < activeQueue.length) {
      startPlaybackAt(activeQueue[nextIdx], activeQueue, nextIdx);
      return;
    }

    if (repeat === 'all') {
      startPlaybackAt(activeQueue[0], activeQueue, 0);
      return;
    }

    // Repeat is 'off' and we reached the end: fetch fresh unplayed vibe tracks on demand
    if (currentTrack.source !== 'local') {
      void fetchRelatedVibeTracks(currentTrack)
        .then((related) => {
          const existingIds = new Set(queueRef.current.map((item) => item.id));
          const fresh = related.filter(
            (item) => !existingIds.has(item.id) && !playedIdsRef.current.has(item.id)
          );
          if (fresh.length > 0) {
            const startIdx = queueRef.current.length;
            const extended = [...queueRef.current, ...fresh];
            queueRef.current = extended;
            setQueue(extended);
            startPlaybackAt(fresh[0], extended, startIdx);
          } else {
            setIsPlaying(false);
          }
        })
        .catch(() => setIsPlaying(false));
    } else {
      setIsPlaying(false);
    }
  }, [repeat, shuffle, currentTrack, startPlaybackAt]);

  handleNextRef.current = handleNext;

  const handlePrev = useCallback(() => {
    const activePos =
      activeEngineRef.current === 'youtube'
        ? ytControllerRef.current?.getCurrentTime() || 0
        : audioRef.current?.currentTime || 0;
    if (activePos > 3) {
      if (activeEngineRef.current === 'youtube') {
        ytControllerRef.current?.seekTo(0);
      } else if (audioRef.current) {
        audioRef.current.currentTime = 0;
      }
      setCurrentTime(0);
      return;
    }
    const activeQueue = queueRef.current;
    if (activeQueue.length === 0 || !currentTrack) return;

    const activeIdx =
      currentIndexRef.current >= 0 &&
      currentIndexRef.current < activeQueue.length &&
      activeQueue[currentIndexRef.current]?.id === currentTrack.id
        ? currentIndexRef.current
        : activeQueue.findIndex((t) => t.id === currentTrack.id);

    const prevIdx =
      activeIdx > 0 ? activeIdx - 1 : repeat === 'all' ? activeQueue.length - 1 : 0;
    if (activeQueue[prevIdx]) {
      startPlaybackAt(activeQueue[prevIdx], activeQueue, prevIdx);
    }
  }, [currentTrack, repeat, startPlaybackAt]);

  const handleSeek = useCallback((time: number) => {
    const clamped = Math.max(0, time);
    setCurrentTime(clamped);
    if (activeEngineRef.current === 'youtube') {
      ytControllerRef.current?.seekTo(clamped);
      return;
    }
    const audio = audioRef.current;
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = Math.min(clamped, audio.duration);
    }
  }, []);

  const handleVolumeChange = useCallback((val: number) => {
    const clamped = Math.min(1, Math.max(0, val));
    setVolume(clamped);
    volumeRef.current = clamped;
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
    ytControllerRef.current?.setVolume(clamped);
  }, []);

  const handleShuffleAll = useCallback(() => {
    const pool = [...localTracks, ...catalog];
    if (pool.length === 0) return;
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    setShuffle(true);
    playTrack(shuffled[0], shuffled);
    showToast('Shuffling full-length mix');
  }, [localTracks, catalog, playTrack, showToast]);

  const handlePlayMix = useCallback(
    async (mix: MixCollection) => {
      // Immediately start audio synchronously if we have a matching catalog track so mobile autoplay stays unlocked
      const matchingCatalog = catalog.filter(
        (t) =>
          mix.searchQuery &&
          (t.artist.toLowerCase().includes(mix.searchQuery.toLowerCase()) ||
            t.language?.toLowerCase().includes(mix.searchQuery.toLowerCase()))
      );
      if (matchingCatalog.length > 0) {
        playTrack(matchingCatalog[0], matchingCatalog);
      } else if (catalog.length > 0) {
        playTrack(catalog[0], catalog);
      }

      if (isOnline && mix.searchQuery) {
        try {
          const live = await searchFullLengthTracks(mix.searchQuery, 15);
          if (live.length > 0) {
            setCatalog((prev) => {
              const seen = new Set(live.map((l) => l.id));
              return [...live, ...prev.filter((p) => !seen.has(p.id))].slice(0, 40);
            });
            const cleanLive = dedupeTracksUnique(live);
            if (activeTrackIdRef.current === cleanLive[0].id) {
              queueRef.current = cleanLive;
              currentIndexRef.current = 0;
              setQueue(cleanLive);
              setCurrentIndex(0);
            } else {
              playTrack(cleanLive[0], cleanLive);
            }
          }
        } catch {
          // Keep fallback mix playing
        }
      }
    },
    [catalog, isOnline, playTrack]
  );

  // Initialize official YouTube IFrame API controller & 250ms playback progress polling
  useEffect(() => {
    const controller = new YouTubeAudioController({
      onStateChange: (state, player) => {
        if (activeEngineRef.current !== 'youtube') return;
        if (state === YT_STATE.PLAYING) {
          const ytDuration = player.getDuration();
          if (Number.isFinite(ytDuration) && ytDuration > 0) {
            setDuration(ytDuration);
          }
          setIsPlaying(true);
        } else if (state === YT_STATE.PAUSED) {
          setIsPlaying(false);
        } else if (state === YT_STATE.ENDED) {
          if (repeatRef.current === 'one') {
            player.seekTo(0, true);
            player.playVideo();
          } else {
            handleNextRef.current();
          }
        }
      },
      onError: () => {
        if (activeEngineRef.current !== 'youtube') return;
        showToast('Stream unavailable on this video — trying next track');
        if (queueRef.current.length > 1) {
          handleNextRef.current();
        } else {
          setIsPlaying(false);
        }
      },
    });
    controller.attachContainer(ytHostRef.current);
    controller.setVolume(volumeRef.current);
    ytControllerRef.current = controller;
    void controller.ensureReady().catch(() => undefined);

    return () => {
      controller.destroy();
      ytControllerRef.current = null;
    };
  }, [showToast]);

  useEffect(() => {
    if (!isPlaying) return;
    const pollId = window.setInterval(() => {
      if (activeEngineRef.current !== 'youtube') return;
      const yt = ytControllerRef.current;
      if (!yt) return;
      const t = yt.getCurrentTime();
      const d = yt.getDuration();
      if (Number.isFinite(t) && t >= 0) setCurrentTime(t);
      if (Number.isFinite(d) && d > 0) setDuration(d);
    }, 250);
    return () => window.clearInterval(pollId);
  }, [isPlaying]);

  // Sync audio element volume & events (guarded so inactive engine never leaks events)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;

    const onTimeUpdate = () => {
      if (activeEngineRef.current !== 'audio') return;
      setCurrentTime(audio.currentTime || 0);
    };
    const onLoadedMeta = () => {
      if (activeEngineRef.current !== 'audio') return;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      } else if (currentTrack) {
        setDuration(currentTrack.duration || 30);
      }
    };
    const onEnded = () => {
      if (activeEngineRef.current !== 'audio') return;
      if (repeat === 'one') {
        audio.currentTime = 0;
        audio.play().catch(() => undefined);
      } else {
        handleNext();
      }
    };
    const onError = () => {
      if (activeEngineRef.current !== 'audio') return;
      if (isPlayingRef.current) {
        const fallback = getAmbientFallbackAudioUrl(1);
        if (audio.src !== fallback) {
          audio.src = fallback;
          audio.load();
          audio.play().catch(() => setIsPlaying(false));
        }
      }
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMeta);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMeta);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [volume, repeat, handleNext, currentTrack]);

  // MediaSession API integration
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        artwork: currentTrack.artwork
          ? [{ src: currentTrack.artwork, sizes: '512x512', type: 'image/jpeg' }]
          : [],
      });
      navigator.mediaSession.setActionHandler('play', () => togglePlayPause());
      navigator.mediaSession.setActionHandler('pause', () => togglePlayPause());
      navigator.mediaSession.setActionHandler('previoustrack', () => handlePrev());
      navigator.mediaSession.setActionHandler('nexttrack', () => handleNext());
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') handleSeek(details.seekTime);
      });
    } catch {
      // MediaSession not supported in some sandboxed contexts
    }
  }, [currentTrack, togglePlayPause, handlePrev, handleNext, handleSeek]);

  // Local Audio File Picker
  const handleLocalFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const added: Track[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const objectUrl = URL.createObjectURL(file);
      const { title, artist } = parseLocalFilename(file.name);
      const fileDuration = await getAudioFileDuration(objectUrl);
      added.push({
        id: `local-${Date.now()}-${i}-${file.name}`,
        title,
        artist,
        album: 'Local Library',
        duration: fileDuration,
        artwork: ARTWORK_ASSETS.obsidian,
        fallbackArtwork: ARTWORK_ASSETS.obsidian,
        audioUrl: objectUrl,
        source: 'local',
        genre: 'Local Audio',
        bitrateLabel: 'LOCAL AUDIO',
        qualityTag: 'Local Audio',
        isFullLength: true,
      });
    }

    if (added.length > 0) {
      setLocalTracks((prev) => [...added, ...prev]);
      playTrack(added[0], [...added, ...queue]);
      showToast(`Added ${added.length} local track${added.length > 1 ? 's' : ''}`);
    }
    e.target.value = '';
  };

  const favoriteIds = useMemo(() => new Set(favorites.map((t) => t.id)), [favorites]);

  const toggleFavorite = useCallback(
    (track: Track) => {
      const isAlreadyFav = favorites.some((t) => t.id === track.id);
      setFavorites((prev) => {
        const exists = prev.some((t) => t.id === track.id);
        if (exists) {
          showToast(`Removed "${track.title}" from favorites`);
          return prev.filter((t) => t.id !== track.id);
        }
        showToast(`Saved "${track.title}" to favorites`);
        return [track, ...prev];
      });
      setTasteProfile((prev) => recordLikeInTaste(prev, track, !isAlreadyFav));
    },
    [favorites, showToast]
  );

  const handleCopyTrackLink = useCallback(
    async (track: Track) => {
      const shareUrl =
        track.externalUrl ||
        `${window.location.origin}${window.location.pathname}?q=${encodeURIComponent(
          `${track.title} ${track.artist}`
        )}`;
      try {
        await navigator.clipboard.writeText(shareUrl);
      } catch {
        // Fallback no-op
      }
      setCopiedTrackId(track.id);
      showToast('Track link copied to clipboard');
      window.setTimeout(() => setCopiedTrackId(null), 1800);
    },
    [showToast]
  );

  const openAppDialog = useCallback(
    (track?: Track | null) => {
      setOpenInAppTrack(track ?? null);
      if (!showOpenInApp) pushHistoryLayer('openInApp');
      setShowOpenInApp(true);
    },
    [showOpenInApp, pushHistoryLayer]
  );

  // Playlist CRUD Actions
  const handleCreatePlaylist = useCallback(
    (name: string, description: string, seedTrack?: Track | null) => {
      const now = Date.now();
      const newPlaylist: UserPlaylist = {
        id: `pl-${now}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        description: description || undefined,
        tracks: seedTrack ? [seedTrack] : [],
        createdAt: now,
        updatedAt: now,
      };
      setUserPlaylists((prev) => [newPlaylist, ...prev]);
      showToast(
        seedTrack ? `Created "${name}" & added "${seedTrack.title}"` : `Created playlist "${name}"`
      );
    },
    [showToast]
  );

  const handleToggleTrackInPlaylist = useCallback(
    (playlistId: string, track: Track) => {
      setUserPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          const exists = pl.tracks.some((t) => t.id === track.id);
          showToast(
            exists
              ? `Removed "${track.title}" from "${pl.name}"`
              : `Added "${track.title}" to "${pl.name}"`
          );
          return {
            ...pl,
            tracks: exists ? pl.tracks.filter((t) => t.id !== track.id) : [track, ...pl.tracks],
            updatedAt: Date.now(),
          };
        })
      );
    },
    [showToast]
  );

  const handleDeletePlaylist = useCallback(
    (playlistId: string) => {
      setUserPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      if (selectedPlaylistId === playlistId) {
        closeOverlayCleanly(() => setSelectedPlaylistId(null));
      }
      showToast('Playlist deleted');
    },
    [selectedPlaylistId, closeOverlayCleanly, showToast]
  );

  // Export / Import JSON Library Backup & Google Drive AppData Sync
  const buildBackupPayload = useCallback(
    (): LibraryBackupPayload => ({
      version: 1,
      exportedAt: Date.now(),
      displayName,
      quality: audioQuality,
      favorites,
      playlists: userPlaylists.map((pl) => ({
        ...pl,
        tracks: pl.tracks.filter((t) => t.source !== 'local'),
      })),
      recentPlays: recentPlays.filter((r) => r.track.source !== 'local').slice(0, 40),
      tasteProfile,
    }),
    [displayName, audioQuality, favorites, userPlaylists, recentPlays, tasteProfile]
  );

  const applyBackupPayload = useCallback((payload: LibraryBackupPayload) => {
    if (payload.displayName) setDisplayName(payload.displayName);
    if (payload.quality) setAudioQuality(payload.quality);
    if (Array.isArray(payload.favorites)) setFavorites(payload.favorites);
    if (Array.isArray(payload.playlists)) setUserPlaylists(payload.playlists);
    if (Array.isArray(payload.recentPlays)) setRecentPlays(payload.recentPlays);
    if (payload.tasteProfile) {
      setTasteProfile(payload.tasteProfile);
      saveTasteProfile(payload.tasteProfile);
    }
  }, []);

  const handleExportBackup = useCallback(() => {
    const payload = buildBackupPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alisa-beats-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported library backup (.json)');
  }, [buildBackupPayload, showToast]);

  const handleImportBackupFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text) as LibraryBackupPayload;
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.favorites)) {
          showToast('Invalid Alisa Beats backup file');
          return;
        }
        applyBackupPayload(parsed);
        showToast('Library backup imported successfully');
      } catch {
        showToast('Could not read backup JSON file');
      }
    },
    [applyBackupPayload, showToast]
  );

  const handleGoogleSignIn = useCallback(async () => {
    setIsSyncingDrive(true);
    try {
      const user = await signInWithGoogleDrive();
      setGoogleUser(user);
      if (user.name) setDisplayName(user.name);
      showToast(`Signed in as ${user.name}`);
      // Auto-check Drive backup when signing in
      const remote = await restoreLibraryFromGoogleDrive(user.accessToken).catch(() => null);
      if (remote && (remote.playlists?.length || remote.favorites?.length)) {
        applyBackupPayload(remote);
        setLastSyncedAt(Date.now());
        showToast('Restored library from Google Drive');
      }
    } catch (err) {
      showToast((err as Error).message || 'Google Sign-In failed');
    } finally {
      setIsSyncingDrive(false);
    }
  }, [applyBackupPayload, showToast]);

  const handleGoogleSignOut = useCallback(() => {
    signOutGoogleUser(googleUser?.accessToken);
    setGoogleUser(null);
    showToast('Signed out of Google');
  }, [googleUser, showToast]);

  const handleSyncToDrive = useCallback(async () => {
    if (!googleUser) return;
    setIsSyncingDrive(true);
    try {
      await syncLibraryToGoogleDrive(googleUser.accessToken, buildBackupPayload());
      const now = Date.now();
      setLastSyncedAt(now);
      localStorage.setItem(STORAGE_KEYS.LAST_SYNCED, String(now));
      showToast('Library synced to Google Drive');
    } catch (err) {
      if ((err as Error).message === 'SESSION_EXPIRED') {
        signOutGoogleUser(googleUser.accessToken);
        setGoogleUser(null);
        showToast('Google session expired — please sign in again');
      } else {
        showToast((err as Error).message || 'Drive sync failed');
      }
    } finally {
      setIsSyncingDrive(false);
    }
  }, [googleUser, buildBackupPayload, showToast]);

  const handleRestoreFromDrive = useCallback(async () => {
    if (!googleUser) return;
    setIsSyncingDrive(true);
    try {
      const remote = await restoreLibraryFromGoogleDrive(googleUser.accessToken);
      if (!remote) {
        showToast('No cloud backup found yet in Drive');
        return;
      }
      applyBackupPayload(remote);
      const now = Date.now();
      setLastSyncedAt(now);
      localStorage.setItem(STORAGE_KEYS.LAST_SYNCED, String(now));
      showToast('Restored library from Google Drive');
    } catch (err) {
      if ((err as Error).message === 'SESSION_EXPIRED') {
        signOutGoogleUser(googleUser.accessToken);
        setGoogleUser(null);
        showToast('Google session expired — please sign in again');
      } else {
        showToast((err as Error).message || 'Drive restore failed');
      }
    } finally {
      setIsSyncingDrive(false);
    }
  }, [googleUser, applyBackupPayload, showToast]);

  // Compute 3-line synced lyrics window for Featured Hero
  const activeLyricIndex = useMemo(() => {
    if (lyrics.length === 0) return 0;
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

  const heroLyricTriplet = useMemo(() => {
    if (lyrics.length === 0) return [];
    const start = Math.max(0, Math.min(activeLyricIndex - 1, Math.max(0, lyrics.length - 3)));
    return lyrics.slice(start, start + 3).map((line, offset) => ({
      ...line,
      isCurrent: start + offset === activeLyricIndex,
    }));
  }, [lyrics, activeLyricIndex]);

  const exploreChips = useMemo(() => getPersonalizedExploreChips(tasteProfile), [tasteProfile]);

  const selectedPlaylist = useMemo(
    () => userPlaylists.find((pl) => pl.id === selectedPlaylistId) || null,
    [userPlaylists, selectedPlaylistId]
  );

  // Derived lists from dynamic live feed
  const chartTracks = useMemo(() => {
    if (chartTab === 'new') {
      return (liveNewReleases.length > 0 ? liveNewReleases : catalog).slice(0, 7);
    }
    return (liveChartTracks.length > 0 ? liveChartTracks : catalog).slice(0, 7);
  }, [catalog, liveChartTracks, liveNewReleases, chartTab]);

  const newReleaseTracks = useMemo(() => {
    return liveNewReleases.length > 0 ? liveNewReleases : catalog;
  }, [liveNewReleases, catalog]);

  const safeDuration = Math.max(duration || currentTrack?.duration || 30, 1);
  const progressPct = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));
  const currentPlatformLinks = buildPlatformLinks(
    currentTrack || { title: 'Alisa Beats', artist: '' }
  );
  const activeNavIndex = navSection === 'overview' ? 0 : navSection === 'explore' ? 1 : 2;
  const activeViewKey = searchQuery.trim()
    ? 'search'
    : `${navSection}-${selectedPlaylistId || 'root'}`;

  // Maintenance Screen (Eclipse Core Remote Control)
  if (remoteConfig.maintenance) {
    return (
      <div className="min-h-screen ab-backdrop flex items-center justify-center p-6 text-center">
        <div className="max-w-md w-full rounded-3xl ab-modal-surface p-8 space-y-5">
          <div className="flex justify-center">
            <BrandMark size={64} />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-white">Alisa Beats</h1>
            <p className="mt-2 text-sm text-slate-300 leading-relaxed">
              {remoteConfig.maintenance_message}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen ab-backdrop text-slate-100 flex flex-col">
      <TapRippleLayer />
      <SplashOverlay visible={showSplash} onFinish={() => setShowSplash(false)} />

      {/* Hidden Dual Playback Engines (HTML5 Audio + Official YouTube IFrame Host) & Local File Input */}
      <audio ref={audioRef} preload="metadata" />
      <div
        ref={ytHostRef}
        aria-hidden="true"
        className="fixed -left-[9999px] top-0 w-[200px] h-[200px] opacity-0 pointer-events-none overflow-hidden"
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".mp3,.flac,.wav,.m4a,.ogg,audio/*"
        multiple
        onChange={handleLocalFilesSelected}
        className="hidden"
        aria-label="Choose local audio files"
      />

      {/* TOP BAR */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 px-3 sm:px-6 border-b border-[rgba(244,180,224,0.14)] bg-[#0c0a1a]/88 backdrop-blur-xl flex items-center justify-between gap-3 sm:gap-5">
        {/* Brand */}
        <button
          type="button"
          onClick={() => {
            navigateToSection('overview');
            setSearchQuery('');
          }}
          className="flex items-center gap-2.5 shrink-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-300 rounded-xl pr-1"
        >
          <div className="rounded-xl shadow-[0_0_22px_rgba(249,168,212,0.28)]">
            <BrandMark size={34} />
          </div>
          <span className="font-display text-sm sm:text-base font-bold tracking-[0.12em] text-white whitespace-nowrap">
            ALISA BEATS
          </span>
        </button>

        {/* Centered Search Input (Tablet & Desktop, type="text" prevents duplicate clear button) */}
        <div className="hidden sm:flex flex-1 max-w-md relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (e.target.value.trim() && navSection !== 'explore') {
                navigateToSection('explore');
              }
            }}
            placeholder="Search music, artist, albums..."
            aria-label="Search music, artist, albums"
            className="w-full h-10 pl-10 pr-9 rounded-full bg-white/[0.06] border border-[rgba(244,180,224,0.2)] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-pink-300/60 focus:bg-white/[0.09] transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {remoteConfig.features.open_in_app_enabled && (
            <button
              type="button"
              onClick={() => openAppDialog(currentTrack)}
              className="ab-ripple-host ab-tactile h-9 sm:h-10 px-3 sm:px-4 rounded-full ab-accent-gradient text-[#090814] font-semibold text-xs sm:text-sm flex items-center gap-1.5 shadow-[0_0_24px_rgba(249,168,212,0.3)] hover:opacity-95 whitespace-nowrap shrink-0"
            >
              <Smartphone className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Open in App</span>
            </button>
          )}

          {remoteConfig.features.local_player_enabled && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="ab-ripple-host ab-tactile hidden md:inline-flex h-10 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-[rgba(244,180,224,0.2)] text-xs sm:text-sm font-medium text-pink-100 items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-pink-300 shrink-0" />
              <span>Play Local</span>
            </button>
          )}

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void installPWA()}
              className="ab-ripple-host ab-tactile hidden xl:inline-flex h-10 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-sky-300/30 text-xs font-medium text-sky-200 items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span>Install PWA</span>
            </button>
          )}

          <button
            type="button"
            onClick={openAccountDrawerPanel}
            className="ab-ripple-host ab-tactile w-10 h-10 rounded-xl overflow-hidden border border-[rgba(244,180,224,0.38)] shadow-[0_0_18px_rgba(249,168,212,0.24)] hover:border-pink-300/75 shrink-0 bg-[#131126]"
            aria-label="Open account and settings"
            title={displayName}
          >
            <img
              src={googleUser?.picture || './icon.png?v=2'}
              referrerPolicy="no-referrer"
              alt={displayName}
              className="w-full h-full object-cover"
            />
          </button>
        </div>
      </header>

      {/* WORKSPACE BODY */}
      <div className="flex-1 flex min-w-0 pb-36 sm:pb-24">
        {/* LEFT SIDEBAR (Tablet icon rail -> Desktop 210px) */}
        <aside className="hidden sm:flex flex-col w-[72px] lg:w-[210px] shrink-0 border-r border-[rgba(244,180,224,0.12)] bg-[#0b0918]/75 backdrop-blur-xl py-5 justify-between sticky top-16 h-[calc(100vh-4rem-5.5rem)] overflow-y-auto ab-scrollbar">
          <div className="space-y-6">
            {/* Primary Navigation with Elastic Sliding Indicator */}
            <nav className="relative space-y-1 px-2 lg:px-3" aria-label="Primary navigation">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-2 right-2 lg:left-3 lg:right-3 top-0 h-[42px] rounded-xl bg-white/[0.08] transition-transform duration-300 ease-[cubic-bezier(0.22,1.08,0.36,1)]"
                style={{ transform: `translateY(${activeNavIndex * 46}px)` }}
              >
                <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-pink-300 shadow-[0_0_12px_rgba(249,168,212,0.9)]" />
              </div>

              {[
                { id: 'overview' as NavSection, label: 'Overview', icon: Home },
                { id: 'explore' as NavSection, label: 'Explore', icon: Compass },
                { id: 'library' as NavSection, label: 'My Library', icon: Library },
              ].map((item) => {
                const Icon = item.icon;
                const active = navSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateToSection(item.id)}
                    className={`ab-ripple-host ab-tactile relative z-10 w-full min-h-[42px] px-3 rounded-xl flex items-center justify-center lg:justify-start gap-3 text-sm font-medium whitespace-nowrap ${
                      active
                        ? 'text-white'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${active ? 'text-pink-300' : 'text-slate-400'}`}
                    />
                    <span className="hidden lg:inline">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* YOUR PLAYLISTS (Mirrors custom user playlists + quick New Playlist + neutral discovery) */}
            <div className="hidden lg:block px-4">
              <div className="flex items-center justify-between mb-2.5">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase">
                  Your Playlists
                </p>
                <button
                  type="button"
                  onClick={() => openCreatePlaylistModal(null)}
                  className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-pink-200 hover:bg-white/10 transition-colors"
                  aria-label="Create playlist"
                  title="New Playlist"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="space-y-1">
                {userPlaylists.map((pl) => {
                  const active = navSection === 'library' && selectedPlaylistId === pl.id;
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        openPlaylistDetail(pl.id);
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium transition-colors flex items-center justify-between gap-2 ${
                        active
                          ? 'text-pink-200 bg-pink-400/10'
                          : 'text-slate-200 hover:text-white hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className="truncate">{pl.name}</span>
                      <span className="text-[10px] font-mono-tabular text-slate-500 shrink-0">
                        {pl.tracks.length}
                      </span>
                    </button>
                  );
                })}

                {SIDEBAR_PLAYLISTS.map((pl) => {
                  const active = activePlaylistId === pl.id && navSection !== 'library';
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => {
                        setActivePlaylistId(pl.id);
                        if (!pl.query) {
                          setSearchQuery('');
                          navigateToSection('overview');
                          return;
                        }
                        setSearchQuery(pl.query);
                        navigateToSection('explore');
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium transition-colors truncate ${
                        active
                          ? 'text-pink-200 bg-pink-400/10'
                          : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                      }`}
                    >
                      {pl.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* LISTEN ON */}
            <div className="hidden lg:block px-4">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase mb-2.5">
                Listen On
              </p>
              <div className="space-y-1.5">
                {remoteConfig.features.open_in_app_enabled && (
                  <button
                    type="button"
                    onClick={() => openAppDialog(currentTrack)}
                    className="w-full px-3 py-2 rounded-xl bg-gradient-to-r from-pink-400/20 via-purple-400/15 to-sky-400/15 border border-pink-300/35 text-xs font-semibold text-pink-100 flex items-center justify-between hover:border-pink-300/60 transition-colors"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Smartphone className="w-3.5 h-3.5 text-pink-300 shrink-0" />
                      <span className="truncate">Alisa Beats App</span>
                    </span>
                    <ExternalLink className="w-3 h-3 shrink-0 opacity-80" />
                  </button>
                )}

                <a
                  href={currentPlatformLinks.spotify}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-white/[0.05] flex items-center justify-between transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Disc3 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Spotify</span>
                  </span>
                  <ExternalLink className="w-3 h-3 text-slate-500" />
                </a>

                <a
                  href={currentPlatformLinks.youtubeMusic}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-white/[0.05] flex items-center justify-between transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Play className="w-3.5 h-3.5 text-rose-400" />
                    <span>YouTube Music</span>
                  </span>
                  <ExternalLink className="w-3 h-3 text-slate-500" />
                </a>

                <a
                  href={currentPlatformLinks.jiosaavn}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-white/[0.05] flex items-center justify-between transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <Radio className="w-3.5 h-3.5 text-sky-300" />
                    <span>JioSaavn</span>
                  </span>
                  <ExternalLink className="w-3 h-3 text-slate-500" />
                </a>
              </div>
            </div>
          </div>

          {/* Sidebar Bottom Settings */}
          <div className="px-2 lg:px-3 pt-4 border-t border-white/10">
            <button
              type="button"
              onClick={openAccountDrawerPanel}
              className="w-full min-h-[42px] px-3 rounded-xl flex items-center justify-center lg:justify-start gap-3 text-sm font-medium text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors"
            >
              <Settings className="w-4 h-4 shrink-0 text-slate-400" />
              <span className="hidden lg:inline">Settings</span>
            </button>
          </div>
        </aside>

        {/* CENTER + RIGHT COLUMNS WRAPPER */}
        <main className="flex-1 min-w-0 px-3 sm:px-6 py-3.5 sm:py-5">
          {/* Offline Indicator */}
          {!isOnline && (
            <div className="mb-3 sm:mb-4 rounded-2xl ab-glass px-3.5 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-3 text-xs text-amber-200 border-amber-300/30">
              <span className="flex items-center gap-2">
                <WifiOff className="w-4 h-4 shrink-0 text-amber-300" />
                <span>Offline mode active — playing cached catalog and local audio files.</span>
              </span>
            </div>
          )}

          {/* Eclipse Core Remote Announcement Banner */}
          {remoteConfig.announcement.enabled && !announcementDismissed && (
            <div className="mb-4 sm:mb-5 rounded-2xl ab-glass px-3.5 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-4 border-pink-300/30">
              <div className="min-w-0">
                {remoteConfig.announcement.title && (
                  <p className="text-xs font-semibold text-pink-200 truncate">
                    {remoteConfig.announcement.title}
                  </p>
                )}
                <p className="text-xs text-slate-200 leading-relaxed">
                  {remoteConfig.announcement.message}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {remoteConfig.announcement.url && (
                  <a
                    href={remoteConfig.announcement.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ab-ripple-host ab-tactile px-3 py-1.5 rounded-lg bg-pink-300/20 text-pink-100 text-xs font-medium hover:bg-pink-300/30 whitespace-nowrap"
                  >
                    Learn More
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setAnnouncementDismissed(true)}
                  className="ab-ripple-host ab-tactile w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
                  aria-label="Dismiss announcement"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col xl:flex-row gap-5 sm:gap-6 items-start">
            {/* CENTER MAIN COLUMN */}
            <div
              key={activeViewKey}
              className="flex-1 min-w-0 w-full space-y-5 sm:space-y-7 animate-ab-view-enter"
            >
              {navSection === 'overview' && !searchQuery.trim() && (
                <>
                  {/* 1. CINEMATIC FEATURED TRACK HERO CARD */}
                  <section
                    aria-label="Featured track"
                    className="relative overflow-hidden rounded-2xl sm:rounded-3xl border border-[rgba(244,180,224,0.22)] bg-[#141029]"
                  >
                    <img
                      src={HERO_BANNER_IMAGE}
                      alt=""
                      className="absolute inset-0 w-full h-full object-cover opacity-55"
                    />
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(115deg, rgba(14,11,29,0.94) 0%, rgba(16,13,34,0.78) 52%, rgba(11,11,25,0.92) 100%)',
                      }}
                    />

                    {!currentTrack || (isHomeLoading && !currentTrack) ? (
                      <div className="relative z-10 p-3.5 sm:p-5 lg:p-7 grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-6 items-center">
                        <div className="lg:col-span-7 space-y-3 sm:space-y-4">
                          <div className="h-3 w-36 rounded bg-white/10 animate-pulse" />
                          <div className="flex items-center gap-3 sm:gap-4">
                            <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-xl sm:rounded-2xl bg-white/10 animate-pulse shrink-0" />
                            <div className="space-y-2 flex-1">
                              <div className="h-6 sm:h-7 w-3/5 rounded bg-white/10 animate-pulse" />
                              <div className="h-3.5 sm:h-4 w-2/5 rounded bg-white/10 animate-pulse" />
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 sm:gap-2.5 flex-nowrap pt-0.5">
                            <div className="h-9 sm:h-11 w-24 sm:w-32 rounded-full bg-white/10 animate-pulse" />
                            <div className="h-9 sm:h-11 w-9 sm:w-11 rounded-full bg-white/10 animate-pulse" />
                            <div className="h-9 sm:h-11 w-24 sm:w-28 rounded-full bg-white/10 animate-pulse" />
                            <div className="h-9 sm:h-11 w-9 sm:w-11 rounded-full bg-white/10 animate-pulse" />
                          </div>
                        </div>
                        <div className="lg:col-span-5 rounded-2xl bg-black/35 border border-white/10 p-3.5 sm:p-4 min-h-[136px] sm:min-h-[168px] space-y-3">
                          <div className="h-3 w-24 rounded bg-white/10 animate-pulse" />
                          <div className="h-4 w-4/5 rounded bg-white/10 animate-pulse" />
                          <div className="h-4 w-3/5 rounded bg-white/10 animate-pulse" />
                        </div>
                      </div>
                    ) : (
                      <div className="relative z-10 p-3.5 sm:p-5 lg:p-7 grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-6 items-center">
                        {/* Left Hero Info & Actions */}
                        <div className="lg:col-span-7 min-w-0 space-y-3 sm:space-y-4">
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[10px] sm:text-[11px] font-semibold tracking-[0.14em] text-pink-200/90">
                            <span>FEATURED TRACK</span>
                            <span aria-hidden="true">·</span>
                            <span>{getQualityBadgeText(currentTrack)}</span>
                          </div>

                          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                            <div
                              key={currentTrack.id}
                              className="animate-ab-art-crossfade shrink-0"
                            >
                              <TrackArtwork
                                src={currentTrack.artwork}
                                fallbackSrc={currentTrack.fallbackArtwork}
                                alt={currentTrack.title}
                                className="w-14 h-14 sm:w-20 sm:h-20 shadow-[0_12px_30px_rgba(0,0,0,0.45)]"
                                roundedClass="rounded-xl sm:rounded-2xl"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <h1 className="font-display text-lg sm:text-2xl lg:text-3xl font-bold text-white truncate">
                                {currentTrack.title}
                              </h1>
                              <p className="text-xs sm:text-sm lg:text-base text-slate-300 truncate mt-0.5">
                                {currentTrack.artist}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 sm:gap-2.5 flex-nowrap pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (isPlaying) {
                                  togglePlayPause();
                                } else {
                                  playTrack(currentTrack);
                                }
                              }}
                              className={`ab-ripple-host ab-tactile h-9 sm:h-11 px-3.5 sm:px-5 rounded-full ab-accent-gradient text-[#090814] font-semibold text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2 hover:opacity-95 whitespace-nowrap shrink-0 ${
                                isPlaying
                                  ? 'ab-play-halo'
                                  : 'shadow-[0_8px_24px_rgba(249,168,212,0.34)]'
                              }`}
                            >
                              {isPlaying ? (
                                <>
                                  <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current shrink-0" />
                                  <span>Pause</span>
                                </>
                              ) : (
                                <>
                                  <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current shrink-0" />
                                  <span>Play Now</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleFavorite(currentTrack)}
                              className="ab-ripple-host ab-tactile w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-[rgba(244,180,224,0.22)] flex items-center justify-center shrink-0"
                              aria-label="Favorite featured track"
                            >
                              <Heart
                                className={`w-4 h-4 transition-transform duration-200 ${
                                  favoriteIds.has(currentTrack.id)
                                    ? 'fill-pink-300 text-pink-300 scale-110'
                                    : 'text-slate-200'
                                }`}
                              />
                            </button>

                            <button
                              type="button"
                              onClick={openFullPlayerModal}
                              className="ab-ripple-host ab-tactile h-9 sm:h-11 px-3 sm:px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-[rgba(244,180,224,0.22)] text-xs sm:text-sm font-medium text-white flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <Maximize2 className="w-3.5 h-3.5 text-sky-200 shrink-0" />
                              <span>Full Player</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => openOptionsModal(currentTrack)}
                              className="ab-ripple-host ab-tactile w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-[rgba(244,180,224,0.22)] flex items-center justify-center text-slate-200 shrink-0"
                              aria-label="Featured track options"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Right Hero: Live 3-Line Synced Lyrics + Scrubber */}
                        {remoteConfig.features.lyrics_enabled && (
                          <div className="lg:col-span-5 rounded-2xl bg-black/35 backdrop-blur-md border border-[rgba(244,180,224,0.18)] p-3 sm:p-4 flex flex-col justify-between min-h-[132px] sm:min-h-[168px]">
                            <div className="flex items-center justify-between text-[11px] font-medium text-pink-200/80 mb-1.5 sm:mb-2">
                              <span>Synced Lyrics</span>
                              <button
                                type="button"
                                onClick={openFullPlayerModal}
                                className="text-slate-300 hover:text-white transition-colors"
                              >
                                Expand
                              </button>
                            </div>

                            <div className="space-y-1 sm:space-y-1.5 my-auto py-0.5 sm:py-1">
                              {lyricsLoading ? (
                                <div className="space-y-2">
                                  <div className="h-3.5 sm:h-4 w-4/5 rounded bg-white/10 animate-pulse" />
                                  <div className="h-3.5 sm:h-4 w-3/5 rounded bg-white/10 animate-pulse" />
                                </div>
                              ) : (
                                heroLyricTriplet.map((line, i) => (
                                  <button
                                    key={`${line.time}-${i}`}
                                    type="button"
                                    onClick={() => handleSeek(line.time)}
                                    className={`block w-full text-left text-xs sm:text-sm truncate transition-all duration-200 ${
                                      line.isCurrent
                                        ? 'font-semibold text-white'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    {line.text}
                                  </button>
                                ))
                              )}
                            </div>

                            {/* Interactive Hero Scrubber */}
                            <div className="pt-2.5 sm:pt-3 mt-1.5 sm:mt-2 border-t border-white/10">
                              <div className="relative h-4 flex items-center">
                                <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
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
                                  onChange={(e) => handleSeek(Number(e.target.value))}
                                  aria-label="Featured track progress"
                                  className="ab-range absolute inset-0 w-full opacity-0 hover:opacity-100 focus:opacity-100"
                                />
                              </div>
                              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-400 mt-1">
                                <span>{formatDuration(currentTime)}</span>
                                <span>{formatDuration(safeDuration)}</span>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  {/* 2. GOOD EVENING (2x3 QUICK MIX CARDS + SHUFFLE ALL) */}
                  <section aria-label="Good evening mixes">
                    <div className="flex items-center justify-between gap-3 mb-2.5 sm:mb-4">
                      <h2 className="font-display text-sm sm:text-xl font-extrabold text-white">
                        Good evening
                      </h2>
                      <button
                        type="button"
                        onClick={handleShuffleAll}
                        className="ab-ripple-host ab-tactile h-8 sm:h-9 px-3 sm:px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-[rgba(244,180,224,0.2)] text-[11px] sm:text-xs font-semibold text-pink-100 flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Shuffle className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-pink-300" />
                        <span>Shuffle All</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3">
                      {quickMixes.map((mix) => (
                        <div
                          key={mix.id}
                          onClick={() => void handlePlayMix(mix)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              void handlePlayMix(mix);
                            }
                          }}
                          className="ab-ripple-host ab-tactile group ab-glass hover:bg-white/[0.08] rounded-xl sm:rounded-2xl p-2 sm:p-2.5 flex items-center justify-between gap-2.5 sm:gap-3 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                            <TrackArtwork
                              src={mix.artwork}
                              alt={mix.title}
                              className="w-10 h-10 sm:w-12 sm:h-12"
                              roundedClass="rounded-lg sm:rounded-xl"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-[13px] sm:text-sm font-semibold text-white truncate">
                                {mix.title}
                              </p>
                              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                                {mix.subtitle}
                              </p>
                            </div>
                          </div>

                          <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full ab-accent-gradient text-[#090814] flex items-center justify-center shrink-0 shadow-md group-hover:scale-105 transition-transform">
                            <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current ml-0.5" />
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* 3. YOUR TOP MIXES (4-COLUMN SQUARE ARTWORK CARDS) */}
                  <section aria-label="Your top mixes">
                    <h2 className="font-display text-sm sm:text-xl font-extrabold text-white mb-2.5 sm:mb-4">
                      Your top mixes
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
                      {topMixes.map((mix) => (
                        <button
                          key={mix.id}
                          type="button"
                          onClick={() => void handlePlayMix(mix)}
                          className="ab-ripple-host ab-tactile group text-left ab-glass hover:bg-white/[0.08] rounded-xl sm:rounded-2xl p-2 sm:p-3"
                        >
                          <div className="relative aspect-square w-full overflow-hidden rounded-lg sm:rounded-xl mb-2 sm:mb-3">
                            <TrackArtwork
                              src={mix.artwork}
                              alt={mix.title}
                              className="w-full h-full"
                              roundedClass="rounded-lg sm:rounded-xl"
                            />
                            <span className="absolute right-2 bottom-2 sm:right-2.5 sm:bottom-2.5 w-8 h-8 sm:w-10 sm:h-10 rounded-full ab-accent-gradient text-[#090814] flex items-center justify-center shadow-lg opacity-95 group-hover:scale-105 transition-transform">
                              <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current ml-0.5" />
                            </span>
                          </div>
                          <p className="text-[13px] sm:text-sm font-semibold text-white truncate">
                            {mix.title}
                          </p>
                          <p className="text-[11px] sm:text-xs text-slate-400 truncate mt-0.5">
                            {mix.subtitle}
                          </p>
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* 4. NEW RELEASES (HORIZONTAL CIRCULAR COVER ART STRIP) */}
                  <section aria-label="New Releases">
                    <h2 className="font-display text-sm sm:text-xl font-extrabold text-white mb-2.5 sm:mb-4">
                      New Releases
                    </h2>
                    <div className="flex items-start gap-3 sm:gap-4 overflow-x-auto ab-scrollbar pb-2">
                      {newReleaseTracks.map((track) => {
                        const active = currentTrack?.id === track.id;
                        return (
                          <div
                            key={track.id}
                            className="w-20 sm:w-28 shrink-0 flex flex-col items-center text-center group"
                          >
                            <button
                              type="button"
                              onClick={() => playTrack(track, newReleaseTracks)}
                              className={`ab-ripple-host ab-tactile relative w-16 h-16 sm:w-24 sm:h-24 rounded-full p-0.5 bg-gradient-to-tr from-pink-300/45 via-purple-400/35 to-sky-300/45 hover:scale-105 ${
                                active ? 'ring-2 ring-pink-300/70' : ''
                              }`}
                            >
                              <div className="relative w-full h-full rounded-full overflow-hidden">
                                <TrackArtwork
                                  src={track.artwork}
                                  fallbackSrc={track.fallbackArtwork}
                                  alt={track.title}
                                  className="w-full h-full"
                                  roundedClass="rounded-full"
                                />
                                {active && <PlayingEqualizer isPlaying={isPlaying} />}
                              </div>
                            </button>
                            <p
                              className={`mt-1.5 sm:mt-2 w-full text-[11px] sm:text-xs font-semibold truncate ${
                                active ? 'text-pink-200' : 'text-white'
                              }`}
                            >
                              {track.title}
                            </p>
                            <p className="w-full text-[10px] sm:text-[11px] text-slate-400 truncate">
                              {track.artist}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </>
              )}

              {/* EXPLORE / LIVE SEARCH VIEW */}
              {(navSection === 'explore' || Boolean(searchQuery.trim())) && (
                <section aria-label="Explore and search music" className="space-y-4 sm:space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                    <div>
                      <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                        {searchQuery.trim() ? `Results for "${searchQuery.trim()}"` : 'Explore Music'}
                      </h1>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Full-length 320 kbps streaming with real-time synced lyrics
                      </p>
                    </div>
                  </div>

                  {/* Mobile Search Box (type="text" avoids browser native duplicate clear icon) */}
                  <div className="sm:hidden relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search music, artist, albums..."
                      aria-label="Search music, artist, albums"
                      className="w-full h-10 pl-10 pr-10 rounded-xl bg-white/[0.06] border border-[rgba(244,180,224,0.22)] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-pink-300/60"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-white"
                        aria-label="Clear search"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Neutral -> Auto-Personalized Taste Discovery Chips */}
                  <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto ab-scrollbar pb-1">
                    {exploreChips.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => setSearchQuery(term)}
                        className={`ab-ripple-host ab-tactile px-3 sm:px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap ${
                          searchQuery.toLowerCase() === term.toLowerCase()
                            ? 'ab-accent-gradient text-[#090814] font-semibold'
                            : 'bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-slate-200'
                        }`}
                      >
                        {term}
                      </button>
                    ))}
                  </div>

                  {/* Results List */}
                  {isSearching ? (
                    <div className="space-y-2">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <div
                          key={i}
                          className="h-14 sm:h-16 rounded-xl sm:rounded-2xl bg-white/[0.04] border border-white/10 animate-pulse"
                        />
                      ))}
                    </div>
                  ) : searchError && searchResults.length === 0 ? (
                    <div className="rounded-2xl ab-glass p-6 sm:p-8 text-center">
                      <Music2 className="w-8 h-8 text-pink-300 mx-auto mb-2" />
                      <p className="text-sm text-slate-300">{searchError}</p>
                    </div>
                  ) : (
                    <div className="rounded-2xl ab-glass divide-y divide-white/10 overflow-hidden">
                      {(searchQuery.trim() ? searchResults : catalog).map((track, idx) => {
                        const active = currentTrack?.id === track.id;
                        return (
                          <div
                            key={track.id}
                            className={`flex items-center justify-between gap-2 sm:gap-3 px-3 py-2 sm:px-4 sm:py-3 border transition-colors ${
                              active
                                ? 'border-pink-300/45 bg-pink-400/12'
                                : 'border-transparent hover:bg-white/[0.05]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                playTrack(track, searchQuery.trim() ? searchResults : catalog)
                              }
                              className="ab-ripple-host ab-tactile flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 text-left rounded-xl py-0.5 pr-1"
                            >
                              <span className="w-4 sm:w-5 text-[11px] sm:text-xs font-mono-tabular text-slate-400 shrink-0 text-right">
                                {idx + 1}
                              </span>
                              <div className="relative shrink-0 rounded-lg sm:rounded-xl overflow-hidden">
                                <TrackArtwork
                                  src={track.artwork}
                                  fallbackSrc={track.fallbackArtwork}
                                  alt={track.title}
                                  className="w-10 h-10 sm:w-11 sm:h-11"
                                  roundedClass="rounded-lg sm:rounded-xl"
                                />
                                {active && <PlayingEqualizer isPlaying={isPlaying} compact />}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-[13px] sm:text-sm font-semibold truncate ${
                                    active ? 'text-pink-200' : 'text-white'
                                  }`}
                                >
                                  {track.title}
                                </p>
                                <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                                  {track.artist} · {getQualityBadgeText(track)}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                              <span className="hidden sm:inline text-xs font-mono-tabular text-slate-400 mr-2">
                                {formatDuration(track.duration)}
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleFavorite(track)}
                                className="ab-ripple-host ab-tactile w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center hover:bg-white/10"
                                aria-label="Favorite track"
                              >
                                <Heart
                                  className={`w-4 h-4 ${
                                    favoriteIds.has(track.id)
                                      ? 'fill-pink-300 text-pink-300'
                                      : 'text-slate-400'
                                  }`}
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => openOptionsModal(track)}
                                className="ab-ripple-host ab-tactile w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
                                aria-label="Track options"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* MY LIBRARY VIEW (4 Tabs: Playlists, Liked, History, Local + Playlist Detail) */}
              {navSection === 'library' && !searchQuery.trim() && (
                <section aria-label="My Library" className="space-y-4 sm:space-y-5">
                  {selectedPlaylist ? (
                    /* PLAYLIST DETAIL VIEW */
                    <div className="space-y-4 sm:space-y-5">
                      <button
                        type="button"
                        onClick={() => closeOverlayCleanly(() => setSelectedPlaylistId(null))}
                        className="ab-ripple-host ab-tactile inline-flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-white px-2 py-1 rounded-lg"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Back to Playlists</span>
                      </button>

                      <div className="rounded-2xl sm:rounded-3xl ab-glass p-3.5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
                        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                          <TrackArtwork
                            src={selectedPlaylist.tracks[0]?.artwork || ARTWORK_ASSETS.midnight}
                            fallbackSrc={ARTWORK_ASSETS.midnight}
                            alt={selectedPlaylist.name}
                            className="w-14 h-14 sm:w-20 sm:h-20 shadow-lg"
                            roundedClass="rounded-xl sm:rounded-2xl"
                          />
                          <div className="min-w-0">
                            <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.14em] text-pink-200/85">
                              Custom Playlist
                            </p>
                            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white truncate">
                              {selectedPlaylist.name}
                            </h1>
                            <p className="text-xs text-slate-400 truncate mt-0.5">
                              {selectedPlaylist.description
                                ? `${selectedPlaylist.description} · `
                                : ''}
                              {selectedPlaylist.tracks.length} song
                              {selectedPlaylist.tracks.length === 1 ? '' : 's'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={selectedPlaylist.tracks.length === 0}
                            onClick={() => {
                              if (selectedPlaylist.tracks.length > 0) {
                                playTrack(selectedPlaylist.tracks[0], selectedPlaylist.tracks);
                              }
                            }}
                            className="ab-ripple-host ab-tactile h-9 sm:h-10 px-3.5 sm:px-4 rounded-full ab-accent-gradient text-[#090814] font-semibold text-xs flex items-center gap-1.5 disabled:opacity-40"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>Play All</span>
                          </button>
                          <button
                            type="button"
                            disabled={selectedPlaylist.tracks.length === 0}
                            onClick={() => {
                              if (selectedPlaylist.tracks.length > 0) {
                                const shuffled = [...selectedPlaylist.tracks].sort(
                                  () => Math.random() - 0.5
                                );
                                setShuffle(true);
                                playTrack(shuffled[0], shuffled);
                              }
                            }}
                            className="ab-ripple-host ab-tactile h-9 sm:h-10 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-xs font-medium text-white flex items-center gap-1.5 disabled:opacity-40"
                          >
                            <Shuffle className="w-3.5 h-3.5 text-pink-300" />
                            <span>Shuffle</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePlaylist(selectedPlaylist.id)}
                            className="ab-ripple-host ab-tactile h-9 sm:h-10 px-3.5 rounded-full bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/30 text-xs font-medium text-rose-200 flex items-center gap-1.5"
                            aria-label="Delete playlist"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>

                      {selectedPlaylist.tracks.length === 0 ? (
                        <div className="rounded-2xl ab-glass p-6 sm:p-8 text-center space-y-2">
                          <ListMusic className="w-8 h-8 text-pink-300 mx-auto" />
                          <p className="text-sm text-slate-300">
                            This playlist is empty. Tap the 3-dot (⋮) menu on any track to add
                            songs here.
                          </p>
                        </div>
                      ) : (
                        <div className="rounded-2xl ab-glass divide-y divide-white/10 overflow-hidden">
                          {selectedPlaylist.tracks.map((track) => {
                            const active = currentTrack?.id === track.id;
                            return (
                              <div
                                key={track.id}
                                className={`flex items-center justify-between gap-2 sm:gap-3 px-3 py-2 sm:px-4 sm:py-3 border transition-colors ${
                                  active
                                    ? 'border-pink-300/45 bg-pink-400/12'
                                    : 'border-transparent hover:bg-white/[0.05]'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => playTrack(track, selectedPlaylist.tracks)}
                                  className="ab-ripple-host ab-tactile flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 text-left rounded-xl py-0.5 pr-1"
                                >
                                  <div className="relative shrink-0 rounded-lg sm:rounded-xl overflow-hidden">
                                    <TrackArtwork
                                      src={track.artwork}
                                      fallbackSrc={track.fallbackArtwork}
                                      alt={track.title}
                                      className="w-10 h-10 sm:w-11 sm:h-11"
                                      roundedClass="rounded-lg sm:rounded-xl"
                                    />
                                    {active && <PlayingEqualizer isPlaying={isPlaying} compact />}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <p
                                      className={`text-[13px] sm:text-sm font-semibold truncate ${
                                        active ? 'text-pink-200' : 'text-white'
                                      }`}
                                    >
                                      {track.title}
                                    </p>
                                    <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                                      {track.artist} · {getQualityBadgeText(track)}
                                    </p>
                                  </div>
                                </button>

                                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                                  <span className="hidden sm:inline text-xs font-mono-tabular text-slate-400 mr-1">
                                    {formatDuration(track.duration)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleToggleTrackInPlaylist(selectedPlaylist.id, track)
                                    }
                                    className="ab-ripple-host ab-tactile w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-300 hover:bg-white/10"
                                    aria-label={`Remove ${track.title} from playlist`}
                                    title="Remove from playlist"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openOptionsModal(track)}
                                    className="ab-ripple-host ab-tactile w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
                                    aria-label="Track options"
                                  >
                                    <MoreVertical className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    /* LIBRARY 4-TAB VIEW */
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
                        <div>
                          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white">
                            My Library
                          </h1>
                          <p className="text-xs text-slate-400 mt-0.5">
                            Playlists, liked tracks, chronological history, and local audio files
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          {libraryTab === 'playlists' && (
                            <button
                              type="button"
                              onClick={() => openCreatePlaylistModal(null)}
                              className="ab-ripple-host ab-tactile h-9 sm:h-10 px-3.5 sm:px-4 rounded-full ab-accent-gradient text-[#090814] font-semibold text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2 whitespace-nowrap"
                            >
                              <ListPlus className="w-4 h-4" />
                              <span>New Playlist</span>
                            </button>
                          )}
                          {libraryTab === 'local' && remoteConfig.features.local_player_enabled && (
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="h-10 px-4 rounded-full ab-accent-gradient text-[#090814] font-semibold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap"
                            >
                              <FolderPlus className="w-4 h-4" />
                              <span>Add Local Audio</span>
                            </button>
                          )}
                          {libraryTab === 'history' && recentPlays.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const emptyProfile = createEmptyTasteProfile();
                                setRecentPlays([]);
                                setTasteProfile(emptyProfile);
                                saveTasteProfile(emptyProfile);
                                localStorage.removeItem(STORAGE_KEYS.RECENT);
                                showToast('Play history cleared');
                              }}
                              className="h-10 px-4 rounded-full bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/30 text-xs font-semibold text-rose-200 flex items-center gap-2 whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Clear History</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 4 Clean Library Tabs: Playlists, Liked, History, Local */}
                      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10">
                        {(
                          [
                            { id: 'playlists', label: `Playlists (${userPlaylists.length})` },
                            { id: 'liked', label: `Liked (${favorites.length})` },
                            { id: 'history', label: `History (${recentPlays.length})` },
                            { id: 'local', label: `Local (${localTracks.length})` },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setLibraryTab(tab.id)}
                            className={`ab-ripple-host ab-tactile px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                              libraryTab === tab.id
                                ? 'ab-accent-gradient text-[#090814] font-semibold'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      {/* TAB 1: PLAYLISTS */}
                      {libraryTab === 'playlists' && (
                        userPlaylists.length === 0 ? (
                          <div className="rounded-2xl ab-glass p-6 sm:p-8 text-center space-y-3">
                            <ListMusic className="w-8 h-8 text-pink-300 mx-auto" />
                            <p className="text-sm text-slate-300">
                              No custom playlists yet. Create one to organize your favorite tracks.
                            </p>
                            <button
                              type="button"
                              onClick={() => openCreatePlaylistModal(null)}
                              className="ab-ripple-host ab-tactile h-10 px-4 rounded-full ab-accent-gradient text-[#090814] text-xs font-semibold inline-flex items-center gap-2"
                            >
                              <ListPlus className="w-4 h-4" />
                              <span>Create New Playlist</span>
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3.5">
                            {userPlaylists.map((pl) => (
                              <div
                                key={pl.id}
                                onClick={() => openPlaylistDetail(pl.id)}
                                role="button"
                                tabIndex={0}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    openPlaylistDetail(pl.id);
                                  }
                                }}
                                className="ab-ripple-host ab-tactile group ab-glass hover:bg-white/[0.08] rounded-xl sm:rounded-2xl p-2.5 sm:p-3 flex items-center justify-between gap-2.5 sm:gap-3 cursor-pointer"
                              >
                                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                                  <TrackArtwork
                                    src={pl.tracks[0]?.artwork || ARTWORK_ASSETS.midnight}
                                    fallbackSrc={ARTWORK_ASSETS.midnight}
                                    alt={pl.name}
                                    className="w-11 h-11 sm:w-14 sm:h-14"
                                    roundedClass="rounded-lg sm:rounded-xl"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[13px] sm:text-sm font-semibold text-white truncate">
                                      {pl.name}
                                    </p>
                                    <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                                      {pl.tracks.length} song{pl.tracks.length === 1 ? '' : 's'}
                                      {pl.description ? ` · ${pl.description}` : ''}
                                    </p>
                                  </div>
                                </div>
                                <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full ab-accent-gradient text-[#090814] flex items-center justify-center shrink-0">
                                  <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current ml-0.5" />
                                </span>
                              </div>
                            ))}
                          </div>
                        )
                      )}

                      {/* TAB 2: LIKED */}
                      {libraryTab === 'liked' && (
                        favorites.length === 0 ? (
                          <div className="rounded-2xl ab-glass p-6 sm:p-8 text-center space-y-2">
                            <Heart className="w-8 h-8 text-pink-300 mx-auto" />
                            <p className="text-sm text-slate-300">
                              Tap the heart on any song to save it to your Liked library.
                            </p>
                          </div>
                        ) : (
                          <div className="rounded-2xl ab-glass divide-y divide-white/10 overflow-hidden">
                            {favorites.map((track) => {
                              const active = currentTrack?.id === track.id;
                              return (
                                <div
                                  key={track.id}
                                  className={`flex items-center justify-between gap-2 sm:gap-3 px-3 py-2 sm:px-4 sm:py-3 border transition-colors ${
                                    active
                                      ? 'border-pink-300/45 bg-pink-400/12'
                                      : 'border-transparent hover:bg-white/[0.05]'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => playTrack(track, favorites)}
                                    className="ab-ripple-host ab-tactile flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 text-left rounded-xl py-0.5 pr-1"
                                  >
                                    <div className="relative shrink-0 rounded-lg sm:rounded-xl overflow-hidden">
                                      <TrackArtwork
                                        src={track.artwork}
                                        fallbackSrc={track.fallbackArtwork}
                                        alt={track.title}
                                        className="w-10 h-10 sm:w-11 sm:h-11"
                                        roundedClass="rounded-lg sm:rounded-xl"
                                      />
                                      {active && <PlayingEqualizer isPlaying={isPlaying} compact />}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <p
                                        className={`text-[13px] sm:text-sm font-semibold truncate ${
                                          active ? 'text-pink-200' : 'text-white'
                                        }`}
                                      >
                                        {track.title}
                                      </p>
                                      <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                                        {track.artist} · {getQualityBadgeText(track)}
                                      </p>
                                    </div>
                                  </button>

                                  <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                                    <span className="hidden sm:inline text-xs font-mono-tabular text-slate-400 mr-2">
                                      {formatDuration(track.duration)}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => toggleFavorite(track)}
                                      className="ab-ripple-host ab-tactile w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center hover:bg-white/10"
                                      aria-label="Favorite track"
                                    >
                                      <Heart className="w-4 h-4 fill-pink-300 text-pink-300" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openOptionsModal(track)}
                                      className="ab-ripple-host ab-tactile w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
                                      aria-label="Track options"
                                    >
                                      <MoreVertical className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )
                      )}

                      {/* TAB 3: HISTORY (Chronological with timestamp & play count) */}
                      {libraryTab === 'history' && (
                        recentPlays.length === 0 ? (
                          <div className="rounded-2xl ab-glass p-6 sm:p-8 text-center space-y-2">
                            <Clock className="w-8 h-8 text-pink-300 mx-auto" />
                            <p className="text-sm text-slate-300">
                              Tracks you play will be logged here with play counts and timestamps.
                            </p>
                          </div>
                        ) : (
                          <div className="rounded-2xl ab-glass divide-y divide-white/10 overflow-hidden">
                            {recentPlays.map((entry) => {
                              const active = currentTrack?.id === entry.track.id;
                              const count = entry.playCount || 1;
                              return (
                                <div
                                  key={`${entry.track.id}-${entry.playedAt}`}
                                  className={`flex items-center justify-between gap-2 sm:gap-3 px-3 py-2 sm:px-4 sm:py-3 border transition-colors ${
                                    active
                                      ? 'border-pink-300/45 bg-pink-400/12'
                                      : 'border-transparent hover:bg-white/[0.05]'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      playTrack(
                                        entry.track,
                                        recentPlays.map((r) => r.track)
                                      )
                                    }
                                    className="ab-ripple-host ab-tactile flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 text-left rounded-xl py-0.5 pr-1"
                                  >
                                    <div className="relative shrink-0 rounded-lg sm:rounded-xl overflow-hidden">
                                      <TrackArtwork
                                        src={entry.track.artwork}
                                        fallbackSrc={entry.track.fallbackArtwork}
                                        alt={entry.track.title}
                                        className="w-10 h-10 sm:w-11 sm:h-11"
                                        roundedClass="rounded-lg sm:rounded-xl"
                                      />
                                      {active && <PlayingEqualizer isPlaying={isPlaying} compact />}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <p
                                        className={`text-[13px] sm:text-sm font-semibold truncate ${
                                          active ? 'text-pink-200' : 'text-white'
                                        }`}
                                      >
                                        {entry.track.title}
                                      </p>
                                      <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                                        {entry.track.artist} · {count}× played ·{' '}
                                        {formatRelativeTime(entry.playedAt, relativeNow)}
                                      </p>
                                    </div>
                                  </button>

                                  <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => toggleFavorite(entry.track)}
                                      className="ab-ripple-host ab-tactile w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center hover:bg-white/10"
                                      aria-label="Favorite track"
                                    >
                                      <Heart
                                        className={`w-4 h-4 ${
                                          favoriteIds.has(entry.track.id)
                                            ? 'fill-pink-300 text-pink-300'
                                            : 'text-slate-400'
                                        }`}
                                      />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openOptionsModal(entry.track)}
                                      className="ab-ripple-host ab-tactile w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
                                      aria-label="Track options"
                                    >
                                      <MoreVertical className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )
                      )}

                      {/* TAB 4: LOCAL */}
                      {libraryTab === 'local' && (
                        localTracks.length === 0 ? (
                          <div className="rounded-2xl ab-glass p-6 sm:p-8 text-center space-y-3">
                            <Music2 className="w-8 h-8 text-pink-300 mx-auto" />
                            <p className="text-sm text-slate-300">
                              No local audio files added yet. Pick .mp3, .flac, .wav, .m4a, or .ogg
                              files from your device.
                            </p>
                            {remoteConfig.features.local_player_enabled && (
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="ab-ripple-host ab-tactile h-10 px-4 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-2"
                              >
                                <Upload className="w-4 h-4 text-pink-300" />
                                <span>Select Audio Files</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="rounded-2xl ab-glass divide-y divide-white/10 overflow-hidden">
                            {localTracks.map((track) => {
                              const active = currentTrack?.id === track.id;
                              return (
                                <div
                                  key={track.id}
                                  className={`flex items-center justify-between gap-2 sm:gap-3 px-3 py-2 sm:px-4 sm:py-3 border transition-colors ${
                                    active
                                      ? 'border-pink-300/45 bg-pink-400/12'
                                      : 'border-transparent hover:bg-white/[0.05]'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => playTrack(track, localTracks)}
                                    className="ab-ripple-host ab-tactile flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 text-left rounded-xl py-0.5 pr-1"
                                  >
                                    <div className="relative shrink-0 rounded-lg sm:rounded-xl overflow-hidden">
                                      <TrackArtwork
                                        src={track.artwork}
                                        fallbackSrc={track.fallbackArtwork}
                                        alt={track.title}
                                        className="w-10 h-10 sm:w-11 sm:h-11"
                                        roundedClass="rounded-lg sm:rounded-xl"
                                      />
                                      {active && <PlayingEqualizer isPlaying={isPlaying} compact />}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <p
                                        className={`text-[13px] sm:text-sm font-semibold truncate ${
                                          active ? 'text-pink-200' : 'text-white'
                                        }`}
                                      >
                                        {track.title}
                                      </p>
                                      <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                                        {track.artist} · Local Audio
                                      </p>
                                    </div>
                                  </button>

                                  <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                                    <span className="hidden sm:inline text-xs font-mono-tabular text-slate-400 mr-2">
                                      {formatDuration(track.duration)}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => openOptionsModal(track)}
                                      className="ab-ripple-host ab-tactile w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
                                      aria-label="Track options"
                                    >
                                      <MoreVertical className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )
                      )}
                    </>
                  )}
                </section>
              )}
            </div>

            {/* RIGHT COLUMN (296px on xl Desktop, stacked cleanly below on tablet/mobile) */}
            <div className="w-full xl:w-[296px] shrink-0 space-y-4 sm:space-y-5">
              {/* 1. TOP GLOBAL SONGS */}
              {remoteConfig.features.charts_enabled && (
                <section
                  aria-label="Top Global Songs"
                  className="rounded-2xl ab-glass p-3 sm:p-4 space-y-2.5 sm:space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm sm:text-base font-extrabold text-white truncate">
                      Top Global Songs
                    </h2>
                    <div className="flex items-center gap-1 p-0.5 rounded-full bg-white/[0.06] border border-white/10 shrink-0">
                      <button
                        type="button"
                        onClick={() => setChartTab('new')}
                        className={`ab-ripple-host ab-tactile px-2.5 py-1 rounded-full text-[11px] font-medium ${
                          chartTab === 'new'
                            ? 'ab-accent-gradient text-[#090814] font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        New
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartTab('global')}
                        className={`ab-ripple-host ab-tactile px-2.5 py-1 rounded-full text-[11px] font-medium ${
                          chartTab === 'global'
                            ? 'ab-accent-gradient text-[#090814] font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Global
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1 sm:space-y-1.5">
                    {isHomeLoading && chartTracks.length === 0 ? (
                      Array.from({ length: 5 }).map((_, i) => (
                        <div
                          key={i}
                          className="h-11 sm:h-12 rounded-xl bg-white/[0.04] animate-pulse"
                        />
                      ))
                    ) : (
                      chartTracks.map((track, idx) => {
                        const active = currentTrack?.id === track.id;
                        return (
                        <div
                          key={track.id}
                          className={`flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 border transition-colors ${
                            active
                              ? 'border-pink-300/45 bg-pink-400/12'
                              : 'border-transparent hover:bg-white/[0.05]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => playTrack(track, chartTracks)}
                            className="ab-ripple-host ab-tactile flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 text-left rounded-lg py-0.5 pr-1"
                          >
                            <span className="w-4 text-[11px] sm:text-xs font-mono-tabular text-slate-400 shrink-0 text-center">
                              {idx + 1}
                            </span>
                            <div className="relative shrink-0 rounded-lg overflow-hidden">
                              <TrackArtwork
                                src={track.artwork}
                                fallbackSrc={track.fallbackArtwork}
                                alt={track.title}
                                className="w-10 h-10"
                                roundedClass="rounded-lg"
                              />
                              {active && <PlayingEqualizer isPlaying={isPlaying} compact />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-[13px] sm:text-xs font-semibold truncate ${
                                  active ? 'text-pink-200' : 'text-white'
                                }`}
                              >
                                {track.title}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate">{track.artist}</p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[11px] font-mono-tabular text-slate-400">
                              {formatDuration(track.duration)}
                            </span>
                            <button
                              type="button"
                              onClick={() => openOptionsModal(track)}
                              className="ab-ripple-host ab-tactile w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
                              aria-label={`Options for ${track.title}`}
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    }))}
                  </div>
                </section>
              )}

              {/* 2. RECENT PLAYED */}
              <section
                aria-label="Recent Played"
                className="rounded-2xl ab-glass p-3 sm:p-4 space-y-2.5 sm:space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm sm:text-base font-extrabold text-white">
                    Recent Played
                  </h2>
                </div>

                {recentPlays.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3">
                    Tracks you play will appear here with timestamps.
                  </p>
                ) : (
                  <div className="space-y-1 sm:space-y-1.5">
                    {recentPlays.slice(0, 5).map((entry) => {
                      const active = currentTrack?.id === entry.track.id;
                      return (
                        <div
                          key={`${entry.track.id}-${entry.playedAt}`}
                          className={`flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 border transition-colors ${
                            active
                              ? 'border-pink-300/45 bg-pink-400/12'
                              : 'border-transparent hover:bg-white/[0.05]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => playTrack(entry.track)}
                            className="ab-ripple-host ab-tactile flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 text-left rounded-lg py-0.5 pr-1"
                          >
                            <div className="relative shrink-0 rounded-lg overflow-hidden">
                              <TrackArtwork
                                src={entry.track.artwork}
                                fallbackSrc={entry.track.fallbackArtwork}
                                alt={entry.track.title}
                                className="w-9 h-9"
                                roundedClass="rounded-lg"
                              />
                              {active && <PlayingEqualizer isPlaying={isPlaying} compact />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-[13px] sm:text-xs font-semibold truncate ${
                                  active ? 'text-pink-200' : 'text-white'
                                }`}
                              >
                                {entry.track.title}
                              </p>
                              <p className="text-[11px] text-slate-400 truncate">
                                {entry.track.artist}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[11px] text-slate-400 whitespace-nowrap">
                              {formatRelativeTime(entry.playedAt, relativeNow)}
                            </span>
                            <button
                              type="button"
                              onClick={() => openOptionsModal(entry.track)}
                              className="ab-ripple-host ab-tactile w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
                              aria-label={`Options for ${entry.track.title}`}
                            >
                              <MoreVertical className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </div>
        </main>
      </div>

      {/* DESKTOP & TABLET PERSISTENT AMBIENT-GLOW BOTTOM PLAYER BAR */}
      {currentTrack && (
      <footer
        aria-label="Music player controls"
        className="hidden sm:flex fixed bottom-0 left-0 right-0 z-30 h-[84px] px-5 bg-[#0b0918]/92 backdrop-blur-2xl border-t border-[rgba(244,180,224,0.2)] shadow-[0_-12px_40px_rgba(192,132,252,0.12)] items-center justify-between gap-4"
      >
        {/* Left: Artwork + Title/Artist */}
        <div className="flex items-center gap-3 min-w-0 w-[260px] lg:w-[300px]">
          <button
            type="button"
            onClick={openFullPlayerModal}
            className="shrink-0 rounded-xl overflow-hidden hover:opacity-90 transition-opacity"
            aria-label="Open full screen player"
          >
            <TrackArtwork
              src={currentTrack.artwork}
              fallbackSrc={currentTrack.fallbackArtwork}
              alt={currentTrack.title}
              className="w-12 h-12"
              roundedClass="rounded-xl"
            />
          </button>
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={openFullPlayerModal}
              className="block w-full text-left text-sm font-semibold text-white truncate hover:text-pink-200 transition-colors"
            >
              {currentTrack.title}
            </button>
            <p className="text-xs text-slate-400 truncate">
              {currentTrack.artist} · {getQualityBadgeText(currentTrack)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => toggleFavorite(currentTrack)}
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10 shrink-0"
            aria-label="Favorite current track"
          >
            <Heart
              className={`w-4 h-4 ${
                favoriteIds.has(currentTrack.id) ? 'fill-pink-300 text-pink-300' : 'text-slate-400'
              }`}
            />
          </button>
        </div>

        {/* Center: Transport & Seek */}
        <div className="flex-1 max-w-xl flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShuffle((s) => !s)}
              className={`ab-ripple-host ab-tactile w-8 h-8 rounded-full flex items-center justify-center ${
                shuffle ? 'text-pink-300 bg-pink-300/15' : 'text-slate-400 hover:text-white'
              }`}
              aria-label="Toggle shuffle"
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handlePrev}
              className="ab-ripple-host ab-tactile w-9 h-9 rounded-full flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10"
              aria-label="Previous track"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={togglePlayPause}
              className={`ab-ripple-host ab-tactile w-10 h-10 rounded-full ab-accent-gradient text-[#090814] flex items-center justify-center hover:scale-105 active:scale-90 transition-transform duration-150 ${
                isPlaying ? 'ab-play-halo' : 'shadow-[0_0_24px_rgba(249,168,212,0.45)]'
              }`}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="ab-ripple-host ab-tactile w-9 h-9 rounded-full flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10"
              aria-label="Next track"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={() =>
                setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))
              }
              className={`ab-ripple-host ab-tactile w-8 h-8 rounded-full flex items-center justify-center ${
                repeat !== 'off' ? 'text-pink-300 bg-pink-300/15' : 'text-slate-400 hover:text-white'
              }`}
              aria-label={`Repeat mode ${repeat}`}
            >
              {repeat === 'one' ? (
                <Repeat1 className="w-4 h-4" />
              ) : (
                <Repeat className="w-4 h-4" />
              )}
            </button>
          </div>

          <div className="w-full flex items-center gap-2.5">
            <span className="text-[11px] font-mono-tabular text-slate-400 w-9 text-right">
              {formatDuration(currentTime)}
            </span>
            <div className="relative flex-1 h-4 flex items-center">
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
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label="Seek track"
                className="ab-range absolute inset-0 w-full opacity-0 hover:opacity-100 focus:opacity-100"
              />
            </div>
            <span className="text-[11px] font-mono-tabular text-slate-400 w-9">
              {formatDuration(safeDuration)}
            </span>
          </div>
        </div>

        {/* Right: Volume + Full Player + 3-Dot */}
        <div className="flex items-center justify-end gap-2 w-[180px] lg:w-[240px]">
          <button
            type="button"
            onClick={() => handleVolumeChange(volume > 0 ? 0 : 0.8)}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10"
            aria-label={volume === 0 ? 'Unmute' : 'Mute'}
          >
            {volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <div className="hidden lg:flex relative w-24 h-4 items-center">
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
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              aria-label="Volume slider"
              className="ab-range absolute inset-0 w-full opacity-0 hover:opacity-100 focus:opacity-100"
            />
          </div>

          <button
            type="button"
            onClick={openFullPlayerModal}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10"
            aria-label="Expand full player"
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => openOptionsModal(currentTrack)}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10"
            aria-label="Current track options"
          >
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </footer>
      )}

      {/* MOBILE FLOATING MINI-PLAYER + BOTTOM NAVIGATION DOCK (< 640px) */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-30">
        {/* Compact Floating Mini-Player with Animated Top Progress Bar */}
        {currentTrack && (
        <div className="relative overflow-hidden mx-3 mb-2 rounded-2xl bg-[#131126]/95 backdrop-blur-xl border border-[rgba(244,180,224,0.24)] shadow-[0_10px_32px_rgba(0,0,0,0.55)] px-3 pt-2.5 pb-2 flex items-center justify-between gap-2.5">
          {/* Slim Animated Gradient Progress Line */}
          <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-white/10 pointer-events-none">
            <div
              className="h-full ab-accent-gradient transition-[width] duration-150 ease-linear shadow-[0_0_8px_rgba(249,168,212,0.75)]"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <button
            type="button"
            onClick={openFullPlayerModal}
            className="ab-ripple-host ab-tactile flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-xl py-0.5 pr-1"
          >
            <div key={currentTrack.id} className="relative shrink-0 animate-ab-art-crossfade rounded-xl overflow-hidden">
              <TrackArtwork
                src={currentTrack.artwork}
                fallbackSrc={currentTrack.fallbackArtwork}
                alt={currentTrack.title}
                className="w-10 h-10"
                roundedClass="rounded-xl"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{currentTrack.title}</p>
              <p className="text-[11px] text-slate-400 truncate">
                {currentTrack.artist} · {getQualityBadgeText(currentTrack)}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={togglePlayPause}
              className={`ab-ripple-host ab-tactile w-9 h-9 rounded-full ab-accent-gradient text-[#090814] flex items-center justify-center active:scale-90 transition-transform duration-150 ${
                isPlaying ? 'ab-play-halo' : ''
              }`}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => openOptionsModal(currentTrack)}
              className="ab-ripple-host ab-tactile w-9 h-9 rounded-full flex items-center justify-center text-slate-300"
              aria-label="Track options"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
        </div>
        )}

        {/* Sleek Bottom Navigation Dock with Elastic Sliding Pill */}
        <nav
          aria-label="Mobile navigation"
          className="relative h-14 bg-[#0b0918]/95 backdrop-blur-xl border-t border-[rgba(244,180,224,0.16)] grid grid-cols-3 items-center px-2"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1.5 bottom-1.5 left-2 w-[calc((100%-1rem)/3)] px-1 transition-transform duration-300 ease-[cubic-bezier(0.22,1.08,0.36,1)]"
            style={{ transform: `translateX(${activeNavIndex * 100}%)` }}
          >
            <div className="w-full h-full rounded-xl bg-white/[0.08] border border-pink-300/25 relative overflow-hidden">
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-full bg-gradient-to-r from-pink-300 via-purple-300 to-sky-300 shadow-[0_0_10px_rgba(249,168,212,0.85)]" />
            </div>
          </div>

          {[
            { id: 'overview' as NavSection, label: 'Home', icon: Home },
            { id: 'explore' as NavSection, label: 'Explore', icon: Compass },
            { id: 'library' as NavSection, label: 'Library', icon: Library },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = navSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateToSection(tab.id)}
                className={`ab-ripple-host ab-tactile relative z-10 min-h-[44px] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-pink-200' : 'text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* SOLID-DARK MODALS & DRAWERS */}
      <OpenInAppModal
        open={showOpenInApp}
        track={openInAppTrack}
        onClose={() => closeOverlayCleanly(() => setShowOpenInApp(false))}
      />

      <TrackOptionsModal
        track={optionsTrack}
        isFavorite={optionsTrack ? favoriteIds.has(optionsTrack.id) : false}
        openInAppEnabled={remoteConfig.features.open_in_app_enabled}
        playlists={userPlaylists}
        onClose={() => closeOverlayCleanly(() => setOptionsTrack(null))}
        onPlayTrack={(track) => playTrack(track)}
        onOpenInApp={(track) => openAppDialog(track)}
        onToggleFavorite={toggleFavorite}
        onCopyLink={(track) => void handleCopyTrackLink(track)}
        onToggleTrackInPlaylist={handleToggleTrackInPlaylist}
        onOpenCreatePlaylistWithTrack={(track) => openCreatePlaylistModal(track)}
        copiedTrackId={copiedTrackId}
      />

      <CreatePlaylistModal
        open={showCreatePlaylist}
        seedTrack={createPlaylistSeedTrack}
        onClose={() =>
          closeOverlayCleanly(() => {
            setShowCreatePlaylist(false);
            setCreatePlaylistSeedTrack(null);
          })
        }
        onCreate={handleCreatePlaylist}
      />

      <FullPlayerModal
        open={showFullPlayer}
        track={currentTrack}
        isPlaying={isPlaying}
        currentTime={currentTime}
        duration={safeDuration}
        volume={volume}
        shuffle={shuffle}
        repeat={repeat}
        isFavorite={currentTrack ? favoriteIds.has(currentTrack.id) : false}
        lyrics={lyrics}
        lyricsLoading={lyricsLoading}
        lyricsEnabled={remoteConfig.features.lyrics_enabled}
        openInAppEnabled={remoteConfig.features.open_in_app_enabled}
        onClose={() => closeOverlayCleanly(() => setShowFullPlayer(false))}
        onTogglePlay={togglePlayPause}
        onNext={handleNext}
        onPrev={handlePrev}
        onSeek={handleSeek}
        onVolumeChange={handleVolumeChange}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onCycleRepeat={() =>
          setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))
        }
        onToggleFavorite={toggleFavorite}
        onOpenOptions={(track) => openOptionsModal(track)}
        onOpenInApp={(track) => openAppDialog(track)}
      />

      <AccountDrawer
        open={showAccountDrawer}
        subView={accountSubView}
        displayName={displayName}
        quality={audioQuality}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        isIOS={isIOS}
        googleUser={googleUser}
        isSyncingDrive={isSyncingDrive}
        lastSyncedAt={lastSyncedAt}
        onChangeSubView={handleAccountSubViewChange}
        onClose={() =>
          closeOverlayCleanly(() => {
            setAccountSubView('main');
            setShowAccountDrawer(false);
          })
        }
        onSaveDisplayName={(name) => {
          setDisplayName(name);
          showToast('Display name updated');
        }}
        onChangeQuality={(q) => {
          setAudioQuality(q);
          showToast(`Audio quality set to ${q}`);
        }}
        onReplaySplash={() => setShowSplash(true)}
        onInstallPWA={installPWA}
        onClearHistory={() => {
          const emptyProfile = createEmptyTasteProfile();
          setRecentPlays([]);
          setTasteProfile(emptyProfile);
          saveTasteProfile(emptyProfile);
          localStorage.removeItem(STORAGE_KEYS.RECENT);
          showToast('Listening history and taste profile cleared');
        }}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        onSyncToDrive={handleSyncToDrive}
        onRestoreFromDrive={handleRestoreFromDrive}
        onExportBackup={handleExportBackup}
        onImportBackupFile={handleImportBackupFile}
      />

      {/* Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-28 sm:bottom-24 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full ab-modal-surface text-xs font-medium text-pink-100 whitespace-nowrap"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
