/**
 * 加藤惠展示页语音接口（零第三方依赖，Node 22+ 全局 WebSocket / fetch）。
 * - POST /api/tts      文本 -> 阿里云百炼 CosyVoice mp3（带内存缓存与限流）
 * - GET  /api/voice    前端能力探测
 * - WS   /api/asr      浏览器 PCM 流 -> 阿里云百炼 Paraformer 实时识别
 * 所有模型凭据只留在服务端环境变量中。
 */
import crypto from 'node:crypto';
import { createFrameParser, encodeFrame } from './wsFrame.mjs';

const MAX_TTS_CHARS = 240;
const MAX_ASR_BODY = 2 * 1024 * 1024;
const TTS_RATE_PER_MIN = 30;
const ASR_RATE_PER_MIN = 20;
const ASR_MAX_CONCURRENT_PER_IP = 2;
const ASR_SESSION_MS = 25_000;
const CACHE_MAX_ENTRIES = 120;
const CACHE_MAX_BYTES = 20 * 1024 * 1024;

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(payload));
}

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded || '').split(',')[0].trim();
  if (first) return first;
  const remote = req.socket?.remoteAddress || 'unknown';
  return remote.replace(/^::ffff:/, '');
}

function readJsonBody(req, maxBytes = 16 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      bytes += chunk.length;
      if (bytes > maxBytes) {
        done = true;
        reject(Object.assign(new Error('too_large'), { status: 413 }));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('bad_json'), { status: 400 }));
      }
    });
    req.on('error', (err) => {
      if (done) return;
      done = true;
      reject(err);
    });
  });
}

export function resolveVoiceConfig(env = {}) {
  const apiKey = String(env.DASHSCOPE_API_KEY || '').trim();
  const workspace = String(env.DASHSCOPE_WORKSPACE || 'ws-ls5e87askjzki5eo').trim();
  const ttsVoice = String(env.DASHSCOPE_TTS_VOICE || 'longyingtao_v3').trim();
  const ttsModel = String(env.DASHSCOPE_TTS_MODEL || 'cosyvoice-v3-flash').trim();
  return {
    apiKey,
    workspace,
    host: `${workspace}.cn-beijing.maas.aliyuncs.com`,
    ttsModel,
    ttsVoice,
    ttsCustom: ttsVoice !== 'longyingtao_v3',
    asrModel: 'paraformer-realtime-v2',
    enabled: Boolean(apiKey),
  };
}

function createRateLimiter(limit, windowMs) {
  const buckets = new Map();
  return function take(key) {
    const now = Date.now();
    const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length >= limit) {
      buckets.set(key, list);
      return false;
    }
    list.push(now);
    buckets.set(key, list);
    if (buckets.size > 2000) {
      for (const [k, stamps] of buckets) {
        if (!stamps.some((t) => now - t < windowMs)) buckets.delete(k);
      }
    }
    return true;
  };
}

