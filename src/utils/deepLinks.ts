import type { Track } from '../types/music';

export const ALISA_APK_URL =
  'https://github.com/eclipse-lab-dev/AKARI/releases/latest/download/AKARI-latest.apk';

export function buildAndroidIntentUrl(track?: Pick<Track, 'title' | 'artist'> | null): string {
  const query = track ? `${track.title} ${track.artist}`.trim() : 'Alisa Beats';
  const encodedQuery = encodeURIComponent(query);
  const encodedFallback = encodeURIComponent(ALISA_APK_URL);
  return `intent://play?q=${encodedQuery}#Intent;scheme=alisabeats;package=com.rahul.auris;S.browser_fallback_url=${encodedFallback};end`;
}

export function buildPlatformLinks(track: Pick<Track, 'title' | 'artist'>) {
  const query = encodeURIComponent(`${track.title} ${track.artist}`.trim());
  return {
    spotify: `https://open.spotify.com/search/${query}`,
    youtubeMusic: `https://music.youtube.com/search?q=${query}`,
    jiosaavn: `https://www.jiosaavn.com/search/song/${query}`,
  };
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatTrackDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--';
  return formatDuration(seconds);
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diffSeconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSeconds < 45) return 'Just now';
  const mins = Math.floor(diffSeconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function isAndroidBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
}
