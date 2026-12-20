import type {
  AudioQuality,
  GoogleUserProfile,
  LibraryBackupPayload,
  RecentPlayEntry,
  Track,
  UserPlaylist,
} from '../types/music';

const SYNC_FILENAME = 'alisa_beats_sync.json';
const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const DRIVE_TIMEOUT_MS = 10000;
const TOKEN_EXPIRY_SKEW_MS = 60_000;
const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

export const GOOGLE_USER_STORAGE_KEY = 'alisa_beats_google_user_v1';

interface TokenClientResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
}

interface GoogleOAuth2Api {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (resp: TokenClientResponse) => void;
    error_callback?: (err: { type?: string }) => void;
  }) => {
    requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
  };
  revoke?: (token: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleOAuth2Api;
      };
    };
  }
}

export function getGoogleClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
}

export function isGoogleSignInConfigured(): boolean {
  return getGoogleClientId().length > 0;
}

export function isGoogleTokenExpired(
  user?: Pick<GoogleUserProfile, 'expiresAt'> | null,
  skewMs = TOKEN_EXPIRY_SKEW_MS
): boolean {
  if (!user || typeof user.expiresAt !== 'number' || !Number.isFinite(user.expiresAt)) {
    return true;
  }
  return Date.now() + skewMs >= user.expiresAt;
}

function isValidPersistedTrack(item: unknown): item is Track {
  if (!item || typeof item !== 'object') return false;
  const t = item as Partial<Track>;
  if (typeof t.id !== 'string' || !t.id.trim()) return false;
  if (typeof t.title !== 'string' || !t.title.trim()) return false;
  if (typeof t.artist !== 'string' || !t.artist.trim()) return false;
  if (t.source === 'local') return false;
  if (typeof t.audioUrl === 'string' && t.audioUrl.startsWith('blob:')) return false;
  return true;
}

const VALID_QUALITIES = new Set<AudioQuality>(['320kbps', 'lossless', 'balanced']);

/**
 * Validates and sanitizes an imported or cloud-restored library backup payload.
 * Strips ephemeral local/blob tracks and rejects malformed payloads.
 */
