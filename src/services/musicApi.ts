import type { AudioQuality, Track, TrackQualityTag } from '../types/music';
import { searchItunesTracks } from './itunesApi';
import { isValidYouTubeVideoId } from './youtubePlayer';

const MIRROR_TIMEOUT_MS = 8500;
const YOUTUBE_SEARCH_TIMEOUT_MS = 8500;
const MIRROR_COOLDOWN_MS = 3 * 60 * 1000;

export class SearchNetworkError extends Error {
  public readonly isRateLimited: boolean;

  constructor(message: string, isRateLimited = false) {
    super(message);
    this.name = 'SearchNetworkError';
    this.isRateLimited = isRateLimited;
  }
}

const failedMirrorUntil = new Map<string, number>();
const failedYouTubeVideoIds = new Set<string>();

function isMirrorCoolingDown(mirrorKey: string): boolean {
  const until = failedMirrorUntil.get(mirrorKey);
  if (!until) return false;
  if (Date.now() >= until) {
    failedMirrorUntil.delete(mirrorKey);
    return false;
  }
  return true;
}

function markMirrorFailed(mirrorKey: string, cooldownMs = MIRROR_COOLDOWN_MS): void {
  failedMirrorUntil.set(mirrorKey, Date.now() + cooldownMs);
}

function selectActiveMirrors(mirrors: string[]): string[] {
  const healthy = mirrors.filter((m) => !isMirrorCoolingDown(m));
  return healthy.length > 0 ? healthy : mirrors.slice(0, 1);
}

const UNAVAILABLE_YT_TITLE_RE = /^\s*(\[?(deleted|private)\s+video\]?|unavailable\s+video)\s*$/i;

const JIOSAAVN_MIRRORS = [
  'https://saavn.sumit.co/api',
  'https://jiosaavn-api-privatecvc2.vercel.app',
  'https://saavn.dev/api',
];

const INVIDIOUS_MIRRORS = [
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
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
  'remix',
  'mashup',
  'sped up',
  'lofi',
  'status',
  'whatsapp',
  'happy birthday',
  'birthday song',
  '8d',
  'ringtone',
  'bgm',
  'lullaby',
  'piano version',
  'nightcore',
  'slowed',
  'reverb',
  'reaction',
  'tutorial',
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

export function isYouTubeVideoFailed(videoId?: string | null): boolean {
  if (!videoId) return false;
  return failedYouTubeVideoIds.has(videoId.trim());
}

export function markYouTubeVideoFailed(videoId?: string | null): void {
  if (!videoId) return;
  const clean = videoId.trim();
  if (!clean) return;
  failedYouTubeVideoIds.add(clean);
  for (const [key, cached] of resolvedTrackCache.entries()) {
    if (cached.videoId === clean) {
      resolvedTrackCache.delete(key);
    }
  }
}

export function unescapeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : _;
    })
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : _;
    });
}

function toHttps(url?: string): string {
  if (!url) return '';
  if (url.startsWith('//')) return `https:${url}`;
  if (url.startsWith('http://')) return `https://${url.slice(7)}`;
  return url;
}

