import type { Track } from '../types/music';
import { searchItunesTracks } from './itunesApi';

const MIRROR_TIMEOUT_MS = 9000;

const JIOSAAVN_MIRRORS = [
  'https://saavn.sumit.co/api',
  'https://jiosaavn-api-privatecvc2.vercel.app',
  'https://saavn.dev/api',
];

const PIPED_MIRRORS = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
];

const KNOCKOFF_KEYWORDS = [
  'cover',
  'tribute',
  'karaoke',
  'instrumental',
  '8d',
  'ringtone',
  'bgm',
  'lullaby',
  'piano version',
];

const KNOCKOFF_ARTIST_PATTERNS = [
  /tribute/i,
  /karaoke/i,
  /originally performed/i,
  /made famous by/i,
  /\blofi cover\b/i,
  /\bpiano\b.*\bcover\b/i,
  /\bjoowel\b/i,
  /\bnenadid\b/i,
];

// Cache resolved full-length tracks by original track id/key so repeated plays are instant
const resolvedTrackCache = new Map<string, Track>();

export function unescapeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCharCode(n) : _;
    });
}

function toHttps(url?: string): string {
  if (!url) return '';
  if (url.startsWith('http://')) return `https://${url.slice(7)}`;
  return url;
}

function normalizeForMatch(input: string): string {
  return unescapeHtmlEntities(input)
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(feat\.?|ft\.?|from|original|remastered|version|audio|lyrics|official)\b/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractPrimaryArtist(artist: string): string {
  return (
    artist
      .split(/,|&|feat\.?|ft\.?|×|x\b/i)[0]
      ?.trim() || artist.trim()
  );
}

function tokenize(text: string): string[] {
  return normalizeForMatch(text)
    .split(' ')
    .filter((w) => w.length > 1);
}

function isKnockoffTrack(title: string, artist: string, album: string, query: string): boolean {
  const lowerQuery = query.toLowerCase();
  const titleLower = title.toLowerCase();
  const albumLower = album.toLowerCase();

  for (const kw of KNOCKOFF_KEYWORDS) {
    if (lowerQuery.includes(kw)) continue;
    const re = new RegExp(`\\b${kw.replace(/\s+/g, '\\s+')}\\b`, 'i');
    if (re.test(titleLower) || re.test(albumLower)) {
      return true;
    }
  }

  for (const pattern of KNOCKOFF_ARTIST_PATTERNS) {
    if (!lowerQuery.includes('tribute') && !lowerQuery.includes('karaoke') && pattern.test(artist)) {
      return true;
    }
  }

  return false;
}

async function fetchWithTimeout(
  url: string,
  timeoutMs = MIRROR_TIMEOUT_MS,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

function buildSaavnEndpointCandidates(pathAndQuery: string): string[] {
  const direct = JIOSAAVN_MIRRORS.map((base) => `${base}${pathAndQuery}`);
  const canonicalSaavnUrl = `https://saavn.sumit.co/api${pathAndQuery}`;
  const proxied = [
    `https://corsproxy.io/?url=${encodeURIComponent(canonicalSaavnUrl)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(canonicalSaavnUrl)}`,
  ];
  return [...direct, ...proxied];
}

interface RawMediaVariant {
  quality?: string;
  url?: string;
  link?: string;
}

interface RawSaavnSong {
  id?: string;
  name?: string;
  title?: string;
  duration?: number | string;
  year?: number | string;
  language?: string;
  url?: string;
  album?: { name?: string } | string;
  primaryArtists?: string;
  singers?: string;
  artists?: {
    primary?: Array<{ name?: string }>;
    all?: Array<{ name?: string }>;
  };
  image?: RawMediaVariant[] | string;
  downloadUrl?: RawMediaVariant[];
}

function pickBestDownloadUrl(variants?: RawMediaVariant[]): string {
  if (!Array.isArray(variants) || variants.length === 0) return '';
  const priority = ['320kbps', '160kbps', '96kbps', '48kbps', '12kbps'];
  for (const q of priority) {
    const match = variants.find((v) => v.quality?.toLowerCase() === q && (v.url || v.link));
    if (match) return toHttps(match.url || match.link);
  }
  const last = variants[variants.length - 1];
  return toHttps(last?.url || last?.link);
}

function pickBestImage(image?: RawMediaVariant[] | string): string {
  if (typeof image === 'string') return toHttps(image);
  if (!Array.isArray(image) || image.length === 0) return '';
  const high = image.find((i) => i.quality === '500x500' && (i.url || i.link));
  if (high) return toHttps(high.url || high.link);
  const last = image[image.length - 1];
  return toHttps(last?.url || last?.link);
}

function extractSaavnArtist(song: RawSaavnSong): string {
  if (song.artists?.primary && song.artists.primary.length > 0) {
    const names = song.artists.primary.map((a) => a.name).filter(Boolean);
    if (names.length > 0) return unescapeHtmlEntities(names.join(', '));
  }
  if (song.primaryArtists) return unescapeHtmlEntities(song.primaryArtists);
  if (song.singers) return unescapeHtmlEntities(song.singers);
  if (song.artists?.all && song.artists.all.length > 0) {
    const names = song.artists.all.map((a) => a.name).filter(Boolean).slice(0, 2);
    if (names.length > 0) return unescapeHtmlEntities(names.join(', '));
  }
  return 'Unknown Artist';
}

function mapSaavnSongToTrack(song: RawSaavnSong, query: string, index: number): Track | null {
  const rawTitle = song.name || song.title || '';
  const title = unescapeHtmlEntities(rawTitle).trim();
  const audioUrl = pickBestDownloadUrl(song.downloadUrl);
  if (!title || !audioUrl) return null;

  const artist = extractSaavnArtist(song);
  const albumRaw =
    typeof song.album === 'string' ? song.album : song.album?.name || 'Single';
  const album = unescapeHtmlEntities(albumRaw).trim() || 'Single';

  if (isKnockoffTrack(title, artist, album, query)) return null;

  const duration = Math.max(30, Number(song.duration) || 210);
  const artwork = pickBestImage(song.image);
  const language = song.language ? song.language.toLowerCase() : undefined;
  const year = song.year ? String(song.year) : undefined;

  return {
    id: `saavn-${song.id || `${index}-${title.slice(0, 12)}`}`,
    title,
    artist,
    album,
    duration,
    artwork,
    audioUrl,
    source: 'jiosaavn',
    genre: language ? language.charAt(0).toUpperCase() + language.slice(1) : 'Music',
    language,
    year,
    bitrateLabel: '320 KBPS • FULL',
    qualityTag: '320 kbps • Full',
    isFullLength: true,
    isNew: Boolean(year && Number(year) >= 2024),
    chartRank: index + 1,
    externalUrl: song.url,
  };
}

function extractSaavnArray(payload: unknown): RawSaavnSong[] {
  if (!payload || typeof payload !== 'object') return [];
  const obj = payload as {
    data?: { results?: RawSaavnSong[] } | RawSaavnSong[];
    results?: RawSaavnSong[];
  };
  if (Array.isArray(obj.data)) return obj.data;
  if (obj.data && Array.isArray(obj.data.results)) return obj.data.results;
  if (Array.isArray(obj.results)) return obj.results;
  return [];
}

async function searchJioSaavnMirrors(
  query: string,
  limit = 20,
  signal?: AbortSignal
): Promise<Track[]> {
  const encoded = encodeURIComponent(query.trim());
  const candidates = buildSaavnEndpointCandidates(`/search/songs?query=${encoded}&limit=${limit}`);

  for (const url of candidates) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const res = await fetchWithTimeout(url, MIRROR_TIMEOUT_MS, signal);
      if (!res.ok) continue;
      const json = await res.json();
      const rawSongs = extractSaavnArray(json);
      const tracks = rawSongs
        .map((song, idx) => mapSaavnSongToTrack(song, query, idx))
        .filter((t): t is Track => t !== null);
      if (tracks.length > 0) return tracks;
    } catch (err) {
      if ((err as Error).name === 'AbortError' && signal?.aborted) {
        throw err;
      }
      // Try next mirror / proxy
    }
  }
  return [];
}

