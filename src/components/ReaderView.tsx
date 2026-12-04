import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Headphones,
  List,
  Pause,
  Play,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  Book,
  ReaderSettings,
  ReaderThemeId,
  ReadingProgress,
  TtsSettings,
} from '../types/reader';
import type { AudiobookState } from '../hooks/useAudiobookPlayer';
import { calculateReadingPercent, formatRemainingTimer, MICROSOFT_NEURAL_VOICES } from '../utils/ttsVoices';
import { TtsPlayerDrawer } from './TtsPlayerDrawer';

interface ReaderViewProps {
  book: Book;
  progress: ReadingProgress | undefined;
  settings: ReaderSettings;
  ttsSettings: TtsSettings;
  ttsState: AudiobookState;
  autoOpenTts?: boolean;
  onConsumeAutoOpenTts: () => void;
  onBackToShelf: () => void;
  onUpdateSettings: (next: ReaderSettings) => void;
  onUpdateTtsSettings: (next: TtsSettings) => void;
  onSaveProgress: (progress: ReadingProgress) => void;
  onPlayParagraph: (book: Book, chapterIndex: number, paragraphIndex: number) => void;
  onToggleTtsPlay: (book: Book, chapterIndex: number, startPara?: number) => void;
  onStopTts: () => void;
  onStepTtsParagraph: (delta: number) => void;
  onSetSleepTimer: (minutes: 0 | 15 | 30 | 60) => void;
  onClearTtsCache: () => void;
}

const THEME_STYLES: Record<
  ReaderThemeId,
  {
    label: string;
    swatch: string;
    canvas: string;
    chrome: string;
    text: string;
    muted: string;
    highlight: string;
    border: string;
  }
> = {
  day: {
    label: '日间白',
    swatch: 'bg-white border-stone-300',
    canvas: 'bg-[#FFFFFF] text-[#1C1917]',
    chrome: 'bg-white/95 text-[#1C1917] border-stone-200',
    text: 'text-[#1C1917]',
    muted: 'text-[#6B7280]',
    highlight: 'bg-teal-900/10 text-[#0F3D38] ring-1 ring-teal-800/20',
    border: 'border-stone-200',
  },
  parchment: {
    label: '护眼羊皮纸',
    swatch: 'bg-[#F4ECD8] border-[#D8CBAE]',
    canvas: 'bg-[#F4ECD8] text-[#33291E]',
    chrome: 'bg-[#EFE5CE]/95 text-[#33291E] border-[#DDD0B5]',
    text: 'text-[#33291E]',
    muted: 'text-[#776652]',
    highlight: 'bg-[#8C4A27]/12 text-[#2E1E12] ring-1 ring-[#8C4A27]/25',
    border: 'border-[#DDD0B5]',
  },
  night: {
    label: '夜间深色',
    swatch: 'bg-[#14171B] border-slate-700',
    canvas: 'bg-[#14171B] text-[#D8DDE4]',
    chrome: 'bg-[#1C2026]/95 text-[#E5E9F0] border-slate-800',
    text: 'text-[#D8DDE4] tracking-[0.01em]',
    muted: 'text-[#8C96A6]',
    highlight: 'bg-teal-400/14 text-[#F0FDFA] ring-1 ring-teal-400/30',
    border: 'border-slate-800',
  },
};

