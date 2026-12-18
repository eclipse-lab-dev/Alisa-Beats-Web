import type { Track } from '../types/music';
import { searchItunesTracks } from './itunesApi';

const MIRROR_TIMEOUT_MS = 4500;

const JIOSAAVN_MIRRORS = [
  'https://saavn.sumit.co/api',
  'https://jiosaavn-api-privatecvc2.vercel.app',
  'https://saavn.dev/api',
];

const PIPED_MIRRORS = [
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.adminforge.de',
];

const KNOCKOFF_KEYWORDS = ['karaoke', 'instrumental', 'ringtone', '8d', 'bgm'];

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

function isKnockoffTitle(title: string, query: string): boolean {
  const lowerTitle = title.toLowerCase();
  const lowerQuery = query.toLowerCase();
  return KNOCKOFF_KEYWORDS.some((kw) => {
    if (lowerQuery.includes(kw)) return false;
    return new RegExp(`\\b${kw}\\b`, 'i').test(lowerTitle);
  });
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
  if (isKnockoffTitle(title, query)) return null;

  const artist = extractSaavnArtist(song);
  const albumRaw =
    typeof song.album === 'string' ? song.album : song.album?.name || 'Single';
  const album = unescapeHtmlEntities(albumRaw).trim() || 'Single';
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
  for (const base of JIOSAAVN_MIRRORS) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const url = `${base}/search/songs?query=${encoded}&limit=${limit}`;
      const res = await fetchWithTimeout(url, MIRROR_TIMEOUT_MS, signal);
      if (!res.ok) continue;
      const json = await res.json();
      const rawSongs = extractSaavnArray(json);
      const tracks = rawSongs
        .map((song, idx) => mapSaavnSongToTrack(song, query, idx))
        .filter((t): t is Track => Boolean(t));
      if (tracks.length > 0) return tracks;
    } catch (err) {
      if ((err as Error).name === 'AbortError' && signal?.aborted) {
        throw err;
      }
      // Try next mirror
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
  limit = 6,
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
        .filter((item) => item.url && item.title && !isKnockoffTitle(item.title, query))
        .slice(0, limit);
      if (items.length === 0) continue;

      const resolved = await Promise.all(
        items.map(async (item, idx): Promise<Track | null> => {
          const idMatch = item.url?.match(/[?&]v=([^&]+)/) || item.url?.match(/\/watch\?v=([^&]+)/);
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

      const valid = resolved.filter((t): t is Track => Boolean(t));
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
 * Primary full-length music search:
 * 1) JioSaavn CORS-enabled mirrors (320kbps full-length)
 * 2) Piped API mirrors (full-length fallback for anime OST / niche tracks)
 * 3) iTunes 30s preview (strictly last resort)
 */
export async function searchFullLengthTracks(
  query: string,
  limit = 20,
  signal?: AbortSignal
): Promise<Track[]> {
  const clean = query.trim();
  if (!clean) return [];

  const saavnTracks = await searchJioSaavnMirrors(clean, limit, signal);
  if (saavnTracks.length > 0) {
    return saavnTracks;
  }

  const pipedTracks = await searchPipedMirrors(clean, Math.min(limit, 6), signal);
  if (pipedTracks.length > 0) {
    return pipedTracks;
  }

  const itunesFallback = await searchItunesTracks(clean, limit, signal);
  return itunesFallback.map((t) => ({
    ...t,
    bitrateLabel: '30S PREVIEW',
    qualityTag: '30s Preview',
    isFullLength: false,
  }));
}

/**
 * Fetches vibe-matched suggestions for a playing track from JioSaavn suggestions or artist/language fallback.
 */
export async function fetchRelatedVibeTracks(
  track: Track,
  signal?: AbortSignal
): Promise<Track[]> {
  if (track.source === 'jiosaavn' && track.id.startsWith('saavn-')) {
    const rawId = track.id.replace(/^saavn-/, '');
    for (const base of JIOSAAVN_MIRRORS) {
      if (signal?.aborted) break;
      try {
        const res = await fetchWithTimeout(
          `${base}/songs/${encodeURIComponent(rawId)}/suggestions?limit=12`,
          MIRROR_TIMEOUT_MS,
          signal
        );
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

  const primaryArtist = track.artist.split(/,|&|ft\.|feat\./i)[0]?.trim() || '';
  const query = [primaryArtist, track.language || track.genre || ''].filter(Boolean).join(' ').trim();
  if (!query) return [];
  const results = await searchFullLengthTracks(query, 14, signal);
  return results.filter((t) => t.id !== track.id);
}
