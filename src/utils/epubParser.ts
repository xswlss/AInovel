import JSZip from 'jszip';
import type { Book, Chapter } from '../types/reader';
import { pickCoverTone } from './txtParser';

function resolveRelativePath(baseDir: string, relativePath: string): string {
  const cleanRel = decodeURIComponent(relativePath.split('#')[0].split('?')[0]);
  if (!baseDir) return cleanRel.replace(/^\/+/, '');
  const parts = `${baseDir}/${cleanRel}`.split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

function getDirName(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx === -1 ? '' : filePath.slice(0, idx);
}

function extractParagraphsFromHtml(html: string): { heading?: string; paragraphs: string[] } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Remove non-readable elements
  doc.querySelectorAll('script, style, svg, nav').forEach((el) => el.remove());

  const headingEl = doc.querySelector('h1, h2, h3, title');
  const heading = headingEl?.textContent?.trim() || undefined;

  const blocks = Array.from(doc.querySelectorAll('p, div, h1, h2, h3, h4, li, blockquote'));
  const paragraphs: string[] = [];
  const seen = new Set<string>();

  for (const el of blocks) {
    // Skip container divs that wrap other block elements
    if (el.tagName === 'DIV' && el.querySelector('p, div, h1, h2, h3')) {
      continue;
    }
    const text = (el.textContent ?? '').replace(/[\u3000\s]+/g, ' ').trim();
    if (text.length > 0 && !seen.has(text)) {
      paragraphs.push(text);
      seen.add(text);
    }
  }

  if (paragraphs.length === 0) {
    const fallbackText = (doc.body?.textContent ?? '')
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    return { heading, paragraphs: fallbackText };
  }

  return { heading, paragraphs };
}

function guessMimeType(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

export async function parseEpubBufferToBook(
  buffer: ArrayBuffer,
  fileName: string
): Promise<Book> {
  const zip = await JSZip.loadAsync(buffer);
  const xmlParser = new DOMParser();

  // 1. Locate OPF package path from META-INF/container.xml
  const containerFile = zip.file('META-INF/container.xml');
  if (!containerFile) {
    throw new Error('无效的 EPUB 文件：缺少 META-INF/container.xml');
  }

  const containerXml = await containerFile.async('text');
  const containerDoc = xmlParser.parseFromString(containerXml, 'application/xml');
  const rootfileEl = containerDoc.querySelector('rootfile');
  const opfPath = rootfileEl?.getAttribute('full-path');
  if (!opfPath) {
    throw new Error('无效的 EPUB 文件：未找到 OPF 路径');
  }

  const opfFile = zip.file(opfPath);
  if (!opfFile) {
    throw new Error(`无法读取 OPF 清单：${opfPath}`);
  }

  const opfDir = getDirName(opfPath);
  const opfXml = await opfFile.async('text');
  const opfDoc = xmlParser.parseFromString(opfXml, 'application/xml');

  // 2. Parse Metadata (title, creator, description)
  const titleNode = opfDoc.getElementsByTagNameNS('*', 'title')[0] ?? opfDoc.querySelector('title');
  const creatorNode = opfDoc.getElementsByTagNameNS('*', 'creator')[0] ?? opfDoc.querySelector('creator');
  const descNode = opfDoc.getElementsByTagNameNS('*', 'description')[0] ?? opfDoc.querySelector('description');

  const title =
    titleNode?.textContent?.trim() || fileName.replace(/\.epub$/i, '').trim() || '未命名 EPUB';
  const author = creatorNode?.textContent?.trim() || '佚名';
  const description = descNode?.textContent?.trim() || '';

  // 3. Build Manifest map
  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  const itemNodes = Array.from(opfDoc.querySelectorAll('manifest > item, item'));
  for (const item of itemNodes) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (id && href) {
      manifest.set(id, {
        href,
        mediaType: item.getAttribute('media-type') ?? '',
        properties: item.getAttribute('properties') ?? '',
      });
    }
  }

  // 4. Extract Cover Image (EPUB 2 meta[name=cover] or EPUB 3 properties="cover-image")
  let coverUrl: string | undefined;
  let coverHref: string | undefined;
  const coverMeta = opfDoc.querySelector('meta[name="cover"]');
  const coverId = coverMeta?.getAttribute('content');
  if (coverId && manifest.has(coverId)) {
    coverHref = manifest.get(coverId)?.href;
  } else {
    for (const item of manifest.values()) {
      if (item.properties.includes('cover-image') || /cover/i.test(item.href)) {
        if (item.mediaType.startsWith('image/')) {
          coverHref = item.href;
          break;
        }
      }
    }
  }

  if (coverHref) {
    const resolvedCoverPath = resolveRelativePath(opfDir, coverHref);
    const coverEntry = zip.file(resolvedCoverPath);
    if (coverEntry) {
      const base64 = await coverEntry.async('base64');
      coverUrl = `data:${guessMimeType(resolvedCoverPath)};base64,${base64}`;
    }
  }

  // 5. Parse NCX TOC titles (href -> title map)
  const tocTitles = new Map<string, string>();
  const ncxItem = Array.from(manifest.values()).find(
    (m) => m.mediaType === 'application/x-dtbncx+xml' || m.href.toLowerCase().endsWith('.ncx')
  );
  if (ncxItem) {
    const ncxPath = resolveRelativePath(opfDir, ncxItem.href);
    const ncxEntry = zip.file(ncxPath);
    if (ncxEntry) {
      const ncxXml = await ncxEntry.async('text');
      const ncxDoc = xmlParser.parseFromString(ncxXml, 'application/xml');
      const ncxDir = getDirName(ncxPath);
      const navPoints = Array.from(ncxDoc.querySelectorAll('navPoint'));
      for (const point of navPoints) {
        const label = point.querySelector('navLabel > text')?.textContent?.trim();
        const src = point.querySelector('content')?.getAttribute('src');
        if (label && src) {
          const fullSrc = resolveRelativePath(ncxDir, src);
          if (!tocTitles.has(fullSrc)) {
            tocTitles.set(fullSrc, label);
          }
        }
      }
    }
  }

  // 6. Walk Spine itemrefs in reading order
  const spineRefs = Array.from(opfDoc.querySelectorAll('spine > itemref, itemref'));
  const chapters: Chapter[] = [];

  for (const ref of spineRefs) {
    const idref = ref.getAttribute('idref');
    if (!idref) continue;
    const item = manifest.get(idref);
    if (!item) continue;

    const fullPath = resolveRelativePath(opfDir, item.href);
    const entry = zip.file(fullPath);
    if (!entry) continue;

    const html = await entry.async('text');
    const { heading, paragraphs } = extractParagraphsFromHtml(html);
    if (paragraphs.length === 0) continue;

    const chapterTitle =
      tocTitles.get(fullPath) || heading || `第 ${chapters.length + 1} 章`;
    const charCount = paragraphs.reduce((sum, p) => sum + p.length, 0);

    chapters.push({
      index: chapters.length,
      title: chapterTitle,
      paragraphs,
      charCount,
    });
  }

  if (chapters.length === 0) {
    throw new Error('EPUB 中未解析到可读正文内容');
  }

  const totalChars = chapters.reduce((sum, ch) => sum + ch.charCount, 0);
  const now = Date.now();

  return {
    id: `epub-${now}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    author,
    format: 'EPUB',
    encoding: 'UTF-8',
    coverUrl,
    coverTone: pickCoverTone(title),
    summary: description ? description.slice(0, 100) : chapters[0].paragraphs[0].slice(0, 90),
    chapters,
    totalChars,
    pinned: false,
    addedAt: now,
    lastReadAt: now,
  };
}
