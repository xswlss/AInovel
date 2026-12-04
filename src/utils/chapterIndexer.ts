export interface ChapterMarker {
  index: number;
  title: string;
  startCharIndex: number;
  endCharIndex: number;
  contentStartCharIndex: number;
  charLength: number;
  preview: string;
}

const CHAPTER_LINE_REGEX =
  /^[\u3000\s]*((?:(?:卷[零〇一二两三四五六七八九十百千万0-9]{1,5}\s*)?第[零〇一二两三四五六七八九十百千万0-9]{1,8}[章节回卷集部篇])|(?:[序楔引尾终][章子声]?)|(?:番外(?:篇)?)|(?:正文\s*第?[0-9零一二三四五六七八九十百千万]+[章节回]?)|(?:Chapter\s+[0-9IVXLCDM]+)|(?:Prologue|Epilogue))(?:\s*[:：\-—·.]?\s*.{0,48})?[\u3000\s]*$/gim;

function makePreview(text: string): string {
  return text.replace(/[\r\n\u3000\s]+/g, ' ').trim().slice(0, 64);
}

/**
 * TypeScript counterpart of Kotlin ChapterParserService:
 * Parses a full book string and extracts chapter titles with exact character start/end indices.
 */
export function indexBookChapters(fullText: string, fallbackTitle = '正文'): ChapterMarker[] {
  if (!fullText.trim()) return [];

  const matches: { title: string; start: number; end: number }[] = [];
  CHAPTER_LINE_REGEX.lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = CHAPTER_LINE_REGEX.exec(fullText)) !== null) {
    const clean = m[0].trim();
    if (clean.length > 0 && clean.length <= 56) {
      matches.push({
        title: clean.replace(/\s+/g, ' '),
        start: m.index,
        end: m.index + m[0].length,
      });
    }
  }

  if (matches.length === 0) {
    return [
      {
        index: 0,
        title: fallbackTitle,
        startCharIndex: 0,
        endCharIndex: fullText.length,
        contentStartCharIndex: 0,
        charLength: fullText.length,
        preview: makePreview(fullText),
      },
    ];
  }

  const markers: ChapterMarker[] = [];

  if (matches[0].start > 0) {
    const preamble = fullText.slice(0, matches[0].start).trim();
    if (preamble.length >= 30) {
      markers.push({
        index: 0,
        title: '序幕',
        startCharIndex: 0,
        endCharIndex: matches[0].start,
        contentStartCharIndex: 0,
        charLength: matches[0].start,
        preview: makePreview(preamble),
      });
    }
  }

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].start : fullText.length;
    const body = fullText.slice(cur.end, nextStart).trim();

    markers.push({
      index: markers.length,
      title: cur.title,
      startCharIndex: cur.start,
      endCharIndex: nextStart,
      contentStartCharIndex: cur.end,
      charLength: Math.max(0, nextStart - cur.start),
      preview: makePreview(body),
    });
  }

  return markers;
}

export function findChapterMarkerAtOffset(
  markers: ChapterMarker[],
  charOffset: number
): ChapterMarker | null {
  if (markers.length === 0) return null;
  const clamped = Math.max(0, Math.min(charOffset, markers[markers.length - 1].endCharIndex));
  let low = 0;
  let high = markers.length - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    const item = markers[mid];
    if (clamped < item.startCharIndex) {
      high = mid - 1;
    } else if (clamped >= item.endCharIndex && mid < markers.length - 1) {
      low = mid + 1;
    } else {
      return item;
    }
  }
  return markers[0];
}
