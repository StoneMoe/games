import { defineAsyncComponent, type Component } from 'vue'
import type { GameId } from '../shared/catalog'
import { MessageCircleQuestion, Spade, Waves } from '@lucide/vue'

type GameClient = {
  board: Component
  icon: Component
  cover: string
  alt: string
  rules: [string, string][]
}

export const games: Record<GameId, GameClient> = {
  headwords: {
    board: defineAsyncComponent(() => import('./games/Headwords.vue')),
    icon: MessageCircleQuestion,
    cover: '/friends.svg',
    alt: '橘猫、蓝熊和兔子围坐一桌，每个人的额头上都贴着一张词卡。',
    rules: [
      ['先和朋友连上语音', '2 到 8 人一桌，当面聊天或用自己的语音通话。房主点桌上词卡选词包，等大家到齐后开始。'],
      ['猜猜我是谁', '左右拖动看看朋友头顶的词，点角色可以查看座位和完整词卡。轮到你时，问一个能用「是」或「否」回答的问题，比如「我有四条腿吗？」'],
      ['可以接着问', '朋友口头回答。听到「是」或「否」都可以继续问，直到你准备好猜词。'],
      ['翻开词册', '点「猜词」，选一个词，再点「确认猜词」。猜错就轮到下一位，猜对上榜，接下来帮朋友回答。全部猜中或房主结束时揭晓。'],
    ],
  },
  holdem: {
    board: defineAsyncComponent(() => import('./games/Holdem.vue')),
    icon: Spade,
    cover: '/poker.svg',
    alt: '戴墨镜的橘猫和朋友们围坐在牌桌边，桌上有公共牌和三色筹码。',
    rules: [
      ['虚拟筹码局', '2 到 8 人，每人起始 1,000 枚虚拟筹码。小盲 5，大盲 10，庄家每手轮换。筹码仅供游戏计分，不能购买、兑换或提现。'],
      ['先看底牌，再看公共牌', '每人两张底牌。翻牌前大盲左侧先行动，之后依次发出三张翻牌、一张转牌、一张河牌。每次发牌后从庄家左侧开始行动。单挑时庄家下小盲，翻牌前先行动。'],
      ['轮到你时', '没人下注就可以过牌或下注。面对下注，可以弃牌、跟注或加注。点筹码或拖动滑杆设置本轮投入总数。全下会投入所有剩余筹码，短码全下可能不会重新开放加注。'],
      ['决定胜负', '最后一人留下即可直接拿下底池。多人摊牌时，从底牌和公共牌里任选最强五张。平局分池，多人全下按各自投入分主池和边池。'],
      ['牌型从大到小', '皇家同花顺、同花顺、四条、葫芦、同花、顺子、三条、两对、一对、高牌。花色不分大小，A 可作顺子中的最大或最小牌。'],
      ['继续下一手', '房主可以沿用筹码继续，筹码为零的玩家旁观。点击「重置牌桌」回到等待室，所有人恢复起始筹码，可再邀请新玩家。'],
    ],
  },
  waterfever: {
    board: defineAsyncComponent(() => import('./games/Waterfever.vue')),
    icon: Waves,
    cover: '/waterfever.svg',
    alt: '戴泳镜的橘猫抱着一台黄色喷水玩具，水箱里漂着彩色圆环。',
    rules: [
      ['按一下，喷一次', '首次喷水开始 90 秒倒计时。点左右按钮，或按 A / D、左右方向键。空格双喷，手机也能双指同时点。'],
      ['把彩环套上立柱', '左、中、右三根立柱分别值 100、250、150 分，每个环只得分一次。手机可选择开启重力感应，倾斜水箱改变彩环方向。'],
      ['连续命中', '相隔不到 8 秒套中可累积连击，最高 4 倍。每套中 4 环，进入 12 秒的 FEVER 双倍得分时间。'],
      ['集齐 12 环', '全部套中再奖励 3,000 分。最高分保存在当前浏览器。'],
    ],
  },
}
