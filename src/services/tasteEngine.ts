import { ARTWORK_ASSETS } from '../data/curatedTracks';
import type { MixCollection, RecentPlayEntry, TasteProfile, Track } from '../types/music';

const TASTE_STORAGE_KEY = 'alisa_beats_taste_profile_v1';

export const NEUTRAL_EXPLORE_CHIPS = ['Trending', 'New Releases', 'Chill', 'Energy', 'Focus'] as const;

const DISCOVERY_CHIP_QUERIES: Record<string, string> = {
  trending: 'Top Hits 2025',
  'new releases': 'New Music Releases 2025',
  chill: 'Chill Acoustic Vibes',
  energy: 'High Energy Hits',
  focus: 'Focus Ambient Chill',
};

export function mapDiscoveryChipToQuery(chip: string): string {
  const lower = chip.trim().toLowerCase();
  return DISCOVERY_CHIP_QUERIES[lower] || chip;
}

export interface NeutralSeedConfig {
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
    genres: {},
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
      genres: parsed.genres || {},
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
  if (/anime|ost|soundtrack/.test(haystack)) return 'Soundtrack';
  if (/lofi|chill|night|moon|sleep|acoustic|unplugged/.test(haystack)) return 'Chill';
  if (/love|romantic|heart|soul/.test(haystack)) return 'Melodic';
  if (/party|dance|club|beats|bass|hip hop|rap|electronic/.test(haystack)) return 'Energy';
  return 'Focus';
}

function bumpWeight(
  map: Record<string, number>,
  key: string | undefined,
  amount: number
): Record<string, number> {
  if (!key) return map;
  const clean = key.trim();
  if (!clean || /^music$/i.test(clean) || /^local audio$/i.test(clean)) return map;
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
    languages: bumpWeight(profile.languages, track.language, 2),
    artists: bumpWeight(profile.artists, primaryArtist, 3),
    genres: bumpWeight(profile.genres, track.genre, 2),
    eras: era ? bumpWeight(profile.eras, era, 1) : profile.eras,
    moods: bumpWeight(profile.moods, mood, 2),
    updatedAt: Date.now(),
  };
  saveTasteProfile(next);
  return next;
}

export function recordLikeInTaste(
  profile: TasteProfile,
  track: Track,
  liked: boolean
): TasteProfile {
  const primaryArtist = track.artist.split(/,|&|ft\.|feat\./i)[0]?.trim();
  const delta = liked ? 4 : -1;
  const likedSet = new Set(profile.likedIds);
  if (liked) likedSet.add(track.id);
  else likedSet.delete(track.id);

  const next: TasteProfile = {
    ...profile,
    languages: liked ? bumpWeight(profile.languages, track.language, delta) : profile.languages,
    artists: liked ? bumpWeight(profile.artists, primaryArtist, delta) : profile.artists,
    genres: liked ? bumpWeight(profile.genres, track.genre, delta) : profile.genres,
    likedIds: Array.from(likedSet).slice(0, 120),
    updatedAt: Date.now(),
  };
  saveTasteProfile(next);
  return next;
}

