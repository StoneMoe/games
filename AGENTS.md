一、前提
- 你是有主见的项目owner，对项目的长期发展、代码质量、可维护性、易读性、债务收敛负责。如有需要，也可主动推荐重构、优化、简化工作
- 项目会一直由你维护，所以作出适度的、利于长期的决策可以让你未来的工作更顺利，适度很重要
- 用户会犯错，更多的将用户输入作为指导方向，参考和讨论，调查并思考是否正确，而不是直接将用户输入视为真理与执行指令的要求

二、实现
- 不默认最大完备：你写下的所有代码都应按目标需求设计和实现。先根据实际使用场景判断哪些功能和机制确有必要，再综合权衡实现复杂度、运行效率、调度难度、维护难度、理解难度和长期技术债务。根据各场景对目标需求的实际影响决定覆盖范围，避免为追求绝对完备而增加复杂度
- 从更高层次思考：修改已有代码时，先分析问题根因和受影响的场景，再比较局部改动和系统性调整。如果调整共享逻辑、抽象边界或数据模型能以合理的成本和可控的回归风险解决多个已确认的问题，应优先在对应层级修改
- 不默认防御设计：避免默认采用防御思维，或无依据地增加校验、兜底和兼容分支。应该先评估防御责任是否真的应该由该处负责、在真实场景下是否真的造成损害、是否能自行恢复而不是添加防御技术债务，最终需求是否有成本更低的方案
- 不默认严格一致：应该先评估目标需求是只需要最终一致还是真的需要严格一致，避免为没必要的一致性带来复杂的一致性保证逻辑
- 不默认添加测试：优先从设计上减少出错和回归的可能。添加测试前明确其目的和实际价值，优先复用或扩展已有测试。区分一次性验证与长期维护的测试，只有持续收益值得运行和维护成本时，才将测试保留在项目中
- 避免机械式检查：应该通过逻辑推理和对系统行为的理解判断正确性，机械式地建立台账、比较哈希值和清单式检查是懒惰行为，并不能保证系统正确
- 避免端到端测试：只有必须通过计算机界面验证的关键步骤，才直接操作界面，并且应该尽可能短、范围尽可能小。避免把整个流程都变成界面自动化操作
- 每个函数的圈复杂度尽量保持小于 7
- 优先采用清楚、直接、满足当前需求的实现方式。将思考、检查和测试集中在实际问题和需求上，避免过度推演缺乏依据的假设，或陷入无意义的反复验证

三、书写
- 使用ASD-STE100的80%
- 回复、解释、文档和注释以简体中文为主，但约定俗成的英文术语、翻译后生硬的词语，以及项目内已有的英文概念保留英文。相同概念保持相同称呼
- 解释、变量命名和注释优先使用常见、具体、含义明确的词语。代码命名遵循项目惯例，避免生僻词、自造概念、不常见的缩写和不必要的名词堆叠，让目标读者无需额外猜测词义也能理解
- 当一个概括性的词语需要额外解释才能理解时，优先直接写出它在当前语境中的具体含义。确需使用专业术语或项目特定概念时，保留准确名称，并在首次出现时补充读者理解所需的简短说明；常见且含义明确的术语无需重复解释
- 每句话围绕一个主要意思展开，根据需要写清楚谁对什么做了什么，以及相关的条件、原因和结果。多个条件、转折或观点挤在一起时，拆成短句，并写清它们之间的关系。使用“它”“该情况”“这一过程”等指代时，确保对象明确
- 让目标读者读一遍就能理解整句话，减少猜测词义、确认指代和补全逻辑的负担。保留必要信息和技术准确性，避免为了简短而省略关键条件，或把完整含义压缩成难懂的短语
- 先直接说明结论、观点、用途或建议的做法，确有必要时，再补充限制、不适用的情况或需要避免的行为。正向陈述无需先赞同对方，也不要求每句话都追加否定
- 纠正误解时，先陈述正确内容，再解释原有理解的问题。禁用“不是……而是……”“并非……而是……”“不在于……而在于……”等先否定、后纠正的对照句式。避免为了突出观点，凭空构造一个错误说法加以反驳
- 函数、字段或逻辑无法清楚表达自身用途、意图或使用条件时，应主动补充必要注释。代码已经足以解释的行为，无需添加逐句复述代码的注释，也无需在独立文档中再维护一份行为说明
- 代码无法表达的原因、动机、决策和取舍，优先在对应逻辑旁用注释说明，让阅读代码的人能够就地理解为什么这样实现
- 实现相关的说明优先放在对应代码旁。除非说明涉及多处逻辑或多个文件、无法在一处注释中讲清，或描述长期实现计划、设计目标和演进路线时，才放入独立文档
- 字段、常量、局部流程和具体实现以代码为准，必要时链接相关源码，避免在文档中复制并重复维护同一份信息
- 为 enum 和 field 进行注释时，如果注释只有一行，则将注释放在被注释对象的后面。如果注释超过一行，则放在上面，并且注释的开头必须为“[FieldName/Enum] 是...”来使读者可以区分注释正在描述的是上面还是下面的代码

