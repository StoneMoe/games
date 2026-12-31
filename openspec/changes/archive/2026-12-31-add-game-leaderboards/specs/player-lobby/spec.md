# Spec Delta

## ADDED Requirements

### Requirement: 排行榜入口与链接

平台 MUST 在大厅提供排行榜入口，按游戏目录展示已开放的榜单。在支持排行榜的游戏介绍页可直接查看本游戏的排名。

#### Scenario: 直达游戏分区

- **WHEN** 新玩家从 `?leaderboard=1&game=waterfever` 进入并保存名片
- **THEN** 页面打开水中套圈排行榜，玩家可从榜单进入游戏介绍页

#### Scenario: 未接入的游戏

- **WHEN** 从未开放排行榜的游戏进入公共排行榜
- **THEN** 展示已开放的游戏分区，未开放的游戏不显示自己的榜单
