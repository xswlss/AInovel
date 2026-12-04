import { useCallback, useEffect, useState } from 'react';
import { Upload } from 'lucide-react';
import type { Book, ReaderSettings, ReadingProgress, TtsSettings } from './types/reader';
import { SEED_BOOKS } from './data/seedBooks';
import { parseTxtBufferToBook } from './utils/txtParser';
import { parseEpubBufferToBook } from './utils/epubParser';
import {
  deleteBookFromStore,
  getAllStoredBooks,
  isLibrarySeeded,
  loadProgressMap,
  loadReaderSettings,
  loadTtsSettings,
  markLibrarySeeded,
  saveBookToStore,
  saveProgressEntry,
  saveReaderSettings,
  saveTtsSettings,
} from './utils/storage';
import { useAudiobookPlayer } from './hooks/useAudiobookPlayer';
import { BookshelfView } from './components/BookshelfView';
import { ReaderView } from './components/ReaderView';
import { AndroidStudioView } from './components/AndroidStudioView';

type ActiveTab = 'bookshelf' | 'reader' | 'android';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('bookshelf');
  const [books, setBooks] = useState<Book[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgress>>(() =>
    loadProgressMap()
  );
  const [readerSettings, setReaderSettings] = useState<ReaderSettings>(() => loadReaderSettings());
  const [ttsSettings, setTtsSettings] = useState<TtsSettings>(() => loadTtsSettings());
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [autoOpenTts, setAutoOpenTts] = useState(false);

  // Sync Tailwind v4 dark class when user selects night reading mode
  useEffect(() => {
    const root = document.documentElement;
    if (readerSettings.theme === 'night') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [readerSettings.theme]);

  // Load persisted books from IndexedDB (and seed initial literary novels once)
  useEffect(() => {
    let mounted = true;
    (async () => {
      const stored = await getAllStoredBooks();
      if (!mounted) return;
      if (stored.length === 0 && !isLibrarySeeded()) {
        for (const seed of SEED_BOOKS) {
          await saveBookToStore(seed);
        }
        markLibrarySeeded();
        if (mounted) {
          setBooks(SEED_BOOKS);
          setSelectedBookId(SEED_BOOKS[0].id);
        }
      } else {
        setBooks(stored);
        if (stored.length > 0) {
          const latest = [...stored].sort((a, b) => b.lastReadAt - a.lastReadAt)[0];
          setSelectedBookId(latest.id);
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSaveProgress = useCallback((entry: ReadingProgress) => {
    setProgressMap((prev) => {
      const next = { ...prev, [entry.bookId]: entry };
      saveProgressEntry(entry);
      return next;
    });
  }, []);

  const handleAutoAdvanceChapter = useCallback(
    (bookId: string, nextChapterIndex: number) => {
      const targetBook = books.find((b) => b.id === bookId);
      if (!targetBook) return;
      handleSaveProgress({
        bookId,
        chapterIndex: nextChapterIndex,
        paragraphIndex: 0,
        scrollOffset: 0,
        percent: Math.min(100, Math.round(((nextChapterIndex + 1) / targetBook.chapters.length) * 100)),
        updatedAt: Date.now(),
      });
    },
    [books, handleSaveProgress]
  );

  const audiobook = useAudiobookPlayer(ttsSettings, handleAutoAdvanceChapter);

  const handleUpdateReaderSettings = useCallback((next: ReaderSettings) => {
    setReaderSettings(next);
    saveReaderSettings(next);
  }, []);

  const handleUpdateTtsSettings = useCallback((next: TtsSettings) => {
    setTtsSettings(next);
    saveTtsSettings(next);
  }, []);

  const handleOpenBook = useCallback((bookId: string, startListening = false) => {
    setSelectedBookId(bookId);
    setActiveTab('reader');
    setAutoOpenTts(startListening);

    setBooks((prev) => {
      const updated = prev.map((b) => (b.id === bookId ? { ...b, lastReadAt: Date.now() } : b));
      const target = updated.find((b) => b.id === bookId);
      if (target) void saveBookToStore(target);
      return updated;
    });
  }, []);

  const handleTogglePin = useCallback((bookId: string) => {
    setBooks((prev) => {
      const updated = prev.map((b) => (b.id === bookId ? { ...b, pinned: !b.pinned } : b));
      const target = updated.find((b) => b.id === bookId);
      if (target) void saveBookToStore(target);
      return updated;
    });
  }, []);

  const handleDeleteBook = useCallback(
    (bookId: string) => {
      if (audiobook.state.activeBookId === bookId) {
        audiobook.stop();
      }
      void deleteBookFromStore(bookId);
      setBooks((prev) => {
        const remaining = prev.filter((b) => b.id !== bookId);
        if (selectedBookId === bookId) {
          setSelectedBookId(remaining[0]?.id ?? null);
          if (activeTab === 'reader') setActiveTab('bookshelf');
        }
        return remaining;
      });
    },
    [activeTab, audiobook, selectedBookId]
  );

  const handleImportFiles = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    const errors: string[] = [];
    const importedBooks: Book[] = [];

    for (const file of files) {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.txt') && !lower.endsWith('.epub')) {
        continue;
      }
      try {
        const buffer = await file.arrayBuffer();
        const book = lower.endsWith('.epub')
          ? await parseEpubBufferToBook(buffer, file.name)
          : parseTxtBufferToBook(buffer, file.name);
        await saveBookToStore(book);
        importedBooks.push(book);
      } catch (err) {
        errors.push(`${file.name}：${err instanceof Error ? err.message : '解析失败'}`);
      }
    }

    if (importedBooks.length > 0) {
      setBooks((prev) => [...importedBooks, ...prev]);
      setSelectedBookId(importedBooks[0].id);
    } else if (errors.length === 0) {
      errors.push('未发现 .txt 或 .epub 格式文件');
    }

    return { imported: importedBooks.length, errors };
  }, []);

  const activeBook = books.find((b) => b.id === selectedBookId) ?? books[0] ?? null;

  return (
    <div className="min-h-screen bg-[#F7F5F0] text-stone-900 transition-colors duration-200 dark:bg-[#121519] dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract (hidden in full-screen immersive reader mode) */}
      {activeTab !== 'reader' && (
        <header className="sticky top-0 z-40 border-b border-stone-200/80 bg-[#F7F5F0]/90 backdrop-blur-md dark:border-slate-800 dark:bg-[#121519]/90">
          <div className="mx-auto flex h-14 sm:h-16 max-w-6xl items-center justify-between gap-3 sm:gap-8 px-4 sm:px-8">
            {/* Zone 1: Single-element Brand Wordmark */}
            <button
              type="button"
              onClick={() => setActiveTab('bookshelf')}
              className="font-editorial text-base sm:text-lg font-bold tracking-tight text-stone-900 dark:text-slate-100 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded-md"
            >
              墨声听书
            </button>

            {/* Zone 2: Clean single-line text nav links */}
            <nav aria-label="主导航" className="flex items-center gap-3.5 sm:gap-6 text-xs sm:text-sm font-medium">
              <button
                type="button"
                onClick={() => setActiveTab('bookshelf')}
                className={`min-h-[40px] border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'bookshelf'
                    ? 'border-teal-800 text-stone-950 dark:border-teal-400 dark:text-white'
                    : 'border-transparent text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                书架
              </button>

              <button
                type="button"
                onClick={() => {
                  if (activeBook) setActiveTab('reader');
                }}
                disabled={!activeBook}
                className="min-h-[40px] border-b-2 border-transparent text-stone-600 transition-colors hover:text-stone-900 disabled:opacity-40 dark:text-slate-400 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
              >
                阅读器
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('android')}
                className={`min-h-[40px] border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'android'
                    ? 'border-teal-800 text-stone-950 dark:border-teal-400 dark:text-white'
                    : 'border-transparent text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Android 工程
              </button>
            </nav>

            {/* Zone 3: Single Primary Action */}
            <div className="shrink-0">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('bookshelf');
                  setImportModalOpen(true);
                }}
                className="inline-flex min-h-[38px] sm:min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-900 px-3 sm:px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-800 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">导入书籍</span>
                <span className="sm:hidden">导入</span>
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Main Views */}
      {activeTab === 'bookshelf' && (
        <BookshelfView
          books={books}
          progressMap={progressMap}
          importModalOpen={importModalOpen}
          onCloseImportModal={() => setImportModalOpen(false)}
          onOpenImportModal={() => setImportModalOpen(true)}
          onOpenBook={handleOpenBook}
          onTogglePin={handleTogglePin}
          onDeleteBook={handleDeleteBook}
          onImportFiles={handleImportFiles}
        />
      )}

      {activeTab === 'reader' && activeBook && (
        <ReaderView
          book={activeBook}
          progress={progressMap[activeBook.id]}
          settings={readerSettings}
          ttsSettings={ttsSettings}
          ttsState={audiobook.state}
          autoOpenTts={autoOpenTts}
          onConsumeAutoOpenTts={() => setAutoOpenTts(false)}
          onBackToShelf={() => setActiveTab('bookshelf')}
          onUpdateSettings={handleUpdateReaderSettings}
          onUpdateTtsSettings={handleUpdateTtsSettings}
          onSaveProgress={handleSaveProgress}
          onPlayParagraph={(book, chIdx, paraIdx) => {
            void audiobook.playSegment(book, chIdx, paraIdx);
          }}
          onToggleTtsPlay={audiobook.togglePlay}
          onStopTts={audiobook.stop}
          onStepTtsParagraph={audiobook.stepParagraph}
          onSetSleepTimer={audiobook.setSleepTimer}
          onClearTtsCache={() => void audiobook.clearCache()}
        />
      )}

      {activeTab === 'android' && <AndroidStudioView />}
    </div>
  );
}
