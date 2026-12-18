import { ARTWORK_ASSETS } from '../data/curatedTracks';
import type { MixCollection, RecentPlayEntry, TasteProfile, Track } from '../types/music';

const TASTE_STORAGE_KEY = 'alisa_beats_taste_profile_v1';

export interface RegionSeedConfig {
  regionLabel: string;
  featuredQueries: string[];
  chartQueries: string[];
  newReleaseQueries: string[];
  quickMixSeeds: Array<{
    id: string;
    title: string;
    subtitle: string;
    artwork: string;
    query: string;
  }>;
  topMixSeeds: Array<{
    id: string;
    title: string;
    subtitle: string;
    artwork: string;
    query: string;
  }>;
}

export function createEmptyTasteProfile(): TasteProfile {
  return {
    playCount: 0,
    languages: {},
    artists: {},
    eras: {},
    moods: {},
    recentSearches: [],
    likedIds: [],
    updatedAt: Date.now(),
  };
}

export function loadTasteProfile(): TasteProfile {
  try {
    const raw = localStorage.getItem(TASTE_STORAGE_KEY);
    if (!raw) return createEmptyTasteProfile();
    const parsed = JSON.parse(raw) as Partial<TasteProfile>;
    return {
      playCount: Number(parsed.playCount) || 0,
      languages: parsed.languages || {},
      artists: parsed.artists || {},
      eras: parsed.eras || {},
      moods: parsed.moods || {},
      recentSearches: Array.isArray(parsed.recentSearches) ? parsed.recentSearches : [],
      likedIds: Array.isArray(parsed.likedIds) ? parsed.likedIds : [],
      updatedAt: Number(parsed.updatedAt) || Date.now(),
    };
  } catch {
    return createEmptyTasteProfile();
  }
}

