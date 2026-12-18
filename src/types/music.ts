export type TrackSource = 'jiosaavn' | 'youtube' | 'piped' | 'itunes' | 'local' | 'curated';

export type TrackQualityTag =
  | 'Full Stream'
  | '320 kbps • Full'
  | '160 kbps • Full'
  | '96 kbps • Full'
  | '48 kbps • Full'
  | '12 kbps • Full'
  | 'YouTube • Full'
  | '30s Preview'
  | 'Local Audio'
  | 'Stream';

export interface Track {
  id: string;
  videoId?: string;
  title: string;
  artist: string;
  album: string;
  duration: number; // seconds
  artwork: string;
  fallbackArtwork?: string;
  audioUrl: string;
  source: TrackSource;
  genre?: string;
  language?: string;
  year?: string;
  bitrateLabel?: string;
  qualityTag?: TrackQualityTag;
  isFullLength?: boolean;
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
  playCount?: number;
}

export interface UserPlaylist {
  id: string;
  name: string;
  description?: string;
  tracks: Track[];
  createdAt: number;
  updatedAt: number;
}

export interface MixCollection {
  id: string;
  title: string;
  subtitle: string;
  artwork: string;
  searchQuery: string;
  trackIds: string[];
}

export interface TasteProfile {
  playCount: number;
  languages: Record<string, number>;
  artists: Record<string, number>;
  genres: Record<string, number>;
  eras: Record<string, number>;
  moods: Record<string, number>;
  recentSearches: string[];
  likedIds: string[];
  updatedAt: number;
}

export interface GoogleUserProfile {
  email: string;
  name: string;
  picture?: string;
  accessToken: string;
  expiresAt: number;
}

export interface LibraryBackupPayload {
  version: 1;
  exportedAt: number;
  displayName: string;
  quality: AudioQuality;
  favorites: Track[];
  playlists: UserPlaylist[];
  recentPlays: RecentPlayEntry[];
  tasteProfile: TasteProfile;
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
export type LibraryTab = 'playlists' | 'liked' | 'history' | 'local';
