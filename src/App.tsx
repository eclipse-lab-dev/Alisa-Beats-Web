import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Disc3,
  ExternalLink,
  FolderPlus,
  Heart,
  Home,
  Library,
  Maximize2,
  MoreVertical,
  Music2,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  Smartphone,
  Upload,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { AccountDrawer } from './components/AccountDrawer';
import { BrandMark } from './components/BrandMark';
import { FullPlayerModal } from './components/FullPlayerModal';
import { OpenInAppModal } from './components/OpenInAppModal';
import { SplashOverlay } from './components/SplashOverlay';
import { TrackArtwork } from './components/TrackArtwork';
import { TrackOptionsModal } from './components/TrackOptionsModal';
import {
  ARTWORK_ASSETS,
  CURATED_TRACKS,
  HERO_BANNER_IMAGE,
  SIDEBAR_PLAYLISTS,
} from './data/curatedTracks';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { fetchSyncedLyrics, getAmbientLyricsFallback } from './services/lyricsService';
import { fetchRelatedVibeTracks, searchFullLengthTracks } from './services/musicApi';
import { DEFAULT_REMOTE_CONFIG, fetchRemoteAppConfig } from './services/remoteConfig';
import {
  buildDynamicHomePlan,
  createEmptyTasteProfile,
  loadTasteProfile,
  recordLikeInTaste,
  recordPlayInTaste,
  recordSearchInTaste,
  saveTasteProfile,
  sortQueueByVibe,
} from './services/tasteEngine';
import type {
  AudioQuality,
  LyricLine,
  MixCollection,
  NavSection,
  RecentPlayEntry,
  RemoteAppConfig,
  RepeatMode,
  TasteProfile,
  Track,
} from './types/music';
import { getAmbientFallbackAudioUrl } from './utils/audioFallback';
import { buildPlatformLinks, formatDuration, formatRelativeTime } from './utils/deepLinks';

