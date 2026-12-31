# 开发指南

按[本机试玩步骤](../README.md#在本机试玩)安装依赖。项目自带 OpenSpec CLI，无须全局安装。

## 用 OpenSpec 修改功能

先从[规格索引](../README.md#功能规格)查找现有行为。`openspec/specs/` 描述当前版本，`openspec/changes/` 存放进行中的变更。项目的语言和编写规则见 [config.yaml](../openspec/config.yaml)。

以给房间增加旁观功能为例，先创建一个变更并查看提案模板。

```sh
pnpm exec openspec new change add-room-spectators
pnpm exec openspec instructions proposal --change add-room-spectators
pnpm exec openspec status --change add-room-spectators
```

1. 在对应的变更目录写好 `proposal.md`，说明影响哪些游戏和现有规格。
2. 按 `status` 提示查看下一步指引。把上面 `instructions` 中的 `proposal` 换成 `specs`、`design` 或 `tasks`，分别编写规格差异、设计和任务。例如，旁观功能需要写明旁观者能看到哪些牌，以及刷新页面后如何恢复旁观状态。
3. 运行 `pnpm run spec:check` 校验格式和结构。完成实现和测试后，执行 `pnpm run verify`。涉及房间行为时再运行联机测试，与场景逐项核对。
4. 变更完成后运行 `pnpm exec openspec archive add-room-spectators`。检查 `openspec/specs/` 中合并的内容与 `openspec/changes/archive/` 中的记录，再次运行 `pnpm run spec:check`。

## 本地开发与验证

| 命令 | 用途 |
| --- | --- |
| `pnpm dev` | 构建前端，应用本地 D1 迁移，在 8787 端口启动 Wrangler。 |
| `pnpm ui` | 在第二个终端启动 Vite 热更新，代理 API 和 WebSocket 到 8787。 |
| `pnpm run check` | 检查 Vue 和 Worker 的 TypeScript 类型。 |
| `pnpm test` | 使用 Node 内置测试框架验证名片、游戏规则、排行榜、工坊权限和审核流程。测试数据库使用内存 SQLite。 |
| `pnpm run test:physics` | 用 Three.js 和 Rapier 验证水中套圈的喷流、碰撞、穿柱计分与重力转换。 |
| `pnpm run test:rooms` | 连接已启动的服务，运行两个游戏的双人和三人 WebSocket 对局。 |
| `pnpm build` | 生成前端静态文件。可刷新 8787 查看，或用 `pnpm exec wrangler deploy --dry-run` 检查打包结果与绑定。 |

### 联机测试

用不同浏览器或无痕窗口模拟不同玩家。复制标签页可能同时复制座位凭据，导致新连接接管原座位。

- 默认目标为 `http://127.0.0.1:8787`。本地开放投稿时，测试会创建临时词包并在结束时清理。测试保持审核设置不变。
- 本地手审模式下，可用环境变量 `TEST_WORKSHOP_ADMIN_TOKEN` 提供[本地管理口令](deployment.md#本地发布面板)，批准临时词包并验证旧版快照。省略口令时，测试会验证待审词包不可用，再从工坊选择公开词包。
- 要验证 30 秒离线宽限和房主交接，在 PowerShell 中设置 `$env:TEST_GRACE='1'` 后再运行测试。
- 通过 `ROOMS_URL` 可指定其他站点。远程测试会创建实际房间，工坊仅读取公开词包。
- 如果工坊没有公开词包，测试也无法发布临时词包，双人局仍验证未选词包不能开始。测试会标明跳过的对局和原因。

### 三维场景

用支持 WebGL 2 的浏览器检查桌面和手机视角。两个座位分别查看同一桌，确认只能看见该座位有权查看的词卡或底牌。在手机上拖动视角再点选操作，检查是否误触。猜词时从桌上选择一个能分多页显示的工坊词包，翻页后选词。德州则检查调节筹码和确认下注。

评估下载量时，按首次打开大厅、进入联机房间和启动单机游戏分别查看浏览器的网络请求。联机房间应按需加载三维模块，避开套圈物理库。场景优先使用低面数模型和本地生成的纹理，离开时停止绘制并释放资源。

## 游戏界面怎么取舍

先想清楚玩家现在看哪里、下一步要做什么、做完怎样知道结果。分别看等待、操作和结算时的画面。试着拿掉一个元素，如果玩家仍能判断局势并完成操作，就删掉它，或让玩家需要时再打开。

| 玩家需要 | 界面做法 | 游戏中的例子 |
| --- | --- | --- |
| 持续观察 | 给关键状态留固定位置。平时弱化，发生变化时突出 | 名牌标出当前玩家。套圈倒计时固定在两键之间，最后 15 秒变色 |
| 现在就操作 | 用短提示引导视线，按钮保持原位。只显示能执行的操作 | 轮到自己时收起浏览中的词册或牌面。首次喷水后收起开局提示 |
| 确认操作结果 | 在发生变化的地方反馈。短暂事件及时消退，会影响下一步的结果继续保留 | 猜错短暂标在头像上，猜中保留名次。套中时在圆环处显示得分，连击结束后收起进度 |
| 偶尔查阅或设置 | 优先让玩家直接点场景中的对象，其他功能收进菜单或暂停页 | 点头像转向，点自己回正。点公共牌看详情，从「更多」查本手记录，暂停后调音效 |

共享操作方式时，保留各游戏的判断依据。猜词按猜中顺序上榜，德州按座次行动，所以筹码变化时名牌不换位。缩小屏幕时先收起次要文字，保留能认出自己和当前玩家的标记。检查满桌、长昵称和横竖屏切换时，提示是否遮住目标，按钮是否跳位。开启减少动态效果后，静止画面也应能说明轮到谁。

## 添加新游戏

先为新游戏定义规则和场景，在 [shared/catalog.ts](../shared/catalog.ts) 中声明稳定的游戏 ID、模式、人数、分类、时长和工坊内容类型，在 [client/games.ts](../client/games.ts) 中注册封面和玩法说明。

单机游戏使用 `mode: 'solo'`。参考[水中套圈组件](../client/games/Waterfever.vue)，在同一页面复用玩家名片、顶部导航和规则窗口。进入游戏后动态加载大型资源，退出时释放渲染器、事件监听、音效和传感器。

联机游戏使用 `mode: 'room'`，共用[联机房间](../openspec/specs/multiplayer-rooms/spec.md)的生命周期、身份和版本控制。创建房间时必须在请求体中传入联机游戏的 `gameId`。

| 模块 | 扩展方式 |
| --- | --- |
| 消息协议 | 在 [shared/games/](../shared/games/) 定义视图和操作，在 [shared/protocol.ts](../shared/protocol.ts) 的 `GameProtocols` 中注册。 |
| 服务端规则 | 在 `server/games/<游戏 ID>/` 实现 `createGame`、`act`、`syncGame` 和 `viewGame`，按需实现 `selectPack`。在 [server/registry.ts](../server/registry.ts) 注册。状态须能序列化，`viewGame` 只返回当前座位有权看到的数据。 |
| 界面 | 在 [client/games/](../client/games/) 添加棋盘组件，在 [client/games.ts](../client/games.ts) 注册组件、插画和规则。复用 [client/socket.ts](../client/socket.ts) 的会话、重连和邀请链接。 |
| 测试 | 参考[猜词规则测试](../tests/game.test.ts)和[德州联机测试](../tests/poker-rooms.test.ts)，覆盖规则、断线、不同座位的视角和完整对局。 |

### 工坊分区

在游戏目录中用 `kind: null` 关闭创作，或用 `kind: 'word-pack'` 启用词包。所有工坊接口都必须指定 `gameId` 查询参数，如 `/api/workshop/packs?gameId=headwords`。分享链接使用 `?game=headwords&pack=<词包 ID>`。D1 按 `game_id` 分别保存作品和发布设置。若要支持地图等新内容类型，需补充协议、编辑器、服务端校验和游戏载入逻辑。

### 接入排行榜

每款游戏有一个独立的个人最佳榜。大厅、分享链接、同分排名、凭据和撤榜由平台处理。接入游戏时先确定成绩如何比较，以及服务端能用什么依据校验成绩。

1. 在[游戏目录](../shared/catalog.ts)设置 `leaderboard`。用 `null` 关闭，积分榜可用 `{ order: 'desc', unit: '分' }`，用时榜可用 `{ order: 'asc', unit: '毫秒' }`。大厅按目录提供已开放的分区。
2. 在服务端游戏目录实现结算校验，并注册到 [scorers](../server/leaderboard.ts)。校验函数返回整数成绩，无效时返回 `null`。联机游戏接入时应以房间服务确认的结算为准。
3. 在结算界面使用 [Leaderboard](../client/Leaderboard.vue)，传入 `gameId` 和可选的 `attempt`。其中 `score` 供本机显示，`result` 是服务端校验所需的对局结果。省略 `attempt` 时只显示榜单和已有的个人纪录。切换游戏时用游戏 ID 作为组件的 `key`。

[套圈校验](../server/games/waterfever/index.ts)使用[共享规则](../shared/games/waterfever.ts)重算得分。浏览器提供套中事件，服务端无法证明真实的物理碰撞，成绩适合休闲比较。[排行榜测试](../tests/leaderboard.test.ts)还用临时的计时游戏验证了低用时优先和跨游戏隔离。
