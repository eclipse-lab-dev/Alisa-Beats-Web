import type { Track } from '../types/music';

const DB_NAME = 'alisa-beats-local-audio-v1';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

export interface StoredLocalAudioRecord {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  fileName: string;
  mimeType: string;
  blob: Blob;
  addedAt: number;
}

export type LocalAudioSaveResult =
  | { ok: true }
  | { ok: false; reason: 'unavailable' | 'quota' | 'error'; message: string };

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = String((err as { name?: unknown }).name ?? '');
  const message = String((err as { message?: unknown }).message ?? '');
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    /quota/i.test(name) ||
    /quota/i.test(message)
  );
}

function openLocalAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open local audio database.'));
  });
}

export async function saveLocalAudioRecord(
  record: StoredLocalAudioRecord
): Promise<LocalAudioSaveResult> {
  if (typeof indexedDB === 'undefined') {
    return {
      ok: false,
      reason: 'unavailable',
      message: 'Browser storage (IndexedDB) is unavailable; track will play for this session only.',
    };
  }
  let db: IDBDatabase | null = null;
  try {
    db = await openLocalAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);
      req.onerror = () => reject(req.error ?? new Error('Failed to write local audio record.'));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to commit local audio record.'));
      tx.onabort = () => reject(tx.error ?? new Error('Local audio storage transaction aborted.'));
    });
    return { ok: true };
  } catch (err) {
    if (isQuotaError(err)) {
      return {
        ok: false,
        reason: 'quota',
        message: 'Device storage quota exceeded; track added for this session only.',
      };
    }
    return {
      ok: false,
      reason: 'error',
      message:
        err instanceof Error && err.message
          ? `Could not save to device storage (${err.message}); track added for this session only.`
          : 'Could not save to device storage; track added for this session only.',
    };
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close errors
    }
  }
}

export async function loadPersistedLocalTracks(
  registerBlobUrl: (url: string) => void,
  defaultArtwork: string = ''
): Promise<Track[]> {
  if (typeof indexedDB === 'undefined') return [];
  let db: IDBDatabase | null = null;
  try {
    db = await openLocalAudioDb();
    const records = await new Promise<StoredLocalAudioRecord[]>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredLocalAudioRecord[]) || []);
      req.onerror = () => reject(req.error ?? new Error('Failed to read local audio records.'));
    });

    return records
      .filter((r) => r && r.id && r.blob instanceof Blob)
      .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
      .map((r) => {
        const objectUrl = URL.createObjectURL(r.blob);
        registerBlobUrl(objectUrl);
        return {
          id: r.id,
          title: r.title,
          artist: r.artist,
          album: r.album || 'Local Library',
          duration: Number.isFinite(r.duration) ? r.duration : 0,
          artwork: defaultArtwork,
          fallbackArtwork: defaultArtwork,
          audioUrl: objectUrl,
          source: 'local' as const,
          genre: 'Local Audio',
          bitrateLabel: 'LOCAL AUDIO',
          qualityTag: 'Local Audio',
          isFullLength: true,
        };
      });
  } catch {
    return [];
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close errors
    }
  }
}

export async function deleteLocalAudioRecord(id: string): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  let db: IDBDatabase | null = null;
  try {
    db = await openLocalAudioDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).delete(id);
      req.onerror = () => reject(req.error ?? new Error('Failed to delete local audio record.'));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to commit local audio deletion.'));
      tx.onabort = () => reject(tx.error ?? new Error('Local audio deletion transaction aborted.'));
    });
    return true;
  } catch {
    return false;
  } finally {
    try {
      db?.close();
    } catch {
      // Ignore close errors
    }
  }
}