export function createShowcaseVoiceMiddleware(env = {}) {
  const config = resolveVoiceConfig(env);
  const takeTts = createRateLimiter(TTS_RATE_PER_MIN, 60_000);
  const takeAsr = createRateLimiter(ASR_RATE_PER_MIN, 60_000);
  /** @type {Map<string, { buffer: Buffer, expires: number }>} */
  const cache = new Map();
  let cacheBytes = 0;
  const activeAsr = new Map();

  function cacheGet(key) {
    const item = cache.get(key);
    if (!item) return null;
    if (item.expires < Date.now()) {
      cache.delete(key);
      cacheBytes -= item.buffer.length;
      return null;
    }
    return item.buffer;
  }

  function cacheSet(key, buffer) {
    const existing = cache.get(key);
    if (existing) cacheBytes -= existing.buffer.length;
    cache.set(key, { buffer, expires: Date.now() + 24 * 60 * 60 * 1000 });
    cacheBytes += buffer.length;
    while (cache.size > CACHE_MAX_ENTRIES || cacheBytes > CACHE_MAX_BYTES) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      const item = cache.get(oldest);
      if (item) cacheBytes -= item.buffer.length;
      cache.delete(oldest);
    }
  }

  async function synthesize(text) {
    const key = crypto.createHash('sha256').update(`${config.ttsVoice}|${text}`).digest('hex');
    const cached = cacheGet(key);
    if (cached) return { buffer: cached, cached: true };

    const res = await fetch(`https://${config.host}/api/v1/services/audio/tts/SpeechSynthesizer`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.ttsModel,
        input: {
          text,
          voice: config.ttsVoice,
          format: 'mp3',
          sample_rate: 24000,
        },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`tts_http_${res.status}`);
    const data = await res.json();
    const url = data?.output?.audio?.url;
    if (!url) throw new Error('tts_no_audio_url');
    const audioRes = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!audioRes.ok) throw new Error(`tts_download_${audioRes.status}`);
    const buffer = Buffer.from(await audioRes.arrayBuffer());
    if (buffer.length < 128) throw new Error('tts_empty_audio');
    cacheSet(key, buffer);
    return { buffer, cached: false };
  }

  return {
    config,
    takeAsr,
    activeAsr,
    middleware(req, res, next) {
      let pathname = '/';
      try {
        pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
      } catch {
        return next();
      }
      if (pathname.endsWith('/api/voice') && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          tts: config.enabled,
          asr: config.enabled,
          ttsVoice: config.ttsVoice,
          ttsModel: config.ttsModel,
          ttsCustom: config.ttsCustom,
        });
        return;
      }
      if (!pathname.endsWith('/api/tts')) return next();
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
        return;
      }
      const ip = clientIp(req);
      if (!config.enabled) {
        sendJson(res, 503, { ok: false, error: 'voice_not_configured' });
        return;
      }
      if (!takeTts(ip)) {
        sendJson(res, 429, { ok: false, error: 'rate_limited' });
        return;
      }
      readJsonBody(req)
        .then(async (body) => {
          const text = typeof body?.text === 'string'
            ? [...body.text.replace(/[「」『』“”"*`#]/g, '').trim()].slice(0, MAX_TTS_CHARS).join('')
            : '';
          if (!text) {
            sendJson(res, 400, { ok: false, error: 'empty_text' });
            return;
          }
          try {
            const { buffer, cached } = await synthesize(text);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('Content-Length', buffer.length);
            res.setHeader('Cache-Control', 'private, max-age=86400');
            res.setHeader('X-Voice-Cache', cached ? 'hit' : 'miss');
            res.end(buffer);
          } catch (err) {
            console.warn(`[showcase-voice] tts failed: ${err instanceof Error ? err.message : String(err)}`);
            sendJson(res, 502, { ok: false, error: 'tts_failed' });
          }
        })
        .catch((err) => {
          sendJson(res, Number(err?.status) || 400, { ok: false, error: 'bad_request' });
        });
    },
  };
}

function safeSend(socket, obj) {
  if (socket.destroyed || socket.writableEnded) return;
  try {
    socket.write(encodeFrame(0x1, JSON.stringify(obj)));
  } catch {
    // Ignore writes to a closing socket.
  }
}

