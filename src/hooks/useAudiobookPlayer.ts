import { useCallback, useEffect, useRef, useState } from 'react';
import type { Book, TtsSettings } from '../types/reader';
import {
  clearTtsAudioCache,
  getCachedTtsAudio,
  getTtsCacheCount,
  putCachedTtsAudio,
} from '../utils/storage';

export interface AudiobookState {
  isPlaying: boolean;
  isLoading: boolean;
  activeBookId: string | null;
  activeChapterIndex: number;
  activeParagraphIndex: number;
  sleepSecondsLeft: number;
  cachedSegmentsCount: number;
  playbackMode: 'neural' | 'browser-fallback';
  statusNote: string | null;
}

function makeCacheKey(text: string, voice: string, speed: number, mode: string): string {
  // Deterministic compact hash for IndexedDB lookup
  let hash = 2166136261;
  const raw = `${mode}|${voice}|${speed.toFixed(2)}|${text}`;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `tts_${(hash >>> 0).toString(16)}_${raw.length}`;
}

export function useAudiobookPlayer(
  settings: TtsSettings,
  onAutoAdvanceChapter?: (bookId: string, nextChapterIndex: number) => void
) {
  const [state, setState] = useState<AudiobookState>({
    isPlaying: false,
    isLoading: false,
    activeBookId: null,
    activeChapterIndex: 0,
    activeParagraphIndex: -1,
    sleepSecondsLeft: 0,
    cachedSegmentsCount: 0,
    playbackMode: 'neural',
    statusNote: null,
  });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentUrlRef = useRef<string | null>(null);
  const bookRef = useRef<Book | null>(null);
  const chapterIdxRef = useRef<number>(0);
  const paraIdxRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const settingsRef = useRef<TtsSettings>(settings);
  const playSessionRef = useRef<number>(0);
  const onAdvanceRef = useRef(onAutoAdvanceChapter);

  settingsRef.current = settings;
  onAdvanceRef.current = onAutoAdvanceChapter;

  const refreshCacheCount = useCallback(async () => {
    const count = await getTtsCacheCount();
    setState((prev) => ({ ...prev, cachedSegmentsCount: count }));
  }, []);

  useEffect(() => {
    refreshCacheCount();
  }, [refreshCacheCount]);

  // Sleep timer countdown
  useEffect(() => {
    if (state.sleepSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setState((prev) => {
        if (prev.sleepSecondsLeft <= 1) {
          // Stop playback gracefully when timer finishes
          audioRef.current?.pause();
          if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
          }
          isPlayingRef.current = false;
          return { ...prev, sleepSecondsLeft: 0, isPlaying: false, statusNote: '定时关闭已触发' };
        }
        return { ...prev, sleepSecondsLeft: prev.sleepSecondsLeft - 1 };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [state.sleepSecondsLeft > 0]);

  const fetchOrSynthesizeBlob = useCallback(
    async (text: string, cfg: TtsSettings): Promise<Blob> => {
      const key = makeCacheKey(text, cfg.voice, cfg.speed, cfg.engineMode);
      const cached = await getCachedTtsAudio(key);
      if (cached && cached.size > 128) {
        return cached;
      }

      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          voice: cfg.voice,
          speed: cfg.speed,
          mode: cfg.engineMode,
          azureKey: cfg.azureKey,
          azureRegion: cfg.azureRegion,
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `TTS HTTP ${res.status}`);
      }

      const blob = await res.blob();
      if (blob.size < 128) {
        throw new Error('收到的音频流为空');
      }

      await putCachedTtsAudio(key, blob);
      refreshCacheCount();
      return blob;
    },
    [refreshCacheCount]
  );

  const preloadUpcomingParagraphs = useCallback(
    (paragraphs: string[], currentIndex: number, cfg: TtsSettings) => {
      const count = Math.max(1, Math.min(3, cfg.preloadCount || 2));
      for (let offset = 1; offset <= count; offset++) {
        const nextText = paragraphs[currentIndex + offset];
        if (!nextText) break;
        void fetchOrSynthesizeBlob(nextText, cfg).catch(() => {
          // Preload errors are silent; fallback handles playback if needed
        });
      }
    },
    [fetchOrSynthesizeBlob]
  );

  const cleanupCurrentAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
    }
    if (currentUrlRef.current) {
      URL.revokeObjectURL(currentUrlRef.current);
      currentUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const updateMediaSession = useCallback((book: Book, chapterTitle: string, isPlaying: boolean) => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: chapterTitle,
        artist: `${book.title} · ${book.author}`,
        album: '墨声听书',
        artwork: book.coverUrl ? [{ src: book.coverUrl, sizes: '512x680', type: 'image/jpeg' }] : [],
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch {
      // Ignore MediaSession errors in restricted environments
    }
  }, []);

  const playSegmentRef = useRef<(book: Book, chapterIdx: number, paraIdx: number) => Promise<void>>(
    async () => {}
  );

  const speakWithBrowserFallback = useCallback(
    (book: Book, chapterIdx: number, paraIdx: number, text: string, sessionId: number) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        isPlayingRef.current = false;
        setState((prev) => ({
          ...prev,
          isPlaying: false,
          isLoading: false,
          statusNote: '当前环境不支持语音朗读，请配置 Azure Speech Key 或检查网络',
        }));
        return;
      }

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-CN';
      utterance.rate = settingsRef.current.speed;

      const voices = window.speechSynthesis.getVoices();
      const zhVoice = voices.find((v) => v.lang.toLowerCase().startsWith('zh'));
      if (zhVoice) utterance.voice = zhVoice;

      utterance.onend = () => {
        if (playSessionRef.current !== sessionId || !isPlayingRef.current) return;
        const chapter = book.chapters[chapterIdx];
        if (paraIdx + 1 < chapter.paragraphs.length) {
          void playSegmentRef.current(book, chapterIdx, paraIdx + 1);
        } else if (chapterIdx + 1 < book.chapters.length) {
          onAdvanceRef.current?.(book.id, chapterIdx + 1);
          void playSegmentRef.current(book, chapterIdx + 1, 0);
        } else {
          isPlayingRef.current = false;
          setState((prev) => ({ ...prev, isPlaying: false, statusNote: '全书朗读完毕' }));
        }
      };

      utterance.onerror = () => {
        if (playSessionRef.current !== sessionId) return;
        isPlayingRef.current = false;
        setState((prev) => ({ ...prev, isPlaying: false, isLoading: false }));
      };

      setState((prev) => ({
        ...prev,
        isPlaying: true,
        isLoading: false,
        playbackMode: 'browser-fallback',
        statusNote: '云端神经语音暂不可达，已自动切换系统本地语音连续朗读',
      }));
      window.speechSynthesis.speak(utterance);
    },
    []
  );

  const playSegment = useCallback(
    async (book: Book, chapterIdx: number, paraIdx: number) => {
      const chapter = book.chapters[chapterIdx];
      if (!chapter || !chapter.paragraphs[paraIdx]) return;

      const sessionId = ++playSessionRef.current;
      cleanupCurrentAudio();

      bookRef.current = book;
      chapterIdxRef.current = chapterIdx;
      paraIdxRef.current = paraIdx;
      isPlayingRef.current = true;

      setState((prev) => ({
        ...prev,
        isPlaying: true,
        isLoading: true,
        activeBookId: book.id,
        activeChapterIndex: chapterIdx,
        activeParagraphIndex: paraIdx,
        statusNote: null,
      }));

      updateMediaSession(book, chapter.title, true);

      const cfg = settingsRef.current;
      const text = chapter.paragraphs[paraIdx];

      // Prefetch upcoming segments in parallel
      preloadUpcomingParagraphs(chapter.paragraphs, paraIdx, cfg);

      try {
        const blob = await fetchOrSynthesizeBlob(text, cfg);
        if (playSessionRef.current !== sessionId || !isPlayingRef.current) return;

        const audioUrl = URL.createObjectURL(blob);
        currentUrlRef.current = audioUrl;

        if (!audioRef.current) {
          audioRef.current = new Audio();
        }
        const audio = audioRef.current;
        audio.src = audioUrl;
        audio.onended = () => {
          if (playSessionRef.current !== sessionId || !isPlayingRef.current) return;
          if (paraIdx + 1 < chapter.paragraphs.length) {
            void playSegment(book, chapterIdx, paraIdx + 1);
          } else if (chapterIdx + 1 < book.chapters.length) {
            onAdvanceRef.current?.(book.id, chapterIdx + 1);
            void playSegment(book, chapterIdx + 1, 0);
          } else {
            isPlayingRef.current = false;
            setState((prev) => ({ ...prev, isPlaying: false, statusNote: '全书朗读完毕' }));
          }
        };
        audio.onerror = () => {
          if (playSessionRef.current !== sessionId) return;
          speakWithBrowserFallback(book, chapterIdx, paraIdx, text, sessionId);
        };

        await audio.play();
        if (playSessionRef.current !== sessionId) return;

        setState((prev) => ({
          ...prev,
          isPlaying: true,
          isLoading: false,
          playbackMode: 'neural',
          statusNote: null,
        }));
      } catch {
        if (playSessionRef.current !== sessionId || !isPlayingRef.current) return;
        speakWithBrowserFallback(book, chapterIdx, paraIdx, text, sessionId);
      }
    },
    [
      cleanupCurrentAudio,
      fetchOrSynthesizeBlob,
      preloadUpcomingParagraphs,
      speakWithBrowserFallback,
      updateMediaSession,
    ]
  );

  playSegmentRef.current = playSegment;

  const pause = useCallback(() => {
    isPlayingRef.current = false;
    audioRef.current?.pause();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    if (bookRef.current) {
      const ch = bookRef.current.chapters[chapterIdxRef.current];
      if (ch) updateMediaSession(bookRef.current, ch.title, false);
    }
    setState((prev) => ({ ...prev, isPlaying: false, isLoading: false }));
  }, [updateMediaSession]);

  const stop = useCallback(() => {
    playSessionRef.current += 1;
    isPlayingRef.current = false;
    cleanupCurrentAudio();
    setState((prev) => ({
      ...prev,
      isPlaying: false,
      isLoading: false,
      activeParagraphIndex: -1,
      statusNote: null,
    }));
  }, [cleanupCurrentAudio]);

  const togglePlay = useCallback(
    (book: Book, chapterIdx: number, startParagraphIdx = 0) => {
      if (
        isPlayingRef.current &&
        bookRef.current?.id === book.id &&
        chapterIdxRef.current === chapterIdx
      ) {
        pause();
      } else {
        const resumePara =
          bookRef.current?.id === book.id &&
          chapterIdxRef.current === chapterIdx &&
          state.activeParagraphIndex >= 0
            ? state.activeParagraphIndex
            : startParagraphIdx;
        void playSegment(book, chapterIdx, resumePara);
      }
    },
    [pause, playSegment, state.activeParagraphIndex]
  );

  const stepParagraph = useCallback(
    (delta: number) => {
      const book = bookRef.current;
      if (!book) return;
      const chapter = book.chapters[chapterIdxRef.current];
      if (!chapter) return;
      const nextIdx = Math.max(0, Math.min(chapter.paragraphs.length - 1, paraIdxRef.current + delta));
      void playSegment(book, chapterIdxRef.current, nextIdx);
    },
    [playSegment]
  );

  const setSleepTimer = useCallback((minutes: 0 | 15 | 30 | 60) => {
    setState((prev) => ({
      ...prev,
      sleepSecondsLeft: minutes * 60,
      statusNote: minutes > 0 ? `已设定 ${minutes} 分钟后自动暂停` : null,
    }));
  }, []);

  const clearCache = useCallback(async () => {
    await clearTtsAudioCache();
    setState((prev) => ({ ...prev, cachedSegmentsCount: 0, statusNote: '本地语音缓存已清空' }));
  }, []);

  // Wire OS lock-screen / keyboard MediaSession controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', () => {
        if (bookRef.current) {
          void playSegment(bookRef.current, chapterIdxRef.current, paraIdxRef.current);
        }
      });
      navigator.mediaSession.setActionHandler('pause', () => pause());
      navigator.mediaSession.setActionHandler('previoustrack', () => stepParagraph(-1));
      navigator.mediaSession.setActionHandler('nexttrack', () => stepParagraph(1));
    } catch {
      // Some browsers restrict certain MediaSession handlers
    }
    return () => {
      cleanupCurrentAudio();
    };
  }, [cleanupCurrentAudio, pause, playSegment, stepParagraph]);

  return {
    state,
    playSegment,
    togglePlay,
    pause,
    stop,
    stepParagraph,
    setSleepTimer,
    clearCache,
  };
}