export function ReaderView({
  book,
  progress,
  settings,
  ttsSettings,
  ttsState,
  autoOpenTts,
  onConsumeAutoOpenTts,
  onBackToShelf,
  onUpdateSettings,
  onUpdateTtsSettings,
  onSaveProgress,
  onPlayParagraph,
  onToggleTtsPlay,
  onStopTts,
  onStepTtsParagraph,
  onSetSleepTimer,
  onClearTtsCache,
}: ReaderViewProps) {
  const [chapterIndex, setChapterIndex] = useState<number>(() =>
    Math.min(Math.max(0, progress?.chapterIndex ?? 0), Math.max(0, book.chapters.length - 1))
  );
  const [menuVisible, setMenuVisible] = useState(true);
  const [tocOpen, setTocOpen] = useState(false);
  const [typographyOpen, setTypographyOpen] = useState(false);
  const [ttsOpen, setTtsOpen] = useState(false);
  const [tocSearch, setTocSearch] = useState('');

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const paragraphRefs = useRef<Record<number, HTMLParagraphElement | null>>({});
  const restoredScrollRef = useRef<string | null>(null);

  const theme = THEME_STYLES[settings.theme];
  const currentChapter = book.chapters[chapterIndex] ?? book.chapters[0];
  const isTtsActiveInChapter =
    ttsState.activeBookId === book.id && ttsState.activeChapterIndex === chapterIndex;
  const activeParagraphIdx = isTtsActiveInChapter ? ttsState.activeParagraphIndex : -1;

  // Sync chapter index when book changes or TTS auto-advances chapter
  useEffect(() => {
    const initialIdx = Math.min(
      Math.max(0, progress?.chapterIndex ?? 0),
      Math.max(0, book.chapters.length - 1)
    );
    setChapterIndex(initialIdx);
    restoredScrollRef.current = null;
  }, [book.id]);

  useEffect(() => {
    if (
      ttsState.activeBookId === book.id &&
      ttsState.isPlaying &&
      ttsState.activeChapterIndex !== chapterIndex
    ) {
      setChapterIndex(ttsState.activeChapterIndex);
    }
  }, [book.id, chapterIndex, ttsState.activeBookId, ttsState.activeChapterIndex, ttsState.isPlaying]);

  useEffect(() => {
    if (autoOpenTts) {
      setTtsOpen(true);
      onConsumeAutoOpenTts();
    }
  }, [autoOpenTts, onConsumeAutoOpenTts]);

  // Restore exact scroll offset once when opening book
  useEffect(() => {
    if (!scrollContainerRef.current) return;
    if (restoredScrollRef.current === `${book.id}:${chapterIndex}`) return;
    restoredScrollRef.current = `${book.id}:${chapterIndex}`;
    if (progress && progress.chapterIndex === chapterIndex && progress.scrollOffset > 0) {
      scrollContainerRef.current.scrollTop = progress.scrollOffset;
    } else {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [book.id, chapterIndex, progress]);

  // Smoothly scroll to currently speaking paragraph during TTS playback
  useEffect(() => {
    if (activeParagraphIdx >= 0) {
      const el = paragraphRefs.current[activeParagraphIdx];
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeParagraphIdx]);

  // Save reading progress immediately when chapter changes
  const persistProgress = (chIdx: number, paraIdx: number, scrollTop: number) => {
    const percent = calculateReadingPercent(book.chapters, chIdx, paraIdx);
    onSaveProgress({
      bookId: book.id,
      chapterIndex: chIdx,
      paragraphIndex: paraIdx,
      scrollOffset: Math.round(scrollTop),
      percent,
      updatedAt: Date.now(),
    });
  };

  // Debounced scroll progress listener
  const scrollTimeoutRef = useRef<number | null>(null);
  const handleScroll = () => {
    if (scrollTimeoutRef.current) window.clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = window.setTimeout(() => {
      const el = scrollContainerRef.current;
      if (!el || !currentChapter) return;
      const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
      const ratio = Math.min(1, Math.max(0, el.scrollTop / maxScroll));
      const approxPara = Math.floor(ratio * Math.max(0, currentChapter.paragraphs.length - 1));
      persistProgress(chapterIndex, approxPara, el.scrollTop);
    }, 250);
  };

  const jumpToChapter = (targetIdx: number) => {
    const safeIdx = Math.max(0, Math.min(book.chapters.length - 1, targetIdx));
    setChapterIndex(safeIdx);
    setTocOpen(false);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    persistProgress(safeIdx, 0, 0);
  };

  const readingPercent = calculateReadingPercent(
    book.chapters,
    chapterIndex,
    activeParagraphIdx >= 0 ? activeParagraphIdx : progress?.chapterIndex === chapterIndex ? progress.paragraphIndex : 0
  );

  const activeVoiceMeta =
    MICROSOFT_NEURAL_VOICES.find((v) => v.id === ttsSettings.voice) ?? MICROSOFT_NEURAL_VOICES[0];

  const filteredToc = book.chapters.filter((ch) =>
    tocSearch.trim() ? ch.title.toLowerCase().includes(tocSearch.trim().toLowerCase()) : true
  );

  return (
    <div className={`relative flex h-screen w-full flex-col overflow-hidden transition-colors duration-200 ${theme.canvas}`}>
      {/* Floating Top Reader Bar (toggled by center tap) */}
      <div
        className={`absolute inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b px-4 backdrop-blur-md transition-all duration-200 ${theme.chrome} ${
          menuVisible ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onBackToShelf}
            aria-label="返回书架"
            className="flex h-11 w-11 items-center justify-center rounded-xl transition-colors hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{book.title}</p>
            <p className={`truncate text-xs ${theme.muted} tabular-nums`}>
              {currentChapter?.title} · 第 {chapterIndex + 1}/{book.chapters.length} 章 · {readingPercent}%
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setTtsOpen(true)}
            aria-label="打开微软神经语音听书面板"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10 whitespace-nowrap"
          >
            <Headphones className="h-4 w-4" aria-hidden="true" />
            <span>{ttsState.isPlaying ? `${activeVoiceMeta.name}朗读中` : '听书'}</span>
          </button>
        </div>
      </div>

      {/* Scrollable Reading Canvas — Click central area to toggle menu */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        onClick={(e) => {
          // Only toggle menu when clicking non-interactive reading surface
          const target = e.target as HTMLElement;
          if (target.closest('button, input, a')) return;
          setMenuVisible((prev) => {
            if (prev) setTypographyOpen(false);
            return !prev;
          });
        }}
        className="flex-1 overflow-y-auto cursor-pointer"
      >
        <article
          className="mx-auto max-w-3xl pb-36 pt-20"
          style={{
            paddingLeft: `${settings.marginHorizontal}px`,
            paddingRight: `${settings.marginHorizontal}px`,
          }}
        >
          <header className={`mb-8 border-b pb-5 ${theme.border}`}>
            <p className={`text-xs ${theme.muted} tabular-nums`}>
              {book.title} · {book.author} · 第 {chapterIndex + 1} / {book.chapters.length} 章
            </p>
            <h1
              className={`mt-2 font-semibold leading-snug ${
                settings.fontFamily === 'serif' ? 'font-editorial' : ''
              }`}
              style={{ fontSize: `${settings.fontSize + 7}px` }}
            >
              {currentChapter?.title}
            </h1>
          </header>

          <div
            className={`space-y-5 ${settings.fontFamily === 'serif' ? 'font-editorial' : ''}`}
            style={{
              fontSize: `${settings.fontSize}px`,
              lineHeight: settings.lineHeight,
            }}
          >
            {currentChapter?.paragraphs.map((para, idx) => {
              const isSpeaking = idx === activeParagraphIdx;
              return (
                <p
                  key={`${chapterIndex}-${idx}`}
                  ref={(el) => {
                    paragraphRefs.current[idx] = el;
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onPlayParagraph(book, chapterIndex, idx);
                  }}
                  title="双击此段可从此处开始微软神经语音朗读"
                  className={`rounded-xl px-2.5 py-1.5 indent-[2em] transition-colors duration-200 ${
                    isSpeaking ? theme.highlight : theme.text
                  }`}
                >
                  {para}
                </p>
              );
            })}
          </div>

          {/* Chapter Navigation Footer */}
          <nav
            aria-label="章节翻页"
            className={`mt-14 flex items-center justify-between gap-4 border-t pt-6 ${theme.border}`}
          >
            <button
              type="button"
              disabled={chapterIndex <= 0}
              onClick={(e) => {
                e.stopPropagation();
                jumpToChapter(chapterIndex - 1);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-current/20 px-4 py-2 text-sm font-medium transition-opacity hover:opacity-80 disabled:opacity-35 whitespace-nowrap"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              上一章
            </button>

            <span className={`text-xs ${theme.muted} tabular-nums`}>
              {chapterIndex + 1} / {book.chapters.length}
            </span>

            <button
              type="button"
              disabled={chapterIndex >= book.chapters.length - 1}
              onClick={(e) => {
                e.stopPropagation();
                jumpToChapter(chapterIndex + 1);
              }}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-current/20 px-4 py-2 text-sm font-medium transition-opacity hover:opacity-80 disabled:opacity-35 whitespace-nowrap"
            >
              下一章
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </nav>
        </article>
      </div>

      {/* Compact Mini Audiobook Bar when playing & main menu is hidden */}
      {!menuVisible && ttsState.isPlaying && (
        <div
          className={`absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 rounded-2xl border px-4 py-2 shadow-lg backdrop-blur-md ${theme.chrome}`}
        >
          <span className="text-xs font-medium whitespace-nowrap">
            {activeVoiceMeta.name} · 第 {activeParagraphIdx + 1} 段
          </span>
          {ttsState.sleepSecondsLeft > 0 && (
            <span className={`text-xs tabular-nums ${theme.muted}`}>
              {formatRemainingTimer(ttsState.sleepSecondsLeft)}
            </span>
          )}
          <button
            type="button"
            onClick={() => onToggleTtsPlay(book, chapterIndex)}
            aria-label={ttsState.isPlaying ? '暂停朗读' : '继续朗读'}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-900 text-white dark:bg-teal-500 dark:text-slate-950"
          >
            {ttsState.isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setTtsOpen(true)}
            aria-label="展开听书设置"
            className="text-xs underline underline-offset-2 whitespace-nowrap"
          >
            设置
          </button>
        </div>
      )}

      {/* Floating Bottom Control Sheet */}
      <div
        className={`absolute inset-x-0 bottom-0 z-30 border-t backdrop-blur-md transition-all duration-200 ${theme.chrome} ${
          menuVisible ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        {/* Expandable Typography & Theme Panel */}
        {typographyOpen && (
          <div className={`mx-auto max-w-3xl border-b px-5 py-4 ${theme.border}`}>
            {/* 3 Built-in Eye-Care Themes */}
            <div className="mb-4 flex items-center justify-between gap-3">
              <span className="text-xs font-medium whitespace-nowrap">阅读主题</span>
              <div className="grid flex-1 max-w-md grid-cols-3 gap-2">
                {(['day', 'parchment', 'night'] as ReaderThemeId[]).map((tid) => {
                  const t = THEME_STYLES[tid];
                  const active = settings.theme === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, theme: tid })}
                      className={`flex min-h-[40px] items-center justify-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap ${
                        active
                          ? 'border-teal-700 ring-2 ring-teal-700/25 dark:border-teal-400 dark:ring-teal-400/25'
                          : 'border-current/15 hover:border-current/35'
                      }`}
                    >
                      <span className={`h-3.5 w-3.5 rounded-full border ${t.swatch}`} aria-hidden="true" />
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Font size, Line height, Margin sliders */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="flex flex-col gap-1.5 text-xs">
                <span className="flex justify-between">
                  <span>字号</span>
                  <span className="tabular-nums opacity-75">{settings.fontSize}px</span>
                </span>
                <input
                  type="range"
                  min={15}
                  max={26}
                  step={1}
                  value={settings.fontSize}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, fontSize: Number(e.target.value) })
                  }
                  className="accent-teal-800 dark:accent-teal-400"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs">
                <span className="flex justify-between">
                  <span>行距</span>
                  <span className="tabular-nums opacity-75">{settings.lineHeight.toFixed(2)}x</span>
                </span>
                <input
                  type="range"
                  min={1.5}
                  max={2.2}
                  step={0.05}
                  value={settings.lineHeight}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, lineHeight: Number(e.target.value) })
                  }
                  className="accent-teal-800 dark:accent-teal-400"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs">
                <span className="flex justify-between">
                  <span>页边距</span>
                  <span className="tabular-nums opacity-75">{settings.marginHorizontal}px</span>
                </span>
                <input
                  type="range"
                  min={16}
                  max={56}
                  step={4}
                  value={settings.marginHorizontal}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, marginHorizontal: Number(e.target.value) })
                  }
                  className="accent-teal-800 dark:accent-teal-400"
                />
              </label>
            </div>

            {/* Font Family toggle */}
            <div className="mt-4 flex items-center justify-between">
              <span className="text-xs font-medium">正文字体</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, fontFamily: 'serif' })}
                  className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-medium font-editorial ${
                    settings.fontFamily === 'serif'
                      ? 'bg-teal-900 text-white dark:bg-teal-500 dark:text-slate-950'
                      : 'border border-current/20'
                  }`}
                >
                  思源宋体
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, fontFamily: 'sans' })}
                  className={`min-h-[36px] rounded-lg px-3 py-1 text-xs font-medium ${
                    settings.fontFamily === 'sans'
                      ? 'bg-teal-900 text-white dark:bg-teal-500 dark:text-slate-950'
                      : 'border border-current/20'
                  }`}
                >
                  思源黑体
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Chapter Slider & Action Buttons */}
        <div className="mx-auto max-w-3xl px-5 py-3">
          {book.chapters.length > 1 && (
            <div className="mb-2.5 flex items-center gap-3">
              <span className={`text-xs ${theme.muted} whitespace-nowrap tabular-nums`}>
                进度 {readingPercent}%
              </span>
              <input
                type="range"
                aria-label="章节进度条"
                min={0}
                max={book.chapters.length - 1}
                value={chapterIndex}
                onChange={(e) => jumpToChapter(Number(e.target.value))}
                className="flex-1 accent-teal-800 dark:accent-teal-400"
              />
              <span className={`text-xs ${theme.muted} whitespace-nowrap tabular-nums`}>
                {chapterIndex + 1}/{book.chapters.length}
              </span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                setTocOpen(true);
                setTypographyOpen(false);
              }}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl text-xs font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10"
            >
              <List className="h-4 w-4" aria-hidden="true" />
              章节目录
            </button>

            <button
              type="button"
              onClick={() => {
                setTtsOpen(true);
                setTypographyOpen(false);
              }}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl text-xs font-medium transition-colors ${
                ttsState.isPlaying
                  ? 'bg-teal-900 text-white dark:bg-teal-500 dark:text-slate-950'
                  : 'hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Headphones className="h-4 w-4" aria-hidden="true" />
              {ttsState.isPlaying ? '听书控制' : '微软听书'}
            </button>

            <button
              type="button"
              onClick={() => setTypographyOpen((prev) => !prev)}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl text-xs font-medium transition-colors ${
                typographyOpen
                  ? 'bg-black/10 dark:bg-white/15'
                  : 'hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              排版与主题
            </button>
          </div>
        </div>
      </div>

      {/* Table of Contents Slide-Over Drawer */}
      {tocOpen && (
        <div className="fixed inset-0 z-50 flex bg-black/45 backdrop-blur-xs">
          <aside
            aria-label="章节目录"
            className="flex h-full w-full max-w-sm flex-col border-r border-stone-200 bg-white text-stone-900 shadow-2xl dark:border-slate-800 dark:bg-[#191D23] dark:text-slate-100"
          >
            <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-slate-800">
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold">{book.title}</h2>
                <p className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                  共 {book.chapters.length} 章 · {book.encoding}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTocOpen(false)}
                aria-label="关闭目录"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="border-b border-stone-200 px-4 py-3 dark:border-slate-800">
              <input
                type="search"
                value={tocSearch}
                onChange={(e) => setTocSearch(e.target.value)}
                aria-label="筛选章节"
                placeholder="输入关键词快速跳转章节..."
                className="min-h-[40px] w-full rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm focus:border-teal-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-2">
              {filteredToc.map((ch) => {
                const active = ch.index === chapterIndex;
                return (
                  <button
                    key={ch.index}
                    type="button"
                    onClick={() => jumpToChapter(ch.index)}
                    className={`flex min-h-[46px] w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                      active
                        ? 'bg-teal-900/10 font-semibold text-teal-900 dark:bg-teal-400/15 dark:text-teal-300'
                        : 'text-stone-700 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="truncate pr-3">{ch.title}</span>
                    <span className="text-xs text-stone-400 tabular-nums shrink-0">
                      {ch.charCount} 字
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
          <button
            type="button"
            aria-label="点击遮罩关闭目录"
            className="flex-1 cursor-default"
            onClick={() => setTocOpen(false)}
          />
        </div>
      )}

      {/* Neural TTS Player Sheet */}
      {ttsOpen && (
        <TtsPlayerDrawer
          book={book}
          chapterIndex={chapterIndex}
          ttsSettings={ttsSettings}
          ttsState={ttsState}
          onUpdateTtsSettings={onUpdateTtsSettings}
          onTogglePlay={() => onToggleTtsPlay(book, chapterIndex)}
          onStop={onStopTts}
          onStepParagraph={onStepTtsParagraph}
          onJumpChapter={jumpToChapter}
          onSetSleepTimer={onSetSleepTimer}
          onClearCache={onClearTtsCache}
          onClose={() => setTtsOpen(false)}
        />
      )}
    </div>
  );
}