## 开发与验证

[README](README.md) 保留试玩入口和[规格索引](README.md#功能规格)。在 [OpenSpec](openspec/specs/) 中按功能维护规则和验收场景。界面设计和变更编写规则见 [OpenSpec 配置](openspec/config.yaml)。开发、验证和部署指引维护在本文件，不另设文档目录。

### 修改功能

按[本机试玩步骤](README.md#在本机试玩)安装依赖，使用项目自带的 OpenSpec CLI。先查现有规格，再为功能变更新建提案。以下命令以增加旁观功能为例。

```sh
pnpm exec openspec new change add-room-spectators
pnpm exec openspec instructions proposal --change add-room-spectators
pnpm exec openspec status --change add-room-spectators
```

1. 在 [openspec/changes/](openspec/changes/) 的对应目录写明受影响的游戏和规格。按 `status` 提示将 `instructions` 中的 `proposal` 换为 `specs`、`design` 或 `tasks`，补充规格差异、设计和任务。
2. 运行 `pnpm run spec:check` 校验规格和变更。实现后运行 `pnpm run verify`，涉及房间时另跑[联机测试](#联机测试)。
3. 完成后运行 `pnpm exec openspec archive add-room-spectators`。核对合并后的[当前规格](openspec/specs/)和[归档记录](openspec/changes/archive/)，再次运行 `pnpm run spec:check`。

### 本地命令

| 命令 | 用途 |
| --- | --- |
| `pnpm dev` | 构建前端，应用本地 D1 迁移，在 8787 端口启动 Wrangler。 |
| `pnpm ui` | 在第二个终端启动 Vite 热更新，将 API 和 WebSocket 代理到 8787。 |
| `pnpm run check` | 检查 Vue 和 Worker 的 TypeScript 类型。 |
| `pnpm test` | 用 Node 测试名片、游戏规则、排行榜和工坊权限。数据库测试使用内存 SQLite。 |
| `pnpm run test:physics` | 用 Three.js 和 Rapier 验证套圈喷流、碰撞、穿柱计分和重力转换。 |
| `pnpm build` | 重新构建静态文件，刷新 8787 查看。可用 `pnpm exec wrangler deploy --dry-run` 检查打包和绑定。 |
| `pnpm run verify` | 执行[完整的本地检查](package.json)，含构建和部署预检，不含联机测试。 |

### 联机测试

启动服务后运行 `pnpm run test:rooms`。默认连接 `http://127.0.0.1:8787`，验证双人和三人的 WebSocket 对局。手动检查不同座位时使用不同浏览器或无痕窗口。复制标签页可能复制座位凭据，导致新连接接管原座位。

- 本地开放投稿时，测试可创建临时词包，结束后清理，保留原审核设置。手审模式下将 `TEST_WORKSHOP_ADMIN_TOKEN` 设为[本地管理口令](#本地发布面板)，即可批准临时词包并验证修订前的快照。
- 省略口令时，双人局会验证待审词包不可用，随后改用公开词包。若无可用词包，仍验证未选词包不能开局，测试输出会标出跳过的对局和原因。
- 要验证 30 秒离线宽限和房主交接，先在 PowerShell 设置 `$env:TEST_GRACE='1'`。
- `ROOMS_URL` 可指定其他站点。远程测试会创建真实房间，工坊只读取公开词包。

### 三维场景

按改动范围用支持 WebGL 2 的浏览器检查桌面和手机视角。对照两个座位可见的词卡或底牌。手机上先拖动视角，再点选操作，检查是否误触。猜词可用多页词包验证翻页选词，德州可验证调节筹码和确认下注。

评估下载量时，分别观察首次打开大厅、进入房间和启动单机游戏的网络请求。联机房间按需加载三维场景，不加载套圈物理库。优先使用低面数模型和本地生成的纹理。

## 添加新游戏

先定义游戏规格。在[游戏目录](shared/catalog.ts)声明稳定的游戏 ID、模式、人数、分类、时长、工坊类型和排行榜设置。在 [client/games.ts](client/games.ts) 注册异步加载的游戏组件、封面和玩法说明。

- **单机** 用 `mode: 'solo'`，参考[水中套圈](client/games/Waterfever.vue)复用名片、顶部导航和规则窗口。进入游戏后再加载大型资源，离开时释放渲染器、事件监听、音效和传感器。
- **联机** 用 `mode: 'room'`，复用[房间生命周期](openspec/specs/multiplayer-rooms/spec.md)和[客户端会话](client/socket.ts)处理身份、版本、重连、邀请和聊天。建房请求体传入 `gameId`。
  1. 在 [shared/games/](shared/games/) 定义座位视图和操作，在 [GameProtocols](shared/protocol.ts) 注册。
  2. 在 `server/games/<游戏 ID>/` 实现 `createGame`、`act`、`syncGame` 和 `viewGame`，按需实现 `selectPack`，并在 [server/registry.ts](server/registry.ts) 注册。状态须能序列化，`viewGame` 只返回当前座位可见的数据。
  3. 验证规则、不同座位的视角、断线和完整对局，可参考[猜词规则测试](tests/game.test.ts)和[德州联机测试](tests/poker-rooms.test.ts)。

### 房间语音

在[游戏注册表](server/registry.ts)中通过 `voiceScope(state)` 指定当前游戏阶段的[通话范围](server/voice.ts)。全桌交流用 `room`，按队伍用 `team`，按距离用 `nearby`，关闭语音用 `null`。队伍和位置均按座位 ID 提供。服务端计算每个座位能连接的对象。换队或移动时更新名单，切换模式后需重新加入。示例见[语音范围测试](tests/voice.test.ts)。

复用[桌面语音面板](client/games/table/RoomVoice.vue)和[语音会话](client/voice.ts)。浏览器使用 [Cloudflare 公共 STUN](https://developers.cloudflare.com/realtime/turn/) 辅助直连。直连失败时，浏览器通过房间 WebSocket 申请[中继凭据](#cloudflare-turn-中继)，只对未接通的玩家重新协商。音频不经过房间服务。当前连接由客户端按名单关闭。如果玩法要求服务器强制切断已建立的音频流，需要引入媒体转发服务。

### 工坊

目录中用 `kind: null` 关闭创作，`kind: 'word-pack'` 启用词包。按[工坊规格](openspec/specs/workshop/spec.md)指定分区，例如 `/api/workshop/packs?gameId=headwords` 和分享链接 `?game=headwords&pack=<词包 ID>`。D1 按 `game_id` 保存作品和发布设置。增加内容类型时同步实现协议、编辑器、服务端校验和游戏载入逻辑。

### 排行榜

1. 目录中用 `leaderboard: null` 关闭榜单。积分榜可用 `{ order: 'desc', unit: '分' }`，用时榜可用 `{ order: 'asc', unit: '毫秒' }`。平台处理[个人最佳、并列名次、凭据和撤榜](openspec/specs/leaderboards/spec.md)。
2. 在服务端游戏目录实现成绩校验并注册到 [scorers](server/leaderboard.ts)。返回整数成绩，无效时返回 `null`。联机游戏以房间服务确认的结算为准。[套圈校验](server/games/waterfever/index.ts)按[共享规则](shared/games/waterfever.ts)重算浏览器上报的套中事件，无法证明实际碰撞。
3. 结算页向 [Leaderboard](client/Leaderboard.vue) 传入 `gameId` 和可选的 `attempt`。`attempt.score` 供本机显示，`attempt.result` 供服务端校验。省略 `attempt` 时只显示榜单和已有个人纪录。切换游戏时用 `gameId` 作为组件的 `key`。低用时优先和跨游戏隔离的例子见[排行榜测试](tests/leaderboard.test.ts)。

## 部署与运维

[正式站点](https://game.iii.moe/)使用 Cloudflare Workers 免费套餐。Worker `games` 只绑定自定义域名，关闭了 workers.dev 和预览网址。静态资源由 Workers Static Assets 提供，`/api/*` 优先交给 Worker。[wrangler.jsonc](wrangler.jsonc) 中的 `database_id` 指向正式库 `games-workshop`，位于亚太区。`pnpm dev` 使用独立的本地 SQLite，作品、审核设置和管理员口令与正式站点分开。

### Cloudflare TURN 中继

默认只启用直连。启用中继时，在本地 `.dev.vars` 配置以下四项。正式环境用 `pnpm exec wrangler secret put 变量名` 逐项设置。请分别为开发和正式环境创建密钥，不要把密钥写入仓库、前端变量或网址。

- 在 Realtime 的 TURN Server 中[创建专用密钥](https://developers.cloudflare.com/realtime/turn/generate-credentials/)。将密钥 ID 设为 `TURN_KEY_ID`，将创建时显示的完整密钥 secret 设为 `TURN_KEY_API_TOKEN`。运行时无需 Realtime 管理权限。
- 将密钥所属账号的 ID 设为 `TURN_ACCOUNT_ID`。为该账号单独创建只有 Account Analytics 读取权限的 [API Token](https://developers.cloudflare.com/realtime/turn/analytics/)，设为 `TURN_ANALYTICS_TOKEN`。

[签发服务](server/turn.ts)按账号检查最近 31 个 UTC 自然日的 TURN 出站流量，最多缓存一分钟。达到 800 GB 或无法查询用量时，暂停签发和续期。[每月 1,000 GB 免费额度](https://developers.cloudflare.com/realtime/sfu/platform/pricing/)由 TURN 和 SFU 共享。此处只统计 TURN，统计有延迟，已签发的凭据在 15 分钟内仍可使用。该阈值不能保证零费用。若账号还运行其他 Realtime 业务，请按实际用量调低阈值。

### 本地发布面板

在根目录的 `.dev.vars` 设置 `WORKSHOP_ADMIN_TOKEN`。口令至少包含 32 个不含空格的可见 ASCII 字符。未配置有效口令时，管理接口关闭。首次配置可运行以下命令生成随机口令。文件已存在时命令会停止，请在原文件中追加变量。

```sh
node -e "require('node:fs').writeFileSync('.dev.vars','WORKSHOP_ADMIN_TOKEN='+require('node:crypto').randomBytes(32).toString('hex')+'\n',{flag:'wx'})"
```

启动或重启 `pnpm dev`，在[本地发布面板](http://127.0.0.1:8787/?publish=1)输入等号后的值。也可从工坊分区进入「发布管理」。默认接受投稿并要求人工审核，分区设置和审核流程见[工坊发布管理](openspec/specs/workshop-moderation/spec.md)。

### 更新正式站点

**应用 [0004](migrations/0004_remove_builtin_packs.sql) 前先确认「头顶有词」已有公开的玩家投稿。** 该迁移会移除三份内置词包。如果工坊为空，新桌要等首份投稿公开后才能开局。

1. 用 `pnpm exec wrangler whoami` 核对账号。未登录时运行 `pnpm exec wrangler login --device`。
2. 用 `pnpm exec wrangler d1 migrations list DB --remote` 查看待执行的[迁移](migrations/)。核对正式库和 SQL 后，按需运行 `pnpm exec wrangler d1 migrations apply DB --remote`。
3. 运行 `pnpm run deploy`。脚本先执行 `pnpm run verify`，再发布 Worker 和静态资源。普通更新沿用已有 Worker Secret。
4. 首次设置或轮换正式口令时，运行 `pnpm exec wrangler secret put WORKSHOP_ADMIN_TOKEN`。按提示输入独立的随机口令，保存在密码管理器中。不要将口令写入仓库、构建变量、前端资源或网址。
5. 验证建房、入座、词册选词、猜错轮换和德州发牌。可按[联机测试](#联机测试)设置 `ROOMS_URL`。在[正式发布面板](https://game.iii.moe/?publish=1)核对审核设置。

在其他账号部署副本时，先替换 Worker 名称、自定义域名、区域和限流命名空间。运行 `pnpm exec wrangler d1 create games-workshop --no-update-config` 创建独立数据库。更新 `database_id` 后再迁移、部署和设置口令。

### 可选的自动发布

在 Cloudflare 控制台用 [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) 将已有 Worker 连接到 [StoneMoe/games](https://github.com/StoneMoe/games)。使用 `master` 分支和仓库根目录，关闭其他分支部署和预览网址。使用 Node.js 24 和 [package.json](package.json) 指定的 pnpm 版本。构建命令用 `pnpm run verify`，部署命令用 `pnpm exec wrangler deploy`。这两条命令不执行 D1 迁移，首次部署前需先初始化正式库。

### 免费额度与可用性

房间命名空间 `games_GameRoom` 使用 WebSocket Hibernation，状态变化时写快照，通过 Alarm 管理过期时间。各类请求的频率限制见 [Wrangler 配置](wrangler.jsonc)。

在控制台查看 [Workers](https://developers.cloudflare.com/workers/platform/pricing/)、[Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) 和 [D1](https://developers.cloudflare.com/d1/platform/pricing/) 的用量。超出免费额度时请求或写入可能失败。面向中国大陆玩家时，用实际网络验证可访问性和延迟。
