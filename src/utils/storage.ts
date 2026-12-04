import type { Book, ReaderSettings, ReadingProgress, TtsSettings } from '../types/reader';

const DB_NAME = 'mosheng_reader_db';
const DB_VERSION = 1;
const STORE_BOOKS = 'books';
const STORE_AUDIO = 'tts_audio_cache';

const KEY_PROGRESS = 'mosheng_reading_progress_v1';
const KEY_READER_SETTINGS = 'mosheng_reader_settings_v1';
const KEY_TTS_SETTINGS = 'mosheng_tts_settings_v1';
const KEY_SEEDED = 'mosheng_seeded_v1';

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  theme: 'parchment',
  fontSize: 18,
  lineHeight: 1.85,
  marginHorizontal: 28,
  fontFamily: 'serif',
};

export const DEFAULT_TTS_SETTINGS: TtsSettings = {
  voice: 'zh-CN-XiaoxiaoNeural',
  speed: 1.0,
  sleepTimerMinutes: 0,
  engineMode: 'edge',
  azureKey: '',
  azureRegion: 'eastasia',
  preloadCount: 2,
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_BOOKS)) {
        db.createObjectStore(STORE_BOOKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getAllStoredBooks(): Promise<Book[]> {
  try {
    const db = await openDatabase();
    return await new Promise<Book[]>((resolve, reject) => {
      const tx = db.transaction(STORE_BOOKS, 'readonly');
      const store = tx.objectStore(STORE_BOOKS);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as Book[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveBookToStore(book: Book): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readwrite');
    tx.objectStore(STORE_BOOKS).put(book);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteBookFromStore(bookId: string): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BOOKS, 'readwrite');
    tx.objectStore(STORE_BOOKS).delete(bookId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCachedTtsAudio(cacheKey: string): Promise<Blob | null> {
  try {
    const db = await openDatabase();
    return await new Promise<Blob | null>((resolve) => {
      const tx = db.transaction(STORE_AUDIO, 'readonly');
      const req = tx.objectStore(STORE_AUDIO).get(cacheKey);
      req.onsuccess = () => resolve(req.result?.blob ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function putCachedTtsAudio(cacheKey: string, blob: Blob): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readwrite');
      tx.objectStore(STORE_AUDIO).put({ key: cacheKey, blob, savedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export async function getTtsCacheCount(): Promise<number> {
  try {
    const db = await openDatabase();
    return await new Promise<number>((resolve) => {
      const tx = db.transaction(STORE_AUDIO, 'readonly');
      const req = tx.objectStore(STORE_AUDIO).count();
      req.onsuccess = () => resolve(req.result ?? 0);
      req.onerror = () => resolve(0);
    });
  } catch {
    return 0;
  }
}

export async function clearTtsAudioCache(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readwrite');
      tx.objectStore(STORE_AUDIO).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export function loadProgressMap(): Record<string, ReadingProgress> {
  try {
    const raw = localStorage.getItem(KEY_PROGRESS);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, ReadingProgress>;
  } catch {
    return {};
  }
}

export function saveProgressEntry(progress: ReadingProgress): Record<string, ReadingProgress> {
  const map = loadProgressMap();
  map[progress.bookId] = progress;
  try {
    localStorage.setItem(KEY_PROGRESS, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
  return map;
}

export function loadReaderSettings(): ReaderSettings {
  try {
    const raw = localStorage.getItem(KEY_READER_SETTINGS);
    if (!raw) return DEFAULT_READER_SETTINGS;
    return { ...DEFAULT_READER_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_READER_SETTINGS;
  }
}

export function saveReaderSettings(settings: ReaderSettings): void {
  try {
    localStorage.setItem(KEY_READER_SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

export function loadTtsSettings(): TtsSettings {
  try {
    const raw = localStorage.getItem(KEY_TTS_SETTINGS);
    if (!raw) return DEFAULT_TTS_SETTINGS;
    return { ...DEFAULT_TTS_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_TTS_SETTINGS;
  }
}

export function saveTtsSettings(settings: TtsSettings): void {
  try {
    localStorage.setItem(KEY_TTS_SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}

export function isLibrarySeeded(): boolean {
  try {
    return localStorage.getItem(KEY_SEEDED) === '1';
  } catch {
    return false;
  }
}

export function markLibrarySeeded(): void {
  try {
    localStorage.setItem(KEY_SEEDED, '1');
  } catch {
    // Ignore
  }
}