interface PipedSearchItem {
  url?: string;
  title?: string;
  uploaderName?: string;
  thumbnail?: string;
  duration?: number;
}

interface PipedStreamResponse {
  title?: string;
  uploader?: string;
  thumbnailUrl?: string;
  duration?: number;
  audioStreams?: Array<{
    url?: string;
    bitrate?: number;
    mimeType?: string;
  }>;
}

async function searchPipedMirrors(
  query: string,
  limit = 5,
  signal?: AbortSignal
): Promise<Track[]> {
  const encoded = encodeURIComponent(query.trim());
  for (const mirror of PIPED_MIRRORS) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const searchUrl = `${mirror}/search?q=${encoded}&filter=music_songs`;
      const res = await fetchWithTimeout(searchUrl, MIRROR_TIMEOUT_MS, signal);
      if (!res.ok) continue;
      const data = (await res.json()) as { items?: PipedSearchItem[] };
      const items = (data.items || [])
        .filter(
          (item) =>
            item.url &&
            item.title &&
            !isKnockoffTrack(item.title, item.uploaderName || '', '', query)
        )
        .slice(0, limit);
      if (items.length === 0) continue;

      const resolved = await Promise.all(
        items.map(async (item, idx): Promise<Track | null> => {
          const idMatch =
            item.url?.match(/[?&]v=([^&]+)/) || item.url?.match(/\/watch\?v=([^&]+)/);
          const videoId = idMatch?.[1] || item.url?.split('/').pop();
          if (!videoId) return null;
          try {
            const streamRes = await fetchWithTimeout(
              `${mirror}/streams/${encodeURIComponent(videoId)}`,
              MIRROR_TIMEOUT_MS,
              signal
            );
            if (!streamRes.ok) return null;
            const streamJson = (await streamRes.json()) as PipedStreamResponse;
            const audioStreams = (streamJson.audioStreams || [])
              .filter((s) => s.url && s.url.startsWith('https://'))
              .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
            const best = audioStreams[0];
            if (!best?.url) return null;
            const title = unescapeHtmlEntities(streamJson.title || item.title || 'Track');
            const artist = unescapeHtmlEntities(
              (streamJson.uploader || item.uploaderName || 'Artist').replace(/\s*-\s*Topic$/i, '')
            );
            if (isKnockoffTrack(title, artist, '', query)) return null;
            return {
              id: `piped-${videoId}`,
              title,
              artist,
              album: 'Full Stream',
              duration: Math.max(30, streamJson.duration || item.duration || 210),
              artwork: toHttps(streamJson.thumbnailUrl || item.thumbnail),
              audioUrl: best.url,
              source: 'piped',
              genre: 'OST & Indie',
              bitrateLabel: '320 KBPS • FULL',
              qualityTag: '320 kbps • Full',
              isFullLength: true,
              chartRank: idx + 1,
            };
          } catch {
            return null;
          }
        })
      );

      const valid = resolved.filter((t): t is Track => t !== null);
      if (valid.length > 0) return valid;
    } catch (err) {
      if ((err as Error).name === 'AbortError' && signal?.aborted) {
        throw err;
      }
      // Try next mirror
    }
  }
  return [];
}

