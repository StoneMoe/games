# 部署到 Cloudflare Workers Free

[正式站点](https://game.iii.moe/) 使用 Worker `boardgames`，仅绑定自定义域名 `game.iii.moe`，已关闭 workers.dev 和预览网址。两个游戏共用 Worker 和房间服务。工坊使用亚太区 D1 数据库 `boardgames-workshop`。

[wrangler.jsonc](../wrangler.jsonc) 中的 `database_id` 指向正式库，`preview_database_id` 用于保留本地开发数据。本地和正式环境的作品、审核设置及管理员口令相互独立。

## 本地发布面板

在项目根目录的 `.dev.vars` 中设置 `WORKSHOP_ADMIN_TOKEN`。口令至少 32 位，使用不含空格的可见 ASCII 字符。未配置有效口令时管理接口关闭。

首次配置可用以下命令生成本地随机口令。文件已存在时命令会停止，已有配置可手动追加此变量。

```sh
node -e "require('node:fs').writeFileSync('.dev.vars','WORKSHOP_ADMIN_TOKEN='+require('node:crypto').randomBytes(32).toString('hex')+'\n',{flag:'wx'})"
```

启动或重启 `pnpm dev`，打开[本地发布面板](http://127.0.0.1:8787/?publish=1)，输入等号后面的值。也可以从「创意工坊 → 发布管理」进入。默认接受新投稿并要求人工审核，开关和上线规则见[工坊发布管理](../openspec/specs/workshop-moderation/spec.md)。

## 更新正式站点

1. 运行 `pnpm exec wrangler whoami` 核对账号。未登录时，运行 `pnpm exec wrangler login --device` 完成设备授权。
2. 检查 [D1 迁移](../migrations/)。运行 `pnpm exec wrangler d1 migrations list DB --remote` 查看待应用的迁移。核对正式库和 SQL 后，按需执行 `pnpm exec wrangler d1 migrations apply DB --remote`。
3. 运行 `pnpm run deploy`。脚本先运行 `pnpm run verify`，再发布 Worker 和静态文件。普通更新会沿用已有的 Worker Secret。
4. 首次设置或轮换正式管理口令时，运行 `pnpm exec wrangler secret put WORKSHOP_ADMIN_TOKEN`，按提示输入独立的随机口令并存入密码管理器。不要把口令写进仓库、构建变量、前端资源或网址。
5. 在两个浏览器中测试建房、加入、猜词问答和德州发牌，或按照[联机测试说明](development.md#联机测试)设置 `ROOMS_URL` 后运行测试。用[正式发布面板](https://game.iii.moe/?publish=1)核对审核设置。

若在其他 Cloudflare 账号部署副本，请先替换 Worker 名称、自定义域名、区域和限流命名空间。执行 `pnpm exec wrangler d1 create boardgames-workshop --no-update-config` 创建独立数据库，更新 `database_id` 后再迁移、部署和设置口令。

## 可选的 Git 自动发布

可使用 [Cloudflare Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) 直接连接已有 Worker。仓库包含构建和验证脚本，Git 连接需要在 Cloudflare 控制台配置。

| 设置 | 建议值 |
| --- | --- |
| Worker | `boardgames` |
| 仓库和生产分支 | [StoneMoe/boardgames](https://github.com/StoneMoe/boardgames) 的 `master` |
| 构建目录 | 仓库根目录 |
| 工具版本 | Node.js 24，pnpm 版本见 [package.json](../package.json) |
| 构建命令 | `pnpm run verify` |
| 部署命令 | `pnpm exec wrangler deploy` |
| 其他分支 | 关闭非生产分支部署和预览网址 |

涉及 D1 结构变更时，在合并依赖新结构的代码前单独核对并应用兼容旧版本的迁移。上述命令不会自动迁移正式库。

## 免费额度与可用性

静态资源由 Workers Static Assets 提供，`/api/*` 请求优先路由到 Worker。房间使用 WebSocket Hibernation，在状态变化时写入快照，通过 Alarm 管理过期时间。建房、连接、投稿和管理员登录失败均有限流。

在控制台查看 [Workers](https://developers.cloudflare.com/workers/platform/pricing/)、[Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) 和 [D1](https://developers.cloudflare.com/d1/platform/pricing/) 的用量。超出免费额度时请求或写入可能失败。面向中国大陆玩家时，请用实际网络验证可访问性和延迟。
