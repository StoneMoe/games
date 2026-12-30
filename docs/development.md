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
| `pnpm test` | 使用 Node 内置测试框架验证名片、游戏规则、工坊权限和审核流程。测试数据库使用内存 SQLite。 |
| `pnpm run test:physics` | 用 Three.js 和 Rapier 验证水中套圈的喷流、碰撞、穿柱计分与重力转换。 |
| `pnpm run test:rooms` | 连接已启动的服务，运行两个游戏的双人和三人 WebSocket 对局。 |
| `pnpm build` | 生成前端静态文件。可刷新 8787 查看，或用 `pnpm exec wrangler deploy --dry-run` 检查打包结果与绑定。 |

### 联机测试

用不同浏览器或无痕窗口模拟不同玩家。复制标签页可能同时复制座位凭据，导致新连接接管原座位。

- 默认目标为 `http://127.0.0.1:8787`。本地开放投稿时，测试会创建临时词包并在结束时清理。测试保持审核设置不变。
- 本地手审模式下，可用环境变量 `TEST_WORKSHOP_ADMIN_TOKEN` 提供[本地管理口令](deployment.md#本地发布面板)，验证批准和旧版快照。省略口令时，测试会验证待审词包不可用，再使用内置公开词包。
- 要验证 30 秒离线宽限和房主交接，在 PowerShell 中设置 `$env:TEST_GRACE='1'` 后再运行测试。
- 通过 `ROOMS_URL` 可指定其他站点。远程测试会创建实际房间，工坊仅读取内置公开词包。

### 三维场景

用支持 WebGL 2 的浏览器检查桌面和手机视角。两个座位分别查看同一桌，确认只能看见该座位有权查看的词卡或底牌。在手机上拖动视角再点选操作，检查是否误触。猜词时用综合词库切换分类、翻页后选词，德州则检查调节筹码和确认下注。

评估下载量时，按首次打开大厅、进入联机房间和启动单机游戏分别查看浏览器的网络请求。联机房间应按需加载三维模块，避开套圈物理库。场景优先使用低面数模型和本地生成的纹理，离开时停止绘制并释放资源。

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
