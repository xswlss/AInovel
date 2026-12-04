import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, Play } from 'lucide-react';
import type { AndroidSourceFile } from '../types/reader';
import { ANDROID_PROJECT_FILES, downloadAndroidProjectZip } from '../data/androidProject';
import { findChapterMarkerAtOffset, indexBookChapters } from '../utils/chapterIndexer';

const MODULE_LABELS: Record<'all' | AndroidSourceFile['module'], string> = {
  all: '全部文件',
  parser: 'TXT / EPUB 解析',
  data: 'Room / DataStore',
  tts: '微软 TTS / 后台服务',
  ui: 'Compose MD3 界面',
  gradle: 'Gradle 配置',
  manifest: '权限清单',
  guide: 'APK 打包步骤',
};

const SAMPLE_NOVEL_TEXT = `引子
霜降时节，江南烟雨连绵不绝，旧渡口一盏青灯彻夜未熄。

第一章 苕溪夜泊
乌篷小舟破开微澜，船头挑着一盏湖州窑青瓷风灯，照见三尺水纹。
年轻人怀抱藤匣踏上青石阶，沿着湿漉漉的古巷走进镇心。

第二章 听雨书肆
半卷堂的木门吱呀作响，四壁高耸的书架散发着陈年樟木与松烟墨香。
掌柜接过拓片细看，沉声道出二十年前潮音阁的旧约。

Chapter 3 The Echo Pavilion
At dawn the mist lifted over the southern lake, revealing the timber pavilion built without a single iron nail.

尾声 远行
山高水长，风声与潮声皆成知音。`;

