import { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  FolderOpen,
  Headphones,
  Pin,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Book, ReadingProgress } from '../types/reader';
import { BookCover } from './BookCover';

interface BookshelfViewProps {
  books: Book[];
  progressMap: Record<string, ReadingProgress>;
  importModalOpen: boolean;
  onCloseImportModal: () => void;
  onOpenImportModal: () => void;
  onOpenBook: (bookId: string, startListening?: boolean) => void;
  onTogglePin: (bookId: string) => void;
  onDeleteBook: (bookId: string) => void;
  onImportFiles: (files: FileList | File[]) => Promise<{ imported: number; errors: string[] }>;
}

export function BookshelfView({
  books,
  progressMap,
  importModalOpen,
  onCloseImportModal,
  onOpenImportModal,
  onOpenBook,
  onTogglePin,
  onDeleteBook,
  onImportFiles,
}: BookshelfViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<'ALL' | 'TXT' | 'EPUB'>('ALL');
  const [isImporting, setIsImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{ imported: number; errors: string[] } | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const sortedBooks = useMemo(() => {
    return [...books]
      .filter((b) => {
        if (formatFilter !== 'ALL' && b.format !== formatFilter) return false;
        if (!searchQuery.trim()) return true;
        const q = searchQuery.trim().toLowerCase();
        return b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.lastReadAt - a.lastReadAt;
      });
  }, [books, formatFilter, searchQuery]);

  // Featured recently read book for immediate one-click resume
  const featuredBook = useMemo(() => {
    if (books.length === 0) return null;
    return [...books].sort((a, b) => b.lastReadAt - a.lastReadAt)[0];
  }, [books]);

  const handleFileSelection = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsImporting(true);
    setImportFeedback(null);
    const result = await onImportFiles(files);
    setIsImporting(false);
    setImportFeedback(result);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (folderInputRef.current) folderInputRef.current.value = '';
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await handleFileSelection(e.dataTransfer.files);
    }
  };

  const featuredProgress = featuredBook ? progressMap[featuredBook.id] : undefined;
  const featuredChapter =
    featuredBook && featuredProgress
      ? featuredBook.chapters[featuredProgress.chapterIndex]
      : featuredBook?.chapters[0];

  return (
    <main className="mx-auto w-full max-w-6xl px-5 pb-24 pt-7 sm:px-8">
      {/* Primary Focal Anchor: Continue Reading Resume Card */}
      {featuredBook && (
        <section
          aria-label="继续阅读"
          className="mb-10 rounded-2xl border border-stone-200/80 bg-white p-5 sm:p-7 dark:border-slate-800 dark:bg-[#1A1E24]"
        >
          <div className="grid grid-cols-1 gap-6 md:grid-cols-[148px_1fr] md:items-center">
            <button
              type="button"
              onClick={() => onOpenBook(featuredBook.id)}
              aria-label={`继续阅读《${featuredBook.title}》`}
              className="group w-32 sm:w-36 md:w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded-xl"
            >
              <BookCover book={featuredBook} />
            </button>

            <div className="flex min-w-0 flex-col justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-teal-800 dark:text-teal-300">
                  上次读到 · {featuredChapter?.title ?? '第一章'}
                </p>
                <h1 className="mt-1.5 font-editorial text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900 dark:text-slate-100 text-balance">
                  {featuredBook.title}
                </h1>
                <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500 dark:text-slate-400">
                  <span>{featuredBook.author}</span>
                  <span aria-hidden="true">·</span>
                  <span>{featuredBook.format}</span>
                  <span aria-hidden="true">·</span>
                  <span>{featuredBook.encoding}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">共 {featuredBook.chapters.length} 章</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    已读 {featuredProgress?.percent ?? 0}%
                  </span>
                </p>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-stone-600 dark:text-slate-300 line-clamp-2">
                  {featuredBook.summary}
                </p>
              </div>

              {/* Clean progress bar */}
              <div className="max-w-md">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200/80 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-teal-800 dark:bg-teal-400 transition-all duration-300"
                    style={{ width: `${Math.max(3, featuredProgress?.percent ?? 0)}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenBook(featuredBook.id, false)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400 whitespace-nowrap shrink-0"
                >
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  继续阅读
                </button>
                <button
                  type="button"
                  onClick={() => onOpenBook(featuredBook.id, true)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-300 bg-transparent px-4 py-2.5 text-sm font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Headphones className="h-4 w-4" aria-hidden="true" />
                  晓晓神经语音听书
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Bookshelf Toolbar: Title + Search + Format Filter */}
      <section aria-label="本地书架">
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-stone-900 dark:text-slate-100">
              本地书架
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-slate-400 tabular-nums">
              共藏书 {books.length} 本 · 支持 UTF-8 / GBK / GB18030 自动防乱码解析与 EPUB 封面目录提取
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 sm:w-56 sm:flex-none">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="搜索书名或作者"
                placeholder="搜索书名或作者..."
                className="min-h-[42px] w-full rounded-xl border border-stone-200 bg-white pl-9 pr-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-teal-700 focus:outline-none dark:border-slate-700 dark:bg-[#1A1E24] dark:text-slate-100"
              />
            </div>

            <div
              role="group"
              aria-label="书籍格式筛选"
              className="flex items-center gap-1 rounded-xl bg-stone-200/70 p-1 dark:bg-slate-800/80"
            >
              {(['ALL', 'TXT', 'EPUB'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setFormatFilter(fmt)}
                  className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    formatFilter === fmt
                      ? 'bg-white text-stone-900 shadow-xs dark:bg-slate-700 dark:text-white'
                      : 'text-stone-600 hover:text-stone-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {fmt === 'ALL' ? '全部' : fmt}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Book Grid */}
        {sortedBooks.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-stone-300 bg-white/60 py-16 text-center dark:border-slate-700 dark:bg-[#1A1E24]/50">
            <p className="text-sm font-medium text-stone-700 dark:text-slate-300">
              {books.length === 0 ? '书架还是空的，导入您的第一本本地小说吧' : '未找到匹配的书籍'}
            </p>
            <button
              type="button"
              onClick={onOpenImportModal}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-900 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 dark:bg-teal-500 dark:text-slate-950"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              导入 TXT / EPUB 文件
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {sortedBooks.map((book) => {
              const prog = progressMap[book.id];
              const pct = prog?.percent ?? 0;

              return (
                <article key={book.id} className="group flex flex-col">
                  <button
                    type="button"
                    onClick={() => onOpenBook(book.id)}
                    aria-label={`打开《${book.title}》，已读 ${pct}%`}
                    className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded-xl"
                  >
                    <BookCover book={book} />
                  </button>

                  <div className="mt-3 flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-semibold text-stone-900 dark:text-slate-100">
                        {book.title}
                      </h3>
                      <p className="mt-0.5 truncate text-xs text-stone-500 dark:text-slate-400 tabular-nums">
                        {book.pinned ? '置顶 · ' : ''}
                        {book.format} · 已读 {pct}%
                      </p>
                    </div>

                    <div className="flex items-center shrink-0">
                      <button
                        type="button"
                        onClick={() => onTogglePin(book.id)}
                        aria-label={book.pinned ? `取消置顶《${book.title}》` : `置顶《${book.title}》`}
                        title={book.pinned ? '取消置顶' : '置顶书籍'}
                        className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                          book.pinned
                            ? 'text-teal-800 bg-teal-900/10 dark:text-teal-300 dark:bg-teal-400/15'
                            : 'text-stone-400 hover:bg-stone-200/60 hover:text-stone-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        <Pin className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(book.id)}
                        aria-label={`删除《${book.title}》`}
                        title="移出书架"
                        className="flex h-9 w-9 items-center justify-center rounded-lg text-stone-400 transition-colors hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Delete Confirmation Dialog */}
      {confirmDeleteId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-[#1C2128]">
            <h3
              id="delete-dialog-title"
              className="text-base font-semibold text-stone-900 dark:text-slate-100"
            >
              移出书架
            </h3>
            <p className="mt-2 text-sm text-stone-600 dark:text-slate-300">
              确定要从本地书架移除《{books.find((b) => b.id === confirmDeleteId)?.title}》吗？阅读记录将一并清除。
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="min-h-[42px] rounded-xl px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteBook(confirmDeleteId);
                  setConfirmDeleteId(null);
                }}
                className="min-h-[42px] rounded-xl bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
              >
                确认移出
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Import TXT/EPUB & Folder Scan Modal */}
      {importModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-[#1C2128]">
            <div className="flex items-center justify-between">
              <h3
                id="import-modal-title"
                className="text-lg font-semibold text-stone-900 dark:text-slate-100"
              >
                导入本地书籍
              </h3>
              <button
                type="button"
                onClick={() => {
                  setImportFeedback(null);
                  onCloseImportModal();
                }}
                aria-label="关闭导入窗口"
                className="flex h-10 w-10 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-1.5 text-xs text-stone-500 dark:text-slate-400">
              所有文件均在本地解析并持久化保存，TXT 自动识别 UTF-8 / GBK / GB18030 编码并正则切分目录，EPUB 自动提取封面与章节。
            </p>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              className="mt-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-stone-300 bg-stone-50 px-6 py-8 text-center dark:border-slate-700 dark:bg-slate-900/60"
            >
              <Upload className="h-7 w-7 text-teal-800 dark:text-teal-400" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-stone-800 dark:text-slate-200">
                拖拽 .txt 或 .epub 文件到此处
              </p>
              <p className="mt-1 text-xs text-stone-500 dark:text-slate-400">
                支持批量选择多本小说，或直接扫描整个本地文件夹
              </p>

              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-900 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-500 dark:text-slate-950"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  {isImporting ? '解析中...' : '选择 TXT / EPUB 文件'}
                </button>

                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => folderInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 hover:bg-stone-100 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <FolderOpen className="h-4 w-4" aria-hidden="true" />
                  扫描本地文件夹
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".txt,.epub,text/plain,application/epub+zip"
                className="hidden"
                aria-label="选择本地 TXT 或 EPUB 文件"
                onChange={(e) => void handleFileSelection(e.target.files)}
              />
              <input
                ref={folderInputRef}
                type="file"
                multiple
                webkitdirectory=""
                className="hidden"
                aria-label="选择包含小说的文件夹"
                onChange={(e) => void handleFileSelection(e.target.files)}
              />
            </div>

            {importFeedback && (
              <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-900">
                <p className="font-medium text-teal-800 dark:text-teal-300">
                  成功导入 {importFeedback.imported} 本书籍到书架
                </p>
                {importFeedback.errors.length > 0 && (
                  <ul className="mt-1.5 space-y-1 text-red-700 dark:text-red-400">
                    {importFeedback.errors.slice(0, 4).map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