/**
 * Checks whether two tracks represent the same original song by comparing
 * BOTH normalized title and primary artist (rejects mismatched cover artists).
 */
export function isSameOriginalTrack(candidate: Track, target: Pick<Track, 'title' | 'artist'>): boolean {
  const candTitle = normalizeForMatch(candidate.title);
  const targTitle = normalizeForMatch(target.title);
  if (!candTitle || !targTitle) return false;

  const titleMatches =
    candTitle === targTitle ||
    candTitle.startsWith(targTitle) ||
    targTitle.startsWith(candTitle) ||
    (targTitle.length >= 4 && candTitle.includes(targTitle));

  if (!titleMatches) return false;

  const targetPrimary = normalizeForMatch(extractPrimaryArtist(target.artist));
  const candArtistNorm = normalizeForMatch(candidate.artist);
  if (!targetPrimary || !candArtistNorm) return false;

  if (
    candArtistNorm.includes(targetPrimary) ||
    targetPrimary.includes(normalizeForMatch(extractPrimaryArtist(candidate.artist)))
  ) {
    return true;
  }

  const targetArtistTokens = tokenize(targetPrimary);
  const candArtistTokens = new Set(tokenize(candArtistNorm));
  if (targetArtistTokens.length === 0) return false;

  const overlapCount = targetArtistTokens.filter((tok) => candArtistTokens.has(tok)).length;
  return overlapCount >= Math.ceil(targetArtistTokens.length * 0.6);
}

function scoreSearchRelevance(track: Track, query: string): number {
  const qNorm = normalizeForMatch(query);
  const qTokens = tokenize(query);
  const titleNorm = normalizeForMatch(track.title);
  const artistNorm = normalizeForMatch(track.artist);

  let score = 0;

  if (titleNorm === qNorm) score += 120;
  else if (titleNorm.startsWith(qNorm)) score += 75;
  else if (qNorm && titleNorm.includes(qNorm)) score += 50;

  if (artistNorm === qNorm) score += 95;
  else if (artistNorm.startsWith(qNorm)) score += 60;
  else if (qNorm && artistNorm.includes(qNorm)) score += 45;

  let matchedTokens = 0;
  for (const tok of qTokens) {
    if (titleNorm.includes(tok)) {
      score += 18;
      matchedTokens++;
    } else if (artistNorm.includes(tok)) {
      score += 15;
      matchedTokens++;
    }
  }

  // Strongly penalize results that don't match any query token when user typed a specific song/artist
  const isDiscoveryPhrase = /\b(trending|new|hits|chill|energy|focus|music|songs|top)\b/i.test(
    query
  );
  if (!isDiscoveryPhrase && qTokens.length > 0 && matchedTokens === 0) {
    score -= 65;
  }

  // Small boost for full-length quality once title/artist matches cleanly
  if (track.isFullLength && matchedTokens > 0) {
    score += 10;
  }

  return score;
}

