import type { Track } from '../types/music';

interface ITunesResult {
  trackId: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  trackTimeMillis?: number;
  artworkUrl100?: string;
  previewUrl?: string;
  primaryGenreName?: string;
  trackViewUrl?: string;
}

interface ITunesResponse {
  resultCount: number;
  results: ITunesResult[];
}

function upgradeArtwork(url?: string): string {
  if (!url) return '';
  return url.replace(/100x100bb/i, '600x600bb');
}

export function mapITunesResultToTrack(item: ITunesResult, index?: number): Track | null {
  if (!item.trackId || !item.trackName || !item.artistName || !item.previewUrl) {
    return null;
  }

  return {
    id: `itunes-${item.trackId}`,
    title: item.trackName,
    artist: item.artistName,
    album: item.collectionName || 'Single',
    duration: item.trackTimeMillis && item.trackTimeMillis > 0 ? Math.round(item.trackTimeMillis / 1000) : 0,
    artwork: upgradeArtwork(item.artworkUrl100),
    audioUrl: item.previewUrl,
    source: 'itunes',
    genre: item.primaryGenreName || 'Music',
    bitrateLabel: '30S PREVIEW',
    qualityTag: '30s Preview',
    chartRank: typeof index === 'number' ? index + 1 : undefined,
    externalUrl: item.trackViewUrl,
  };
}

export async function searchItunesTracks(term: string, limit = 20, signal?: AbortSignal): Promise<Track[]> {
  const clean = term.trim();
  if (!clean) return [];

  const url = `https://itunes.apple.com/search?media=music&entity=song&limit=${limit}&term=${encodeURIComponent(clean)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`iTunes Search returned ${res.status}`);
  }
  const data = (await res.json()) as ITunesResponse;
  const tracks: Track[] = [];
  for (let i = 0; i < (data.results || []).length; i++) {
    const mapped = mapITunesResultToTrack(data.results[i], i);
    if (mapped) tracks.push(mapped);
  }
  return tracks;
}

/**
 * Hydrates curated tracks with real 30-second iTunes audio previews & artwork when online.
 * Fails silently per track so offline mode remains unaffected.
 */
export async function hydrateCuratedTracks(tracks: Track[]): Promise<Track[]> {
  const results = await Promise.all(
    tracks.map(async (track) => {
      try {
        const matches = await searchItunesTracks(`${track.title} ${track.artist}`, 3);
        const best = matches[0];
        if (!best) return track;
        return {
          ...track,
          audioUrl: best.audioUrl || track.audioUrl,
          artwork: best.artwork || track.artwork,
          externalUrl: best.externalUrl || track.externalUrl,
        };
      } catch {
        return track;
      }
    })
  );
  return results;
}
