#!/usr/bin/env node
/**
 * 阿里云百炼「音色复刻」辅助工具（Node 22+，无第三方依赖）。
 *
 * 仅处理你本人提供、且已确认拥有 AI 声音复刻/合成授权的本地参考音频。
 * 本工具不会抓取、下载或从任何平台提取他人音频。
 *
 * 用法：
 *   node server/clone-voice.mjs list [--env /path/to/.env]
 *   node server/clone-voice.mjs query <voice_id>
 *   node server/clone-voice.mjs create <参考音频.wav|mp3|m4a> --prefix kato --confirm-rights
 *   node server/clone-voice.mjs design --voice-prompt "平静柔和的年轻女声" --prefix kato
 *
 * 音频要求：WAV(16-bit)/MP3/M4A，10~20 秒最佳（≤60 秒），≤10 MB，≥16 kHz，
 *           至少 5 秒连续清晰朗读，无背景音乐/噪声/其他人声，非歌唱内容。
 */

import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const MIME = {
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
};

function loadEnv(flags) {
  let env = { ...process.env };
  const envPath = flags['--env'] || '/home/admin/kato-showcase/.env';
  try {
    const raw = readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      const value = m[2].trim().replace(/^['"]|['"]$/g, '');
      if (!(m[1] in env)) env[m[1]] = value;
    }
  } catch {
    // Allow pure environment-variable invocation.
  }
  return env;
}

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      flags[arg] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function endpoint(env) {
  const workspace = String(env.DASHSCOPE_WORKSPACE || 'ws-ls5e87askjzki5eo').trim();
  return `https://${workspace}.cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/customization`;
}

async function callCustomization(env, input) {
  const apiKey = String(env.DASHSCOPE_API_KEY || '').trim();
  if (!apiKey) throw new Error('缺少 DASHSCOPE_API_KEY（可通过 --env 指定 .env 文件）');
  const res = await fetch(endpoint(env), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model: 'voice-enrollment', input }),
    signal: AbortSignal.timeout(60_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${JSON.stringify(data)}`);
  }
  if (data.code && data.code !== 'Success' && data.code !== 200) {
    throw new Error(`API ${data.code}: ${data.message || JSON.stringify(data)}`);
  }
  return data.output || {};
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForVoice(env, voiceId, targetModel) {
  for (let i = 0; i < 60; i++) {
    await sleep(1000);
    const status = await callCustomization(env, { action: 'query_voice', voice_id: voiceId });
    const state = status.status || 'OK';
    if (state === 'OK') {
      console.log('音色已就绪。启用方式：');
      console.log(`  DASHSCOPE_TTS_MODEL=${targetModel}`);
      console.log(`  DASHSCOPE_TTS_VOICE=${voiceId}`);
      console.log('  写入 .env 后重启 kato-showcase 服务，/api/voice 会显示 ttsCustom: true');
      return;
    }
    if (state !== 'DEPLOYING' && state !== 'PENDING' && state !== 'AUDITING') {
      throw new Error(`音色创建未完成，状态：${state} ${JSON.stringify(status)}`);
    }
  }
  throw new Error(`等待超时，请稍后用 query ${voiceId} 查询状态`);
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const [command, arg] = positional;
  const env = loadEnv(flags);

  if (command === 'list') {
    const out = await callCustomization(env, {
      action: 'list_voice',
      prefix: typeof flags['--prefix'] === 'string' ? flags['--prefix'] : undefined,
      page_size: 50,
      page_index: 0,
    });
    console.log(JSON.stringify(out.voice_list || [], null, 2));
    return;
  }

  if (command === 'query') {
    if (!arg) throw new Error('用法：query <voice_id>');
    const out = await callCustomization(env, { action: 'query_voice', voice_id: arg });
    console.log(JSON.stringify(out, null, 2));
    return;
  }

  if (command === 'create') {
    if (!flags['--confirm-rights']) {
      throw new Error(
        '请先确认你拥有该参考音频对应声音的合法 AI 复刻/合成授权，然后追加 --confirm-rights 参数。'
      );
    }
    if (!arg) throw new Error('用法：create <参考音频文件> --prefix kato --confirm-rights');
    const filePath = path.resolve(arg);
    const info = statSync(filePath);
    if (info.size > MAX_AUDIO_BYTES) throw new Error('音频文件超过 10 MB 限制');
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME[ext];
    if (!mime) throw new Error('仅支持 WAV / MP3 / M4A 格式');
    const dataUri = `data:${mime};base64,${readFileSync(filePath).toString('base64')}`;
    const prefix = typeof flags['--prefix'] === 'string'
      ? flags['--prefix'].replace(/[^a-zA-Z0-9]/g, '').slice(0, 10)
      : 'kato';
    const targetModel = String(env.DASHSCOPE_TTS_MODEL || 'cosyvoice-v3-flash');

    console.log(`提交音色复刻：${path.basename(filePath)} (${(info.size / 1024).toFixed(0)} KB) -> ${targetModel}`);
    const created = await callCustomization(env, {
      action: 'create_voice',
      target_model: targetModel,
      prefix: prefix || 'kato',
      audio: dataUri,
    });
    const voiceId = created.voice_id || created.voice;
    if (!voiceId) throw new Error(`未返回 voice_id：${JSON.stringify(created)}`);
    console.log(`voice_id: ${voiceId}`);
    await waitForVoice(env, voiceId, targetModel);
    return;
  }

  if (command === 'design') {
    const voicePrompt = typeof flags['--voice-prompt'] === 'string'
      ? flags['--voice-prompt'].trim()
      : '平静柔和的年轻女声，语速偏慢，语气淡然克制，略带一点慵懒';
    const prefix = typeof flags['--prefix'] === 'string'
      ? flags['--prefix'].replace(/[^a-zA-Z0-9]/g, '').slice(0, 10)
      : 'kato';
    const targetModel = String(env.DASHSCOPE_TTS_MODEL || 'cosyvoice-v3-flash');
    const previewText = '嗯，我在。今天想聊点什么？随便坐吧，不用客气。';

    console.log(`创建原创音色：${voicePrompt} -> ${targetModel}`);
    const created = await callCustomization(env, {
      action: 'create_voice',
      target_model: targetModel,
      prefix: prefix || 'kato',
      voice_prompt: voicePrompt,
      preview_text: previewText,
      language_hints: ['zh'],
    });
    const voiceId = created.voice_id || created.voice;
    if (!voiceId) throw new Error(`未返回 voice_id：${JSON.stringify(created)}`);
    console.log(`voice_id: ${voiceId}`);
    await waitForVoice(env, voiceId, targetModel);
    return;
  }

  console.log([
    '用法：',
    '  node server/clone-voice.mjs list [--prefix kato]',
    '  node server/clone-voice.mjs query <voice_id>',
    '  node server/clone-voice.mjs create <音频文件> --prefix kato --confirm-rights',
    '  node server/clone-voice.mjs design --voice-prompt "平静柔和的年轻女声" --prefix kato',
    '',
    '前提：create 仅可使用你已获得 AI 声音复刻/合成合法授权的参考音频；design 无需参考音频。',
  ].join('\n'));
}

main().catch((err) => {
  console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
