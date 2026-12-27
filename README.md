# 加藤惠 · Live2D 互动展示页

> 在线地址：<https://kato.gouhuo.vip/>
>
> 一个轻量的沉浸式角色互动站：单次放大呈现一位加藤惠，可一键切换校服 / 便装，支持眼神跟随、自动眨眼、说话口型，以及贴着角色发生的 AI 聊天。前端是纯静态构建产物，后端只有一个零依赖的 Node 服务。

## 功能

- **单人沉浸式放大**：一次只呈现一位角色并放大取景，提供「标准 / 特写」两种构图与一键全屏；樱花花瓣与光尘在背景缓慢飘落（尊重 `prefers-reduced-motion`）。
- **双造型切换**：右侧换装卡片在 `加藤惠·校服` 与 `加藤惠·便装` 之间柔和过渡，两套立绘各自自动适配取景。
- **神情细节**：目光跟随鼠标、自动眨眼、说话时的口型与嘴型变化（`Mood` 驱动），头身保持静止以贴合立绘。
- **沉浸式对话**：输入栏悬浮在画面底部；她回答时台词气泡在她身旁逐字浮现，与口型、浏览器语音同步；最近几句以渐隐的「记忆流」留在画面一侧，完整记录可随时从右侧抽屉展开。
- **情绪氛围光**：背景极光、舞台光晕与输入栏状态随她的情绪缓慢变色，并显示「她在听 / 正在思考 / 正在说话」。
- **AI 聊天与离线兜底**：输入一句话，角色会以对应的语气与表情回应；未配置模型或接口不可用时，自动切换到内置人设的关键词回复，页面仍可完整使用。
- **安静的生产服务**：`server/showcase-server.mjs` 同时托管 `dist/` 和 `/api/chat`，自带基础限流与 CSP 安全头。

## 快速开始

需要 Node.js 18+（开发使用 Node 22）。

```bash
npm install

# 本地开发（前端热更新 + /api/chat 中间件）
npm run dev            # http://127.0.0.1:5179

# 生产构建与启动
npm run build
npm start              # 默认 http://0.0.0.0:5180
```

### 接入大模型（可选）

复制 `.env.example` 为 `.env`，取消注释并填写任意 OpenAI 兼容接口：

```dotenv
LLM_API_KEY=sk-xxxxxxxx
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_MODEL=deepseek-chat
```

未配置 `LLM_API_KEY` 时，`/api/status` 会返回 `configured: false`，聊天自动走离线人设。`npm run dev`、`npm run preview`、`npm start` 都会读取 `.env`。

生产环境变量：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `5180` | 生产服务监听端口 |
| `HOST` | `0.0.0.0` | 生产服务监听地址；放在 Nginx / Caddy 反代后建议改成 `127.0.0.1` |
| `LLM_API_KEY` | 空 | 模型密钥；为空时使用离线人设 |
| `LLM_BASE_URL` | `https://api.openai.com/v1` | 兼容 Chat Completions 的接口地址 |
| `LLM_MODEL` | `gpt-4o-mini` | 模型名，需与 `LLM_BASE_URL` 匹配 |

## 目录结构

```
.
├── index.html                 页面入口（标题、favicon、主题色）
├── vite.config.ts             Vite 配置（dev/preview 均挂载聊天中间件）
├── src/
│   ├── main.tsx               挂载 React 应用
│   ├── ShowcaseApp.tsx        主界面：状态、语音、取景、全屏、情绪氛围
│   ├── Ambient.tsx            樱花花瓣与光尘 canvas 背景层
│   ├── Stage.tsx              单人放大舞台：Canvas 加载、换装切换、逐字气泡
│   ├── ShowcaseCharacter.ts   单个角色的渲染循环：眨眼、口型、目光、取景
│   ├── ChatPanel.tsx          悬浮输入栏、快捷提问、记忆流、完整记录抽屉
│   ├── catalog.ts             把角色包整理成舞台角色信息
│   ├── packs.ts / types.ts    角色包的类型与加载
│   ├── chat.ts                调用 /api/chat 并在失败时回退
│   ├── persona.ts             离线人设、问候语、快捷问题、情绪类型
│   ├── showcase.css           全部页面样式（月夜沉浸主题）
│   └── packs/
│       ├── kato-megumi.json         校服造型角色包
│       └── kato-megumi-casual.json  便装造型角色包
├── public/characters/
│   ├── kato-megumi/           校服 rig.json、avatar.webp、parts/*.webp
│   └── kato-megumi-casual/    便装 rig.json、avatar.webp、parts/*.webp
├── server/
│   ├── showcaseChat.mjs       聊天接口核心：人设、模型调用、限流、离线兜底
│   ├── showcaseChatPlugin.ts  Vite 中间件封装
│   └── showcase-server.mjs    生产静态服务 + /api/chat
├── NOTICE.md                  来源与致谢
└── LICENSE                    AGPL-3.0
```

## 自定义

### 换角色 / 改造型

每个角色是一个 `src/packs/*.json`，资源放在 `public/characters/<id>/`：

- `rig.json`：`banana-live2d-player` 的绑定描述（画布尺寸、图层、部件、参数）。
- `parts/*.webp`：各部件贴图，路径写在 `rig.json` 里（例如 `./characters/kato-megumi/parts/body_generic.webp`）。
- `avatar.webp`：聊天面板与切换按钮使用的小头像。
- `assetBase` 指向 `./characters/<id>`；只有同时声明 `agentChat` 与 `motion.staticHead: true` 的角色包才会出现在舞台上。
- `order` 决定排序，`i18n.zh-CN.name` 用 `加藤惠·校服` 这种「名字·造型」格式会被自动拆成名称与造型标签。

### 改人设与回复风格

- 云端模型的人设与输出格式（`{"line":"台词","mood":"..."}`）在 `server/showcaseChat.mjs` 顶部的 `KATO_PERSONA`。
- 离线回复、快捷问题和问候语在 `src/persona.ts`。
- 可用的情绪：`default`、`happy`、`focused`、`amused`、`sleepy`、`shy`、`surprised`、`smug`，对应不同的嘴型与气泡表现。

## 部署

```bash
npm ci
npm run build
HOST=127.0.0.1 PORT=5180 npm start
```

用 Nginx / Caddy 将域名反向代理到 `127.0.0.1:5180` 即可；`/api/*` 建议关闭代理缓存。也可以只部署 `dist/` 到任意静态托管（如 GitHub Pages、Cloudflare Pages）——页面能正常显示、切换造型和离线聊天，只是没有云端模型回复（`/api/chat` 不存在时 `chat.ts` 会自动回退）。

## 版权与致谢

- 角色 **加藤惠（加藤恵 / Megumi Kato）** 出自《路人女主的养成方法》（冴えない彼女の育てかた），角色与原作相关权利归作者丸户史明、插画深崎暮人及出版方等相关权利方所有。本仓库中的角色立绘为个人练习用的生成式补画分层素材，**仅供本机个人非商业学习与演示**，不构成任何授权；如需公开部署或商用，请自行确认素材授权，或替换为你有权使用的立绘。
- 渲染内核：[`banana-live2d-player`](https://www.npmjs.com/package/banana-live2d-player)（AGPL-3.0-only）。
- 角色包结构、部分工程约定来自 [LangCore Live2D Studio](https://github.com/Misakago/langcore-live2d-studio)（作者 Misakago，AGPL-3.0），本项目仅保留加藤惠展示页所需的代码与资源，并非其官方发布。
- 其余代码为本展示页自研，详见 `NOTICE.md`。

本项目以 **AGPL-3.0** 发布（见 `LICENSE`）。