export function saveTasteProfile(profile: TasteProfile): void {
  try {
    localStorage.setItem(TASTE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage limits
  }
}

function deriveEra(year?: string): string | null {
  if (!year) return null;
  const num = Number(year);
  if (!Number.isFinite(num) || num < 1950) return null;
  const decade = Math.floor(num / 10) * 10;
  return `${decade}s`;
}

function deriveMood(track: Pick<Track, 'genre' | 'title' | 'language'>): string {
  const haystack = `${track.genre || ''} ${track.title}`.toLowerCase();
  if (/anime|ost|suzume|yoasobi|radwimps|lisa|ado/.test(haystack)) return 'Anime & OST';
  if (/lofi|chill|night|moon|sleep|acoustic|unplugged/.test(haystack)) return 'Late Night';
  if (/love|romantic|ishq|dil|heart|mohabbat|pyar|mon/.test(haystack)) return 'Romantic';
  if (/party|dance|club|beats|bass|hip hop|rap/.test(haystack)) return 'Upbeat';
  return 'Melodic';
}

function bumpWeight(map: Record<string, number>, key: string | undefined, amount: number): Record<string, number> {
  if (!key) return map;
  const clean = key.trim();
  if (!clean) return map;
  return {
    ...map,
    [clean]: (map[clean] || 0) + amount,
  };
}

export function recordPlayInTaste(profile: TasteProfile, track: Track): TasteProfile {
  if (track.source === 'local') {
    return { ...profile, playCount: profile.playCount + 1, updatedAt: Date.now() };
  }
  const primaryArtist = track.artist.split(/,|&|ft\.|feat\./i)[0]?.trim();
  const era = deriveEra(track.year);
  const mood = deriveMood(track);

  const next: TasteProfile = {
    ...profile,
    playCount: profile.playCount + 1,
    languages: bumpWeight(profile.languages, track.language || track.genre, 2),
    artists: bumpWeight(profile.artists, primaryArtist, 3),
    eras: era ? bumpWeight(profile.eras, era, 1) : profile.eras,
    moods: bumpWeight(profile.moods, mood, 2),
    updatedAt: Date.now(),
  };
  saveTasteProfile(next);
  return next;
}

export function recordLikeInTaste(profile: TasteProfile, track: Track, liked: boolean): TasteProfile {
  const primaryArtist = track.artist.split(/,|&|ft\.|feat\./i)[0]?.trim();
  const delta = liked ? 4 : -1;
  const likedSet = new Set(profile.likedIds);
  if (liked) likedSet.add(track.id);
  else likedSet.delete(track.id);

  const next: TasteProfile = {
    ...profile,
    languages: liked ? bumpWeight(profile.languages, track.language || track.genre, delta) : profile.languages,
    artists: liked ? bumpWeight(profile.artists, primaryArtist, delta) : profile.artists,
    likedIds: Array.from(likedSet).slice(0, 100),
    updatedAt: Date.now(),
  };
  saveTasteProfile(next);
  return next;
}

export function recordSearchInTaste(profile: TasteProfile, query: string): TasteProfile {
  const clean = query.trim();
  if (clean.length < 2) return profile;
  const deduped = [clean, ...profile.recentSearches.filter((q) => q.toLowerCase() !== clean.toLowerCase())].slice(0, 10);
  const next: TasteProfile = {
    ...profile,
    recentSearches: deduped,
    updatedAt: Date.now(),
  };
  saveTasteProfile(next);
  return next;
}

function topKeys(map: Record<string, number>, count = 4): string[] {
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([key]) => key);
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function detectRegionSeeds(): RegionSeedConfig {
  const tz =
    typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || '' : '';
  const lang = typeof navigator !== 'undefined' ? (navigator.language || '').toLowerCase() : '';

  const isIndia =
    tz === 'Asia/Kolkata' ||
    tz === 'Asia/Calcutta' ||
    /^(hi|bn|ta|te|mr|pa|gu|kn|ml)/.test(lang) ||
    lang.endsWith('-in');

  const isJapan = tz === 'Asia/Tokyo' || lang.startsWith('ja');
  const isKorea = tz === 'Asia/Seoul' || lang.startsWith('ko');

  if (isIndia) {
    return {
      regionLabel: 'India · Trending',
      featuredQueries: [
        'Arijit Singh trending hindi',
        'Pritam top hindi hits',
        'Anuv Jain hindi indie',
        'Arijit Singh bengali',
        'Trending Hindi 2025',
        'Atif Aslam romantic',
        'The Weeknd hits',
      ],
      chartQueries: ['Trending Hindi 2025', 'Bollywood Top Hits', 'Bengali Modern Hits'],
      newReleaseQueries: ['New Hindi Songs 2025', 'New Bengali Songs 2025'],
      quickMixSeeds: [
        { id: 'qm-1', title: 'Trending Hindi', subtitle: 'Fresh Bollywood Rotation', artwork: ARTWORK_ASSETS.midnight, query: 'Trending Hindi 2025' },
        { id: 'qm-2', title: 'Bengali Twilight', subtitle: 'Anupam, Arijit & More', artwork: ARTWORK_ASSETS.velvet, query: 'Bengali Modern Hits' },
        { id: 'qm-3', title: 'Arijit & Pritam', subtitle: 'Heartfelt Acoustics', artwork: ARTWORK_ASSETS.frost, query: 'Arijit Singh Pritam' },
        { id: 'qm-4', title: 'Indie Monsoon', subtitle: 'Anuv Jain, Prateek Kuhad', artwork: ARTWORK_ASSETS.obsidian, query: 'Anuv Jain Indie' },
        { id: 'qm-5', title: 'Global Midnight', subtitle: 'The Weeknd, Bruno Mars', artwork: ARTWORK_ASSETS.midnight, query: 'The Weeknd' },
        { id: 'qm-6', title: 'Late Night Pop', subtitle: 'Sabrina, Billie Eilish', artwork: ARTWORK_ASSETS.frost, query: 'Billie Eilish' },
      ],
      topMixSeeds: [
        { id: 'tm-1', title: 'Desi Melodies', subtitle: 'Arijit Singh, Shreya Ghoshal', artwork: ARTWORK_ASSETS.midnight, query: 'Arijit Singh' },
        { id: 'tm-2', title: 'Bangla Breeze', subtitle: 'Bengali Acoustic & Rock', artwork: ARTWORK_ASSETS.velvet, query: 'Anupam Roy Bengali' },
        { id: 'tm-3', title: 'Midnight Synth', subtitle: 'The Weeknd, Daft Punk', artwork: ARTWORK_ASSETS.obsidian, query: 'The Weeknd' },
        { id: 'tm-4', title: 'Global Essentials', subtitle: 'ROSÉ, Bruno Mars, Dua Lipa', artwork: ARTWORK_ASSETS.frost, query: 'Bruno Mars' },
      ],
    };
  }

  if (isJapan) {
    return {
      regionLabel: 'Japan · Trending',
      featuredQueries: ['YOASOBI', 'Fujii Kaze', 'Kenshi Yonezu', 'RADWIMPS', 'Ado'],
      chartQueries: ['J-Pop Top Hits', 'YOASOBI'],
      newReleaseQueries: ['Fujii Kaze', 'Vaundy'],
      quickMixSeeds: [
        { id: 'qm-1', title: 'Tokyo Midnight', subtitle: 'YOASOBI, imase, Ado', artwork: ARTWORK_ASSETS.midnight, query: 'YOASOBI' },
        { id: 'qm-2', title: 'City Pop Drift', subtitle: 'Fujii Kaze, Vaundy', artwork: ARTWORK_ASSETS.velvet, query: 'Fujii Kaze' },
        { id: 'qm-3', title: 'Anime Soundtracks', subtitle: 'RADWIMPS, LiSA', artwork: ARTWORK_ASSETS.frost, query: 'RADWIMPS' },
        { id: 'qm-4', title: 'Sakura Acoustic', subtitle: 'Kenshi Yonezu, Aimyon', artwork: ARTWORK_ASSETS.obsidian, query: 'Kenshi Yonezu' },
        { id: 'qm-5', title: 'Global Top Hits', subtitle: 'Bruno Mars, Billie Eilish', artwork: ARTWORK_ASSETS.midnight, query: 'Global Top Hits' },
        { id: 'qm-6', title: 'Nocturne Synth', subtitle: 'The Weeknd, Daft Punk', artwork: ARTWORK_ASSETS.frost, query: 'The Weeknd' },
      ],
      topMixSeeds: [
        { id: 'tm-1', title: 'YOASOBI & J-Pop', subtitle: 'YOASOBI, imase, Ado', artwork: ARTWORK_ASSETS.midnight, query: 'YOASOBI' },
        { id: 'tm-2', title: 'Shinkai OST', subtitle: 'RADWIMPS, Toaka', artwork: ARTWORK_ASSETS.frost, query: 'RADWIMPS' },
        { id: 'tm-3', title: 'Velvet R&B', subtitle: 'Fujii Kaze, Sirup', artwork: ARTWORK_ASSETS.velvet, query: 'Fujii Kaze' },
        { id: 'tm-4', title: 'Global Pop', subtitle: 'ROSÉ, Sabrina Carpenter', artwork: ARTWORK_ASSETS.obsidian, query: 'Sabrina Carpenter' },
      ],
    };
  }

  if (isKorea) {
    return {
      regionLabel: 'Korea · Trending',
      featuredQueries: ['NewJeans', 'IU', 'ROSÉ', 'Jungkook', 'Day6'],
      chartQueries: ['K-Pop Top Hits', 'IU'],
      newReleaseQueries: ['NewJeans', 'ROSÉ'],
      quickMixSeeds: [
        { id: 'qm-1', title: 'Seoul Nights', subtitle: 'NewJeans, IVE, aespa', artwork: ARTWORK_ASSETS.midnight, query: 'NewJeans' },
        { id: 'qm-2', title: 'Velvet Vocals', subtitle: 'IU, Taeyeon, Crush', artwork: ARTWORK_ASSETS.velvet, query: 'IU' },
        { id: 'qm-3', title: 'Global Pop', subtitle: 'ROSÉ, Bruno Mars', artwork: ARTWORK_ASSETS.frost, query: 'ROSÉ Bruno Mars' },
        { id: 'qm-4', title: 'Midnight Indie', subtitle: 'Wave to Earth, Day6', artwork: ARTWORK_ASSETS.obsidian, query: 'wave to earth' },
        { id: 'qm-5', title: 'Synth Horizon', subtitle: 'The Weeknd, Dua Lipa', artwork: ARTWORK_ASSETS.midnight, query: 'The Weeknd' },
        { id: 'qm-6', title: 'Chill Acoustic', subtitle: 'Billie Eilish, Laufey', artwork: ARTWORK_ASSETS.frost, query: 'Laufey' },
      ],
      topMixSeeds: [
        { id: 'tm-1', title: 'K-Pop Essentials', subtitle: 'NewJeans, aespa, ROSÉ', artwork: ARTWORK_ASSETS.midnight, query: 'NewJeans' },
        { id: 'tm-2', title: 'K-Indie & R&B', subtitle: 'IU, Dean, Crush', artwork: ARTWORK_ASSETS.velvet, query: 'IU' },
        { id: 'tm-3', title: 'Global Hits', subtitle: 'Bruno Mars, Billie Eilish', artwork: ARTWORK_ASSETS.frost, query: 'Billie Eilish' },
        { id: 'tm-4', title: 'After Hours', subtitle: 'The Weeknd, Daft Punk', artwork: ARTWORK_ASSETS.obsidian, query: 'The Weeknd' },
      ],
    };
  }

  return {
    regionLabel: 'Global · Trending',
    featuredQueries: [
      'The Weeknd',
      'Billie Eilish',
      'Sabrina Carpenter',
      'Bruno Mars',
      'Coldplay',
      'Dua Lipa',
      'Arctic Monkeys',
    ],
    chartQueries: ['Global Top Hits 2025', 'Top Pop Hits'],
    newReleaseQueries: ['New Pop Releases 2025', 'Billie Eilish'],
    quickMixSeeds: [
      { id: 'qm-1', title: 'Global Rotation', subtitle: 'Today’s Top Streams', artwork: ARTWORK_ASSETS.midnight, query: 'Global Top Hits' },
      { id: 'qm-2', title: 'Midnight Synth', subtitle: 'The Weeknd, Daft Punk', artwork: ARTWORK_ASSETS.obsidian, query: 'The Weeknd' },
      { id: 'qm-3', title: 'Velvet Horizon', subtitle: 'Billie Eilish, Lana Del Rey', artwork: ARTWORK_ASSETS.velvet, query: 'Billie Eilish' },
      { id: 'qm-4', title: 'Crystal Pop', subtitle: 'Sabrina Carpenter, Dua Lipa', artwork: ARTWORK_ASSETS.frost, query: 'Sabrina Carpenter' },
      { id: 'qm-5', title: 'Golden Soul', subtitle: 'Bruno Mars, Silk Sonic', artwork: ARTWORK_ASSETS.midnight, query: 'Bruno Mars' },
      { id: 'qm-6', title: 'Sakura Anime', subtitle: 'YOASOBI, Fujii Kaze', artwork: ARTWORK_ASSETS.frost, query: 'YOASOBI' },
    ],
    topMixSeeds: [
      { id: 'tm-1', title: 'Global Pop Mix', subtitle: 'Sabrina, Dua Lipa, Bruno Mars', artwork: ARTWORK_ASSETS.frost, query: 'Sabrina Carpenter' },
      { id: 'tm-2', title: 'After Hours Synth', subtitle: 'The Weeknd, Daft Punk', artwork: ARTWORK_ASSETS.obsidian, query: 'The Weeknd' },
      { id: 'tm-3', title: 'Glass Indie', subtitle: 'Billie Eilish, Arctic Monkeys', artwork: ARTWORK_ASSETS.velvet, query: 'Billie Eilish' },
      { id: 'tm-4', title: 'Tokyo Drift', subtitle: 'YOASOBI, Fujii Kaze', artwork: ARTWORK_ASSETS.midnight, query: 'YOASOBI' },
    ],
  };
}

export interface PersonalizedHomePlan {
  isReturningUser: boolean;
  heroSeedQuery: string;
  chartQuery: string;
  newReleaseQuery: string;
  quickMixes: MixCollection[];
  topMixes: MixCollection[];
}

export function buildDynamicHomePlan(
  profile: TasteProfile,
  recentPlays: RecentPlayEntry[],
  favorites: Track[]
): PersonalizedHomePlan {
  const region = detectRegionSeeds();
  const isReturning =
    profile.playCount > 0 || recentPlays.length > 0 || favorites.length > 0 || profile.recentSearches.length > 0;

  if (!isReturning) {
    return {
      isReturningUser: false,
      heroSeedQuery: pickRandom(region.featuredQueries),
      chartQuery: pickRandom(region.chartQueries),
      newReleaseQuery: pickRandom(region.newReleaseQueries),
      quickMixes: region.quickMixSeeds.map((s) => ({
        id: s.id,
        title: s.title,
        subtitle: s.subtitle,
        artwork: s.artwork,
        searchQuery: s.query,
        trackIds: [],
      })),
      topMixes: region.topMixSeeds.map((s) => ({
        id: s.id,
        title: s.title,
        subtitle: s.subtitle,
        artwork: s.artwork,
        searchQuery: s.query,
        trackIds: [],
      })),
    };
  }

  const favArtists = topKeys(profile.artists, 4);
  const favLangs = topKeys(profile.languages, 2);
  const favMoods = topKeys(profile.moods, 2);
  const recentArtistPool = recentPlays
    .filter((r) => r.track.source !== 'local')
    .map((r) => r.track.artist.split(/,|&|ft\.|feat\./i)[0]?.trim())
    .filter(Boolean);
  const favTrackArtists = favorites
    .filter((t) => t.source !== 'local')
    .map((t) => t.artist.split(/,|&|ft\.|feat\./i)[0]?.trim())
    .filter(Boolean);

  const artistPool = Array.from(new Set([...favArtists, ...favTrackArtists, ...recentArtistPool]));
  const primarySeed =
    artistPool[0] ||
    profile.recentSearches[0] ||
    (favLangs[0] ? `${favLangs[0]} hits` : pickRandom(region.featuredQueries));

  const secondarySeed = artistPool[1] || profile.recentSearches[1] || region.quickMixSeeds[1].query;
  const thirdSeed = artistPool[2] || (favLangs[0] ? `${favLangs[0]} trending` : region.quickMixSeeds[2].query);
  const fourthSeed = artistPool[3] || (favMoods[0] ? `${favMoods[0]} ${favLangs[0] || 'music'}` : region.quickMixSeeds[3].query);

  const quickMixes: MixCollection[] = [
    {
      id: 'dyn-qm-1',
      title: artistPool[0] ? `${artistPool[0]} Mix` : region.quickMixSeeds[0].title,
      subtitle: 'Based on your plays',
      artwork: favorites[0]?.artwork || recentPlays[0]?.track.artwork || ARTWORK_ASSETS.midnight,
      searchQuery: primarySeed,
      trackIds: [],
    },
    {
      id: 'dyn-qm-2',
      title: artistPool[1] ? `${artistPool[1]} Radio` : region.quickMixSeeds[1].title,
      subtitle: favLangs[0] ? `${favLangs[0].toUpperCase()} · Curated for you` : 'Tailored rotation',
      artwork: favorites[1]?.artwork || recentPlays[1]?.track.artwork || ARTWORK_ASSETS.frost,
      searchQuery: secondarySeed,
      trackIds: [],
    },
    {
      id: 'dyn-qm-3',
      title: favMoods[0] ? `${favMoods[0]} Vibe` : region.quickMixSeeds[2].title,
      subtitle: favLangs[0] ? `Matches your ${favLangs[0]} taste` : 'Mood matched',
      artwork: ARTWORK_ASSETS.velvet,
      searchQuery: thirdSeed,
      trackIds: [],
    },
    {
      id: 'dyn-qm-4',
      title: profile.recentSearches[0] ? `More like "${profile.recentSearches[0]}"` : region.quickMixSeeds[3].title,
      subtitle: 'From your recent searches',
      artwork: ARTWORK_ASSETS.obsidian,
      searchQuery: profile.recentSearches[0] || fourthSeed,
      trackIds: [],
    },
    {
      id: 'dyn-qm-5',
      title: favLangs[0] ? `Top ${favLangs[0].charAt(0).toUpperCase() + favLangs[0].slice(1)}` : region.quickMixSeeds[4].title,
      subtitle: 'Trending in your language',
      artwork: ARTWORK_ASSETS.midnight,
      searchQuery: favLangs[0] ? `${favLangs[0]} trending hits` : region.quickMixSeeds[4].query,
      trackIds: [],
    },
    {
      id: 'dyn-qm-6',
      title: region.quickMixSeeds[5].title,
      subtitle: 'Fresh discovery',
      artwork: ARTWORK_ASSETS.frost,
      searchQuery: region.quickMixSeeds[5].query,
      trackIds: [],
    },
  ];

  const topMixes: MixCollection[] = [
    {
      id: 'dyn-tm-1',
      title: artistPool[0] ? `${artistPool[0]} & Friends` : region.topMixSeeds[0].title,
      subtitle: [artistPool[0], artistPool[1]].filter(Boolean).join(', ') || region.topMixSeeds[0].subtitle,
      artwork: favorites[0]?.artwork || ARTWORK_ASSETS.midnight,
      searchQuery: primarySeed,
      trackIds: [],
    },
    {
      id: 'dyn-tm-2',
      title: favLangs[0] ? `${favLangs[0].charAt(0).toUpperCase() + favLangs[0].slice(1)} Essentials` : region.topMixSeeds[1].title,
      subtitle: 'Picked from your listening habits',
      artwork: ARTWORK_ASSETS.velvet,
      searchQuery: favLangs[0] ? `${favLangs[0]} hits` : region.topMixSeeds[1].query,
      trackIds: [],
    },
    {
      id: 'dyn-tm-3',
      title: favMoods[0] ? `${favMoods[0]} Sessions` : region.topMixSeeds[2].title,
      subtitle: 'Seamless vibe match',
      artwork: ARTWORK_ASSETS.obsidian,
      searchQuery: fourthSeed,
      trackIds: [],
    },
    {
      id: 'dyn-tm-4',
      title: 'Daily Discovery',
      subtitle: region.regionLabel,
      artwork: ARTWORK_ASSETS.frost,
      searchQuery: pickRandom(region.featuredQueries),
      trackIds: [],
    },
  ];

  return {
    isReturningUser: true,
    heroSeedQuery: artistPool.length > 0 ? pickRandom(artistPool) : primarySeed,
    chartQuery: favLangs[0] ? `${favLangs[0]} top hits` : region.chartQueries[0],
    newReleaseQuery: favLangs[0] ? `new ${favLangs[0]} songs` : region.newReleaseQueries[0],
    quickMixes,
    topMixes,
  };
}

/**
 * Computes similarity score between a candidate track and the currently playing track
 * so Up Next stays within matching language, artist, style, and release era.
 */
export function scoreTrackVibeMatch(candidate: Track, current: Track): number {
  let score = 0;
  if (candidate.id === current.id) return -999;

  const candLang = (candidate.language || '').toLowerCase();
  const currLang = (current.language || '').toLowerCase();
  if (candLang && currLang && candLang === currLang) {
    score += 5;
  }

  const currArtist = current.artist.split(/,|&|ft\.|feat\./i)[0]?.trim().toLowerCase();
  const candArtist = candidate.artist.toLowerCase();
  if (currArtist && candArtist.includes(currArtist)) {
    score += 6;
  }

  const candGenre = (candidate.genre || '').toLowerCase();
  const currGenre = (current.genre || '').toLowerCase();
  if (candGenre && currGenre && candGenre === currGenre) {
    score += 3;
  }

  if (deriveMood(candidate) === deriveMood(current)) {
    score += 2;
  }

  const currYear = Number(current.year);
  const candYear = Number(candidate.year);
  if (Number.isFinite(currYear) && Number.isFinite(candYear) && Math.abs(currYear - candYear) <= 4) {
    score += 2;
  }

  if (candidate.isFullLength) {
    score += 2;
  }

  return score;
}

export function sortQueueByVibe(current: Track, candidates: Track[]): Track[] {
  const seen = new Set<string>([current.id]);
  const unique: Track[] = [];
  for (const item of candidates) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      unique.push(item);
    }
  }
  const ranked = [...unique].sort(
    (a, b) => scoreTrackVibeMatch(b, current) - scoreTrackVibeMatch(a, current)
  );
  return [current, ...ranked];
}
