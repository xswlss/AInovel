import type { Chapter, TtsVoiceMeta } from '../types/reader';

export const MICROSOFT_NEURAL_VOICES: TtsVoiceMeta[] = [
  {
    id: 'zh-CN-XiaoxiaoNeural',
    name: '晓晓',
    role: '温暖自然女声',
    gender: '女声',
    style: '默认推荐 · 叙事舒缓',
  },
  {
    id: 'zh-CN-XiaoyiNeural',
    name: '晓伊',
    role: '活泼女声',
    gender: '女声',
    style: '轻快灵动 · 对话清脆',
  },
  {
    id: 'zh-CN-YunxiNeural',
    name: '云希',
    role: '阳光男声',
    gender: '男声',
    style: '少年清朗 · 节奏明快',
  },
  {
    id: 'zh-CN-YunjianNeural',
    name: '云健',
    role: '沉稳解说男声',
    gender: '男声',
    style: '浑厚大气 · 武侠历史',
  },
  {
    id: 'zh-CN-XiaoxuanNeural',
    name: '晓萱',
    role: '知性女声',
    gender: '女声',
    style: '温润知性 · 文学散文',
  },
];

export function formatSpeedToSsmlRate(speed: number): string {
  const clamped = Math.max(0.5, Math.min(2.0, Number.isFinite(speed) ? speed : 1.0));
  const pct = Math.round((clamped - 1.0) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
}

export function calculateReadingPercent(
  chapters: Chapter[],
  chapterIndex: number,
  paragraphIndex: number
): number {
  if (chapters.length === 0) return 0;
  const safeChapterIdx = Math.max(0, Math.min(chapters.length - 1, chapterIndex));
  const totalChars = chapters.reduce((acc, c) => acc + Math.max(1, c.charCount), 0);
  if (totalChars <= 0) return 0;

  let readChars = 0;
  for (let i = 0; i < safeChapterIdx; i++) {
    readChars += Math.max(1, chapters[i].charCount);
  }

  const currentChapter = chapters[safeChapterIdx];
  const paraCount = Math.max(1, currentChapter.paragraphs.length);
  const safeParaIdx = Math.max(0, Math.min(paraCount - 1, paragraphIndex));
  for (let p = 0; p <= safeParaIdx; p++) {
    readChars += currentChapter.paragraphs[p]?.length ?? 0;
  }

  return Math.min(100, Math.max(0, Math.round((readChars / totalChars) * 100)));
}

export function formatRemainingTimer(secondsLeft: number): string {
  if (secondsLeft <= 0) return '不定时';
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