const STORAGE_KEYS = {
  DISPLAY_NAME: 'alisa_beats_display_name',
  QUALITY: 'alisa_beats_audio_quality',
  FAVORITES: 'alisa_beats_favorites_v1',
  RECENT: 'alisa_beats_recent_v1',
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
  if (track.isFullLength || track.source === 'jiosaavn' || track.source === 'piped') {
    return '320 kbps • Full';
  }
  return '30s Preview';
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
  const [tasteProfile, setTasteProfile] = useState<TasteProfile>(() => loadTasteProfile());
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
  const [libraryTab, setLibraryTab] = useState<'all' | 'local' | 'favorites' | 'recent'>('all');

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
  const [copiedTrackId, setCopiedTrackId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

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

  // Dynamic First-Open & Personalized Home Feed Hydration (no hardcoded default first song)
  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function loadDynamicHome() {
      setIsHomeLoading(true);
      const plan = buildDynamicHomePlan(tasteProfile, recentPlays, favorites);
      setQuickMixes(plan.quickMixes);
      setTopMixes(plan.topMixes);

      try {
        const [heroPool, chartPool, releasePool] = await Promise.all([
          searchFullLengthTracks(plan.heroSeedQuery, 15, controller.signal).catch(() => []),
          searchFullLengthTracks(plan.chartQuery, 12, controller.signal).catch(() => []),
          searchFullLengthTracks(plan.newReleaseQuery, 12, controller.signal).catch(() => []),
        ]);

        if (!active) return;

        const combined: Track[] = [];
        const seen = new Set<string>();
        for (const t of [...heroPool, ...chartPool, ...releasePool]) {
          if (!seen.has(t.id)) {
            seen.add(t.id);
            combined.push(t);
          }
        }

        const effectiveCatalog =
          combined.length > 0
            ? combined
            : [...CURATED_TRACKS].sort(() => Math.random() - 0.5);

        setCatalog(effectiveCatalog);
        setLiveChartTracks(chartPool.length > 0 ? chartPool.slice(0, 7) : effectiveCatalog.slice(0, 7));
        setLiveNewReleases(releasePool.length > 0 ? releasePool : effectiveCatalog);

        // Update mix artwork dynamically from live results
        setQuickMixes((prev) =>
          prev.map((m, i) => ({
            ...m,
            artwork: effectiveCatalog[i % effectiveCatalog.length]?.artwork || m.artwork,
          }))
        );
        setTopMixes((prev) =>
          prev.map((m, i) => ({
            ...m,
            artwork:
              effectiveCatalog[(i + 3) % effectiveCatalog.length]?.artwork || m.artwork,
          }))
        );

        // Pick randomized fresh featured track from top results if none playing yet
        if (!isPlayingRef.current) {
          const topWindow = heroPool.slice(0, Math.min(6, heroPool.length));
          const freshPick =
            topWindow.length > 0
              ? topWindow[Math.floor(Math.random() * topWindow.length)]
              : effectiveCatalog[Math.floor(Math.random() * effectiveCatalog.length)];

          if (freshPick) {
            setCurrentTrack((prev) => prev || freshPick);
            setDuration((prevDur) => (prevDur > 0 ? prevDur : freshPick.duration));
            setQueue((prevQueue) =>
              prevQueue.length > 1
                ? prevQueue
                : sortQueueByVibe(freshPick, effectiveCatalog)
            );
          }
        }
      } catch {
        if (!active) return;
        const offlineShuffled = [...CURATED_TRACKS].sort(() => Math.random() - 0.5);
        setCatalog(offlineShuffled);
        setLiveChartTracks(offlineShuffled.slice(0, 7));
        setLiveNewReleases(offlineShuffled);
        setCurrentTrack((prev) => prev || offlineShuffled[0]);
        setQueue((prev) => (prev.length > 0 ? prev : offlineShuffled));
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
      localStorage.setItem(STORAGE_KEYS.RECENT, JSON.stringify(serializable.slice(0, 14)));
    } catch {
      // Ignore
    }
  }, [recentPlays]);

  // Live Full-Length Search API debounced query + guest taste search learning
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setIsSearching(false);
      setSearchError(null);
      return;
    }

    const controller = new AbortController();
    setIsSearching(true);
    setSearchError(null);

    const timer = window.setTimeout(async () => {
      try {
        setTasteProfile((prev) => recordSearchInTaste(prev, trimmed));
        const results = await searchFullLengthTracks(trimmed, 20, controller.signal);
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

  // Record track play in Recent Played & Taste Profile
  const recordRecentPlay = useCallback((track: Track) => {
    setRecentPlays((prev) => {
      const filtered = prev.filter((item) => item.track.id !== track.id);
      return [{ track, playedAt: Date.now() }, ...filtered].slice(0, 12);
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

  // Core Play Track Handler (loads & plays synchronously + builds vibe-matched Up Next queue)
  const playTrack = useCallback(
    (track: Track, customQueue?: Track[]) => {
      const audio = audioRef.current;
      if (audio) {
        audio.src = track.audioUrl || getAmbientFallbackAudioUrl(1);
        audio.load();
        audio.play().catch(() => {
          audio.src = getAmbientFallbackAudioUrl(1);
          audio.load();
          audio.play().catch(() => setIsPlaying(false));
        });
      }

      const basePool =
        customQueue && customQueue.length > 0
          ? customQueue
          : [...catalog, ...liveChartTracks, ...liveNewReleases, ...queue];
      const vibeQueue = sortQueueByVibe(track, basePool);

      setQueue(vibeQueue);
      setCurrentTrack(track);
      setCurrentTime(0);
      setDuration(track.duration || 210);
      setIsPlaying(true);
      recordRecentPlay(track);

      // Asynchronously fetch live vibe-matched related songs for seamless Up Next
      if (track.source !== 'local') {
        void fetchRelatedVibeTracks(track)
          .then((related) => {
            if (related.length === 0) return;
            setQueue((prev) => {
              const merged = sortQueueByVibe(track, [...prev, ...related]);
              return merged;
            });
          })
          .catch(() => undefined);
      }
    },
    [catalog, liveChartTracks, liveNewReleases, queue, recordRecentPlay]
  );

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;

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
  }, [isPlaying, currentTrack]);

  const handleNext = useCallback(() => {
    if (queue.length === 0 || !currentTrack) return;
    if (repeat === 'one' && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(() => undefined);
      return;
    }
    if (shuffle && queue.length > 1) {
      const candidates = queue.filter((t) => t.id !== currentTrack.id);
      const next = candidates[Math.floor(Math.random() * candidates.length)];
      if (next) playTrack(next, queue);
      return;
    }
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const nextIdx = idx === -1 ? 0 : (idx + 1) % queue.length;
    playTrack(queue[nextIdx], queue);
  }, [queue, repeat, shuffle, currentTrack, playTrack]);

  const handlePrev = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    if (queue.length === 0 || !currentTrack) return;
    const idx = queue.findIndex((t) => t.id === currentTrack.id);
    const prevIdx = idx <= 0 ? queue.length - 1 : idx - 1;
    playTrack(queue[prevIdx], queue);
  }, [queue, currentTrack, playTrack]);

  const handleSeek = useCallback((time: number) => {
    const audio = audioRef.current;
    setCurrentTime(time);
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = Math.min(Math.max(0, time), audio.duration);
    }
  }, []);

  const handleVolumeChange = useCallback((val: number) => {
    const clamped = Math.min(1, Math.max(0, val));
    setVolume(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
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
            playTrack(live[0], live);
          }
        } catch {
          // Keep fallback mix playing
        }
      }
    },
    [catalog, isOnline, playTrack]
  );

  // Sync audio element volume & events
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onLoadedMeta = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      } else if (currentTrack) {
        setDuration(currentTrack.duration || 30);
      }
    };
    const onEnded = () => {
      if (repeat === 'one') {
        audio.currentTime = 0;
        audio.play().catch(() => undefined);
      } else {
        handleNext();
      }
    };
    const onError = () => {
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

  const openAppDialog = useCallback((track?: Track | null) => {
    setOpenInAppTrack(track ?? null);
    setShowOpenInApp(true);
  }, []);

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

  const libraryTracks = useMemo(() => {
    if (libraryTab === 'local') return localTracks;
    if (libraryTab === 'favorites') return favorites;
    if (libraryTab === 'recent') return recentPlays.map((r) => r.track);
    const seen = new Set<string>();
    const combined: Track[] = [];
    for (const t of [...localTracks, ...favorites, ...catalog]) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        combined.push(t);
      }
    }
    return combined;
  }, [libraryTab, localTracks, favorites, recentPlays, catalog]);

  const safeDuration = Math.max(duration || currentTrack?.duration || 30, 1);
  const progressPct = Math.min(100, Math.max(0, (currentTime / safeDuration) * 100));
  const currentPlatformLinks = buildPlatformLinks(
    currentTrack || { title: 'Alisa Beats', artist: '' }
  );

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
      <SplashOverlay visible={showSplash} onFinish={() => setShowSplash(false)} />

      {/* Hidden HTML5 Audio Engine & Local File Input */}
      <audio ref={audioRef} preload="metadata" />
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
            setNavSection('overview');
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

        {/* Centered Search Input (Tablet & Desktop) */}
        <div className="hidden sm:flex flex-1 max-w-md relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (e.target.value.trim() && navSection !== 'explore') {
                setNavSection('explore');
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
              className="h-9 sm:h-10 px-3 sm:px-4 rounded-full ab-accent-gradient text-[#090814] font-semibold text-xs sm:text-sm flex items-center gap-1.5 shadow-[0_0_24px_rgba(249,168,212,0.3)] hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
            >
              <Smartphone className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span>Open in App</span>
            </button>
          )}

          {remoteConfig.features.local_player_enabled && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="hidden md:inline-flex h-10 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-[rgba(244,180,224,0.2)] text-xs sm:text-sm font-medium text-pink-100 items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-pink-300 shrink-0" />
              <span>Play Local</span>
            </button>
          )}

          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={() => void installPWA()}
              className="hidden xl:inline-flex h-10 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-sky-300/30 text-xs font-medium text-sky-200 items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <span>Install PWA</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowAccountDrawer(true)}
            className="w-10 h-10 rounded-xl overflow-hidden border border-[rgba(244,180,224,0.38)] shadow-[0_0_18px_rgba(249,168,212,0.24)] hover:border-pink-300/75 transition-colors shrink-0 bg-[#131126]"
            aria-label="Open account and settings"
            title={displayName}
          >
            <img
              src="./icon.png?v=2"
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
            {/* Primary Navigation */}
            <nav className="space-y-1 px-2 lg:px-3" aria-label="Primary navigation">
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
                    onClick={() => setNavSection(item.id)}
                    className={`relative w-full min-h-[42px] px-3 rounded-xl flex items-center justify-center lg:justify-start gap-3 text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white/[0.08] text-white'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                    }`}
                  >
                    {active && (
                      <span
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-pink-300 shadow-[0_0_12px_rgba(249,168,212,0.9)]"
                        aria-hidden="true"
                      />
                    )}
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-pink-300' : 'text-slate-400'}`}
                    />
                    <span className="hidden lg:inline">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* YOUR PLAYLISTS */}
            <div className="hidden lg:block px-4">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-slate-400 uppercase mb-2.5">
                Your Playlists
              </p>
              <div className="space-y-1">
                {SIDEBAR_PLAYLISTS.map((pl) => {
                  const active = activePlaylistId === pl.id;
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={async () => {
                        setActivePlaylistId(pl.id);
                        if (!pl.query) {
                          setSearchQuery('');
                          setNavSection('overview');
                          return;
                        }
                        setSearchQuery(pl.query);
                        setNavSection('explore');
                      }}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium transition-colors truncate ${
                        active
                          ? 'text-pink-200 bg-pink-400/10'
                          : 'text-slate-300 hover:text-white hover:bg-white/[0.04]'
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
              onClick={() => setShowAccountDrawer(true)}
              className="w-full min-h-[42px] px-3 rounded-xl flex items-center justify-center lg:justify-start gap-3 text-sm font-medium text-slate-300 hover:text-white hover:bg-white/[0.06] transition-colors"
            >
              <Settings className="w-4 h-4 shrink-0 text-slate-400" />
              <span className="hidden lg:inline">Settings</span>
            </button>
          </div>
        </aside>

        {/* CENTER + RIGHT COLUMNS WRAPPER */}
        <main className="flex-1 min-w-0 px-3.5 sm:px-6 py-5">
          {/* Offline Indicator */}
          {!isOnline && (
            <div className="mb-4 rounded-2xl ab-glass px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-amber-200 border-amber-300/30">
              <span className="flex items-center gap-2">
                <WifiOff className="w-4 h-4 shrink-0 text-amber-300" />
                <span>Offline mode active — playing cached catalog and local audio files.</span>
              </span>
            </div>
          )}

          {/* Eclipse Core Remote Announcement Banner */}
          {remoteConfig.announcement.enabled && !announcementDismissed && (
            <div className="mb-5 rounded-2xl ab-glass px-4 py-3 flex items-center justify-between gap-4 border-pink-300/30">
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
                    className="px-3 py-1.5 rounded-lg bg-pink-300/20 text-pink-100 text-xs font-medium hover:bg-pink-300/30 whitespace-nowrap"
                  >
                    Learn More
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setAnnouncementDismissed(true)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
                  aria-label="Dismiss announcement"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col xl:flex-row gap-6 items-start">
            {/* CENTER MAIN COLUMN */}
            <div className="flex-1 min-w-0 w-full space-y-7">
              {navSection === 'overview' && !searchQuery.trim() && (
                <>
                  {/* 1. CINEMATIC FEATURED TRACK HERO CARD */}
                  <section
                    aria-label="Featured track"
                    className="relative overflow-hidden rounded-3xl border border-[rgba(244,180,224,0.22)] bg-[#141029]"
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

                    {!currentTrack || isHomeLoading && !currentTrack ? (
                      <div className="relative z-10 p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                        <div className="lg:col-span-7 space-y-4">
                          <div className="h-3 w-40 rounded bg-white/10 animate-pulse" />
                          <div className="flex items-center gap-4">
                            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/10 animate-pulse shrink-0" />
                            <div className="space-y-2 flex-1">
                              <div className="h-7 w-3/5 rounded bg-white/10 animate-pulse" />
                              <div className="h-4 w-2/5 rounded bg-white/10 animate-pulse" />
                            </div>
                          </div>
                          <div className="flex gap-2.5 pt-1">
                            <div className="h-11 w-32 rounded-full bg-white/10 animate-pulse" />
                            <div className="h-11 w-11 rounded-full bg-white/10 animate-pulse" />
                            <div className="h-11 w-28 rounded-full bg-white/10 animate-pulse" />
                          </div>
                        </div>
                        <div className="lg:col-span-5 rounded-2xl bg-black/35 border border-white/10 p-4 min-h-[168px] space-y-3">
                          <div className="h-3 w-24 rounded bg-white/10 animate-pulse" />
                          <div className="h-4 w-4/5 rounded bg-white/10 animate-pulse" />
                          <div className="h-4 w-3/5 rounded bg-white/10 animate-pulse" />
                        </div>
                      </div>
                    ) : (
                      <div className="relative z-10 p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                        {/* Left Hero Info & Actions */}
                        <div className="lg:col-span-7 min-w-0 space-y-4">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold tracking-[0.14em] text-pink-200/90">
                            <span>FEATURED TRACK</span>
                            <span aria-hidden="true">·</span>
                            <span>{getQualityBadgeText(currentTrack)}</span>
                          </div>

                          <div className="flex items-center gap-4 min-w-0">
                            <TrackArtwork
                              src={currentTrack.artwork}
                              fallbackSrc={currentTrack.fallbackArtwork}
                              alt={currentTrack.title}
                              className="w-16 h-16 sm:w-20 sm:h-20 shadow-[0_12px_30px_rgba(0,0,0,0.45)]"
                              roundedClass="rounded-2xl"
                            />
                            <div className="min-w-0 flex-1">
                              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white truncate">
                                {currentTrack.title}
                              </h1>
                              <p className="text-sm sm:text-base text-slate-300 truncate mt-0.5">
                                {currentTrack.artist}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (isPlaying) {
                                  togglePlayPause();
                                } else {
                                  playTrack(currentTrack);
                                }
                              }}
                              className="h-11 px-5 rounded-full ab-accent-gradient text-[#090814] font-semibold text-sm flex items-center gap-2 shadow-[0_8px_28px_rgba(249,168,212,0.34)] hover:opacity-95 transition-opacity whitespace-nowrap"
                            >
                              {isPlaying ? (
                                <>
                                  <Pause className="w-4 h-4 fill-current" />
                                  <span>Pause</span>
                                </>
                              ) : (
                                <>
                                  <Play className="w-4 h-4 fill-current" />
                                  <span>Play Now</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleFavorite(currentTrack)}
                              className="w-11 h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-[rgba(244,180,224,0.22)] flex items-center justify-center transition-colors"
                              aria-label="Favorite featured track"
                            >
                              <Heart
                                className={`w-4 h-4 ${
                                  favoriteIds.has(currentTrack.id)
                                    ? 'fill-pink-300 text-pink-300'
                                    : 'text-slate-200'
                                }`}
                              />
                            </button>

                            <button
                              type="button"
                              onClick={() => setShowFullPlayer(true)}
                              className="h-11 px-4 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-[rgba(244,180,224,0.22)] text-xs sm:text-sm font-medium text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              <Maximize2 className="w-3.5 h-3.5 text-sky-200" />
                              <span>Full Player</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setOptionsTrack(currentTrack)}
                              className="w-11 h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-[rgba(244,180,224,0.22)] flex items-center justify-center text-slate-200 transition-colors"
                              aria-label="Featured track options"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Right Hero: Live 3-Line Synced Lyrics + Scrubber */}
                        {remoteConfig.features.lyrics_enabled && (
                          <div className="lg:col-span-5 rounded-2xl bg-black/35 backdrop-blur-md border border-[rgba(244,180,224,0.18)] p-4 flex flex-col justify-between min-h-[168px]">
                            <div className="flex items-center justify-between text-[11px] font-medium text-pink-200/80 mb-2">
                              <span>Synced Lyrics</span>
                              <button
                                type="button"
                                onClick={() => setShowFullPlayer(true)}
                                className="text-slate-300 hover:text-white transition-colors"
                              >
                                Expand
                              </button>
                            </div>

                            <div className="space-y-1.5 my-auto py-1">
                              {lyricsLoading ? (
                                <div className="space-y-2">
                                  <div className="h-4 w-4/5 rounded bg-white/10 animate-pulse" />
                                  <div className="h-4 w-3/5 rounded bg-white/10 animate-pulse" />
                                </div>
                              ) : (
                                heroLyricTriplet.map((line, i) => (
                                  <button
                                    key={`${line.time}-${i}`}
                                    type="button"
                                    onClick={() => handleSeek(line.time)}
                                    className={`block w-full text-left text-sm truncate transition-colors ${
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
                            <div className="pt-3 mt-2 border-t border-white/10">
                              <div className="relative h-4 flex items-center">
                                <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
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
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <h2 className="font-display text-xl font-bold text-white">Good evening</h2>
                      <button
                        type="button"
                        onClick={handleShuffleAll}
                        className="h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-[rgba(244,180,224,0.2)] text-xs font-semibold text-pink-100 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Shuffle className="w-3.5 h-3.5 text-pink-300" />
                        <span>Shuffle All</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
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
                          className="group ab-glass hover:bg-white/[0.08] rounded-2xl p-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <TrackArtwork
                              src={mix.artwork}
                              alt={mix.title}
                              className="w-12 h-12"
                              roundedClass="rounded-xl"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-white truncate">
                                {mix.title}
                              </p>
                              <p className="text-xs text-slate-400 truncate">{mix.subtitle}</p>
                            </div>
                          </div>

                          <span className="w-9 h-9 rounded-full ab-accent-gradient text-[#090814] flex items-center justify-center shrink-0 shadow-md group-hover:scale-105 transition-transform">
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </span>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* 3. YOUR TOP MIXES (4-COLUMN SQUARE ARTWORK CARDS) */}
                  <section aria-label="Your top mixes">
                    <h2 className="font-display text-xl font-bold text-white mb-4">Your top mixes</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 sm:gap-4">
                      {topMixes.map((mix) => (
                        <button
                          key={mix.id}
                          type="button"
                          onClick={() => void handlePlayMix(mix)}
                          className="group text-left ab-glass hover:bg-white/[0.08] rounded-2xl p-3 transition-colors"
                        >
                          <div className="relative aspect-square w-full overflow-hidden rounded-xl mb-3">
                            <TrackArtwork
                              src={mix.artwork}
                              alt={mix.title}
                              className="w-full h-full"
                              roundedClass="rounded-xl"
                            />
                            <span className="absolute right-2.5 bottom-2.5 w-10 h-10 rounded-full ab-accent-gradient text-[#090814] flex items-center justify-center shadow-lg opacity-95 group-hover:scale-105 transition-transform">
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-white truncate">{mix.title}</p>
                          <p className="text-xs text-slate-400 truncate mt-0.5">{mix.subtitle}</p>
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* 4. NEW RELEASES (HORIZONTAL CIRCULAR COVER ART STRIP) */}
                  <section aria-label="New Releases">
                    <h2 className="font-display text-xl font-bold text-white mb-4">New Releases</h2>
                    <div className="flex items-start gap-4 overflow-x-auto ab-scrollbar pb-2">
                      {newReleaseTracks.map((track) => (
                        <div
                          key={track.id}
                          className="w-24 sm:w-28 shrink-0 flex flex-col items-center text-center group"
                        >
                          <button
                            type="button"
                            onClick={() => playTrack(track, newReleaseTracks)}
                            className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-full p-0.5 bg-gradient-to-tr from-pink-300/45 via-purple-400/35 to-sky-300/45 hover:scale-105 transition-transform"
                          >
                            <TrackArtwork
                              src={track.artwork}
                              fallbackSrc={track.fallbackArtwork}
                              alt={track.title}
                              className="w-full h-full"
                              roundedClass="rounded-full"
                            />
                          </button>
                          <p className="mt-2 w-full text-xs font-semibold text-white truncate">
                            {track.title}
                          </p>
                          <p className="w-full text-[11px] text-slate-400 truncate">
                            {track.artist}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                </>
              )}

              {/* EXPLORE / LIVE SEARCH VIEW */}
              {(navSection === 'explore' || Boolean(searchQuery.trim())) && (
                <section aria-label="Explore and search music" className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h1 className="font-display text-2xl font-bold text-white">
                        {searchQuery.trim() ? `Results for "${searchQuery.trim()}"` : 'Explore Music'}
                      </h1>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Full-length 320 kbps streaming with real-time synced lyrics
                      </p>
                    </div>
                  </div>

                  {/* Mobile Search Box */}
                  <div className="sm:hidden relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search music, artist, albums..."
                      className="w-full h-11 pl-10 pr-9 rounded-2xl bg-white/[0.06] border border-[rgba(244,180,224,0.22)] text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-pink-300/60"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center text-slate-400 hover:text-white"
                        aria-label="Clear search"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Quick Mood / Artist Pills */}
                  <div className="flex items-center gap-2 overflow-x-auto ab-scrollbar pb-1">
                    {['Trending Hindi', 'Bengali Hits', 'Arijit Singh', 'The Weeknd', 'Billie Eilish', 'YOASOBI'].map(
                      (term) => (
                        <button
                          key={term}
                          type="button"
                          onClick={() => setSearchQuery(term)}
                          className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                            searchQuery.toLowerCase() === term.toLowerCase()
                              ? 'ab-accent-gradient text-[#090814] font-semibold'
                              : 'bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-slate-200'
                          }`}
                        >
                          {term}
                        </button>
                      )
                    )}
                  </div>

                  {/* Results List */}
                  {isSearching ? (
                    <div className="space-y-2.5">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <div
                          key={i}
                          className="h-16 rounded-2xl bg-white/[0.04] border border-white/10 animate-pulse"
                        />
                      ))}
                    </div>
                  ) : searchError && searchResults.length === 0 ? (
                    <div className="rounded-2xl ab-glass p-8 text-center">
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
                            className={`flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.05] transition-colors ${
                              active ? 'bg-pink-400/10' : ''
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                playTrack(track, searchQuery.trim() ? searchResults : catalog)
                              }
                              className="flex items-center gap-3 min-w-0 flex-1 text-left"
                            >
                              <span className="w-5 text-xs font-mono-tabular text-slate-400 shrink-0 text-right">
                                {idx + 1}
                              </span>
                              <TrackArtwork
                                src={track.artwork}
                                fallbackSrc={track.fallbackArtwork}
                                alt={track.title}
                                className="w-11 h-11"
                                roundedClass="rounded-xl"
                              />
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-sm font-semibold truncate ${
                                    active ? 'text-pink-200' : 'text-white'
                                  }`}
                                >
                                  {track.title}
                                </p>
                                <p className="text-xs text-slate-400 truncate">
                                  {track.artist} · {track.album}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <span className="hidden sm:inline text-xs font-mono-tabular text-slate-400 mr-2">
                                {formatDuration(track.duration)}
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleFavorite(track)}
                                className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-white/10"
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
                                onClick={() => setOptionsTrack(track)}
                                className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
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

              {/* MY LIBRARY VIEW */}
              {navSection === 'library' && !searchQuery.trim() && (
                <section aria-label="My Library" className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h1 className="font-display text-2xl font-bold text-white">My Library</h1>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Saved favorites, local audio files, and listening history
                      </p>
                    </div>
                    {remoteConfig.features.local_player_enabled && (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="h-10 px-4 rounded-full ab-accent-gradient text-[#090814] font-semibold text-xs sm:text-sm flex items-center gap-2 whitespace-nowrap"
                      >
                        <FolderPlus className="w-4 h-4" />
                        <span>Add Local Audio</span>
                      </button>
                    )}
                  </div>

                  {/* Segmented Library Filter */}
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'local', label: `Local (${localTracks.length})` },
                        { id: 'favorites', label: `Favorites (${favorites.length})` },
                        { id: 'recent', label: 'Recent' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setLibraryTab(tab.id)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                          libraryTab === tab.id
                            ? 'ab-accent-gradient text-[#090814] font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {libraryTracks.length === 0 ? (
                    <div className="rounded-2xl ab-glass p-8 text-center space-y-3">
                      <Music2 className="w-8 h-8 text-pink-300 mx-auto" />
                      <p className="text-sm text-slate-300">
                        {libraryTab === 'local'
                          ? 'No local audio files added yet. Pick .mp3, .flac, .wav, .m4a, or .ogg files from your device.'
                          : 'No tracks in this view yet.'}
                      </p>
                      {libraryTab === 'local' && remoteConfig.features.local_player_enabled && (
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="h-10 px-4 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-2"
                        >
                          <Upload className="w-4 h-4 text-pink-300" />
                          <span>Select Audio Files</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-2xl ab-glass divide-y divide-white/10 overflow-hidden">
                      {libraryTracks.map((track) => {
                        const active = currentTrack?.id === track.id;
                        return (
                          <div
                            key={track.id}
                            className={`flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.05] transition-colors ${
                              active ? 'bg-pink-400/10' : ''
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => playTrack(track, libraryTracks)}
                              className="flex items-center gap-3 min-w-0 flex-1 text-left"
                            >
                              <TrackArtwork
                                src={track.artwork}
                                fallbackSrc={track.fallbackArtwork}
                                alt={track.title}
                                className="w-11 h-11"
                                roundedClass="rounded-xl"
                              />
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`text-sm font-semibold truncate ${
                                    active ? 'text-pink-200' : 'text-white'
                                  }`}
                                >
                                  {track.title}
                                </p>
                                <p className="text-xs text-slate-400 truncate">
                                  {track.artist} · {track.source === 'local' ? 'Local File' : track.album}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <span className="hidden sm:inline text-xs font-mono-tabular text-slate-400 mr-2">
                                {formatDuration(track.duration)}
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleFavorite(track)}
                                className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-white/10"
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
                                onClick={() => setOptionsTrack(track)}
                                className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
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
            </div>

            {/* RIGHT COLUMN (296px on xl Desktop, stacked cleanly below on tablet/mobile) */}
            <div className="w-full xl:w-[296px] shrink-0 space-y-5">
              {/* 1. TOP GLOBAL SONGS */}
              {remoteConfig.features.charts_enabled && (
                <section
                  aria-label="Top Global Songs"
                  className="rounded-2xl ab-glass p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-bold text-white truncate">
                      Top Global Songs
                    </h2>
                    <div className="flex items-center gap-1 p-0.5 rounded-full bg-white/[0.06] border border-white/10 shrink-0">
                      <button
                        type="button"
                        onClick={() => setChartTab('new')}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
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
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                          chartTab === 'global'
                            ? 'ab-accent-gradient text-[#090814] font-semibold'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Global
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {isHomeLoading && chartTracks.length === 0 ? (
                      Array.from({ length: 5 }).map((_, i) => (
                        <div
                          key={i}
                          className="h-12 rounded-xl bg-white/[0.04] animate-pulse"
                        />
                      ))
                    ) : (
                      chartTracks.map((track, idx) => {
                        const active = currentTrack?.id === track.id;
                        return (
                        <div
                          key={track.id}
                          className={`flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 transition-colors ${
                            active ? 'bg-pink-400/12' : 'hover:bg-white/[0.05]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => playTrack(track, chartTracks)}
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                          >
                            <span className="w-4 text-xs font-mono-tabular text-slate-400 shrink-0 text-center">
                              {idx + 1}
                            </span>
                            <TrackArtwork
                              src={track.artwork}
                              fallbackSrc={track.fallbackArtwork}
                              alt={track.title}
                              className="w-10 h-10"
                              roundedClass="rounded-lg"
                            />
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-xs font-semibold truncate ${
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
                              onClick={() => setOptionsTrack(track)}
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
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
                className="rounded-2xl ab-glass p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-white">Recent Played</h2>
                </div>

                {recentPlays.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3">
                    Tracks you play will appear here with timestamps.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {recentPlays.slice(0, 5).map((entry) => (
                      <div
                        key={`${entry.track.id}-${entry.playedAt}`}
                        className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 hover:bg-white/[0.05] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => playTrack(entry.track)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                        >
                          <TrackArtwork
                            src={entry.track.artwork}
                            fallbackSrc={entry.track.fallbackArtwork}
                            alt={entry.track.title}
                            className="w-9 h-9"
                            roundedClass="rounded-lg"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white truncate">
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
                            onClick={() => setOptionsTrack(entry.track)}
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10"
                            aria-label={`Options for ${entry.track.title}`}
                          >
                            <MoreVertical className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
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
            onClick={() => setShowFullPlayer(true)}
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
              onClick={() => setShowFullPlayer(true)}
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
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                shuffle ? 'text-pink-300 bg-pink-300/15' : 'text-slate-400 hover:text-white'
              }`}
              aria-label="Toggle shuffle"
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handlePrev}
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Previous track"
            >
              <SkipBack className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={togglePlayPause}
              className="w-10 h-10 rounded-full ab-accent-gradient text-[#090814] flex items-center justify-center shadow-[0_0_24px_rgba(249,168,212,0.45)] hover:scale-105 active:scale-95 transition-transform"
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
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Next track"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>

            <button
              type="button"
              onClick={() =>
                setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))
              }
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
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
            onClick={() => setShowFullPlayer(true)}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10"
            aria-label="Expand full player"
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setOptionsTrack(currentTrack)}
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
        {/* Compact Floating Mini-Player */}
        {currentTrack && (
        <div className="mx-3 mb-2 rounded-2xl bg-[#131126]/95 backdrop-blur-xl border border-[rgba(244,180,224,0.24)] shadow-[0_10px_32px_rgba(0,0,0,0.55)] px-3 py-2 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setShowFullPlayer(true)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
          >
            <TrackArtwork
              src={currentTrack.artwork}
              fallbackSrc={currentTrack.fallbackArtwork}
              alt={currentTrack.title}
              className="w-10 h-10"
              roundedClass="rounded-xl"
            />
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
              className="w-10 h-10 rounded-full ab-accent-gradient text-[#090814] flex items-center justify-center"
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
              onClick={() => setOptionsTrack(currentTrack)}
              className="w-10 h-10 rounded-full flex items-center justify-center text-slate-300"
              aria-label="Track options"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>
        </div>
        )}

        {/* Sleek Bottom Navigation Dock */}
        <nav
          aria-label="Mobile navigation"
          className="h-14 bg-[#0b0918]/95 backdrop-blur-xl border-t border-[rgba(244,180,224,0.16)] grid grid-cols-3 items-center px-2"
        >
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
                onClick={() => setNavSection(tab.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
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
        onClose={() => setShowOpenInApp(false)}
      />

      <TrackOptionsModal
        track={optionsTrack}
        isFavorite={optionsTrack ? favoriteIds.has(optionsTrack.id) : false}
        openInAppEnabled={remoteConfig.features.open_in_app_enabled}
        onClose={() => setOptionsTrack(null)}
        onPlayTrack={(track) => playTrack(track)}
        onOpenInApp={(track) => openAppDialog(track)}
        onToggleFavorite={toggleFavorite}
        onCopyLink={(track) => void handleCopyTrackLink(track)}
        copiedTrackId={copiedTrackId}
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
        onClose={() => setShowFullPlayer(false)}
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
        onOpenOptions={(track) => setOptionsTrack(track)}
        onOpenInApp={(track) => openAppDialog(track)}
      />

      <AccountDrawer
        open={showAccountDrawer}
        displayName={displayName}
        quality={audioQuality}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        isIOS={isIOS}
        onClose={() => setShowAccountDrawer(false)}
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
