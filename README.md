# games

[游戏大厅](https://game.iii.moe/) · [头顶有词](https://game.iii.moe/?game=headwords) · [德州扑克](https://game.iii.moe/?game=holdem) · [水中套圈](https://game.iii.moe/?game=waterfever) · [创意工坊](https://game.iii.moe/?workshop=1)

games 是一个免注册的浏览器游戏平台。约上 2–8 位玩家玩「头顶有词」或虚拟筹码「德州扑克」，也可以独自挑战 90 秒的「水中套圈」。

两款联机游戏都从自己的座位看向三维桌面，同桌是名片上的动物。点朋友的头像看向对方，点自己回正，也可以拖动视角。右上角可查看玩家，点「更多」查看规则、切换音效或离开房间。

- **头顶有词**　房主点桌上的词卡，从创意工坊选一个公开词包开局。当面交流或自备语音。轮到你时可以连续提问，朋友口头回答「是」或「否」。翻开词册，选词后确认。猜错就轮到下一位，猜对上榜，继续帮朋友回答。名次保留到下一局开始。
- **德州扑克**　名牌按座次排列，轮到谁就突出谁。点底牌放大，点公共牌看详情。轮到你时，跟注按钮显示需要补的筹码，点筹码堆可调节下注金额。
- **水中套圈**　按任一喷水键开始计时，连击和 FEVER 有进度时才显示。暂停后可以调音效、开关重力感应或重开。

大厅使用 Vue 3 和 TypeScript。Cloudflare Worker 处理 API，每个联机房间由独立的 SQLite Durable Object 通过 WebSocket 同步。D1 按游戏保存排行榜成绩、工坊作品和审核设置。首次进房或启动单机游戏时才加载 Three.js，只有「水中套圈」会加载 Rapier。

## 在本机试玩

使用 Node.js 24 和 pnpm 11，在项目目录运行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

用支持 WebGL 2 的浏览器打开[本地大厅](http://127.0.0.1:8787/)，设置头像和昵称，再选择游戏。

- **联机**　创建房间后，用无痕窗口或另一浏览器设置不同的昵称，输入六位房间号加入。与异地朋友试玩请使用正式站点，房间号和邀请链接只发给同桌玩家。
- **单机**　打开[水中套圈](http://127.0.0.1:8787/?game=waterfever)，点「开始游戏」，按 A / D 或左右按钮喷水。手机重力感应可跳过，启用时需要 HTTPS 和设备授权。

[创意工坊](http://127.0.0.1:8787/?workshop=1)按游戏分区。首次在本机试玩「头顶有词」时，先在[大厅工坊](http://127.0.0.1:8787/?workshop=1&game=headwords)提交词包，并在[本地发布面板](docs/deployment.md#本地发布面板)批准。发布后同站点的玩家都能查看词条，请勿填写敏感信息。清除站点数据会丢失作者凭据，无法凭昵称找回。

[排行榜](http://127.0.0.1:8787/?leaderboard=1)目前开放[水中套圈](http://127.0.0.1:8787/?leaderboard=1&game=waterfever)。套中至少一个环，结算后点「排行榜」再点「提交成绩」，即可公开昵称、头像和本局成绩。每个浏览器只保留个人最佳，同分并列。可从原浏览器撤下成绩，清除站点数据后无法再管理原记录。

## 功能规格

[OpenSpec](https://github.com/Fission-AI/OpenSpec) 记录当前功能的规则和验收场景。所有游戏复用名片与大厅，联机游戏另有公共房间规格。

| 规格 | 涵盖内容 |
| --- | --- |
| [玩家名片与大厅](openspec/specs/player-lobby/spec.md) | 首次访问、修改名片、游戏目录、邀请与分享链接 |
| [联机房间](openspec/specs/multiplayer-rooms/spec.md) | 入座、三维视角、信息可见范围、重连、房主交接和房间到期 |
| [头顶有词](openspec/specs/headwords/spec.md) | 发词、口头问答、词册选词、轮换和结算 |
| [德州扑克](openspec/specs/holdem/spec.md) | 盲注、行动顺序、加注、摊牌、分池和轮庄 |
| [水中套圈](openspec/specs/waterfever/spec.md) | 喷流、重力感应、套圈计分、连击和 FEVER |
| [排行榜](openspec/specs/leaderboards/spec.md) | 游戏分区、个人最佳、并列名次、公开范围和撤榜 |
| [创意工坊](openspec/specs/workshop/spec.md) | 词包制作、作者权限、版本、搜索分享和房间选包 |
| [工坊发布管理](openspec/specs/workshop-moderation/spec.md) | 访问控制、投稿开关、自动批准、审核队列和下架 |

## 开发与部署

- `pnpm run spec:list` 列出规格，`pnpm run spec:check` 严格校验规格和变更。
- `pnpm run verify` 执行规格校验、类型检查、单元测试、套圈物理测试、构建和部署预检。服务启动后可另跑 `pnpm run test:rooms` 验证联机。
- [开发指南](docs/development.md) 介绍如何用 OpenSpec 提出变更、测试联机和添加新游戏。
- [部署指南](docs/deployment.md) 说明如何配置发布面板、更新 Cloudflare 站点和设置自动发布。
