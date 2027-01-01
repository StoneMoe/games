## Why

有些玩家能进入同一房间，却因网络限制无法直接通话。中继可以接通这些玩家，但公开或长期有效的凭据可能被挪用，产生额外费用。

## What Changes

- 每对玩家先尝试直连。只有直连未接通或通话持续中断时才尝试 Cloudflare TURN。
- 通过现有房间会话向有权互通的玩家发放短期凭据，限制签发频率和额度。
- 中继不可用时保留可用的直连、游戏和文字聊天。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `multiplayer-rooms` 增加自动中继、凭据保护和用量控制规则，所有通话范围共用。

## Impact

影响房间语音协议、Durable Object、浏览器 WebRTC 协商、Worker 配置和运维指引。需要为启用中继的环境配置 Cloudflare 凭据。
