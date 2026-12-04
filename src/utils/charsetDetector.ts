export interface DecodedTextResult {
  text: string;
  encoding: 'UTF-8' | 'UTF-16LE' | 'UTF-16BE' | 'GB18030';
}

/**
 * Counts CJK Unified Ideographs and common Chinese punctuation to score decoded text quality.
 */
function scoreChineseReadability(sample: string): number {
  let cjkCount = 0;
  let replacementCount = 0;
  let controlCount = 0;

  for (let i = 0; i < sample.length; i++) {
    const code = sample.charCodeAt(i);
    if (code === 0xfffd) {
      replacementCount += 1;
    } else if (
      (code >= 0x4e00 && code <= 0x9fff) ||
      (code >= 0x3000 && code <= 0x303f) ||
      (code >= 0xff00 && code <= 0xffef)
    ) {
      cjkCount += 1;
    } else if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) {
      controlCount += 1;
    }
  }

  return cjkCount * 3 - replacementCount * 20 - controlCount * 10;
}

/**
 * Detects character encoding (UTF-8 BOM, UTF-16LE/BE BOM, strict UTF-8, or GB18030/GBK fallback)
 * so local Chinese TXT files never display mojibake.
 */
export function decodeBufferAuto(buffer: ArrayBuffer | Uint8Array): DecodedTextResult {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  // 1. Check BOM signatures first
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return {
      text: new TextDecoder('utf-8').decode(bytes.subarray(3)),
      encoding: 'UTF-8',
    };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return {
      text: new TextDecoder('utf-16le').decode(bytes.subarray(2)),
      encoding: 'UTF-16LE',
    };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return {
      text: new TextDecoder('utf-16be').decode(bytes.subarray(2)),
      encoding: 'UTF-16BE',
    };
  }

  // 2. Try strict UTF-8 decoding (throws on any invalid UTF-8 byte sequence such as GBK/GB18030)
  try {
    const strictUtf8 = new TextDecoder('utf-8', { fatal: true });
    const text = strictUtf8.decode(bytes);
    return { text, encoding: 'UTF-8' };
  } catch {
    // Not valid UTF-8 — test GB18030 (superset of GBK & GB2312) vs lenient UTF-8
  }

  const sampleSlice = bytes.subarray(0, Math.min(bytes.length, 32768));

  try {
    const gbDecoder = new TextDecoder('gb18030');
    const gbSample = gbDecoder.decode(sampleSlice);
    const utf8LenientSample = new TextDecoder('utf-8', { fatal: false }).decode(sampleSlice);

    if (scoreChineseReadability(gbSample) >= scoreChineseReadability(utf8LenientSample)) {
      return {
        text: gbDecoder.decode(bytes),
        encoding: 'GB18030',
      };
    }
  } catch {
    // Environment lacks gb18030 decoder; fall back to UTF-8
  }

  return {
    text: new TextDecoder('utf-8', { fatal: false }).decode(bytes),
    encoding: 'UTF-8',
  };
}