export function sanitizeBackupPayload(raw: unknown): LibraryBackupPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<LibraryBackupPayload>;
  if (!Array.isArray(obj.favorites) && !Array.isArray(obj.playlists)) {
    return null;
  }

  const safeFavorites: Track[] = Array.isArray(obj.favorites)
    ? obj.favorites.filter(isValidPersistedTrack)
    : [];

  const safePlaylists: UserPlaylist[] = Array.isArray(obj.playlists)
    ? obj.playlists
        .filter(
          (pl): pl is UserPlaylist =>
            Boolean(pl) &&
            typeof pl === 'object' &&
            typeof pl.id === 'string' &&
            Boolean(pl.id.trim()) &&
            typeof pl.name === 'string' &&
            Boolean(pl.name.trim()) &&
            Array.isArray(pl.tracks)
        )
        .map((pl) => ({
          id: pl.id.trim(),
          name: pl.name.trim(),
          description: typeof pl.description === 'string' ? pl.description.trim() || undefined : undefined,
          tracks: pl.tracks.filter(isValidPersistedTrack),
          createdAt: typeof pl.createdAt === 'number' && Number.isFinite(pl.createdAt) ? pl.createdAt : Date.now(),
          updatedAt: typeof pl.updatedAt === 'number' && Number.isFinite(pl.updatedAt) ? pl.updatedAt : Date.now(),
        }))
    : [];

  const safeRecentPlays: RecentPlayEntry[] = Array.isArray(obj.recentPlays)
    ? obj.recentPlays
        .filter(
          (entry): entry is RecentPlayEntry =>
            Boolean(entry) &&
            typeof entry === 'object' &&
            isValidPersistedTrack(entry.track) &&
            typeof entry.playedAt === 'number' &&
            Number.isFinite(entry.playedAt)
        )
        .slice(0, 40)
    : [];

  const quality: AudioQuality =
    typeof obj.quality === 'string' && VALID_QUALITIES.has(obj.quality as AudioQuality)
      ? (obj.quality as AudioQuality)
      : '320kbps';

  const displayName =
    typeof obj.displayName === 'string' && obj.displayName.trim()
      ? obj.displayName.trim().slice(0, 60)
      : 'Alisa Listener';

  const rawTaste =
    obj.tasteProfile && typeof obj.tasteProfile === 'object'
      ? (obj.tasteProfile as Partial<NonNullable<LibraryBackupPayload['tasteProfile']>>)
      : null;

  const sanitizeWeightMap = (input: unknown): Record<string, number> => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (typeof k === 'string' && k.trim() && typeof v === 'number' && Number.isFinite(v)) {
        out[k] = v;
      }
    }
    return out;
  };

  const safeTasteProfile: LibraryBackupPayload['tasteProfile'] = rawTaste
    ? {
        playCount:
          typeof rawTaste.playCount === 'number' && Number.isFinite(rawTaste.playCount)
            ? Math.max(0, Math.floor(rawTaste.playCount))
            : 0,
        languages: sanitizeWeightMap(rawTaste.languages),
        artists: sanitizeWeightMap(rawTaste.artists),
        genres: sanitizeWeightMap(rawTaste.genres),
        eras: sanitizeWeightMap(rawTaste.eras),
        moods: sanitizeWeightMap(rawTaste.moods),
        recentSearches: Array.isArray(rawTaste.recentSearches)
          ? rawTaste.recentSearches.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 10)
          : [],
        likedIds: Array.isArray(rawTaste.likedIds)
          ? rawTaste.likedIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 120)
          : [],
        updatedAt:
          typeof rawTaste.updatedAt === 'number' && Number.isFinite(rawTaste.updatedAt)
            ? rawTaste.updatedAt
            : Date.now(),
      }
    : {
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

  return {
    version: 1,
    exportedAt:
      typeof obj.exportedAt === 'number' && Number.isFinite(obj.exportedAt)
        ? obj.exportedAt
        : Date.now(),
    displayName,
    quality,
    favorites: safeFavorites,
    playlists: safePlaylists,
    recentPlays: safeRecentPlays,
    tasteProfile: safeTasteProfile,
  };
}

async function fetchWithDriveTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DRIVE_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

let gsiScriptPromise: Promise<void> | null = null;

export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window not available'));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gsiScriptPromise) return gsiScriptPromise;

  gsiScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GSI_SCRIPT_SRC}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = GSI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gsiScriptPromise = null;
      reject(new Error('Failed to load Google Identity Services'));
    };
    document.head.appendChild(script);
  });

  return gsiScriptPromise;
}

export async function signInWithGoogleDrive(): Promise<GoogleUserProfile> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error('VITE_GOOGLE_CLIENT_ID is not configured.');
  }

  await loadGoogleIdentityScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Identity Services failed to initialize.');
  }

  const tokenData = await new Promise<{ accessToken: string; expiresIn: number }>(
    (resolve, reject) => {
      const client = oauth2.initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPES,
        callback: (resp) => {
          if (resp.error || !resp.access_token) {
            reject(new Error(resp.error || 'Google sign-in was cancelled.'));
            return;
          }
          resolve({
            accessToken: resp.access_token,
            expiresIn: Number(resp.expires_in) || 3500,
          });
        },
        error_callback: () => {
          reject(new Error('Google sign-in popup was closed or blocked.'));
        },
      });
      client.requestAccessToken({ prompt: 'consent' });
    }
  );

  const userRes = await fetchWithDriveTimeout('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: {
      Authorization: `Bearer ${tokenData.accessToken}`,
    },
  });

  if (!userRes.ok) {
    throw new Error('Failed to read Google account profile.');
  }

  const userInfo = (await userRes.json()) as {
    email?: string;
    name?: string;
    picture?: string;
  };

  const profile: GoogleUserProfile = {
    email: userInfo.email || '',
    name: userInfo.name || 'Alisa Listener',
    picture: userInfo.picture,
    accessToken: tokenData.accessToken,
    expiresAt: Date.now() + tokenData.expiresIn * 1000,
  };

  // Store OAuth session in sessionStorage (not persistent localStorage) and clear any legacy key
  try {
    sessionStorage.setItem(GOOGLE_USER_STORAGE_KEY, JSON.stringify(profile));
    localStorage.removeItem(GOOGLE_USER_STORAGE_KEY);
  } catch {
    // Ignore storage quota issues
  }

  return profile;
}

