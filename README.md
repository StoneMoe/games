# 一桌好戏

[在线试玩](https://game.iii.moe/) · [头顶有词](https://game.iii.moe/?game=headwords) · [德州扑克](https://game.iii.moe/?game=holdem) · [创意工坊](https://game.iii.moe/?workshop=1)

一桌好戏是一个免注册的浏览器联机桌游平台。两款游戏均支持 2–8 人同桌。玩家可以制作和分享猜词卡包，德州扑克使用本桌虚拟筹码。

前端使用 Vue 3 和 TypeScript。Cloudflare Worker 处理 API，每桌由独立的 SQLite Durable Object 通过 WebSocket 同步，D1 保存工坊内容和审核设置。游戏运行时无需外部图片、音频或 AI 服务。

## 在本机试玩

使用 Node.js 24 和 pnpm 11，在项目目录运行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开[本地大厅](http://127.0.0.1:8787/)，设置头像和昵称，选择游戏并创建房间。用无痕窗口或另一浏览器设置不同的昵称，输入六位房间号即可联机。与异地朋友试玩请使用正式站点，房间号和邀请链接只发给同桌玩家。

在[本地工坊](http://127.0.0.1:8787/?workshop=1)可以制作词包。发布后同站点的玩家都能查看词条，请勿填写敏感信息。清除站点数据会丢失作者凭据，无法凭昵称找回。

## 功能规格

[OpenSpec](https://github.com/Fission-AI/OpenSpec) 记录当前功能的规则和验收场景。新增游戏时可复用大厅和房间规格，单独维护玩法。

| 规格 | 涵盖内容 |
| --- | --- |
| [玩家名片与大厅](openspec/specs/player-lobby/spec.md) | 首次访问、修改名片、游戏目录、邀请与分享链接 |
| [联机房间](openspec/specs/multiplayer-rooms/spec.md) | 入座、信息可见范围、重连、房主交接和房间到期 |
| [头顶有词](openspec/specs/headwords/spec.md) | 发词、提问与回答、猜词判定、轮换和结算 |
| [德州扑克](openspec/specs/holdem/spec.md) | 盲注、行动顺序、加注、摊牌、分池和轮庄 |
| [创意工坊](openspec/specs/workshop/spec.md) | 词包制作、作者权限、版本、搜索分享和房间选包 |
| [工坊发布管理](openspec/specs/workshop-moderation/spec.md) | 访问控制、投稿开关、自动批准、审核队列和下架 |

## 开发与部署

- `pnpm run spec:list` 列出规格，`pnpm run spec:check` 严格校验规格和变更。
- `pnpm run verify` 执行规格校验、类型检查、单元测试、构建和部署预检。服务启动后可另跑 `pnpm run test:rooms` 验证联机。
- [开发指南](docs/development.md) 介绍如何用 OpenSpec 提出变更、测试联机和添加新游戏。
- [部署指南](docs/deployment.md) 说明如何配置发布面板、更新 Cloudflare 站点和设置自动发布。
