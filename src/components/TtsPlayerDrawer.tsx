import {
  Clock,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { Book, TtsSettings } from '../types/reader';
import type { AudiobookState } from '../hooks/useAudiobookPlayer';
import { formatRemainingTimer, MICROSOFT_NEURAL_VOICES } from '../utils/ttsVoices';

interface TtsPlayerDrawerProps {
  book: Book;
  chapterIndex: number;
  ttsSettings: TtsSettings;
  ttsState: AudiobookState;
  onUpdateTtsSettings: (next: TtsSettings) => void;
  onTogglePlay: () => void;
  onStop: () => void;
  onStepParagraph: (delta: number) => void;
  onJumpChapter: (chapterIdx: number) => void;
  onSetSleepTimer: (minutes: 0 | 15 | 30 | 60) => void;
  onClearCache: () => void;
  onClose: () => void;
}

const SLEEP_OPTIONS: { minutes: 0 | 15 | 30 | 60; label: string }[] = [
  { minutes: 0, label: '不定时' },
  { minutes: 15, label: '15 分钟' },
  { minutes: 30, label: '30 分钟' },
  { minutes: 60, label: '60 分钟' },
];

export function TtsPlayerDrawer({
  book,
  chapterIndex,
  ttsSettings,
  ttsState,
  onUpdateTtsSettings,
  onTogglePlay,
  onStop,
  onStepParagraph,
  onJumpChapter,
  onSetSleepTimer,
  onClearCache,
  onClose,
}: TtsPlayerDrawerProps) {
  const currentChapter = book.chapters[chapterIndex];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tts-sheet-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-stone-200 bg-white p-6 text-stone-900 shadow-2xl sm:rounded-3xl dark:border-slate-700 dark:bg-[#1A1F26] dark:text-slate-100">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="tts-sheet-title" className="text-lg font-semibold">
              微软神经语音听书
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-slate-400">
              {book.title} · {currentChapter?.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭听书面板"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Transport Controls */}
        <div className="mt-5 flex flex-col items-center rounded-2xl border border-stone-200/80 bg-stone-50 p-4 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onJumpChapter(Math.max(0, chapterIndex - 1))}
              disabled={chapterIndex <= 0}
              aria-label="上一章"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <SkipBack className="h-4 w-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => onStepParagraph(-1)}
              aria-label="上一段"
              className="min-h-[44px] rounded-xl px-3 text-xs font-medium text-stone-700 hover:bg-stone-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              上一段
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={ttsState.isPlaying ? '暂停听书' : '开始听书'}
              className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-900 text-white shadow-sm transition-transform hover:bg-teal-800 active:scale-95 dark:bg-teal-500 dark:text-slate-950"
            >
              {ttsState.isPlaying ? (
                <Pause className="h-6 w-6" aria-hidden="true" />
              ) : (
                <Play className="h-6 w-6 translate-x-0.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onStepParagraph(1)}
              aria-label="下一段"
              className="min-h-[44px] rounded-xl px-3 text-xs font-medium text-stone-700 hover:bg-stone-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              下一段
            </button>

            <button
              type="button"
              onClick={() => onJumpChapter(Math.min(book.chapters.length - 1, chapterIndex + 1))}
              disabled={chapterIndex >= book.chapters.length - 1}
              aria-label="下一章"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-stone-300 bg-white text-stone-700 hover:bg-stone-100 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-slate-400 tabular-nums">
            <span>
              {ttsState.isLoading
                ? '正在合成并预加载后续段落...'
                : ttsState.isPlaying
                  ? `正在朗读第 ${ttsState.activeParagraphIndex + 1} / ${currentChapter?.paragraphs.length ?? 0} 段`
                  : '已就绪 · 支持分段预加载与后台 MediaSession 媒体键控制'}
            </span>
            {ttsState.isPlaying && (
              <button
                type="button"
                onClick={onStop}
                className="inline-flex items-center gap-1 text-red-700 hover:underline dark:text-red-400"
              >
                <Square className="h-3 w-3" aria-hidden="true" />
                停止
              </button>
            )}
          </div>

          {ttsState.statusNote && (
            <p className="mt-2 text-xs text-teal-800 dark:text-teal-300">{ttsState.statusNote}</p>
          )}
        </div>

        {/* 5 Built-in Microsoft Neural Voices */}
        <div className="mt-6">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <Volume2 className="h-4 w-4 text-teal-800 dark:text-teal-400" aria-hidden="true" />
              微软神经语音音色
            </h3>
            <span className="text-xs text-stone-500 dark:text-slate-400">
              默认 zh-CN-XiaoxiaoNeural
            </span>
          </div>

          <div className="space-y-2">
            {MICROSOFT_NEURAL_VOICES.map((voice) => {
              const selected = ttsSettings.voice === voice.id;
              return (
                <button
                  key={voice.id}
                  type="button"
                  onClick={() => onUpdateTtsSettings({ ...ttsSettings, voice: voice.id })}
                  className={`flex min-h-[52px] w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                    selected
                      ? 'border-teal-700 bg-teal-900/8 text-teal-950 dark:border-teal-400 dark:bg-teal-400/12 dark:text-teal-100'
                      : 'border-stone-200 hover:bg-stone-50 dark:border-slate-800 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div>
                    <p className="text-sm font-medium">
                      {voice.name} · {voice.role}
                    </p>
                    <p className="text-xs text-stone-500 dark:text-slate-400">{voice.style}</p>
                  </div>
                  <span className="font-code text-[11px] text-stone-400 dark:text-slate-500 shrink-0">
                    {voice.id}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Speed Slider (0.5x ~ 2.0x) */}
        <div className="mt-6">
          <label className="flex flex-col gap-2">
            <span className="flex items-center justify-between text-sm font-medium">
              <span>朗读语速</span>
              <span className="tabular-nums text-teal-800 dark:text-teal-300">
                {ttsSettings.speed.toFixed(2)}x
              </span>
            </span>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.1}
              value={ttsSettings.speed}
              onChange={(e) =>
                onUpdateTtsSettings({ ...ttsSettings, speed: Number(e.target.value) })
              }
              className="accent-teal-800 dark:accent-teal-400"
            />
            <span className="flex justify-between text-[11px] text-stone-400 tabular-nums">
              <span>0.5x 慢速</span>
              <span>1.0x 标准</span>
              <span>1.5x 轻快</span>
              <span>2.0x 极速</span>
            </span>
          </label>
        </div>

        {/* Sleep Timer (15 / 30 / 60 min) */}
        <div className="mt-6">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">
              <Clock className="h-4 w-4 text-teal-800 dark:text-teal-400" aria-hidden="true" />
              定时关闭
            </h3>
            <span className="text-xs text-stone-500 dark:text-slate-400 tabular-nums">
              {ttsState.sleepSecondsLeft > 0
                ? `剩余 ${formatRemainingTimer(ttsState.sleepSecondsLeft)}`
                : '未开启定时'}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {SLEEP_OPTIONS.map((opt) => {
              const active =
                ttsState.sleepSecondsLeft > 0
                  ? ttsSettings.sleepTimerMinutes === opt.minutes
                  : opt.minutes === 0;
              return (
                <button
                  key={opt.minutes}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    onUpdateTtsSettings({ ...ttsSettings, sleepTimerMinutes: opt.minutes });
                    onSetSleepTimer(opt.minutes);
                  }}
                  className={`min-h-[42px] rounded-xl border text-xs font-medium whitespace-nowrap ${
                    active
                      ? 'border-teal-800 bg-teal-900 text-white dark:border-teal-400 dark:bg-teal-500 dark:text-slate-950'
                      : 'border-stone-200 hover:bg-stone-50 dark:border-slate-700 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* TTS Engine Mode (Edge TTS WebSocket vs Azure Speech REST API) & Cache */}
        <div className="mt-6 border-t border-stone-200 pt-5 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold">语音接入引擎</span>
            <div className="flex items-center gap-1 rounded-xl bg-stone-100 p-1 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => onUpdateTtsSettings({ ...ttsSettings, engineMode: 'edge' })}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  ttsSettings.engineMode === 'edge'
                    ? 'bg-white text-stone-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-stone-500 dark:text-slate-400'
                }`}
              >
                Edge TTS 免费协议
              </button>
              <button
                type="button"
                onClick={() => onUpdateTtsSettings({ ...ttsSettings, engineMode: 'azure' })}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  ttsSettings.engineMode === 'azure'
                    ? 'bg-white text-stone-900 shadow-xs dark:bg-slate-700 dark:text-white'
                    : 'text-stone-500 dark:text-slate-400'
                }`}
              >
                Azure Speech API
              </button>
            </div>
          </div>

          {ttsSettings.engineMode === 'azure' && (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-stone-600 dark:text-slate-300">Azure Speech Key</span>
                <input
                  type="password"
                  value={ttsSettings.azureKey}
                  onChange={(e) =>
                    onUpdateTtsSettings({ ...ttsSettings, azureKey: e.target.value })
                  }
                  placeholder="输入微软认知服务密钥"
                  className="min-h-[40px] rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm focus:border-teal-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-stone-600 dark:text-slate-300">Region 区域</span>
                <input
                  type="text"
                  value={ttsSettings.azureRegion}
                  onChange={(e) =>
                    onUpdateTtsSettings({ ...ttsSettings, azureRegion: e.target.value })
                  }
                  placeholder="例如 eastasia / eastus"
                  className="min-h-[40px] rounded-xl border border-stone-200 bg-stone-50 px-3 text-sm focus:border-teal-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between text-xs text-stone-500 dark:text-slate-400">
            <span className="tabular-nums">
              已缓存音频段落：{ttsState.cachedSegmentsCount} 段（预加载后续 {ttsSettings.preloadCount} 段）
            </span>
            <button
              type="button"
              onClick={onClearCache}
              className="inline-flex items-center gap-1 text-stone-600 hover:text-red-700 dark:text-slate-300 dark:hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              清理缓存
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
