import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeBufferAuto } from './charsetDetector';
import { splitTxtIntoChapters, parseTxtBufferToBook } from './txtParser';
import {
  calculateReadingPercent,
  formatRemainingTimer,
  formatSpeedToSsmlRate,
  MICROSOFT_NEURAL_VOICES,
} from './ttsVoices';

test('charsetDetector decodes UTF-8 with and without BOM', () => {
  const sample = '第一章 初入江湖\n秋风吹过江南水乡。';
  const utf8Bytes = new TextEncoder().encode(sample);
  const res = decodeBufferAuto(utf8Bytes);
  assert.equal(res.encoding, 'UTF-8');
  assert.equal(res.text, sample);

  const bomBytes = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8Bytes]);
  const bomRes = decodeBufferAuto(bomBytes);
  assert.equal(bomRes.encoding, 'UTF-8');
  assert.equal(bomRes.text, sample);
});

test('charsetDetector detects GB18030/GBK Chinese bytes without mojibake', () => {
  // GBK/GB18030 encoded bytes for "第一章 江湖夜雨"
  // 第=B5DA 一=D2BB 章=D5C2 space=20 江=BDAD 湖=BAFE 夜=D2B9 雨=D3EA
  const gbkBytes = new Uint8Array([
    0xb5, 0xda, 0xd2, 0xbb, 0xd5, 0xc2, 0x20, 0xbd, 0xad, 0xba, 0xfe, 0xd2, 0xb9, 0xd3, 0xea,
  ]);
  const res = decodeBufferAuto(gbkBytes);
  assert.equal(res.encoding, 'GB18030');
  assert.equal(res.text, '第一章 江湖夜雨');
});

test('txtParser splits Chinese novel chapters via regex accurately', () => {
  const raw = [
    '序章 风起',
    '那年冬夜大雪纷飞。',
    '第一章 远行',
    '少年背起行囊离开了山谷。',
    '沿着青石路一直向南。',
    '第二章 听雨楼',
    '城东有一座听雨楼，檐下挂满风铃。',
  ].join('\n');

  const chapters = splitTxtIntoChapters(raw);
  assert.equal(chapters.length, 3);
  assert.equal(chapters[0].title, '序章 风起');
  assert.equal(chapters[1].title, '第一章 远行');
  assert.equal(chapters[1].paragraphs.length, 2);
  assert.equal(chapters[2].title, '第二章 听雨楼');
});

test('parseTxtBufferToBook extracts author, encoding, and total characters', () => {
  const content = '作者：古龙\n第一章 离别钩\n冷风吹过客栈门前。\n第二章 归途\n天边泛起微光。';
  const bytes = new TextEncoder().encode(content);
  const book = parseTxtBufferToBook(bytes, '离别钩.txt');
  assert.equal(book.title, '离别钩');
  assert.equal(book.author, '古龙');
  assert.equal(book.format, 'TXT');
  assert.equal(book.encoding, 'UTF-8');
  assert.ok(book.chapters.length >= 2);
  assert.ok(book.totalChars > 10);
});

test('TTS voices registry includes all 5 Microsoft neural voices with Xiaoxiao default', () => {
  const ids = MICROSOFT_NEURAL_VOICES.map((v) => v.id);
  assert.equal(ids[0], 'zh-CN-XiaoxiaoNeural');
  assert.ok(ids.includes('zh-CN-XiaoyiNeural'));
  assert.ok(ids.includes('zh-CN-YunxiNeural'));
  assert.ok(ids.includes('zh-CN-YunjianNeural'));
  assert.ok(ids.includes('zh-CN-XiaoxuanNeural'));
});

test('formatSpeedToSsmlRate converts 0.5x-2.0x speed to SSML prosody rate', () => {
  assert.equal(formatSpeedToSsmlRate(1.0), '+0%');
  assert.equal(formatSpeedToSsmlRate(1.5), '+50%');
  assert.equal(formatSpeedToSsmlRate(0.75), '-25%');
  assert.equal(formatSpeedToSsmlRate(2.0), '+100%');
  assert.equal(formatSpeedToSsmlRate(0.5), '-50%');
});

test('calculateReadingPercent and formatRemainingTimer work accurately', () => {
  const chapters = splitTxtIntoChapters(
    '第一章 一\n一二三四五六七八九十\n第二章 二\n一二三四五六七八九十'
  );
  assert.equal(calculateReadingPercent(chapters, 0, 0), 50);
  assert.equal(calculateReadingPercent(chapters, 1, 0), 100);
  assert.equal(formatRemainingTimer(905), '15:05');
  assert.equal(formatRemainingTimer(0), '不定时');
});

test('chapterIndexer extracts exact character indices and locates chapters by offset', async () => {
  const { indexBookChapters, findChapterMarkerAtOffset } = await import('./chapterIndexer');
  const fullText = '第一章 初见\n青石巷口灯火微明。\n第二章 离别\n渡口秋风吹散薄雾。\nChapter 3 Return\nBack at dusk.';
  const markers = indexBookChapters(fullText);
  assert.equal(markers.length, 3);
  assert.equal(markers[0].title, '第一章 初见');
  assert.equal(markers[0].startCharIndex, 0);
  assert.equal(fullText.slice(markers[1].startCharIndex, markers[1].contentStartCharIndex).trim(), '第二章 离别');
  assert.equal(markers[2].title, 'Chapter 3 Return');

  const hit = findChapterMarkerAtOffset(markers, markers[1].startCharIndex + 4);
  assert.equal(hit?.index, 1);
  assert.equal(hit?.title, '第二章 离别');
});