export function createAsrUpgradeHandler(voice) {
  const config = voice.config;

  return function handleAsrUpgrade(req, socket, head) {
    let pathname = '/';
    try {
      pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    } catch {
      socket.destroy();
      return;
    }
    if (!pathname.endsWith('/api/asr')) return false;

    const ip = clientIp(req);
    const origin = req.headers.origin;
    if (origin) {
      try {
        const host = req.headers.host || '';
        if (new URL(origin).host !== host) {
          socket.destroy();
          return true;
        }
      } catch {
        socket.destroy();
        return true;
      }
    }
    if (!config.enabled || !voice.takeAsr(ip) || (voice.activeAsr.get(ip) || 0) >= ASR_MAX_CONCURRENT_PER_IP) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return true;
    }

    voice.activeAsr.set(ip, (voice.activeAsr.get(ip) || 0) + 1);
    const release = () => {
      const count = voice.activeAsr.get(ip) || 0;
      if (count <= 1) voice.activeAsr.delete(ip);
      else voice.activeAsr.set(ip, count - 1);
    };

    const upstream = new WebSocket(`wss://${config.host}/api-ws/v1/inference`, {
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'X-DashScope-WorkSpace': config.workspace,
      },
    });

    let opened = false;
    let upstreamStarted = false;
    let finished = false;
    let audioBytes = 0;
    let taskId = crypto.randomUUID();

    const cleanup = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      release();
      try { upstream.close(); } catch { /* ignore */ }
      try { socket.destroy(); } catch { /* ignore */ }
    };

    const timer = setTimeout(() => {
      safeSend(socket, { type: 'error', message: 'timeout' });
      cleanup();
    }, ASR_SESSION_MS);

    const sendRunTask = () => {
      upstream.send(JSON.stringify({
        header: { action: 'run-task', task_id: taskId, streaming: 'duplex' },
        payload: {
          task_group: 'audio',
          task: 'asr',
          function: 'recognition',
          model: config.asrModel,
          parameters: {
            format: 'pcm',
            sample_rate: 16000,
            language_hints: ['zh'],
            punctuation_prediction_enabled: true,
            max_sentence_silence: 800,
          },
          input: {},
        },
      }));
    };

    const sendFinishTask = () => {
      if (!upstreamStarted || finished) return;
      upstream.send(JSON.stringify({
        header: { action: 'finish-task', task_id: taskId, streaming: 'duplex' },
        payload: { input: {} },
      }));
    };

    upstream.addEventListener('open', () => {
      if (finished) return;
      opened = true;
      sendRunTask();
    });

    upstream.addEventListener('message', (event) => {
      if (finished) return;
      let msg;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const evt = msg?.header?.event;
      if (evt === 'task-started') {
        upstreamStarted = true;
        safeSend(socket, { type: 'started' });
      } else if (evt === 'result-generated') {
        const out = msg?.payload?.output || {};
        const text = String(out.text || out.results?.[0]?.text || '').trim();
        if (text) {
          safeSend(socket, {
            type: out.sentence_end ? 'final' : 'partial',
            text,
          });
        }
      } else if (evt === 'task-finished') {
        safeSend(socket, { type: 'done' });
        cleanup();
      } else if (evt === 'task-failed') {
        safeSend(socket, { type: 'error', message: msg?.header?.error_message || 'asr_failed' });
        cleanup();
      }
    });

    upstream.addEventListener('error', () => {
      safeSend(socket, { type: 'error', message: 'upstream_error' });
      cleanup();
    });
    upstream.addEventListener('close', () => {
      if (upstreamStarted && !finished) safeSend(socket, { type: 'done' });
      cleanup();
    });

    const push = createFrameParser((frame) => {
      if (finished) return;
      if (frame.opcode === 0x8) {
        safeSend(socket, { type: 'done' });
        cleanup();
        return;
      }
      if (frame.opcode === 0x9) {
        if (!socket.destroyed) {
          try { socket.write(encodeFrame(0xa, frame.payload)); } catch { /* ignore */ }
        }
        return;
      }
      if (frame.opcode === 0x2) {
        if (!opened || !upstreamStarted || upstream.readyState !== WebSocket.OPEN) return;
        if (audioBytes + frame.payload.length > MAX_ASR_BODY) {
          safeSend(socket, { type: 'error', message: 'audio_too_long' });
          cleanup();
          return;
        }
        audioBytes += frame.payload.length;
        upstream.send(frame.payload);
        return;
      }
      if (frame.opcode === 0x1) {
        let payload;
        try { payload = JSON.parse(frame.payload.toString('utf8')); } catch { return; }
        if (payload?.type === 'finish') sendFinishTask();
        else if (payload?.type === 'cancel') cleanup();
      }
    });

    socket.on('data', push);
    socket.on('error', cleanup);
    socket.on('close', cleanup);
    if (head && head.length) push(head);

    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' +
      crypto.createHash('sha1')
        .update(String(req.headers['sec-websocket-key'] || '') + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
        .digest('base64') + '\r\n\r\n');
    return true;
  };
}
