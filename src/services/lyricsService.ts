import type { LyricLine } from '../types/music';

interface LrcLibResponse {
  id?: number;
  trackName?: string;
  artistName?: string;
  duration?: number;
  instrumental?: boolean;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

export type LyricsStatus = 'synced' | 'plain' | 'unavailable' | 'error';

export interface LyricsResult {
  lines: LyricLine[];
  isSynced: boolean;
  status: LyricsStatus;
  errorMessage?: string;
}

const LYRICS_TIMEOUT_MS = 8000;
const lyricsCache = new Map<string, LyricsResult>();

function normalizeLyricsText(input: string): string {
  return input
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(feat\.?|ft\.?|official|audio|video|lyrics?|remastered|version|from|topic)\b/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeLyricsMeta(input: string): string[] {
  return normalizeLyricsText(input)
    .split(' ')
    .filter((tok) => tok.length > 1);
}

function extractPrimaryArtist(artist: string): string {
  return (
    artist
      .split(/,|&|feat\.?|ft\.?|×|x\b/i)[0]
      ?.replace(/\s*-\s*topic$/i, '')
      .trim() || artist.trim()
  );
}

export function isMatchingLyricsCandidate(
  candidate: Pick<LrcLibResponse, 'trackName' | 'artistName' | 'duration'>,
  targetTitle: string,
  targetArtist: string,
  targetDuration = 0
): boolean {
  const candTitle = normalizeLyricsText(candidate.trackName || '');
  const targTitle = normalizeLyricsText(targetTitle);
  if (!candTitle || !targTitle) return false;

  const titleDirectMatch =
    candTitle === targTitle ||
    candTitle.startsWith(targTitle) ||
    targTitle.startsWith(candTitle) ||
    (targTitle.length >= 4 && candTitle.includes(targTitle));

  if (!titleDirectMatch) {
    const targTokens = tokenizeLyricsMeta(targTitle);
    const candTokens = new Set(tokenizeLyricsMeta(candTitle));
    if (targTokens.length === 0) return false;
    const overlap = targTokens.filter((t) => candTokens.has(t)).length;
    if (overlap / targTokens.length < 0.75) return false;
  }

  const targArtistPrimary = normalizeLyricsText(extractPrimaryArtist(targetArtist));
  const candArtist = normalizeLyricsText(candidate.artistName || '');
  if (!targArtistPrimary || !candArtist) return false;

  const candArtistPrimary = normalizeLyricsText(extractPrimaryArtist(candidate.artistName || ''));
  const artistDirectMatch =
    candArtist.includes(targArtistPrimary) ||
    (candArtistPrimary.length > 0 && targArtistPrimary.includes(candArtistPrimary));

  if (!artistDirectMatch) {
    const targArtistTokens = tokenizeLyricsMeta(targArtistPrimary);
    const candArtistTokens = new Set(tokenizeLyricsMeta(candArtist));
    if (targArtistTokens.length === 0) return false;
    const overlap = targArtistTokens.filter((t) => candArtistTokens.has(t)).length;
    if (overlap < Math.ceil(targArtistTokens.length * 0.6)) return false;
  }

  // Reject wildly different durations when both are full-length (> 45s)
  if (
    targetDuration > 45 &&
    typeof candidate.duration === 'number' &&
    candidate.duration > 45 &&
    Math.abs(candidate.duration - targetDuration) > 45
  ) {
    return false;
  }

  return true;
}

export function parseLrc(lrcText: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const rows = lrcText.split(/\r?\n/);
  const timestampRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const row of rows) {
    const matches = [...row.matchAll(timestampRegex)];
    if (matches.length === 0) continue;
    const text = row.replace(timestampRegex, '').trim();
    if (!text) continue;

    for (const m of matches) {
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      const msRaw = m[3] || '0';
      const frac = parseInt(msRaw.padEnd(3, '0').slice(0, 3), 10) / 1000;
      const time = mins * 60 + secs + frac;
      if (Number.isFinite(time) && time >= 0) {
        lines.push({ time, text });
      }
    }
  }

  return lines.sort((a, b) => a.time - b.time);
}

export function parsePlainLyrics(plain: string): LyricLine[] {
  return plain
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean)
    .map((text) => ({ time: -1, text }));
}

async function fetchLyricsWithTimeout(url: string, externalSignal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LYRICS_TIMEOUT_MS);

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