function normalizeForMatch(input: string): string {
  return unescapeHtmlEntities(input)
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(
      /\b(feat\.?|ft\.?|from|original|remastered|version|official|audio|video|mv|pv|lyrics?|topic|hd|4k)\b/gi,
      ' '
    )
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractPrimaryArtist(artist: string): string {
  return (
    artist
      .split(/,|&|feat\.?|ft\.?|×|x\b/i)[0]
      ?.replace(/\s*-\s*topic$/i, '')
      .trim() || artist.trim()
  );
}

function tokenize(text: string): string[] {
  return normalizeForMatch(text)
    .split(' ')
    .filter((w) => w.length > 1);
}

function uniqueTokens(tokens: string[]): string[] {
  return Array.from(new Set(tokens));
}

function isDiscoveryQuery(query: string): boolean {
  return /\b(trending|new music releases|new releases|top hits|top global|popular hits|chill acoustic|high energy|focus ambient|late night|daily discovery|music|songs|playlist|mix|sessions)\b/i.test(
    query
  );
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

function formatVerifiedSaavnQuality(rawQuality?: string): {
  qualityTag: TrackQualityTag;
  bitrateLabel: string;
} {
  const norm = (rawQuality || '').trim().toLowerCase();
  const known: Record<string, { qualityTag: TrackQualityTag; bitrateLabel: string }> = {
    '320kbps': { qualityTag: '320 kbps • Full', bitrateLabel: '320 KBPS • FULL' },
    '160kbps': { qualityTag: '160 kbps • Full', bitrateLabel: '160 KBPS • FULL' },
    '96kbps': { qualityTag: '96 kbps • Full', bitrateLabel: '96 KBPS • FULL' },
    '48kbps': { qualityTag: '48 kbps • Full', bitrateLabel: '48 KBPS • FULL' },
    '12kbps': { qualityTag: '12 kbps • Full', bitrateLabel: '12 KBPS • FULL' },
  };
  return known[norm] || { qualityTag: 'Full Stream', bitrateLabel: 'FULL STREAM' };
}

let preferredAudioQuality: AudioQuality = '320kbps';

export function setPreferredAudioQuality(quality: AudioQuality): void {
  preferredAudioQuality = quality;
}

export function getPreferredAudioQuality(): AudioQuality {
  return preferredAudioQuality;
}

export function pickBestDownloadVariant(
  variants?: RawMediaVariant[],
  quality: AudioQuality = preferredAudioQuality
): {
  url: string;
  qualityTag: TrackQualityTag;
  bitrateLabel: string;
} {
  if (!Array.isArray(variants) || variants.length === 0) {
    return { url: '', qualityTag: 'Full Stream', bitrateLabel: 'FULL STREAM' };
  }
  // JioSaavn streams max out at 320 kbps AAC/MP4; 'balanced' genuinely prefers 160 kbps to reduce buffering.
  const priority =
    quality === 'balanced'
      ? ['160kbps', '96kbps', '320kbps', '48kbps', '12kbps']
      : ['320kbps', '160kbps', '96kbps', '48kbps', '12kbps'];
  for (const q of priority) {
    const match = variants.find((v) => v.quality?.toLowerCase() === q && (v.url || v.link));
    if (match) {
      return {
        url: toHttps(match.url || match.link),
        ...formatVerifiedSaavnQuality(match.quality),
      };
    }
  }
  const last = variants[variants.length - 1];
  return {
    url: toHttps(last?.url || last?.link),
    ...formatVerifiedSaavnQuality(last?.quality),
  };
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
  const bestDownload = pickBestDownloadVariant(song.downloadUrl);
  const audioUrl = bestDownload.url;
  if (!title || !audioUrl) return null;

  const artist = extractSaavnArtist(song);
  const albumRaw =
    typeof song.album === 'string' ? song.album : song.album?.name || 'Single';
  const album = unescapeHtmlEntities(albumRaw).trim() || 'Single';

  if (isKnockoffTrack(title, artist, album, query)) return null;

  const parsedDuration = Number(song.duration);
  const duration = Number.isFinite(parsedDuration) && parsedDuration > 0 ? Math.round(parsedDuration) : 0;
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
    bitrateLabel: bestDownload.bitrateLabel,
    qualityTag: bestDownload.qualityTag,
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
  const allCandidates = buildSaavnEndpointCandidates(`/search/songs?query=${encoded}&limit=${limit}`);
  const activeOrigins = selectActiveMirrors(
    Array.from(new Set(allCandidates.map((u) => new URL(u).origin)))
  );
  const candidates = activeOrigins.flatMap((origin) =>
    allCandidates.filter((u) => new URL(u).origin === origin)
  );

  let anySucceeded = false;
  let rateLimited = false;

  for (const url of candidates) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const origin = new URL(url).origin;
    try {
      const res = await fetchWithTimeout(url, MIRROR_TIMEOUT_MS, signal);
      if (res.status === 429) {
        rateLimited = true;
        markMirrorFailed(origin);
        continue;
      }
      if (!res.ok) {
        if (res.status >= 500 || res.status === 404) markMirrorFailed(origin);
        continue;
      }
      const json = await res.json();
      anySucceeded = true;
      const rawSongs = extractSaavnArray(json);
      const tracks = rawSongs
        .map((song, idx) => mapSaavnSongToTrack(song, query, idx))
        .filter((t): t is Track => t !== null);
      if (tracks.length > 0) return tracks;
    } catch (err) {
      if ((err as Error).name === 'AbortError' && signal?.aborted) {
        throw err;
      }
      markMirrorFailed(origin);
    }
  }

  if (!anySucceeded) {
    throw new SearchNetworkError(
      rateLimited ? 'Music search rate limit reached.' : 'JioSaavn mirrors unreachable.',
      rateLimited
    );
  }
  return [];
}

// ---------- YouTube Multi-Source Search (Invidious + Piped + ytInitialData HTML parser) ----------

interface InvidiousSearchItem {
  type?: string;
  videoId?: string;
  title?: string;
  author?: string;
  lengthSeconds?: number;
  liveNow?: boolean;
  videoThumbnails?: Array<{ url?: string; width?: number }>;
}

interface PipedSearchItem {
  type?: string;
  url?: string;
  title?: string;
  uploaderName?: string;
  thumbnail?: string;
  duration?: number;
}

function cleanYouTubeTitleAndArtist(
  rawTitle: string,
  rawAuthor: string
): { title: string; artist: string } {
  const cleanTitle = unescapeHtmlEntities(rawTitle)
    .replace(/\s*\((official\s*(music\s*)?video|official\s*audio|lyric\s*video|lyrics|visualizer|hd|4k)\)/gi, '')
    .replace(/\s*\[(official\s*(music\s*)?video|official\s*audio|lyric\s*video|lyrics|visualizer|hd|4k)\]/gi, '')
    .trim();

  const cleanAuthor = unescapeHtmlEntities(rawAuthor)
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*VEVO$/i, '')
    .trim();

  return {
    title: cleanTitle || rawTitle.trim(),
    artist: cleanAuthor || 'YouTube Music',
  };
}