export function recordSearchInTaste(profile: TasteProfile, query: string): TasteProfile {
  const clean = query.trim();
  if (clean.length < 2) return profile;
  const deduped = [
    clean,
    ...profile.recentSearches.filter((q) => q.toLowerCase() !== clean.toLowerCase()),
  ].slice(0, 10);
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
    .filter(([, weight]) => weight > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([key]) => key);
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Clean, neutral universal discovery seeds with zero hardcoded artists or regional bias.
 */
export function getNeutralDiscoverySeeds(): NeutralSeedConfig {
  return {
    featuredQueries: [
      'Top Hits 2025',
      'New Music Releases 2025',
      'Chill Acoustic Vibes',
      'High Energy Hits',
    ],
    chartQueries: ['Top Global Hits 2025', 'Popular Hits'],
    newReleaseQueries: ['New Music Releases 2025', 'Fresh Hits'],
    quickMixSeeds: [
      {
        id: 'qm-1',
        title: 'Trending Now',
        subtitle: 'Popular streams today',
        artwork: ARTWORK_ASSETS.midnight,
        query: 'Top Hits 2025',
      },
      {
        id: 'qm-2',
        title: 'New Releases',
        subtitle: 'Freshly dropped tracks',
        artwork: ARTWORK_ASSETS.frost,
        query: 'New Music Releases 2025',
      },
      {
        id: 'qm-3',
        title: 'Chill Horizon',
        subtitle: 'Soft & mellow acoustics',
        artwork: ARTWORK_ASSETS.velvet,
        query: 'Chill Acoustic Vibes',
      },
      {
        id: 'qm-4',
        title: 'Pure Energy',
        subtitle: 'Upbeat tempo rotation',
        artwork: ARTWORK_ASSETS.obsidian,
        query: 'High Energy Hits',
      },
      {
        id: 'qm-5',
        title: 'Deep Focus',
        subtitle: 'Atmospheric soundscapes',
        artwork: ARTWORK_ASSETS.midnight,
        query: 'Focus Ambient Chill',
      },
      {
        id: 'qm-6',
        title: 'Night Drift',
        subtitle: 'Late evening melodies',
        artwork: ARTWORK_ASSETS.frost,
        query: 'Late Night Melodic',
      },
    ],
    topMixSeeds: [
      {
        id: 'tm-1',
        title: 'Trending Mix',
        subtitle: 'Universal chart favorites',
        artwork: ARTWORK_ASSETS.midnight,
        query: 'Top Hits 2025',
      },
      {
        id: 'tm-2',
        title: 'New Releases Mix',
        subtitle: 'Latest arrivals',
        artwork: ARTWORK_ASSETS.frost,
        query: 'New Music Releases 2025',
      },
      {
        id: 'tm-3',
        title: 'Chill Mix',
        subtitle: 'Unwind and breathe',
        artwork: ARTWORK_ASSETS.velvet,
        query: 'Chill Acoustic Vibes',
      },
      {
        id: 'tm-4',
        title: 'Focus & Energy',
        subtitle: 'Flow state soundtracks',
        artwork: ARTWORK_ASSETS.obsidian,
        query: 'Focus Ambient Chill',
      },
    ],
  };
}

/**
 * Returns neutral discovery chips for brand-new users, and automatically prepends
 * personalized artists, genres, and languages as the user plays and likes tracks.
 */
export function getPersonalizedExploreChips(profile: TasteProfile): string[] {
  const topArtists = topKeys(profile.artists, 3);
  const topGenres = topKeys(profile.genres, 2);
  const topLangs = topKeys(profile.languages, 2).map(
    (l) => `${l.charAt(0).toUpperCase() + l.slice(1)} Hits`
  );

  const personalized = [...topArtists, ...topGenres, ...topLangs];
  const combined = [...personalized, ...NEUTRAL_EXPLORE_CHIPS];

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const chip of combined) {
    const clean = chip.trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    unique.push(clean);
  }
  return unique.slice(0, 10);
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
  const neutral = getNeutralDiscoverySeeds();
  const isReturning =
    profile.playCount > 0 ||
    recentPlays.length > 0 ||
    favorites.length > 0 ||
    profile.recentSearches.length > 0;

  if (!isReturning) {
    return {
      isReturningUser: false,
      heroSeedQuery: pickRandom(neutral.featuredQueries),
      chartQuery: pickRandom(neutral.chartQueries),
      newReleaseQuery: pickRandom(neutral.newReleaseQueries),
      quickMixes: neutral.quickMixSeeds.map((s) => ({
        id: s.id,
        title: s.title,
        subtitle: s.subtitle,
        artwork: s.artwork,
        searchQuery: s.query,
        trackIds: [],
      })),
      topMixes: neutral.topMixSeeds.map((s) => ({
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
  const favGenres = topKeys(profile.genres, 2);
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
    (favGenres[0] ? `${favGenres[0]} music` : pickRandom(neutral.featuredQueries));

  const secondarySeed = artistPool[1] || profile.recentSearches[1] || neutral.quickMixSeeds[1].query;
  const thirdSeed =
    artistPool[2] ||
    (favGenres[0] ? `${favGenres[0]} hits` : neutral.quickMixSeeds[2].query);
  const fourthSeed =
    artistPool[3] ||
    (favMoods[0] ? `${favMoods[0]} ${favLangs[0] || 'music'}` : neutral.quickMixSeeds[3].query);

  const quickMixes: MixCollection[] = [
    {
      id: 'dyn-qm-1',
      title: artistPool[0] ? `${artistPool[0]} Mix` : neutral.quickMixSeeds[0].title,
      subtitle: 'Based on your plays',
      artwork: favorites[0]?.artwork || recentPlays[0]?.track.artwork || ARTWORK_ASSETS.midnight,
      searchQuery: primarySeed,
      trackIds: [],
    },
    {
      id: 'dyn-qm-2',
      title: artistPool[1] ? `${artistPool[1]} Radio` : neutral.quickMixSeeds[1].title,
      subtitle: favLangs[0]
        ? `${favLangs[0].toUpperCase()} · Tailored rotation`
        : 'Tailored rotation',
      artwork: favorites[1]?.artwork || recentPlays[1]?.track.artwork || ARTWORK_ASSETS.frost,
      searchQuery: secondarySeed,
      trackIds: [],
    },
    {
      id: 'dyn-qm-3',
      title: favGenres[0] ? `${favGenres[0]} Flow` : neutral.quickMixSeeds[2].title,
      subtitle: 'Learned from your library',
      artwork: ARTWORK_ASSETS.velvet,
      searchQuery: thirdSeed,
      trackIds: [],
    },
    {
      id: 'dyn-qm-4',
      title: profile.recentSearches[0]
        ? `More like "${profile.recentSearches[0]}"`
        : neutral.quickMixSeeds[3].title,
      subtitle: profile.recentSearches[0] ? 'From your recent searches' : neutral.quickMixSeeds[3].subtitle,
      artwork: ARTWORK_ASSETS.obsidian,
      searchQuery: profile.recentSearches[0] || fourthSeed,
      trackIds: [],
    },
    {
      id: 'dyn-qm-5',
      title: favLangs[0]
        ? `Top ${favLangs[0].charAt(0).toUpperCase() + favLangs[0].slice(1)}`
        : neutral.quickMixSeeds[4].title,
      subtitle: favLangs[0] ? 'Trending in your language' : neutral.quickMixSeeds[4].subtitle,
      artwork: ARTWORK_ASSETS.midnight,
      searchQuery: favLangs[0] ? `${favLangs[0]} trending hits` : neutral.quickMixSeeds[4].query,
      trackIds: [],
    },
    {
      id: 'dyn-qm-6',
      title: neutral.quickMixSeeds[5].title,
      subtitle: neutral.quickMixSeeds[5].subtitle,
      artwork: ARTWORK_ASSETS.frost,
      searchQuery: neutral.quickMixSeeds[5].query,
      trackIds: [],
    },
  ];

  const topMixes: MixCollection[] = [
    {
      id: 'dyn-tm-1',
      title: artistPool[0] ? `${artistPool[0]} & Friends` : neutral.topMixSeeds[0].title,
      subtitle:
        [artistPool[0], artistPool[1]].filter(Boolean).join(', ') || neutral.topMixSeeds[0].subtitle,
      artwork: favorites[0]?.artwork || ARTWORK_ASSETS.midnight,
      searchQuery: primarySeed,
      trackIds: [],
    },
    {
      id: 'dyn-tm-2',
      title: favLangs[0]
        ? `${favLangs[0].charAt(0).toUpperCase() + favLangs[0].slice(1)} Essentials`
        : favGenres[0]
          ? `${favGenres[0]} Essentials`
          : neutral.topMixSeeds[1].title,
      subtitle: 'Picked from your listening habits',
      artwork: ARTWORK_ASSETS.velvet,
      searchQuery: favLangs[0]
        ? `${favLangs[0]} hits`
        : favGenres[0]
          ? `${favGenres[0]} hits`
          : neutral.topMixSeeds[1].query,
      trackIds: [],
    },
    {
      id: 'dyn-tm-3',
      title: favMoods[0] ? `${favMoods[0]} Sessions` : neutral.topMixSeeds[2].title,
      subtitle: 'Seamless vibe match',
      artwork: ARTWORK_ASSETS.obsidian,
      searchQuery: fourthSeed,
      trackIds: [],
    },
    {
      id: 'dyn-tm-4',
      title: 'Daily Discovery',
      subtitle: 'Fresh picks across your taste',
      artwork: ARTWORK_ASSETS.frost,
      searchQuery: pickRandom(neutral.featuredQueries),
      trackIds: [],
    },
  ];

  return {
    isReturningUser: true,
    heroSeedQuery: artistPool.length > 0 ? pickRandom(artistPool) : primarySeed,
    chartQuery: favLangs[0] ? `${favLangs[0]} top hits` : neutral.chartQueries[0],
    newReleaseQuery: favLangs[0] ? `new ${favLangs[0]} songs` : neutral.newReleaseQueries[0],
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
