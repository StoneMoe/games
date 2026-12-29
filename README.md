# 一桌好戏

[在线试玩](https://game.iii.moe/) · [创意工坊](https://game.iii.moe/?workshop=1)

「头顶有词」和「德州扑克」均支持 2–8 人用浏览器联机。Vue 3 和 TypeScript 负责界面，Cloudflare Worker 分发请求，每桌独立使用一个 SQLite Durable Object，创意工坊使用 D1。没有外部图片、音频或 AI 服务依赖。

## 在本机试玩

使用 Node.js 24 和 pnpm 11。在项目目录运行以下命令。

~~~sh
pnpm install --frozen-lockfile
pnpm dev
~~~

首次打开 [一桌好戏](http://127.0.0.1:8787/)，先选头像、填昵称，保存玩家名片后进入大厅。选择游戏，再点「创建房间」。收到邀请的朋友可以打开链接，也可以在大厅直接输入六位房间号加入。首次访问邀请或词包链接时，保存名片后会继续打开原链接。仅凭房间号即可进入等待室，建议只发给一起玩的朋友。

目前免注册，没有跨设备账号。名片保存在当前站点的浏览器本地存储，下次访问首页直接进入大厅。点右上角头像可以修改，已入座的玩家保留本桌身份。用一台电脑测试两人联机时，建议让另一位玩家使用无痕窗口或另一个浏览器，选择不同的昵称。复制标签页可能复制同一座位的会话。

运行中的页面断线会尝试自动重连，刷新同一标签页可恢复座位。主动离开后会释放座位。对局中离线保留 5 分钟，等待室和结算页保留 30 秒。房主离线满 30 秒后会转给在线玩家。全员离线保留房间 2 小时，有人在线但无操作时最多保留 24 小时。本地服务仅监听本机。发给异地朋友的链接应使用正式部署后的 HTTPS 地址。

### 德州扑克

[打开德州扑克](http://127.0.0.1:8787/?game=holdem)。无限注娱乐局，每人起始 1,000 枚虚拟筹码，盲注 5 / 10，筹码只在这张桌上计分，没有充值或兑换功能。

- 房主发牌后，服务器洗牌并私发底牌。单挑时庄家下小盲且翻牌前先行动。每轮可按牌局过牌、跟注、下注、加注、弃牌或全下。加注金额为本轮投入总额，界面同时显示本次补入数额。
- 公共牌分翻牌、转牌、河牌三次发出。摊牌时按最佳五张结算主池和边池，平局的零头从庄家左侧开始分配。只有一人未弃牌时无需摊牌。
- 超过断线宽限期后，轮到离线玩家时能过牌就自动过牌，否则自动弃牌。在线玩家没有行动倒计时。
- 房主点「下一手」沿用筹码并轮换庄家，筹码为零的玩家旁观。点「重置牌桌」可在结算后回到等待室，恢复全部起始筹码并邀请其他玩家。

### 头顶有词

- 「怎么玩」可以查看当前游戏规则。内置综合、动物、美食、物品、职业五种选项，合计 256 张不同的词卡。
- 轮到你时，可以提问、猜词或跳过。其他任一人都能回答，第一份有效回答生效。「是」继续，「否」换人，「不确定」可以重新提问。猜词只填词本身，内置卡支持部分别称。
- 猜对的人继续参与答题。全员猜中自动结算，房主也可以提前结束。点击「再来一局」回到等待室，保留选中的词包。

## 创意工坊

[打开本地工坊](http://127.0.0.1:8787/?workshop=1)，点击「制作词包」。每包 8–120 个不同的词，单词最多 16 个字符，可用换行、逗号或顿号批量分隔。词包按全半角、字母大小写和首尾空白归一化匹配。草稿保存在当前浏览器。

发布后的词包在同一部署下公开。可以按名称、作者、简介搜索，也可以分享详情链接。点「用这个词包开房」或在等待室里选择「工坊」。房主选定时会保存当前公开版的副本，后续编辑、下架或删除不会改变该桌已选的内容。要用新版请重新选择。

「我的作品」可查看最新投稿、审核状态和退回说明，支持编辑、重新提交和删除。词包默认使用名片昵称署名，作者名可以另填，未验证身份。作者凭据独立保存在当前浏览器，D1 只保存摘要。修改名片不会丢失作者权限。清除站点数据、换浏览器或换域名后，无法通过昵称找回作者权限。请勿发布敏感内容。

### 发布管理

在大厅进入「创意工坊 → 发布管理」，或直接打开[本地发布面板](http://127.0.0.1:8787/?publish=1)。管理入口不要求设置玩家名片。管理员输入项目根目录 `.dev.vars` 中 `WORKSHOP_ADMIN_TOKEN=` 后面的值。仅本地开发使用此文件，请勿提交或分享。管理口令只在面板打开期间保存在内存中，刷新、退出或离开面板后需要重新输入。

| 控制项 | 默认值 | 作用 |
| --- | --- | --- |
| 接受新词包 | 开启 | 关闭后暂停创建新词包，作者仍可修改或删除已有作品，玩家仍可浏览和使用公开版。 |
| 自动批准 | 关闭 | 关闭时新作与修改都需审核。开启后仅对之后提交的作品自动发布，队列中已有投稿仍需处理。 |

点「待审核」可逐个查看词条、对比当前公开版、批准发布或填写原因退回。新版待审或被退回时，旧版继续公开。下架会撤回公开版，之后即使开启自动批准，该作品仍需管理员手动批准才能重新上线。升级前已发布的作品会保留公开状态。设置与审核结果保存在 D1，服务端对投稿、搜索、分享链接和房间选包统一执行发布规则。

新环境没有 `.dev.vars` 时，在项目目录运行下列命令生成本地随机口令。文件已存在时命令会停止以避免覆盖，已有文件可手动增加对应配置。有效口令至少 32 位，由可见半角 ASCII 字符组成，不含空格。缺少有效口令时管理接口保持关闭。

~~~sh
node -e "require('node:fs').writeFileSync('.dev.vars','WORKSHOP_ADMIN_TOKEN='+require('node:crypto').randomBytes(32).toString('hex')+'\n',{flag:'wx'})"
~~~

## 开发与验证

- `pnpm dev` 构建前端、应用本地 D1 迁移，并启动 Wrangler 本地开发服务器。
- `pnpm ui` 在第二个终端启动 Vite 热更新，API 和 WebSocket 由代理转发至 8787。也可以修改前端后直接执行 `pnpm build` 并刷新 8787。
- `pnpm run check` 校验 Vue 和 Worker 类型。`pnpm test` 使用 Node 内置测试框架验证名片、规则、工坊权限和审核流程，测试数据库为内存 SQLite。
- 启动本地服务后执行 `pnpm run test:rooms` 跑双人和三人 WebSocket 对局。开放投稿时，测试会在本地 D1 提交并清理临时词包。手审模式可通过 `TEST_WORKSHOP_ADMIN_TOKEN` 环境变量提供本地管理口令来测试审批与旧版快照，不提供则验证待审词包不可用后切换到内置词包。测试不更改审核设置。PowerShell 中设置 `$env:TEST_GRACE='1'` 后再运行可验证 30 秒超时交接。
- `pnpm build` 后运行 `pnpm exec wrangler deploy --dry-run` 可以本地检查打包结果与绑定。

## 部署到 Cloudflare Workers Free

[正式站点](https://game.iii.moe/) 使用 Worker `boardgames-word-party`，仅绑定自定义域名 `game.iii.moe`。已关闭 workers.dev 和预览网址。工坊使用亚太区 D1 数据库 `boardgames-workshop`，`wrangler.jsonc` 中的 `database_id` 绑定正式库，`preview_database_id` 保留原本地开发数据。两个环境的作品、设置和管理员口令相互独立。

正式环境的管理口令保存在 Cloudflare Worker Secret 中。首次配置或轮换时，执行 `pnpm exec wrangler secret put WORKSHOP_ADMIN_TOKEN`，按提示输入独立的随机口令并保存在密码管理器中。不要把口令写入仓库、构建变量、前端资源或网址。

后续更新正式站点的步骤如下。

1. 运行 `pnpm exec wrangler whoami` 核对账号。未登录时可执行 `pnpm exec wrangler login --device` 完成设备授权。
2. 有新增迁移时，执行 `pnpm exec wrangler d1 migrations list DB --remote`，核对正式数据库 ID 和迁移内容，再执行 `pnpm exec wrangler d1 migrations apply DB --remote`。不要重复创建数据库。
3. 运行 `pnpm run deploy`。脚本检查类型、跑单元测试并构建，再发布 Worker 和静态资源。普通更新沿用已设置的 Worker Secret。
4. 用两个浏览器测试创建、加入、猜词问答和德州发牌。检查控制台中 Workers、Durable Objects 和 D1 的每日用量。面向中国大陆玩家时，请用实际网络验证可访问性和延迟。

若需要在其他账号另建站点，请先在配置文件中替换 Worker 名称、站点域名、区域和限流命名空间。使用 `pnpm exec wrangler d1 create boardgames-workshop --no-update-config` 创建新数据库，更新 `database_id`，再迁移、部署和设置独立口令。

静态文件由 Workers Static Assets 直接提供，只有 /api/* 必须执行 Worker。房间采用 WebSocket Hibernation，在玩家操作时更新快照，不做每秒轮询。房间生命周期由 Alarm 管理。建房、加入和发布设有请求频率限制。免费额度有上限，超过时请求或写入可能失败。参见 [Workers](https://developers.cloudflare.com/workers/platform/pricing/)、[Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) 和 [D1](https://developers.cloudflare.com/d1/platform/pricing/)。

## 添加新游戏

| 模块 | 扩展方式 |
| --- | --- |
| 游戏目录 | 在 `shared/catalog.ts` 增加稳定的游戏 ID、人数、分类、时长和工坊内容类型。`client/Lobby.vue` 根据目录渲染游戏卡片，复用同一份玩家名片。 |
| 消息协议 | 在 `shared/games/` 声明游戏视图和操作，加入 `shared/protocol.ts` 的 GameProtocols 映射。房间 ID、成员、房主与版本号由公共协议管理。 |
| 服务端规则 | 在 `server/games/<游戏 ID>/` 实现 createGame、act、syncGame、viewGame，按需实现 selectPack。在 `server/registry.ts` 注册。保持状态可序列化，viewGame 只返回对应座位可见的数据。 |
| 界面 | 在 `client/games/` 新建棋盘组件，在 `client/games.ts` 注册组件、插画和规则。共用 `client/socket.ts` 的会话、重连、消息版本与分享链接。 |
| 创意工坊 | `workshop_items` 用 game_id 和 kind 区分内容，payload 保存 JSON。词包类游戏可复用现有编辑器、API 和数据表。要支持地图等新类型，还需为该类型增加协议、编辑器、服务端校验及载入逻辑。 |
| 测试 | 参考 `tests/game.test.ts` 和 `tests/rooms.test.ts` 补充规则、断线、不同座位视角及完整对局。 |
