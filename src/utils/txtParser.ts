import type { Book, Chapter } from '../types/reader';
import { decodeBufferAuto } from './charsetDetector';

/**
 * Matches common Chinese and English novel chapter headers:
 * - 第一章 / 第12回 / 第零百零八节 / 卷三 第九章
 * - 序章 / 楔子 / 引子 / 尾声 / 终章 / 番外
 * - Chapter 1 / CHAPTER XII / Prologue / Epilogue
 */
export const CHAPTER_HEADING_REGEX =
  /^\s*(?:(?:第[零〇一二两三四五六七八九十百千万0-9]{1,8}[章节回卷集部篇])|(?:[序楔引尾终][章子声]?)|(?:番外(?:篇)?)|(?:正文\s*第?[0-9零一二三四五六七八九十百千万]+[章节回]?)|(?:Chapter\s+[0-9IVXLCDM]+)|(?:Prologue|Epilogue))(?:\s*[:：\-—·.]?\s*.{0,48})?$/i;

const FALLBACK_CHUNK_CHARS = 3500;

export function normalizeParagraphs(rawText: string): string[] {
  return rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(/^[\u3000\s]+|[\u3000\s]+$/g, ''))
    .filter((line) => line.length > 0);
}

export function splitTxtIntoChapters(rawText: string, fallbackTitle = '正文'): Chapter[] {
  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const detected: { title: string; bodyLines: string[] }[] = [];

  let currentTitle = '';
  let currentLines: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.replace(/^[\u3000\s]+|[\u3000\s]+$/g, '');
    if (!trimmed) continue;

    if (trimmed.length <= 54 && CHAPTER_HEADING_REGEX.test(trimmed)) {
      if (currentLines.length > 0 || currentTitle) {
        detected.push({
          title: currentTitle || '序幕',
          bodyLines: currentLines,
        });
      }
      currentTitle = trimmed;
      currentLines = [];
    } else {
      currentLines.push(trimmed);
    }
  }

  if (currentLines.length > 0 || currentTitle) {
    detected.push({
      title: currentTitle || fallbackTitle,
      bodyLines: currentLines,
    });
  }

  // Filter out empty stub chapters (unless it's the only chapter)
  const nonEmpty = detected.filter((c) => c.bodyLines.length > 0);
  const effective = nonEmpty.length > 0 ? nonEmpty : detected;

  // If no chapters were matched and text is long, chunk evenly into readable sections
  if (effective.length <= 1) {
    const allParagraphs = normalizeParagraphs(rawText);
    const totalLength = allParagraphs.reduce((sum, p) => sum + p.length, 0);
    if (totalLength > FALLBACK_CHUNK_CHARS * 1.4) {
      const chapters: Chapter[] = [];
      let bucket: string[] = [];
      let bucketChars = 0;

      for (const p of allParagraphs) {
        bucket.push(p);
        bucketChars += p.length;
        if (bucketChars >= FALLBACK_CHUNK_CHARS) {
          chapters.push({
            index: chapters.length,
            title: `第 ${chapters.length + 1} 节`,
            paragraphs: bucket,
            charCount: bucketChars,
          });
          bucket = [];
          bucketChars = 0;
        }
      }
      if (bucket.length > 0) {
        chapters.push({
          index: chapters.length,
          title: `第 ${chapters.length + 1} 节`,
          paragraphs: bucket,
          charCount: bucketChars,
        });
      }
      return chapters;
    }
  }

  return effective.map((item, idx) => {
    const paragraphs = item.bodyLines.length > 0 ? item.bodyLines : [item.title];
    const charCount = paragraphs.reduce((acc, p) => acc + p.length, 0);
    return {
      index: idx,
      title: item.title,
      paragraphs,
      charCount,
    };
  });
}

export function extractAuthorFromTxt(text: string): string {
  const head = text.slice(0, 600);
  const match = head.match(/(?:作者|著|Author)\s*[:：]\s*([^\r\n]{1,24})/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  return '本地导入';
}

const COVER_TONES: Book['coverTone'][] = ['slate', 'amber', 'jade', 'indigo', 'terracotta'];

export function pickCoverTone(seed: string): Book['coverTone'] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return COVER_TONES[hash % COVER_TONES.length];
}

export function parseTxtBufferToBook(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string
): Book {
  const { text, encoding } = decodeBufferAuto(buffer);
  const title = fileName.replace(/\.(txt|text)$/i, '').trim() || '未命名小说';
  const author = extractAuthorFromTxt(text);
  const chapters = splitTxtIntoChapters(text, title);
  const totalChars = chapters.reduce((sum, ch) => sum + ch.charCount, 0);
  const firstPara = chapters[0]?.paragraphs[0] ?? '本地 TXT 书籍';
  const now = Date.now();

  return {
    id: `txt-${now}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    author,
    format: 'TXT',
    encoding,
    coverTone: pickCoverTone(title),
    summary: firstPara.slice(0, 90),
    chapters,
    totalChars,
    pinned: false,
    addedAt: now,
    lastReadAt: now,
  };
}