export function AndroidStudioView() {
  const [activeModule, setActiveModule] = useState<'all' | AndroidSourceFile['module']>('all');
  const [selectedPath, setSelectedPath] = useState<string>(
    'app/src/main/java/com/mosheng/reader/parser/ChapterParserService.kt'
  );
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showTester, setShowTester] = useState(false);
  const [sampleInput, setSampleInput] = useState(SAMPLE_NOVEL_TEXT);
  const [selectedMarkerIdx, setSelectedMarkerIdx] = useState(0);

  const filteredFiles = useMemo(() => {
    if (activeModule === 'all') return ANDROID_PROJECT_FILES;
    return ANDROID_PROJECT_FILES.filter((f) => f.module === activeModule);
  }, [activeModule]);

  const activeFile =
    ANDROID_PROJECT_FILES.find((f) => f.path === selectedPath) ?? filteredFiles[0] ?? ANDROID_PROJECT_FILES[0];

  const liveMarkers = useMemo(() => indexBookChapters(sampleInput, '正文'), [sampleInput]);
  const selectedMarker = liveMarkers[selectedMarkerIdx] ?? liveMarkers[0] ?? null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted frame
    }
  };

  const handleExportZip = async () => {
    setExporting(true);
    try {
      await downloadAndroidProjectZip();
    } finally {
      setExporting(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-5 pb-20 pt-7 sm:px-8">
      {/* Header Section */}
      <section className="mb-7 flex flex-col gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-teal-800 dark:text-teal-300">
            Kotlin + Jetpack Compose (MD3) · Room · DataStore · Media3 · Min SDK 26
          </p>
          <h1 className="mt-1.5 font-editorial text-2xl sm:text-3xl font-semibold text-stone-900 dark:text-slate-100 text-balance">
            Android 可编译 APK 完整源码工程
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-stone-600 dark:text-slate-400">
            包含完整项目目录、Gradle 依赖、权限清单、Room 书架进度表、ChapterParserService 章节正则字符索引服务、微软神经语音 WebSocket/Azure 客户端及 Release APK 打包指南。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowTester((prev) => !prev)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-800 transition-colors hover:bg-stone-100 dark:border-slate-700 dark:bg-[#1A1E24] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {showTester ? '返回源码浏览' : '实时验证章节索引服务'}
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={handleExportZip}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-teal-900 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-teal-800 disabled:opacity-60 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400 whitespace-nowrap"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            {exporting ? '打包中...' : '导出 Android 工程 (.zip)'}
          </button>
        </div>
      </section>

      {/* Interactive ChapterParserService Live Tester */}
      {showTester ? (
        <section
          aria-label="ChapterParserService 正则章节索引验证台"
          className="grid grid-cols-1 gap-6 lg:grid-cols-2"
        >
          <div className="flex flex-col rounded-2xl border border-stone-200 bg-white p-5 dark:border-slate-800 dark:bg-[#1A1E24]">
            <label htmlFor="chapter-parser-input" className="text-sm font-semibold text-stone-900 dark:text-slate-100">
              输入整本书文本（同步运行 ChapterParserService 正则规则）
            </label>
            <p className="mt-1 text-xs text-stone-500 dark:text-slate-400 tabular-nums">
              当前字符总数：{sampleInput.length} · 识别出 {liveMarkers.length} 个可导航章节节点
            </p>
            <textarea
              id="chapter-parser-input"
              value={sampleInput}
              onChange={(e) => {
                setSampleInput(e.target.value);
                setSelectedMarkerIdx(0);
              }}
              rows={15}
              className="mt-3 flex-1 rounded-xl border border-stone-200 bg-stone-50 p-3.5 font-code text-xs leading-relaxed text-stone-800 focus:border-teal-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            />
          </div>

          <div className="flex flex-col rounded-2xl border border-stone-200 bg-white p-5 dark:border-slate-800 dark:bg-[#1A1E24]">
            <h2 className="text-sm font-semibold text-stone-900 dark:text-slate-100">
              提取的 ChapterMarker 导航索引列表
            </h2>
            <p className="mt-1 text-xs text-stone-500 dark:text-slate-400">
              点击任意章节可校验字符起止索引与二分查找命中结果
            </p>

            <div className="mt-3 space-y-2 overflow-y-auto max-h-[300px]">
              {liveMarkers.map((marker) => {
                const active = marker.index === selectedMarker?.index;
                return (
                  <button
                    key={`${marker.index}-${marker.startCharIndex}`}
                    type="button"
                    onClick={() => setSelectedMarkerIdx(marker.index)}
                    className={`flex w-full flex-col rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      active
                        ? 'border-teal-700 bg-teal-900/8 dark:border-teal-400 dark:bg-teal-400/12'
                        : 'border-stone-200 hover:bg-stone-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-stone-900 dark:text-slate-100 truncate">
                        {marker.index + 1}. {marker.title}
                      </span>
                      <span className="font-code text-xs text-teal-800 dark:text-teal-300 tabular-nums shrink-0">
                        [{marker.startCharIndex}..{marker.endCharIndex}]
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-stone-500 dark:text-slate-400">
                      长度 {marker.charLength} 字符 · {marker.preview || '（无正文摘要）'}
                    </p>
                  </button>
                );
              })}
            </div>

            {selectedMarker && (
              <div className="mt-4 rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs dark:border-slate-700 dark:bg-slate-900">
                <p className="font-medium text-stone-900 dark:text-slate-100 tabular-nums">
                  定位校验：findChapterAtCharIndex({selectedMarker.startCharIndex + 1}) →{' '}
                  {findChapterMarkerAtOffset(liveMarkers, selectedMarker.startCharIndex + 1)?.title}
                </p>
                <p className="mt-1.5 text-stone-600 dark:text-slate-300 leading-relaxed">
                  {sampleInput.slice(selectedMarker.contentStartCharIndex, selectedMarker.endCharIndex).trim() ||
                    selectedMarker.title}
                </p>
              </div>
            )}
          </div>
        </section>
      ) : (
        <>
          {/* Module Filter Bar */}
          <div
            role="tablist"
            aria-label="源码模块筛选"
            className="mb-5 flex flex-wrap items-center gap-1.5"
          >
            {(Object.keys(MODULE_LABELS) as ('all' | AndroidSourceFile['module'])[]).map((mod) => (
              <button
                key={mod}
                type="button"
                role="tab"
                aria-selected={activeModule === mod}
                onClick={() => {
                  setActiveModule(mod);
                  const first =
                    mod === 'all'
                      ? ANDROID_PROJECT_FILES[0]
                      : ANDROID_PROJECT_FILES.find((f) => f.module === mod);
                  if (first) setSelectedPath(first.path);
                }}
                className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  activeModule === mod
                    ? 'bg-teal-900 text-white dark:bg-teal-500 dark:text-slate-950'
                    : 'bg-stone-200/70 text-stone-700 hover:bg-stone-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {MODULE_LABELS[mod]}
              </button>
            ))}
          </div>

          {/* 2-Column Code Explorer */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[300px_1fr]">
            {/* Project File Tree */}
            <aside
              aria-label="Android 工程文件树"
              className="rounded-2xl border border-stone-200 bg-white p-3 dark:border-slate-800 dark:bg-[#1A1E24]"
            >
              <p className="px-2.5 pb-2 pt-1 text-xs font-medium text-stone-500 dark:text-slate-400 tabular-nums">
                MoShengReader · {filteredFiles.length} 个核心文件
              </p>
              <div className="space-y-1 max-h-[600px] overflow-y-auto">
                {filteredFiles.map((file) => {
                  const isSelected = file.path === activeFile.path;
                  const shortName = file.path.split('/').pop() ?? file.path;
                  const dirPath = file.path.includes('/')
                    ? file.path.slice(0, file.path.lastIndexOf('/'))
                    : '项目根目录';
                  return (
                    <button
                      key={file.path}
                      type="button"
                      onClick={() => setSelectedPath(file.path)}
                      className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors ${
                        isSelected
                          ? 'bg-teal-900/10 text-teal-950 dark:bg-teal-400/15 dark:text-teal-200'
                          : 'text-stone-700 hover:bg-stone-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <FileCode2 className="mt-0.5 h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-code text-xs font-medium">{shortName}</p>
                        <p className="truncate text-[11px] text-stone-400 dark:text-slate-500">
                          {dirPath}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Full Source Viewer */}
            <section
              aria-label="源代码查看器"
              className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-slate-800 dark:bg-[#15191F]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-stone-50 px-5 py-3.5 dark:border-slate-800 dark:bg-[#1B2028]">
                <div className="min-w-0">
                  <p className="truncate font-code text-xs font-medium text-stone-900 dark:text-slate-100">
                    {activeFile.path}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500 dark:text-slate-400">
                    {activeFile.summary}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                      已复制
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      复制代码
                    </>
                  )}
                </button>
              </div>

              <div className="max-h-[600px] overflow-auto bg-[#16191E] p-5 text-[#E4E7EC]">
                <pre className="font-code text-[12.5px] leading-relaxed whitespace-pre">
                  <code>{activeFile.content}</code>
                </pre>
              </div>
            </section>
          </div>
        </>
      )}
    </main>
  );
}