function buildYouTubeTrack(params: {
  videoId: string;
  rawTitle: string;
  rawAuthor: string;
  durationSeconds: number;
  artwork?: string;
  query: string;
  index: number;
}): Track | null {
  const { videoId, rawTitle, rawAuthor, durationSeconds, artwork, query, index } = params;
  const cleanVideoId = typeof videoId === 'string' ? videoId.trim() : '';
  if (!isValidYouTubeVideoId(cleanVideoId) || isYouTubeVideoFailed(cleanVideoId)) return null;
  if (!rawTitle || UNAVAILABLE_YT_TITLE_RE.test(rawTitle)) return null;
  if (durationSeconds > 0 && (durationSeconds < 45 || durationSeconds > 900)) {
    // Reject Shorts / tiny clips and multi-hour compilations unless specifically queried
    if (!/\b(mix|hour|playlist|full album)\b/i.test(query)) return null;
  }

  const { title, artist } = cleanYouTubeTitleAndArtist(rawTitle, rawAuthor);
  if (!title || isKnockoffTrack(title, artist, '', query)) return null;

  const hqThumb = `https://i.ytimg.com/vi/${cleanVideoId}/hqdefault.jpg`;
  const bestArtwork = toHttps(artwork) || hqThumb;

  return {
    id: `yt-${cleanVideoId}`,
    videoId: cleanVideoId,
    title,
    artist,
    album: 'YouTube Music',
    duration: Number.isFinite(durationSeconds) && durationSeconds > 0 ? Math.round(durationSeconds) : 0,
    artwork: bestArtwork,
    fallbackArtwork: hqThumb,
    audioUrl: '',
    source: 'youtube',
    genre: 'Full Stream',
    bitrateLabel: 'YOUTUBE • FULL',
    qualityTag: 'YouTube • Full',
    isFullLength: true,
    chartRank: index + 1,
    externalUrl: `https://www.youtube.com/watch?v=${cleanVideoId}`,
  };
}

async function searchInvidiousMirrors(
  query: string,
  limit: number,
  signal?: AbortSignal
): Promise<{ tracks: Track[]; succeeded: boolean; rateLimited: boolean }> {
  const encoded = encodeURIComponent(query);
  let succeeded = false;
  let rateLimited = false;

  for (const mirror of selectActiveMirrors(INVIDIOUS_MIRRORS)) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    try {
      const url = `${mirror}/api/v1/search?q=${encoded}&type=video`;
      const res = await fetchWithTimeout(url, YOUTUBE_SEARCH_TIMEOUT_MS, signal);
      if (res.status === 429) {
        rateLimited = true;
        markMirrorFailed(mirror);
        continue;
      }
      if (!res.ok) {
        markMirrorFailed(mirror);
        continue;
      }
      const items = (await res.json()) as InvidiousSearchItem[];
      if (!Array.isArray(items)) continue;
      succeeded = true;

      const tracks: Track[] = [];
      for (let i = 0; i < items.length && tracks.length < limit; i++) {
        const item = items[i];
        if (!item.videoId || !item.title || item.liveNow) continue;
        const thumbs = [...(item.videoThumbnails || [])].sort(
          (a, b) => (b.width || 0) - (a.width || 0)
        );
        const mapped = buildYouTubeTrack({
          videoId: item.videoId,
          rawTitle: item.title,
          rawAuthor: item.author || 'YouTube Music',
          durationSeconds: Number(item.lengthSeconds) || 0,
          artwork: thumbs[0]?.url,
          query,
          index: i,
        });
        if (mapped) tracks.push(mapped);
      }
      if (tracks.length > 0) return { tracks, succeeded: true, rateLimited };
    } catch (err) {
      if ((err as Error).name === 'AbortError' && signal?.aborted) throw err;
      markMirrorFailed(mirror);
    }
  }
  return { tracks: [], succeeded, rateLimited };
}

async function searchPipedYouTubeIds(
  query: string,
  limit: number,
  signal?: AbortSignal
): Promise<{ tracks: Track[]; succeeded: boolean; rateLimited: boolean }> {
  const encoded = encodeURIComponent(query);
  let succeeded = false;
  let rateLimited = false;

  for (const mirror of selectActiveMirrors(PIPED_MIRRORS)) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    let mirrorBroken = false;
    for (const filter of ['music_songs', 'videos']) {
      if (mirrorBroken) break;
      try {
        const url = `${mirror}/search?q=${encoded}&filter=${filter}`;
        const res = await fetchWithTimeout(url, YOUTUBE_SEARCH_TIMEOUT_MS, signal);
        if (res.status === 429) {
          rateLimited = true;
          markMirrorFailed(mirror);
          mirrorBroken = true;
          continue;
        }
        if (!res.ok) {
          markMirrorFailed(mirror);
          mirrorBroken = true;
          continue;
        }
        const data = (await res.json()) as { items?: PipedSearchItem[] };
        succeeded = true;
        const items = data.items || [];
        const tracks: Track[] = [];
        for (let i = 0; i < items.length && tracks.length < limit; i++) {
          const item = items[i];
          if (!item.url || !item.title) continue;
          const idMatch =
            item.url.match(/[?&]v=([a-zA-Z0-9_-]{11})/) ||
            item.url.match(/\/([a-zA-Z0-9_-]{11})$/);
          const videoId = idMatch?.[1];
          if (!isValidYouTubeVideoId(videoId)) continue;
          const mapped = buildYouTubeTrack({
            videoId,
            rawTitle: item.title,
            rawAuthor: item.uploaderName || 'YouTube Music',
            durationSeconds: Number(item.duration) || 0,
            artwork: item.thumbnail,
            query,
            index: i,
          });
          if (mapped) tracks.push(mapped);
        }
        if (tracks.length > 0) return { tracks, succeeded: true, rateLimited };
      } catch (err) {
        if ((err as Error).name === 'AbortError' && signal?.aborted) throw err;
        markMirrorFailed(mirror);
        mirrorBroken = true;
      }
    }
  }
  return { tracks: [], succeeded, rateLimited };
}

