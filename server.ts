import crypto from 'node:crypto';
import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import WebSocket from 'ws';

const PORT = 3000;
const TRUSTED_CLIENT_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4';
const CHROMIUM_FULL_VERSION = '130.0.2849.68';
const SEC_MS_GEC_VERSION = `1-${CHROMIUM_FULL_VERSION}`;
const WIN_EPOCH_OFFSET_SECONDS = 11644473600;

function generateSecMsGec(): string {
  // Windows filetime ticks (100-ns intervals since 1601-01-01) rounded down to 5 minutes
  let ticks = Math.floor(Date.now() / 1000) + WIN_EPOCH_OFFSET_SECONDS;
  ticks -= ticks % 300;
  const ticks100ns = BigInt(ticks) * 10000000n;
  const payload = `${ticks100ns.toString()}${TRUSTED_CLIENT_TOKEN}`;
  return crypto.createHash('sha256').update(payload, 'ascii').digest('hex').toUpperCase();
}

function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatEdgeRate(speed: number): string {
  const clamped = Math.max(0.5, Math.min(2.0, Number.isFinite(speed) ? speed : 1.0));
  const pct = Math.round((clamped - 1.0) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
}

function buildSsml(text: string, voice: string, speed: number): string {
  const rate = formatEdgeRate(speed);
  return (
    `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='zh-CN'>` +
    `<voice name='${escapeXml(voice)}'>` +
    `<prosody pitch='+0Hz' rate='${rate}' volume='+0%'>` +
    `${escapeXml(text)}` +
    `</prosody></voice></speak>`
  );
}

async function synthesizeWithEdgeTts(text: string, voice: string, speed: number): Promise<Buffer> {
  const connectionId = crypto.randomUUID().replace(/-/g, '');
  const secMsGec = generateSecMsGec();
  const wsUrl =
    `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1` +
    `?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}` +
    `&Sec-MS-GEC=${secMsGec}` +
    `&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}` +
    `&ConnectionId=${connectionId}`;

  return new Promise<Buffer>((resolve, reject) => {
    const audioChunks: Buffer[] = [];
    let settled = false;

    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          ws.close();
        } catch {
          // ignore
        }
        reject(new Error('Edge TTS synthesis timed out'));
      }
    }, 12000);

    const ws = new WebSocket(wsUrl, {
      headers: {
        Pragma: 'no-cache',
        'Cache-Control': 'no-cache',
        Origin: 'chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold',
        'User-Agent':
          `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ` +
          `(KHTML, like Gecko) Chrome/${CHROMIUM_FULL_VERSION} Safari/537.36 Edg/${CHROMIUM_FULL_VERSION}`,
        'Accept-Encoding': 'gzip, deflate, br',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
    });

    ws.on('open', () => {
      const timestamp = new Date().toUTCString();
      const speechConfig =
        `X-Timestamp:${timestamp}\r\n` +
        `Content-Type:application/json; charset=utf-8\r\n` +
        `Path:speech.config\r\n\r\n` +
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataoptions: {
                  sentenceBoundaryEnabled: 'false',
                  wordBoundaryEnabled: 'false',
                },
                outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
              },
            },
          },
        });
      ws.send(speechConfig);

      const requestId = crypto.randomUUID().replace(/-/g, '');
      const ssml = buildSsml(text, voice, speed);
      const ssmlMessage =
        `X-RequestId:${requestId}\r\n` +
        `Content-Type:application/ssml+xml\r\n` +
        `X-Timestamp:${timestamp}\r\n` +
        `Path:ssml\r\n\r\n` +
        ssml;
      ws.send(ssmlMessage);
    });

    ws.on('message', (data: WebSocket.RawData, isBinary: boolean) => {
      if (isBinary) {
        const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
        if (buf.length < 2) return;
        const headerLength = buf.readUInt16BE(0);
        const audioStart = 2 + headerLength;
        if (audioStart < buf.length) {
          const headerText = buf.subarray(2, audioStart).toString('utf8');
          if (headerText.includes('Path:audio')) {
            audioChunks.push(buf.subarray(audioStart));
          }
        }
      } else {
        const msg = data.toString();
        if (msg.includes('Path:turn.end')) {
          if (!settled) {
            settled = true;
            clearTimeout(timeout);
            ws.close();
            if (audioChunks.length === 0) {
              reject(new Error('Edge TTS returned empty audio stream'));
            } else {
              resolve(Buffer.concat(audioChunks));
            }
          }
        }
      }
    });

    ws.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        reject(err);
      }
    });

    ws.on('close', () => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        if (audioChunks.length > 0) {
          resolve(Buffer.concat(audioChunks));
        } else {
          reject(new Error('Edge TTS connection closed before audio completed'));
        }
      }
    });
  });
}

async function synthesizeWithAzureSpeech(
  text: string,
  voice: string,
  speed: number,
  apiKey: string,
  region: string
): Promise<Buffer> {
  const safeRegion = region.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (!safeRegion) {
    throw new Error('Invalid Azure Speech region');
  }
  const endpoint = `https://${safeRegion}.tts.speech.microsoft.com/cognitiveservices/v1`;
  const ssml = buildSsml(text, voice, speed);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': apiKey.trim(),
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'MoShengReader/1.0',
    },
    body: ssml,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Azure Speech HTTP ${response.status}: ${detail.slice(0, 120)}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

const ALLOWED_VOICES = new Set([
  'zh-CN-XiaoxiaoNeural',
  'zh-CN-XiaoyiNeural',
  'zh-CN-YunxiNeural',
  'zh-CN-YunjianNeural',
  'zh-CN-XiaoxuanNeural',
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'mosheng-tts-proxy' });
  });

  app.post('/api/tts', async (req, res) => {
    try {
      const { text, voice = 'zh-CN-XiaoxiaoNeural', speed = 1.0, mode = 'edge', azureKey, azureRegion } =
        req.body ?? {};

      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text is required for synthesis.' });
        return;
      }

      const trimmedText = text.trim().slice(0, 1200);
      const safeVoice = ALLOWED_VOICES.has(voice) ? voice : 'zh-CN-XiaoxiaoNeural';
      const safeSpeed = typeof speed === 'number' ? Math.max(0.5, Math.min(2.0, speed)) : 1.0;

      let audioBuffer: Buffer;
      if (mode === 'azure') {
        if (!azureKey || !azureRegion) {
          res.status(400).json({ error: 'Azure Speech API Key and Region are required in Azure mode.' });
          return;
        }
        audioBuffer = await synthesizeWithAzureSpeech(trimmedText, safeVoice, safeSpeed, azureKey, azureRegion);
      } else {
        audioBuffer = await synthesizeWithEdgeTts(trimmedText, safeVoice, safeSpeed);
      }

      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(audioBuffer);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'TTS synthesis failed';
      res.status(502).json({
        error: message,
        fallbackRecommended: true,
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MoSheng Reader server running on http://localhost:${PORT}`);
  });
}

startServer();
