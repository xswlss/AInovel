export type BookFormat = 'TXT' | 'EPUB';

export type ReaderThemeId = 'day' | 'parchment' | 'night';

export type FontFamilyId = 'serif' | 'sans';

export type TtsEngineMode = 'edge' | 'azure';

export type TtsVoiceId =
  | 'zh-CN-XiaoxiaoNeural'
  | 'zh-CN-XiaoyiNeural'
  | 'zh-CN-YunxiNeural'
  | 'zh-CN-YunjianNeural'
  | 'zh-CN-XiaoxuanNeural';

export interface Chapter {
  index: number;
  title: string;
  paragraphs: string[];
  charCount: number;
}

export interface Book {
  id: string;
  title: string;
  author: string;
  format: BookFormat;
  encoding: string;
  coverUrl?: string;
  coverTone: 'slate' | 'amber' | 'jade' | 'indigo' | 'terracotta';
  summary: string;
  chapters: Chapter[];
  totalChars: number;
  pinned: boolean;
  addedAt: number;
  lastReadAt: number;
}

export interface ReadingProgress {
  bookId: string;
  chapterIndex: number;
  paragraphIndex: number;
  scrollOffset: number;
  percent: number;
  updatedAt: number;
}

export interface ReaderSettings {
  theme: ReaderThemeId;
  fontSize: number; // 15 - 26 px
  lineHeight: number; // 1.5 - 2.2
  marginHorizontal: number; // 16 - 56 px
  fontFamily: FontFamilyId;
}

export interface TtsVoiceMeta {
  id: TtsVoiceId;
  name: string;
  role: string;
  gender: '女声' | '男声';
  style: string;
}

export interface TtsSettings {
  voice: TtsVoiceId;
  speed: number; // 0.5 - 2.0
  sleepTimerMinutes: 0 | 15 | 30 | 60;
  engineMode: TtsEngineMode;
  azureKey: string;
  azureRegion: string;
  preloadCount: number; // Number of upcoming paragraphs to prefetch
}

export interface AndroidSourceFile {
  path: string;
  module: 'gradle' | 'manifest' | 'data' | 'parser' | 'tts' | 'ui' | 'guide';
  language: 'kotlin' | 'xml' | 'markdown' | 'toml';
  summary: string;
  content: string;
}