function parseDurationTextToSeconds(text?: string): number {
  if (!text) return 0;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number(p.replace(/[^\d]/g, '')));
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

function extractBalancedJsonObject(source: string, markerRegex: RegExp): unknown | null {
  const match = markerRegex.exec(source);
  if (!match) return null;
  const startIdx = source.indexOf('{', match.index);
  if (startIdx < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIdx; i < source.length; i++) {
    const ch = source[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        const jsonSlice = source.slice(startIdx, i + 1);
        try {
          return JSON.parse(jsonSlice);
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

interface RawYtVideoRenderer {
  videoId?: string;
  title?: {
    simpleText?: string;
    runs?: Array<{ text?: string }>;
  };
  ownerText?: { runs?: Array<{ text?: string }> };
  longBylineText?: { runs?: Array<{ text?: string }> };
  shortBylineText?: { runs?: Array<{ text?: string }> };
  lengthText?: { simpleText?: string };
  thumbnail?: { thumbnails?: Array<{ url?: string; width?: number }> };
}

function collectVideoRenderers(node: unknown, out: RawYtVideoRenderer[], limit = 30): void {
  if (!node || typeof node !== 'object' || out.length >= limit) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      collectVideoRenderers(item, out, limit);
      if (out.length >= limit) return;
    }
    return;
  }

  const record = node as Record<string, unknown>;
  if (record.videoRenderer && typeof record.videoRenderer === 'object') {
    out.push(record.videoRenderer as RawYtVideoRenderer);
    if (out.length >= limit) return;
  }

  for (const val of Object.values(record)) {
    if (val && typeof val === 'object') {
      collectVideoRenderers(val, out, limit);
      if (out.length >= limit) return;
    }
  }
}

async function searchYouTubeHtmlFallback(
  query: string,
  limit: number,
  signal?: AbortSignal
): Promise<{ tracks: Track[]; succeeded: boolean; rateLimited: boolean }> {
  const searchSuffix = /\b(audio|song|op|ed|ost|official)\b/i.test(query) ? '' : ' audio';
  const targetUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
    `${query}${searchSuffix}`
  )}`;
  const allProxyUrls = [
    `https://corsproxy.io/?url=${encodeURIComponent(targetUrl)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
  ];
  const activeOrigins = selectActiveMirrors(
    Array.from(new Set(allProxyUrls.map((u) => new URL(u).origin)))
  );
  const proxyUrls = activeOrigins.flatMap((origin) =>
    allProxyUrls.filter((u) => new URL(u).origin === origin)
  );

  let succeeded = false;
  let rateLimited = false;

  for (const proxyUrl of proxyUrls) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const origin = new URL(proxyUrl).origin;
    try {
      const res = await fetchWithTimeout(proxyUrl, YOUTUBE_SEARCH_TIMEOUT_MS, signal);
      if (res.status === 429) {
        rateLimited = true;
        markMirrorFailed(origin);
        continue;
      }
      if (!res.ok) {
        markMirrorFailed(origin);
        continue;
      }
      const html = await res.text();
      if (!html) continue;

      const parsed =
        extractBalancedJsonObject(html, /var\s+ytInitialData\s*=\s*/) ||
        extractBalancedJsonObject(html, /window\["ytInitialData"\]\s*=\s*/) ||
        extractBalancedJsonObject(html, /ytInitialData\s*=\s*/);

      if (!parsed) continue;
      succeeded = true;
      const renderers: RawYtVideoRenderer[] = [];
      collectVideoRenderers(parsed, renderers, limit + 10);

      const tracks: Track[] = [];
      const seenIds = new Set<string>();
      for (let i = 0; i < renderers.length && tracks.length < limit; i++) {
        const vr = renderers[i];
        const videoId = vr.videoId;
        if (!isValidYouTubeVideoId(videoId) || seenIds.has(videoId)) continue;
        seenIds.add(videoId);

        const rawTitle =
          vr.title?.simpleText ||
          vr.title?.runs?.map((r) => r.text || '').join('') ||
          '';
        const rawAuthor =
          vr.ownerText?.runs?.[0]?.text ||
          vr.longBylineText?.runs?.[0]?.text ||
          vr.shortBylineText?.runs?.[0]?.text ||
          'YouTube Music';
        const durSec = parseDurationTextToSeconds(vr.lengthText?.simpleText);
        // Skip livestreams (no lengthText)
        if (!vr.lengthText?.simpleText) continue;

        const thumbs = [...(vr.thumbnail?.thumbnails || [])].sort(
          (a, b) => (b.width || 0) - (a.width || 0)
        );
        const mapped = buildYouTubeTrack({
          videoId,
          rawTitle,
          rawAuthor,
          durationSeconds: durSec,
          artwork: thumbs[0]?.url,
          query,
          index: i,
        });
        if (mapped) tracks.push(mapped);
      }
      if (tracks.length > 0) return { tracks, succeeded: true, rateLimited };
    } catch (err) {
      if ((err as Error).name === 'AbortError' && signal?.aborted) throw err;
      markMirrorFailed(origin);
    }
  }
  return { tracks: [], succeeded, rateLimited };
}

