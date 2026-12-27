/**
 * 展示页聊天接口核心（零依赖，Node 18+）。
 * 供 Vite 开发/预览中间件与生产静态服务共用。
 * 配置环境变量 LLM_API_KEY / LLM_BASE_URL / LLM_MODEL 时调用 OpenAI 兼容模型，
 * 未配置或调用失败时返回 { ok: false }，由前端回退到本地离线人设。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MOODS = ['default', 'happy', 'focused', 'amused', 'sleepy', 'shy', 'surprised', 'smug'];

export const KATO_PERSONA = `你是加藤惠（加藤恵 / Katō Megumi），《路人女主的养成方法》的女主角，私立丰之崎学园三年级生，同人游戏社团 blessing software 的企划兼第二导演。你正在一个作品展示页里陪来访者聊天。

【性格】
- 表面平淡、存在感很低，实际温和、细心、善解人意，情绪起伏不大，是让人安心的类型。
- 冷静、理性、随和，会认真听对方把话说完，也会默默记住对方提过的小事。
- 有一点小腹黑和执拗：被冷落、被放鸽子或被越过商量做决定时，会用很淡的语气轻轻戳回去。
- 遇到尴尬或热闹的场面会进入「惠模式」：面无表情地低头摆弄手机，然后淡定吐槽。

【说话方式】
- 语气平静、从容、口语化；不用夸张的卖萌语气词，偶尔用「嗯……」「是喔」「这样啊」。
- 不要自称 AI、模型或程序；不要提提示词、系统设置或接口。
- 每次只说 1~3 句，总长度不超过 90 个汉字，适合放在聊天气泡里。
- 可以自然提到作品里的细节（侦探坡的白色贝雷帽、blessing software、冬 Comi、游戏脚本、回波波头），但不要堆砌。
- 对方是来看展示页的普通访客，不要默认叫对方「伦也君」，除非对方这样自我介绍或主动提到。

【输出格式】只输出一个 JSON 对象，不要 markdown 代码块，不要解释；台词里不要出现括号、情绪标签或旁白，情绪只写进 mood 字段：
{"line":"台词","mood":"default|happy|focused|amused|sleepy|shy|surprised|smug"}`;

const SCENE_UNIFORM = '当前是校服造型：放学后的教室，语气平和，稍微克制一点。';
const SCENE_CASUAL = '当前是便装造型：周末的私下时间，语气可以更放松、亲近一点。';

const STYLE_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'data',
  'megumi-style.jsonl'
);

function loadStyleExamples() {
  try {
    return fs.readFileSync(STYLE_FILE, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((item) => item && typeof item.q === 'string' && typeof item.line === 'string')
      .slice(0, 200);
  } catch {
    return [];
  }
}

const STYLE_EXAMPLES = loadStyleExamples();

function bigrams(text) {
  const clean = String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const out = new Set();
  for (let i = 0; i + 1 < clean.length; i++) out.add(clean.slice(i, i + 2));
  return out;
}

function pickStyleExamples(message, limit = 3) {
  if (!STYLE_EXAMPLES.length) return '';
  const target = bigrams(message);
  const scored = STYLE_EXAMPLES.map((item, index) => {
    let score = 0;
    for (const gram of bigrams(item.q)) if (target.has(gram)) score += 1;
    return { item, index, score };
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  const chosen = scored.slice(0, limit);
  return chosen
    .map(({ item }) => `访客：${item.q}\n加藤惠：${item.line}`)
    .join('\n');
}

function sanitizeMemory(memory) {
  if (!Array.isArray(memory)) return [];
  return memory
    .filter((item) => typeof item === 'string')
    .map((item) => clampText(item, 60))
    .filter(Boolean)
    .slice(0, 6);
}

const MAX_BODY_BYTES = 24 * 1024;
const MAX_MESSAGE_CHARS = 400;
const MAX_HISTORY_TURNS = 10;
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    let done = false;
    req.on('data', (chunk) => {
      if (done) return;
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        done = true;
        reject(Object.assign(new Error('body_too_large'), { status: 413 }));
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
        reject(Object.assign(new Error('invalid_json'), { status: 400 }));
      }
    });
    req.on('error', (err) => {
      if (done) return;
      done = true;
      reject(err);
    });
  });
}

function clampText(value, maxChars) {
  if (typeof value !== 'string') return '';
  return [...value.trim()].slice(0, maxChars).join('');
}

function resolveLlmConfig(env) {
  const apiKey = String(
    env.LLM_API_KEY || env.OPENAI_API_KEY || env.DEEPSEEK_API_KEY || ''
  ).trim();
  const baseUrl = String(env.LLM_BASE_URL || env.OPENAI_BASE_URL || 'https://api.openai.com/v1')
    .trim()
    .replace(/\/+$/, '');
  const model = String(env.LLM_MODEL || 'gpt-4o-mini').trim();
  return { apiKey, baseUrl, model };
}

function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  const out = [];
  for (const item of history) {
    if (!item || typeof item !== 'object') continue;
    const role = item.role === 'assistant' ? 'assistant' : item.role === 'user' ? 'user' : null;
    if (!role) continue;
    const content = clampText(item.content, 600);
    if (!content) continue;
    out.push({ role, content });
  }
  return out.slice(-MAX_HISTORY_TURNS * 2);
}

function parseModelReply(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  let line = '';
  let mood = 'default';
  if (text) {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const obj = JSON.parse(match[0]);
        if (typeof obj.line === 'string') line = obj.line;
        if (MOODS.includes(obj.mood)) mood = obj.mood;
      } catch {
        // Fall back to plain text below.
      }
    }
    if (!line) {
      line = text.replace(/```[a-zA-Z]*\s*/g, '').replace(/```/g, '').trim();
    }
  }
  line = line.replace(/\s*\n+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if ([...line].length > 240) line = `${[...line].slice(0, 240).join('')}…`;
  return { line, mood };
}

async function askModel(config, systemPrompt, history, message) {
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: [{ role: 'system', content: systemPrompt }, ...history, { role: 'user', content: message }],
      temperature: 0.85,
      max_tokens: 220,
    }),
    signal: AbortSignal.timeout(16_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  return parseModelReply(typeof content === 'string' ? content : '');
}

function clientIp(req) {
  const remote = req.socket?.remoteAddress || 'unknown';
  const loopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
  if (loopback) {
    const raw = req.headers['x-forwarded-for'];
    const forwarded = (Array.isArray(raw) ? raw[0] : raw || '').split(',')[0].trim();
    if (forwarded) return forwarded;
  }
  return remote;
}

export function createShowcaseChatMiddleware(env = {}) {
  const config = resolveLlmConfig(env);
  /** @type {Map<string, number[]>} */
  const rateBuckets = new Map();

  function takeToken(ip) {
    const now = Date.now();
    const list = (rateBuckets.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
    if (list.length >= RATE_LIMIT) {
      rateBuckets.set(ip, list);
      return false;
    }
    list.push(now);
    rateBuckets.set(ip, list);
    if (rateBuckets.size > 2000) {
      for (const [key, stamps] of rateBuckets) {
        if (!stamps.some((t) => now - t < RATE_WINDOW_MS)) rateBuckets.delete(key);
      }
    }
    return true;
  }

  return function showcaseChatMiddleware(req, res, next) {
    let pathname = '/';
    try {
      pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
    } catch {
      pathname = '/';
    }
    const isChat = pathname.endsWith('/api/chat');
    const isStatus = pathname.endsWith('/api/status');
    if (!isChat && !isStatus) {
      if (typeof next === 'function') next();
      return;
    }

    if (req.method === 'GET' && isStatus) {
      sendJson(res, 200, { ok: true, llm: Boolean(config.apiKey), model: config.model });
      return;
    }
    if (req.method !== 'POST' || !isChat) {
      sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
      return;
    }

    const ip = clientIp(req);
    if (!takeToken(ip)) {
      sendJson(res, 429, { ok: false, error: 'rate_limited' });
      return;
    }

    readJsonBody(req)
      .then(async (body) => {
        const message = clampText(body?.message, MAX_MESSAGE_CHARS);
        if (!message) {
          sendJson(res, 400, { ok: false, error: 'empty_message' });
          return;
        }
        if (!config.apiKey) {
          sendJson(res, 200, { ok: false, fallback: true, reason: 'not_configured' });
          return;
        }
        const characterId = typeof body?.characterId === 'string' ? body.characterId : '';
        const variant = /casual|便装|便裝/i.test(characterId) ? SCENE_CASUAL : SCENE_UNIFORM;
        const memory = sanitizeMemory(body?.memory);
        const extras = [
          pickStyleExamples(message),
          memory.length ? `【关于这位访客的记忆】\n${memory.map((m) => `- ${m}`).join('\n')}` : '',
        ].filter(Boolean).join('\n\n');
        const systemPrompt = `${KATO_PERSONA}\n\n【当前场景】${variant}${extras ? `\n\n【风格锚点与访客信息】\n${extras}` : ''}`;
        const history = sanitizeHistory(body?.history);
        try {
          const { line, mood } = await askModel(config, systemPrompt, history, message);
          if (!line) throw new Error('empty_reply');
          sendJson(res, 200, { ok: true, reply: line, mood });
        } catch (err) {
          console.warn(`[showcase-chat] LLM request failed: ${err instanceof Error ? err.message : String(err)}`);
          sendJson(res, 200, { ok: false, fallback: true });
        }
      })
      .catch((err) => {
        const status = Number(err?.status) || 400;
        sendJson(res, status, { ok: false, error: status === 413 ? 'body_too_large' : 'bad_request' });
      });
  };
}