export function loadSavedGoogleUser(): GoogleUserProfile | null {
  try {
    // Clean up any legacy persistent localStorage token from earlier versions
    try {
      localStorage.removeItem(GOOGLE_USER_STORAGE_KEY);
    } catch {
      // Ignore
    }

    const raw = sessionStorage.getItem(GOOGLE_USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GoogleUserProfile;
    if (
      !parsed ||
      typeof parsed.accessToken !== 'string' ||
      !parsed.accessToken.trim() ||
      typeof parsed.name !== 'string' ||
      !parsed.name.trim() ||
      isGoogleTokenExpired(parsed)
    ) {
      sessionStorage.removeItem(GOOGLE_USER_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function signOutGoogleUser(token?: string): void {
  try {
    sessionStorage.removeItem(GOOGLE_USER_STORAGE_KEY);
    localStorage.removeItem(GOOGLE_USER_STORAGE_KEY);
    if (token && window.google?.accounts?.oauth2?.revoke) {
      window.google.accounts.oauth2.revoke(token);
    }
  } catch {
    // Ignore
  }
}

async function findSyncFileId(accessToken: string): Promise<string | null> {
  const query = encodeURIComponent(`name='${SYNC_FILENAME}' and trashed=false`);
  const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${query}&fields=files(id,name,modifiedTime)&pageSize=1`;
  const res = await fetchWithDriveTimeout(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) {
    if (res.status === 401) throw new Error('SESSION_EXPIRED');
    throw new Error(`Drive search failed (${res.status})`);
  }
  const data = (await res.json()) as { files?: Array<{ id?: string }> };
  return data.files?.[0]?.id || null;
}

export async function syncLibraryToGoogleDrive(
  accessToken: string,
  payload: LibraryBackupPayload
): Promise<void> {
  const existingId = await findSyncFileId(accessToken);
  const bodyJson = JSON.stringify(payload);

  if (existingId) {
    const updateRes = await fetchWithDriveTimeout(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingId)}?uploadType=media`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: bodyJson,
      }
    );
    if (!updateRes.ok) {
      if (updateRes.status === 401) throw new Error('SESSION_EXPIRED');
      throw new Error(`Drive sync failed (${updateRes.status})`);
    }
    return;
  }

  const boundary = '-------alisaBeatsDriveSync314159';
  const metadata = JSON.stringify({
    name: SYNC_FILENAME,
    parents: ['appDataFolder'],
  });

  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${bodyJson}\r\n` +
    `--${boundary}--`;

  const createRes = await fetchWithDriveTimeout(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary="${boundary}"`,
      },
      body: multipartBody,
    }
  );

  if (!createRes.ok) {
    if (createRes.status === 401) throw new Error('SESSION_EXPIRED');
    throw new Error(`Drive upload failed (${createRes.status})`);
  }
}

export async function restoreLibraryFromGoogleDrive(
  accessToken: string
): Promise<LibraryBackupPayload | null> {
  const existingId = await findSyncFileId(accessToken);
  if (!existingId) return null;

  const res = await fetchWithDriveTimeout(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existingId)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    if (res.status === 401) throw new Error('SESSION_EXPIRED');
    throw new Error(`Drive restore failed (${res.status})`);
  }

  const parsed: unknown = await res.json();
  return sanitizeBackupPayload(parsed);
}