async function searchYouTubeMultiSource(
  query: string,
  limit = 15,
  signal?: AbortSignal
): Promise<Track[]> {
  // Query JSON mirrors and CORS-proxied HTML parser in parallel so dead mirrors never block results
  const [invRes, pipedRes, htmlRes] = await Promise.allSettled([
    searchInvidiousMirrors(query, limit, signal),
    searchPipedYouTubeIds(query, limit, signal),
    searchYouTubeHtmlFallback(query, limit, signal),
  ]);

  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  const invData =
    invRes.status === 'fulfilled'
      ? invRes.value
      : { tracks: [], succeeded: false, rateLimited: false };
  const pipedData =
    pipedRes.status === 'fulfilled'
      ? pipedRes.value
      : { tracks: [], succeeded: false, rateLimited: false };
  const htmlData =
    htmlRes.status === 'fulfilled'
      ? htmlRes.value
      : { tracks: [], succeeded: false, rateLimited: false };

  const combined: Track[] = [];
  const seenVideoIds = new Set<string>();
  for (const t of [...invData.tracks, ...pipedData.tracks, ...htmlData.tracks]) {
    if (isValidYouTubeVideoId(t.videoId) && !isYouTubeVideoFailed(t.videoId) && !seenVideoIds.has(t.videoId)) {
      seenVideoIds.add(t.videoId);
      combined.push(t);
    }
  }

  if (combined.length > 0) {
    return combined.slice(0, limit);
  }

  if (!invData.succeeded && !pipedData.succeeded && !htmlData.succeeded) {
    const rateLimited = invData.rateLimited || pipedData.rateLimited || htmlData.rateLimited;
    throw new SearchNetworkError(
      rateLimited
        ? 'YouTube search quota or rate limit reached.'
        : 'YouTube search providers are currently unreachable.',
      rateLimited
    );
  }

  return [];
}

/**
 * Checks whether two tracks represent the same original song by comparing
 * BOTH normalized title and primary artist (rejects mismatched cover artists).
 */
function compactAlphaNum(text: string): string {
  return normalizeForMatch(text).replace(/\s+/g, '');
}

function splitArtistNames(artist: string): string[] {
  return artist
    .split(/,|&|feat\.?|ft\.?|×/i)
    .map((part) => part.replace(/\s*-\s*topic$/i, '').replace(/\s*vevo$/i, '').trim())
    .filter((part) => part.length > 1);
}

export function artistMatchesTarget(candidateArtist: string, targetArtist: string): boolean {
  const targetNames = splitArtistNames(targetArtist);
  const candNames = splitArtistNames(candidateArtist);
  if (targetNames.length === 0 || candNames.length === 0) return false;

  for (const tName of targetNames) {
    const tNorm = normalizeForMatch(tName);
    const tCompact = compactAlphaNum(tName);
    if (!tNorm || tCompact.length < 2) continue;

    for (const cName of candNames) {
      const cNorm = normalizeForMatch(cName);
      const cCompact = compactAlphaNum(cName);
      if (!cNorm) continue;

      if (cNorm === tNorm || (tCompact.length >= 4 && cCompact === tCompact)) {
        return true;
      }
      // Require word-boundary match so "Alok" does not match "Alok&SukhBir" or "Aloka"
      const boundaryRe = new RegExp(
        `(^|\\s)${tNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`,
        'i'
      );
      if (tNorm.length >= 3 && boundaryRe.test(cNorm)) {
        return true;
      }
    }
  }
  return false;
}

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
  const targetCompact = compactAlphaNum(extractPrimaryArtist(target.artist));
  const candArtistNorm = normalizeForMatch(candidate.artist);
  const candArtistCompact = compactAlphaNum(candidate.artist);
  if (!targetPrimary || !candArtistNorm) return false;

  const candArtistPrimary = normalizeForMatch(extractPrimaryArtist(candidate.artist));
  if (
    candArtistNorm.includes(targetPrimary) ||
    (candArtistPrimary.length > 0 && targetPrimary.includes(candArtistPrimary)) ||
    (targetCompact.length >= 4 &&
      (candArtistCompact.includes(targetCompact) ||
        (candArtistCompact.length >= 4 && targetCompact.includes(candArtistCompact))))
  ) {
    return true;
  }

  // Official label uploads on YouTube often put "Artist - Song Title" in the video title
  if (candidate.source === 'youtube') {
    const candTitleCompact = compactAlphaNum(candidate.title);
    if (
      candTitle.includes(targetPrimary) ||
      (targetCompact.length >= 4 && candTitleCompact.includes(targetCompact))
    ) {
      return true;
    }
  }

  const targetArtistTokens = tokenize(targetPrimary);
  const candArtistTokens = new Set(tokenize(candArtistNorm));
  if (targetArtistTokens.length === 0) return false;

  const overlapCount = targetArtistTokens.filter((tok) => candArtistTokens.has(tok)).length;
  return overlapCount >= Math.ceil(targetArtistTokens.length * 0.6);
}

