export type TrackSource = 'curated' | 'itunes' | 'local';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // seconds
  artwork: string;
  fallbackArtwork?: string;
  audioUrl: string;
  source: TrackSource;
  genre?: string;
  bitrateLabel?: string;
  isNew?: boolean;
  isGlobalChart?: boolean;
  chartRank?: number;
  externalUrl?: string;
}

export interface LyricLine {
  time: number;
  text: string;
}

export interface RecentPlayEntry {
  track: Track;
  playedAt: number;
}

export interface MixCollection {
  id: string;
  title: string;
  subtitle: string;
  artwork: string;
  searchQuery: string;
  trackIds: string[];
}

export interface RemoteAnnouncement {
  enabled: boolean;
  title: string;
  message: string;
  url?: string;
}

export interface RemoteFeatures {
  lyrics_enabled: boolean;
  local_player_enabled: boolean;
  charts_enabled: boolean;
  open_in_app_enabled: boolean;
}

export interface RemoteAppConfig {
  maintenance: boolean;
  maintenance_message: string;
  announcement: RemoteAnnouncement;
  features: RemoteFeatures;
}

export type AudioQuality = '320kbps' | 'lossless' | 'balanced';
export type RepeatMode = 'off' | 'all' | 'one';
export type NavSection = 'overview' | 'explore' | 'library';