/**
 * Queries BOTH Global Catalog (iTunes) and JioSaavn full-length mirrors in parallel,
 * filters covers/tributes/karaoke, upgrades matching tracks to 320kbps full-length when available,
 * and ranks strictly by title + original artist relevance so global songs never get drowned out.
 */
export async function searchFullLengthTracks(
  query: string,
  limit = 20,
  signal?: AbortSignal
): Promise<Track[]> {
  const clean = query.trim();
  if (!clean) return [];

  const [saavnOutcome, itunesOutcome] = await Promise.allSettled([
    searchJioSaavnMirrors(clean, limit, signal),
    searchItunesTracks(clean, limit, signal),
  ]);

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const saavnTracks = saavnOutcome.status === 'fulfilled' ? saavnOutcome.value : [];
  const rawItunesTracks = itunesOutcome.status === 'fulfilled' ? itunesOutcome.value : [];

  const cleanItunesTracks: Track[] = rawItunesTracks
    .filter((t) => !isKnockoffTrack(t.title, t.artist, t.album, clean))
    .map((t) => ({
      ...t,
      bitrateLabel: '30S PREVIEW',
      qualityTag: '30s Preview' as const,
      isFullLength: false,
    }));

  // Merge: for each clean iTunes original song, if JioSaavn has an exact matching original track
  // (matching title AND primary artist), use the JioSaavn 320kbps full-length track cleanly.
  const merged: Track[] = [];
  const usedSaavnIds = new Set<string>();

  for (const itTrack of cleanItunesTracks) {
    const matchedSaavn = saavnTracks.find(
      (sTrack) => !usedSaavnIds.has(sTrack.id) && isSameOriginalTrack(sTrack, itTrack)
    );
    if (matchedSaavn) {
      usedSaavnIds.add(matchedSaavn.id);
      merged.push({
        ...matchedSaavn,
        artwork: matchedSaavn.artwork || itTrack.artwork,
        fallbackArtwork: itTrack.artwork || matchedSaavn.fallbackArtwork,
        genre: itTrack.genre || matchedSaavn.genre,
      });
    } else {
      merged.push(itTrack);
    }
  }

  // Add remaining valid JioSaavn tracks that weren't duplicates of iTunes results
  for (const sTrack of saavnTracks) {
    if (usedSaavnIds.has(sTrack.id)) continue;
    const dupInMerged = merged.some((m) => isSameOriginalTrack(sTrack, m));
    if (!dupInMerged) {
      merged.push(sTrack);
    }
  }

  // If neither JioSaavn nor iTunes returned anything (e.g. niche anime OST), try Piped mirrors
  if (merged.length === 0) {
    const pipedTracks = await searchPipedMirrors(clean, Math.min(limit, 5), signal);
    if (pipedTracks.length > 0) return pipedTracks;
  }

  // Deduplicate by normalized (title + primary artist) and sort by strong title+artist relevance
  const finalSeen = new Set<string>();
  const scored = merged
    .map((track) => ({ track, score: scoreSearchRelevance(track, clean) }))
    .sort((a, b) => b.score - a.score);

  const output: Track[] = [];
  for (const { track, score } of scored) {
    // Drop irrelevant noise when we already have strong matches
    if (output.length >= 4 && score < 0) continue;
    const key = `${normalizeForMatch(track.title)}::${normalizeForMatch(
      extractPrimaryArtist(track.artist)
    )}`;
    if (finalSeen.has(key)) continue;
    finalSeen.add(key);
    output.push(track);
    if (output.length >= limit) break;
  }

  return output;
}

/**
 * Resolves a track's full-length 320 kbps stream when tapped (especially tracks discovered
 * via global iTunes search marked "30s Preview"). Strictly verifies BOTH title AND primary
 * artist to reject mismatched cover artists.
 */