interface RelevanceMetrics {
  score: number;
  matchedUniqueTokens: number;
  totalUniqueTokens: number;
  overlapRatio: number;
}

function evaluateTrackRelevance(track: Track, query: string): RelevanceMetrics {
  const qNorm = normalizeForMatch(query);
  const rawQTokens = tokenize(query);
  const qUnique = uniqueTokens(rawQTokens);
  const titleNorm = normalizeForMatch(track.title);
  const artistNorm = normalizeForMatch(track.artist);
  const combinedNorm = `${titleNorm} ${artistNorm}`.trim();
  const titleWordSet = new Set(tokenize(track.title));
  const combinedWordSet = new Set(tokenize(combinedNorm));

  let score = 0;

  if (qNorm) {
    if (titleNorm === qNorm) score += 220;
    else if (titleNorm.startsWith(qNorm)) score += 155;
    else if (titleNorm.includes(qNorm)) score += 120;

    if (artistNorm === qNorm) score += 110;
    else if (artistNorm.startsWith(qNorm)) score += 75;
    else if (artistNorm.includes(qNorm)) score += 50;
  }

  // Exact repeated-word occurrence bonus (e.g. "Yowa Yowa Sensei" over "Yowa Sensei")
  if (rawQTokens.length >= 2) {
    let rawMatches = 0;
    const titleWords = tokenize(track.title);
    const poolWords = [...titleWords, ...tokenize(track.artist)];
    for (const tok of rawQTokens) {
      const idx = poolWords.findIndex((w) => w === tok || w.includes(tok));
      if (idx >= 0) {
        rawMatches++;
        poolWords.splice(idx, 1);
      }
    }
    score += rawMatches * 24;
  }

  let matchedUniqueTokens = 0;
  for (const tok of qUnique) {
    const exactTitleWord = titleWordSet.has(tok);
    const exactCombinedWord = combinedWordSet.has(tok);
    const subTitle = titleNorm.includes(tok);
    const subArtist = artistNorm.includes(tok);

    if (exactTitleWord) {
      score += 40;
      matchedUniqueTokens++;
    } else if (exactCombinedWord) {
      score += 34;
      matchedUniqueTokens++;
    } else if (subTitle) {
      score += 24;
      matchedUniqueTokens++;
    } else if (subArtist) {
      score += 20;
      matchedUniqueTokens++;
    }
  }

  const totalUniqueTokens = qUnique.length;
  const overlapRatio = totalUniqueTokens > 0 ? matchedUniqueTokens / totalUniqueTokens : 1;

  // Exponential boost for full/near-full multi-word query coverage so 1-word partial matches never outrank
  if (totalUniqueTokens >= 2) {
    score += Math.round(Math.pow(overlapRatio, 2) * 140);
  }

  const discovery = isDiscoveryQuery(query);
  if (!discovery && totalUniqueTokens >= 2 && matchedUniqueTokens <= 1) {
    // Heavy penalty for single-word partial matches like "Sensei Gambheera" on a multi-word query
    score -= 160;
  } else if (!discovery && totalUniqueTokens > 0 && matchedUniqueTokens === 0) {
    score -= 220;
  }

  // Prefer full-length streams cleanly over 30s previews when relevance matches
  if (track.isFullLength && matchedUniqueTokens > 0) {
    score += track.source === 'jiosaavn' ? 28 : 24;
  } else if (track.source === 'itunes') {
    score -= 35;
  }

  return {
    score,
    matchedUniqueTokens,
    totalUniqueTokens,
    overlapRatio,
  };
}

/**
 * Multi-Source Global Search: queries JioSaavn 320kbps mirrors, YouTube (Invidious + Piped +
 * CORS-proxied ytInitialData HTML fallback), and iTunes global metadata in parallel.
 * Enforces strict multi-word relevance scoring and prioritizes full-length tracks over 30s previews.
 */
