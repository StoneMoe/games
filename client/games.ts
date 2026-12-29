import type { Component } from 'vue'
import type { GameId } from '../shared/catalog'
import Headwords from './games/Headwords.vue'
import Holdem from './games/Holdem.vue'
import { MessageCircleQuestion, Spade } from '@lucide/vue'

type GameClient = {
  board: Component
  icon: Component
  cover: string
  alt: string
  rules: [string, string][]
}

export const games: Record<GameId, GameClient> = {
  headwords: {
    board: Headwords,
    icon: MessageCircleQuestion,
    cover: '/friends.svg',
    alt: '橘猫、蓝熊和兔子围坐一桌，每个人的额头上都贴着一张词卡。',
    rules: [
      ['邀请朋友入座', '2 到 8 人一桌。房主从内置词库或创意工坊选词包，点「开始游戏」。'],
      ['只看得到别人的词', '每人头顶贴一个词。轮到你时，问一个能用「是」或「否」回答的问题，比如「我有四条腿吗？」'],
      ['朋友帮你缩小范围', '其他人谁先回答都行。「是」就继续问，「否」就换人，「不确定」可以换个问法。也可以直接跳过本轮。'],
      ['知道就猜！', '点「猜词」只输入词本身。猜错换人，猜对上榜，还能继续帮朋友答题。所有人猜中或房主结束时揭晓答案。'],
    ],
  },
  holdem: {
    board: Holdem,
    icon: Spade,
    cover: '/poker.svg',
    alt: '戴墨镜的橘猫和朋友们围坐在牌桌边，桌上有公共牌和三色筹码。',
    rules: [
      ['虚拟筹码局', '2 到 8 人，每人起始 1,000 枚虚拟筹码。小盲 5，大盲 10，庄家每手轮换。筹码仅供游戏计分，不能购买、兑换或提现。'],
      ['先看底牌，再看公共牌', '每人两张底牌。翻牌前大盲左侧先行动，之后依次发出三张翻牌、一张转牌、一张河牌。每次发牌后从庄家左侧开始行动。单挑时庄家下小盲，翻牌前先行动。'],
      ['轮到你时', '没人下注就可以过牌或下注。面对下注，可以弃牌、跟注或加注。「加注到」填本轮投入总数。全下会投入所有剩余筹码，短码全下可能不会重新开放加注。'],
      ['决定胜负', '最后一人留下即可直接拿下底池。多人摊牌时，从底牌和公共牌里任选最强五张。平局分池，多人全下按各自投入分主池和边池。'],
      ['牌型从大到小', '皇家同花顺、同花顺、四条、葫芦、同花、顺子、三条、两对、一对、高牌。花色不分大小，A 可作顺子中的最大或最小牌。'],
      ['继续下一手', '房主可以沿用筹码继续，筹码为零的玩家旁观。点击「重置牌桌」回到等待室，所有人恢复起始筹码，可再邀请新玩家。'],
    ],
  },
}
