# NOTICE

本项目（kato-megumi-live2d）是一个独立抽取、精简后的加藤惠 Live2D 展示页。

## 第三方组件

| 组件 | 作者 / 来源 | 许可 |
|---|---|---|
| `banana-live2d-player` | banana-live2d-player 项目 | AGPL-3.0-only |
| `react`、`react-dom` | Meta Platforms, Inc. | MIT |
| `lucide-react` | Lucide Contributors | ISC |
| `vite`、`@vitejs/plugin-react` | Evan You / Vite 团队 | MIT |
| `typescript` | Microsoft Corporation | Apache-2.0 |

以上依赖通过 npm 安装，不随仓库分发源码。

## 来源说明

- 角色包目录结构、`rig.json` 字段约定与早期工程骨架来自
  [LangCore Live2D Studio](https://github.com/Misakago/langcore-live2d-studio)（作者 Misakago，AGPL-3.0）。
  本仓库不包含其完整工作室、文档、角色库、测试或其他角色资源；前端的展示页代码（`src/Showcase*.tsx`、
  `Stage.tsx`、`ChatPanel.tsx`、`persona.ts`、`packs.ts` 等）与后端聊天服务（`server/`）为本展示页单独编写。
- 角色「加藤惠」及《路人女主的养成方法》相关权利归原作者丸户史明、插画深崎暮人及出版方等相关权利方所有。
  `public/characters/` 下的分层立绘为个人练习素材（由生成式补画得到），仅供个人非商业学习与演示，不构成任何授权。

## 许可

本仓库整体以 GNU Affero General Public License v3.0（AGPL-3.0）发布，全文见 `LICENSE`。
