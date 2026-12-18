import type { LyricLine } from '../types/music';

interface LrcLibResponse {
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

const lyricsCache = new Map<string, LyricLine[]>();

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
      lines.push({
        time: mins * 60 + secs + frac,
        text,
      });
    }
  }

  return lines.sort((a, b) => a.time - b.time);
}

function buildPlainFallbackLines(plain: string, duration = 30): LyricLine[] {
  const rows = plain
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean);
  if (rows.length === 0) return [];
  const step = Math.max(2.2, Math.min(4.5, duration / Math.max(1, rows.length)));
  return rows.map((text, idx) => ({
    time: idx * step,
    text,
  }));
}

export function getAmbientLyricsFallback(title: string, artist: string): LyricLine[] {
  return [
    { time: 0, text: `${title} — ${artist}` },
    { time: 3.5, text: 'Soft moonlight drifting across quiet glass' },
    { time: 7.5, text: 'Every frequency fades into pure sound' },
    { time: 11.5, text: 'Sakura petals falling in slow motion' },
    { time: 15.5, text: 'Hold this moment inside the midnight pulse' },
    { time: 19.5, text: 'Zero noise, only clear harmony remaining' },
    { time: 24, text: 'Breathe in the stillness between every beat' },
  ];
}

export async function fetchSyncedLyrics(
  title: string,
  artist: string,
  duration = 30,
  signal?: AbortSignal
): Promise<LyricLine[]> {
  const cacheKey = `${title.toLowerCase()}::${artist.toLowerCase()}`;
  const cached = lyricsCache.get(cacheKey);
  if (cached) return cached;

  try {
    const cleanTitle = title.replace(/\s*\([^)]*\)/g, '').trim();
    const cleanArtist = artist.split(/,|&|ft\.|feat\./i)[0].trim();

    const exactUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(cleanArtist)}`;
    const res = await fetch(exactUrl, { signal });

    if (res.ok) {
      const data = (await res.json()) as LrcLibResponse;
      if (data.syncedLyrics) {
        const parsed = parseLrc(data.syncedLyrics);
        if (parsed.length > 0) {
          lyricsCache.set(cacheKey, parsed);
          return parsed;
        }
      }
      if (data.plainLyrics) {
        const plainLines = buildPlainFallbackLines(data.plainLyrics, duration);
        if (plainLines.length > 0) {
          lyricsCache.set(cacheKey, plainLines);
          return plainLines;
        }
      }
    }

    // Fallback search endpoint on LRCLIB
    const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`)}`;
    const searchRes = await fetch(searchUrl, { signal });
    if (searchRes.ok) {
      const items = (await searchRes.json()) as LrcLibResponse[];
      const withSynced = items.find((i) => i.syncedLyrics);
      if (withSynced?.syncedLyrics) {
        const parsed = parseLrc(withSynced.syncedLyrics);
        if (parsed.length > 0) {
          lyricsCache.set(cacheKey, parsed);
          return parsed;
        }
      }
      const withPlain = items.find((i) => i.plainLyrics);
      if (withPlain?.plainLyrics) {
        const plainLines = buildPlainFallbackLines(withPlain.plainLyrics, duration);
        if (plainLines.length > 0) {
          lyricsCache.set(cacheKey, plainLines);
          return plainLines;
        }
      }
    }
  } catch {
    // Fail gracefully to fallback lines
  }

  return getAmbientLyricsFallback(title, artist);
}
