import type { GoogleUserProfile, LibraryBackupPayload } from '../types/music';

const SYNC_FILENAME = 'alisa_beats_sync.json';
const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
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

  const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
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

  try {
    localStorage.setItem(GOOGLE_USER_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota issues
  }

  return profile;
}

export function loadSavedGoogleUser(): GoogleUserProfile | null {
  try {
    const raw = localStorage.getItem(GOOGLE_USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GoogleUserProfile;
    if (!parsed.accessToken || !parsed.name) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function signOutGoogleUser(token?: string): void {
  try {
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
  const res = await fetch(url, {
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
    const updateRes = await fetch(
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

  const createRes = await fetch(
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

  const res = await fetch(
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

  const parsed = (await res.json()) as LibraryBackupPayload;
  if (!parsed || typeof parsed !== 'object') return null;
  return parsed;
}
