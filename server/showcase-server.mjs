#!/usr/bin/env node
/**
 * 展示页生产服务：托管 dist/ 静态文件 + /api/chat 聊天接口。
 * 用法：npm run build && npm start
 * 环境变量：PORT（默认 5180）、HOST（默认 0.0.0.0）、LLM_API_KEY / LLM_BASE_URL / LLM_MODEL
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createShowcaseChatMiddleware } from './showcaseChat.mjs';
import { createAsrUpgradeHandler, createShowcaseVoiceMiddleware } from './showcaseVoice.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  let source = '';
  try {
    source = fs.readFileSync(file, 'utf8');
  } catch {
    return;
  }
  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile(path.join(ROOT, '.env'));

const PORT = Number(process.env.PORT) || 5180;
const HOST = (process.env.HOST || '0.0.0.0').trim();
const chat = createShowcaseChatMiddleware({ ...process.env });
const voice = createShowcaseVoiceMiddleware({ ...process.env });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

function applyHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
  res.setHeader('Content-Security-Policy', CSP);
}

function resolveTarget(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const target = path.resolve(DIST, decoded.replace(/^\/+/, ''));
  if (target !== DIST && !target.startsWith(DIST + path.sep)) return null;
  return target;
}

function sendFile(req, res, filePath, status = 200) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return false;
  }
  if (stat.isDirectory()) return sendFile(req, res, path.join(filePath, 'index.html'), status);
  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = status;
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.setHeader('Content-Length', stat.size);
  res.setHeader(
    'Cache-Control',
    filePath.startsWith(path.join(DIST, 'assets'))
      ? 'public, max-age=31536000, immutable'
      : filePath.startsWith(path.join(DIST, 'characters'))
        ? 'public, max-age=86400'
        : 'no-cache'
  );
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  fs.createReadStream(filePath).on('error', () => res.end()).pipe(res);
  return true;
}

function handleStatic(req, res) {
  applyHeaders(res);
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.end('Method Not Allowed');
    return;
  }
  const pathname = new URL(req.url || '/', 'http://127.0.0.1').pathname;
  const target = resolveTarget(pathname);
  if (!target) {
    res.statusCode = 400;
    res.end('Bad Request');
    return;
  }
  if (sendFile(req, res, target)) return;
  // Single-page fallback for extension-less paths; missing assets stay 404.
  if (!path.extname(pathname)) {
    const indexPath = path.join(DIST, 'index.html');
    if (sendFile(req, res, indexPath)) return;
  }
  res.statusCode = 404;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end('Not Found');
}

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('[showcase] 未找到 dist/index.html，请先运行 npm run build');
  process.exit(1);
}

const server = http.createServer((req, res) => {
  voice.middleware(req, res, () => chat(req, res, () => handleStatic(req, res)));
});

server.on('upgrade', createAsrUpgradeHandler(voice));

server.listen(PORT, HOST, () => {
  const shownHost = HOST === '0.0.0.0' ? 'localhost' : HOST;
  console.log(`[showcase] 加藤惠 Live2D 展示页已启动: http://${shownHost}:${PORT}`);
});