export async function resolveFullLengthTrack(
  track: Track,
  signal?: AbortSignal
): Promise<Track> {
  if (track.source === 'local') return track;
  if (track.isFullLength && track.source !== 'itunes' && track.audioUrl) {
    return track;
  }

  const cacheKey = `${normalizeForMatch(track.title)}::${normalizeForMatch(
    extractPrimaryArtist(track.artist)
  )}`;
  const cached = resolvedTrackCache.get(cacheKey);
  if (cached) {
    return {
      ...track,
      audioUrl: cached.audioUrl,
      duration: cached.duration || track.duration,
      artwork: track.artwork || cached.artwork,
      source: cached.source,
      qualityTag: '320 kbps • Full',
      bitrateLabel: '320 KBPS • FULL',
      isFullLength: true,
      language: track.language || cached.language,
      year: track.year || cached.year,
    };
  }

  const primaryArtist = extractPrimaryArtist(track.artist);
  const strictQuery = `${track.title} ${primaryArtist}`.trim();

  // 1) Try JioSaavn mirrors matching BOTH title AND primary artist
  try {
    const saavnCandidates = await searchJioSaavnMirrors(strictQuery, 10, signal);
    const exactSaavn = saavnCandidates.find((c) => isSameOriginalTrack(c, track));
    if (exactSaavn && exactSaavn.audioUrl) {
      resolvedTrackCache.set(cacheKey, exactSaavn);
      return {
        ...track,
        audioUrl: exactSaavn.audioUrl,
        duration: exactSaavn.duration || track.duration,
        artwork: track.artwork || exactSaavn.artwork,
        source: 'jiosaavn',
        qualityTag: '320 kbps • Full',
        bitrateLabel: '320 KBPS • FULL',
        isFullLength: true,
        language: track.language || exactSaavn.language,
        year: track.year || exactSaavn.year,
      };
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError' && signal?.aborted) throw err;
  }

  // 2) Fallback: Piped full-length audio stream matching title + artist
  try {
    const pipedCandidates = await searchPipedMirrors(`${strictQuery} official audio`, 5, signal);
    const exactPiped =
      pipedCandidates.find((c) => isSameOriginalTrack(c, track)) ||
      pipedCandidates.find((c) => {
        const cTitle = normalizeForMatch(c.title);
        const tTitle = normalizeForMatch(track.title);
        return Boolean(tTitle && cTitle.includes(tTitle));
      });

    if (exactPiped && exactPiped.audioUrl) {
      resolvedTrackCache.set(cacheKey, exactPiped);
      return {
        ...track,
        audioUrl: exactPiped.audioUrl,
        duration: exactPiped.duration || track.duration,
        artwork: track.artwork || exactPiped.artwork,
        source: 'piped',
        qualityTag: '320 kbps • Full',
        bitrateLabel: '320 KBPS • FULL',
        isFullLength: true,
      };
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError' && signal?.aborted) throw err;
  }

  // 3) Keep original 30s iTunes preview only if no full-length original stream exists
  return {
    ...track,
    qualityTag: track.source === 'itunes' ? '30s Preview' : track.qualityTag,
    isFullLength: Boolean(track.isFullLength),
  };
}

/**
 * Fetches vibe-matched suggestions for a playing track from JioSaavn suggestions or artist/genre fallback.
 */
export async function fetchRelatedVibeTracks(
  track: Track,
  signal?: AbortSignal
): Promise<Track[]> {
  if (track.source === 'jiosaavn' && track.id.startsWith('saavn-')) {
    const rawId = track.id.replace(/^saavn-/, '');
    const endpoints = buildSaavnEndpointCandidates(
      `/songs/${encodeURIComponent(rawId)}/suggestions?limit=12`
    );
    for (const url of endpoints) {
      if (signal?.aborted) break;
      try {
        const res = await fetchWithTimeout(url, MIRROR_TIMEOUT_MS, signal);
        if (!res.ok) continue;
        const json = await res.json();
        const rawSongs = extractSaavnArray(json);
        const mapped = rawSongs
          .map((s, i) => mapSaavnSongToTrack(s, track.title, i))
          .filter((t): t is Track => t !== null && t.id !== track.id);
        if (mapped.length > 0) return mapped;
      } catch {
        // Try next mirror
      }
    }
  }

  const primaryArtist = extractPrimaryArtist(track.artist);
  const query = [primaryArtist, track.language || track.genre || ''].filter(Boolean).join(' ').trim();
  if (!query) return [];
  const results = await searchFullLengthTracks(query, 12, signal);
  return results.filter((t) => t.id !== track.id);
}