function buildResultFromItem(item: LrcLibResponse): LyricsResult | null {
  if (item.instrumental) {
    return { lines: [], isSynced: false, status: 'unavailable' };
  }
  if (item.syncedLyrics) {
    const parsed = parseLrc(item.syncedLyrics);
    if (parsed.length > 0) {
      return { lines: parsed, isSynced: true, status: 'synced' };
    }
  }
  if (item.plainLyrics) {
    const plainLines = parsePlainLyrics(item.plainLyrics);
    if (plainLines.length > 0) {
      return { lines: plainLines, isSynced: false, status: 'plain' };
    }
  }
  return null;
}

export async function fetchSyncedLyrics(
  title: string,
  artist: string,
  duration = 0,
  signal?: AbortSignal
): Promise<LyricsResult> {
  const cleanTitle = title.replace(/\s*\([^)]*\)/g, '').replace(/\s*\[[^\]]*\]/g, '').trim();
  const cleanArtist = extractPrimaryArtist(artist);

  if (!cleanTitle || !cleanArtist) {
    return { lines: [], isSynced: false, status: 'unavailable' };
  }

  const durationBucket = duration > 45 ? String(Math.round(duration / 30)) : '0';
  const cacheKey = `${normalizeLyricsText(cleanTitle)}::${normalizeLyricsText(cleanArtist)}::${durationBucket}`;
  const cached = lyricsCache.get(cacheKey);
  if (cached) return cached;

  let sawNetworkError = false;
  let sawRateLimit = false;

  try {
    const exactUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(
      cleanTitle
    )}&artist_name=${encodeURIComponent(cleanArtist)}`;
    const res = await fetchLyricsWithTimeout(exactUrl, signal);

    if (res.status === 429) {
      sawRateLimit = true;
    } else if (res.status >= 500) {
      sawNetworkError = true;
    } else if (res.ok) {
      const data = (await res.json()) as LrcLibResponse;
      if (
        Boolean(data.trackName) &&
        Boolean(data.artistName) &&
        isMatchingLyricsCandidate(data, cleanTitle, cleanArtist, duration)
      ) {
        const built = buildResultFromItem(data);
        if (built) {
          lyricsCache.set(cacheKey, built);
          return built;
        }
      }
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError' && signal?.aborted) {
      throw err;
    }
    sawNetworkError = true;
  }

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  try {
    const searchUrl = `https://lrclib.net/api/search?track_name=${encodeURIComponent(
      cleanTitle
    )}&artist_name=${encodeURIComponent(cleanArtist)}`;
    const searchRes = await fetchLyricsWithTimeout(searchUrl, signal);

    if (searchRes.status === 429) {
      sawRateLimit = true;
    } else if (searchRes.status >= 500) {
      sawNetworkError = true;
    } else if (searchRes.ok) {
      const items = (await searchRes.json()) as LrcLibResponse[];
      if (Array.isArray(items)) {
        const verified = items.filter((item) =>
          isMatchingLyricsCandidate(item, cleanTitle, cleanArtist, duration)
        );
        const withSynced = verified.find((i) => Boolean(i.syncedLyrics) && !i.instrumental);
        if (withSynced) {
          const built = buildResultFromItem(withSynced);
          if (built) {
            lyricsCache.set(cacheKey, built);
            return built;
          }
        }
        const withPlain = verified.find((i) => Boolean(i.plainLyrics) && !i.instrumental);
        if (withPlain) {
          const built = buildResultFromItem(withPlain);
          if (built) {
            lyricsCache.set(cacheKey, built);
            return built;
          }
        }
      }
      const unavailable: LyricsResult = { lines: [], isSynced: false, status: 'unavailable' };
      lyricsCache.set(cacheKey, unavailable);
      return unavailable;
    }
  } catch (err) {
    if ((err as Error).name === 'AbortError' && signal?.aborted) {
      throw err;
    }
    sawNetworkError = true;
  }

  if (sawRateLimit) {
    return {
      lines: [],
      isSynced: false,
      status: 'error',
      errorMessage: 'Lyrics service is temporarily rate-limited. Please try again shortly.',
    };
  }

  if (sawNetworkError) {
    return {
      lines: [],
      isSynced: false,
      status: 'error',
      errorMessage: 'Unable to reach lyrics service. Check your connection.',
    };
  }

  const unavailable: LyricsResult = { lines: [], isSynced: false, status: 'unavailable' };
  lyricsCache.set(cacheKey, unavailable);
  return unavailable;
}