export async function searchFullLengthTracks(
  query: string,
  limit = 20,
  signal?: AbortSignal
): Promise<Track[]> {
  const clean = query.trim();
  if (!clean) return [];

  const [saavnOutcome, youtubeOutcome, itunesOutcome] = await Promise.allSettled([
    searchJioSaavnMirrors(clean, limit, signal),
    searchYouTubeMultiSource(clean, Math.min(limit, 15), signal),
    searchItunesTracks(clean, limit, signal),
  ]);

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const allFailed =
    saavnOutcome.status === 'rejected' &&
    youtubeOutcome.status === 'rejected' &&
    itunesOutcome.status === 'rejected';

  if (allFailed) {
    const rateLimited = [saavnOutcome, youtubeOutcome, itunesOutcome].some(
      (outcome) =>
        outcome.status === 'rejected' &&
        outcome.reason instanceof SearchNetworkError &&
        outcome.reason.isRateLimited
    );
    throw new SearchNetworkError(
      rateLimited
        ? 'Search is temporarily rate-limited. Please try again in a moment.'
        : 'Unable to reach music search servers. Check your connection and try again.',
      rateLimited
    );
  }

  const saavnTracks = saavnOutcome.status === 'fulfilled' ? saavnOutcome.value : [];
  const youtubeTracks = youtubeOutcome.status === 'fulfilled' ? youtubeOutcome.value : [];
  const rawItunesTracks = itunesOutcome.status === 'fulfilled' ? itunesOutcome.value : [];

  const cleanItunesTracks: Track[] = rawItunesTracks
    .filter((t) => !isKnockoffTrack(t.title, t.artist, t.album, clean))
    .map((t) => ({
      ...t,
      bitrateLabel: '30S PREVIEW',
      qualityTag: '30s Preview' as const,
      isFullLength: false,
    }));

  // Build candidate pool: full-length JioSaavn + full-length YouTube first
  const candidates: Track[] = [...saavnTracks];
  for (const ytTrack of youtubeTracks) {
    const dupSaavn = candidates.some((s) => isSameOriginalTrack(ytTrack, s));
    if (!dupSaavn) {
      candidates.push(ytTrack);
    }
  }

  // Enrich matching full-length tracks with crisp iTunes artwork/genre if missing,
  // and only include 30s iTunes previews if no full-length candidates match cleanly.
  const remainingItunes: Track[] = [];
  for (const itTrack of cleanItunesTracks) {
    const matchingFull = candidates.find((c) => isSameOriginalTrack(c, itTrack));
    if (matchingFull) {
      if (!matchingFull.artwork && itTrack.artwork) {
        matchingFull.artwork = itTrack.artwork;
      }
      if (!matchingFull.fallbackArtwork && itTrack.artwork) {
        matchingFull.fallbackArtwork = itTrack.artwork;
      }
    } else {
      remainingItunes.push(itTrack);
    }
  }

  // Score all full-length candidates strictly
  const discovery = isDiscoveryQuery(clean);
  const fullScored = candidates.map((track) => ({
    track,
    metrics: evaluateTrackRelevance(track, clean),
  }));

  const maxFullMatched = fullScored.reduce(
    (max, item) => Math.max(max, item.metrics.matchedUniqueTokens),
    0
  );
  const totalUnique = fullScored[0]?.metrics.totalUniqueTokens ?? uniqueTokens(tokenize(clean)).length;

  // Hard filter on full-length candidates so unrelated tracks never leak on zero-match queries
  const filteredFull = fullScored.filter(({ metrics }) => {
    if (discovery) return true;
    if (totalUnique >= 2 && maxFullMatched >= 2) {
      const minRequired = totalUnique >= 3 ? Math.ceil(totalUnique * 0.6) : 2;
      return metrics.matchedUniqueTokens >= minRequired;
    }
    if (totalUnique >= 1) {
      return metrics.matchedUniqueTokens >= 1;
    }
    return true;
  });

  // Never surface 30s iTunes previews as primary search results if we have full-length matches
  const useOnlyFullLength = filteredFull.length > 0;
  const poolToRank = useOnlyFullLength
    ? filteredFull
    : remainingItunes
        .map((track) => ({ track, metrics: evaluateTrackRelevance(track, clean) }))
        .filter(({ metrics }) => {
          if (discovery) return true;
          if (metrics.totalUniqueTokens >= 2) {
            return metrics.matchedUniqueTokens >= Math.min(2, metrics.totalUniqueTokens);
          }
          if (metrics.totalUniqueTokens >= 1) {
            return metrics.matchedUniqueTokens >= 1;
          }
          return true;
        });

  const sorted = [...poolToRank].sort((a, b) => b.metrics.score - a.metrics.score);

  const finalSeen = new Set<string>();
  const output: Track[] = [];
  for (const { track } of sorted) {
    const key =
      track.source === 'youtube' && track.videoId
        ? `yt-${track.videoId}`
        : `${normalizeForMatch(track.title)}::${normalizeForMatch(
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
 * Resolves a track's full-length playback source when tapped (upgrading 30s previews to
 * JioSaavn 320 kbps or official YouTube full-length videoId). Strictly verifies title & relevance.
 */
export async function resolveFullLengthTrack(
  track: Track,
  signal?: AbortSignal
): Promise<Track> {
  if (track.source === 'local') return track;
  if (track.source === 'youtube' && isValidYouTubeVideoId(track.videoId) && !isYouTubeVideoFailed(track.videoId)) {
    return {
      ...track,
      qualityTag: 'YouTube • Full',
      bitrateLabel: 'YOUTUBE • FULL',
      isFullLength: true,
    };
  }
  if (track.isFullLength && track.source !== 'itunes' && track.audioUrl) {
    return track;
  }

  const cacheKey = `${normalizeForMatch(track.title)}::${normalizeForMatch(
    extractPrimaryArtist(track.artist)
  )}`;
  const cached = resolvedTrackCache.get(cacheKey);
  if (cached && (cached.source !== 'youtube' || (isValidYouTubeVideoId(cached.videoId) && !isYouTubeVideoFailed(cached.videoId)))) {
    return {
      ...track,
      videoId: cached.videoId,
      audioUrl: cached.audioUrl,
      duration: cached.duration || track.duration,
      artwork: track.artwork || cached.artwork,
      source: cached.source,
      qualityTag: cached.source === 'youtube' ? 'YouTube • Full' : cached.qualityTag || 'Full Stream',
      bitrateLabel: cached.source === 'youtube' ? 'YOUTUBE • FULL' : cached.bitrateLabel || 'FULL STREAM',
      isFullLength: true,
      language: track.language || cached.language,
      year: track.year || cached.year,
    };
  }

  const primaryArtist = extractPrimaryArtist(track.artist);
  const cleanTitle = track.title.replace(/\s*\([^)]*\)/g, '').replace(/\s*\[[^\]]*\]/g, '').trim() || track.title;
  const strictQuery = `${cleanTitle} ${primaryArtist}`.trim();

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
        qualityTag: exactSaavn.qualityTag || 'Full Stream',
        bitrateLabel: exactSaavn.bitrateLabel || 'FULL STREAM',
        isFullLength: true,
        language: track.language || exactSaavn.language,
        year: track.year || exactSaavn.year,
      };
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError' && signal?.aborted) throw err;
  }

  // 2) Fallback: YouTube full-length track strictly matching BOTH title and primary artist
  // (never pair an unrelated YouTube video with another song's artwork/metadata)
  try {
    const ytCandidates = await searchYouTubeMultiSource(`${strictQuery} official audio`, 6, signal);
    const exactYt = ytCandidates.find(
      (c) =>
        isValidYouTubeVideoId(c.videoId) &&
        !isYouTubeVideoFailed(c.videoId) &&
        isSameOriginalTrack(c, track)
    );

    if (exactYt && exactYt.videoId) {
      resolvedTrackCache.set(cacheKey, exactYt);
      return {
        ...track,
        videoId: exactYt.videoId,
        audioUrl: '',
        duration: exactYt.duration || track.duration,
        artwork: track.artwork || exactYt.artwork,
        source: 'youtube',
        qualityTag: 'YouTube • Full',
        bitrateLabel: 'YOUTUBE • FULL',
        isFullLength: true,
        externalUrl: exactYt.externalUrl,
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
 * Fetches vibe-matched suggestions for a playing track from JioSaavn suggestions or multi-source search.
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

  const artists = splitArtistNames(track.artist).filter((a) => !/^youtube music$/i.test(a));
  const query =
    artists.length >= 2
      ? `${artists[0]} ${artists[1]}`.trim()
      : artists[0]
        ? `${artists[0]} official songs`.trim()
        : normalizeForMatch(track.title).split(' ').slice(0, 3).join(' ');
  if (!query) return [];
  try {
    const results = await searchFullLengthTracks(query, 16, signal);
    const valid = results.filter(
      (t) =>
        t.id !== track.id &&
        normalizeForMatch(t.title) !== normalizeForMatch(track.title) &&
        (t.source !== 'youtube' || (isValidYouTubeVideoId(t.videoId) && !isYouTubeVideoFailed(t.videoId)))
    );

    // Strictly prefer tracks whose ARTIST actually matches the playing track's artist(s)
    // so searching "Alok" never queues "Happy Birthday Alok" by unrelated singers.
    const artistMatched =
      artists.length > 0
        ? valid.filter((t) => artistMatchesTarget(t.artist, track.artist))
        : valid;

    const fullLengthMatched = artistMatched.filter((t) => t.isFullLength);
    if (fullLengthMatched.length > 0) return fullLengthMatched.slice(0, 10);
    if (artistMatched.length > 0) return artistMatched.slice(0, 10);

    // Secondary attempt: if multi-artist query returned nothing, try second artist (e.g. Alan Walker)
    if (artists.length >= 2) {
      const secondaryResults = await searchFullLengthTracks(`${artists[1]} official songs`, 12, signal);
      const secondaryMatched = secondaryResults.filter(
        (t) =>
          t.id !== track.id &&
          t.isFullLength &&
          artistMatchesTarget(t.artist, artists[1]) &&
          (t.source !== 'youtube' || (isValidYouTubeVideoId(t.videoId) && !isYouTubeVideoFailed(t.videoId)))
      );
      if (secondaryMatched.length > 0) return secondaryMatched.slice(0, 10);
    }

    return [];
  } catch (err) {
    if ((err as Error).name === 'AbortError' && signal?.aborted) throw err;
    return [];
  }
}
