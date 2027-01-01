<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronRight, CirclePlus, Clock3, Coins, Play, RotateCcw, Spade, Trophy } from '@lucide/vue'
import type { RoomView } from '../../shared/protocol'
import { BUY_IN } from '../../shared/games/holdem'
import { send, sending, connecting } from '../socket'
import Modal from '../Modal.vue'
import RoomTable from './table/RoomTable.vue'
import TurnCue from './table/TurnCue.vue'
import ChipTray from './table/ChipTray.vue'
import PlayingCard from './PlayingCard.vue'
import { handHint } from './handHint'
import { gains, seatNote } from './table/layout'

const props = defineProps<{ room: RoomView<'holdem'> }>()
const emit = defineEmits<{ rules: [] }>()
const host = computed(() => props.room.host === props.room.me)
const waiting = computed(() => props.room.phase === 'waiting')
const playing = computed(() => props.room.phase === 'playing')
const locked = computed(() => connecting.value || sending.value)
const canStart = computed(() => props.room.players.length >= 2 && props.room.players.every(p => p.online))
const own = computed(() => props.room.seats.find(s => s.id === props.room.me))
const hand = computed(() => handHint(own.value?.cards ?? [], props.room.board))
const folded = computed(() => own.value?.status === 'folded')
const bestFiveNote = computed(() => {
  const count = hand.value?.best.filter(card => props.room.board.includes(card)).length
  if (!count) return ''
  if (count === 5) return '最佳五张全是公共牌，没有用到底牌。'
  return '最佳五张 · ' + (5 - count) + ' 张底牌 + ' + count + ' 张公共牌'
})
const cardGroups = computed(() => [
  { label: '你的底牌', cards: own.value?.cards ?? [] },
  { label: '公共牌', cards: props.room.board },
].filter(group => group.cards.length))
const player = (id: string | null) => props.room.players.find(p => p.id === id)
const current = computed(() => player(props.room.turn))
const name = (id: string) => player(id)?.name ?? '已离开'
const hasNextHand = computed(() => props.room.phase === 'finished' &&
  props.room.seats.filter(s => s.stack > 0 && player(s.id)).length >= 2)
const seconds = ref(0)
const nextHandLabel = computed(() => {
  if (connecting.value || props.room.nextHandInMs === null) return '等待玩家重连'
  return seconds.value ? seconds.value + ' 秒后自动发牌' : '正在发牌…'
})
// 浏览器会延迟后台计时器。按截止时间计算秒数，回到牌桌时就能追上进度。
watch(() => props.room, (room, _, onCleanup) => {
  if (room.nextHandInMs === null) return
  const end = performance.now() + room.nextHandInMs
  let timer = 0
  function tick() {
    const ms = Math.max(0, Math.ceil(end - performance.now()))
    seconds.value = Math.ceil(ms / 1000)
    if (ms) timer = window.setTimeout(tick, ms % 1000 || 1000)
  }
  tick()
  onCleanup(() => window.clearTimeout(timer))
}, { immediate: true })
const streetNames = { preflop: '翻牌前', flop: '翻牌', turn: '转牌', river: '河牌', showdown: '摊牌' }
const legal = computed(() => props.room.legal)
const callAllIn = computed(() => !!legal.value && legal.value.call === own.value?.stack)
// 最小加注已经要用完筹码时，直接保留「全下」这一个入口。
const canAdjust = computed(() => legal.value?.canRaise && legal.value.minRaiseTo < legal.value.maxRaiseTo)
const title = computed(() => {
  if (waiting.value) return waitingTitle()
  if (playing.value) return current.value?.online ? '' : '等待重连'
  return (hasNextHand.value ? '' : '本局结束 · ') + settlementTitle()
})
function settlementTitle() {
  const r = props.room
  if (r.results.length > 1) return '主池和 ' + (r.results.length - 1) + ' 个边池已结算'
  const winners = r.results[0].winners
  if (winners.length > 1) return winners.length + ' 人平分底池'
  const winner = winners[0]
  return (winner.id === r.me ? '你' : name(winner.id)) + ' 赢得 ' + winner.amount
}
const result = computed(() => {
  const r = props.room
  if (r.phase !== 'finished' || !own.value) return ''
  if (own.value.status === 'out') return '本手旁观'
  const winner = r.results[0].winners[0]
  const reason = winner.best.length ? '获胜牌型 ' + winner.hand : winner.hand
  const net = gains(r, r.me) - own.value.committed
  return (r.results.length === 1 ? reason + ' · ' : '') + '本手净额 ' + (net > 0 ? '+' : '') + net + ' · 剩余 ' + own.value.stack
})
const confirmTitles = { allin: '确认全下？', reset: '重置牌桌？', fold: '现在可以过牌', board: '本手牌面', result: '本手结算', raise: '调整下注' }
const modal = ref<keyof typeof confirmTitles>()
function waitingTitle() {
  if (props.room.players.length < 2) return '至少 2 人开局'
  if (!canStart.value) return '等待重连'
  return host.value ? '' : '等房主发牌'
}
function act() {
  const type = modal.value
  if (type === 'allin') send({ type: callAllIn.value ? 'call' : 'allin' })
  if (type === 'reset' || type === 'fold') send({ type })
  modal.value = undefined
}
function raise(to: number) {
  if (!legal.value?.canRaise) return
  if (to === legal.value.maxRaiseTo) modal.value = 'allin'
  else { send({ type: 'raise', to }); modal.value = undefined }
}
function openChips() {
  if (canAdjust.value) modal.value = 'raise'
  else if (legal.value?.canAllIn) modal.value = 'allin'
  else inspect()
}
function inspect() {
  if (waiting.value) return emit('rules')
  modal.value = playing.value ? 'board' : 'result'
}
watch([() => props.room.phase, () => props.room.handNo], () => { modal.value = undefined })
watch([() => props.room.turn, () => props.room.street], () => {
  if (modal.value !== 'board' || legal.value) modal.value = undefined
})
// 对手离座可能只改变加注权，普通重连不打断调节。
watch(legal, options => {
  if (modal.value === 'raise' && !canAdjust.value) modal.value = undefined
  if (modal.value === 'allin' && !options?.canAllIn) modal.value = undefined
})
</script>

<template>
  <RoomTable :room="room" :title="title" :hint="result" @rules="emit('rules')" @center="inspect" @chips="openChips">
    <template #status>
      <button v-if="hand" class="hand-hint" title="查看我的牌型" @click="inspect">
        <span>{{folded ? '已弃牌' : '我的牌'}}</span>
        <strong>{{hand.name}}</strong>{{hand.points}}<ChevronRight/>
      </button>
    </template>
    <template #menu>
      <button v-if="playing" @click="inspect"><Spade/>查看牌面</button>
      <button v-if="host && hasNextHand" @click="modal='reset'"><RotateCcw/>重置牌桌</button>
    </template>
    <template #signal>
      <div role="status">
        <TurnCue :active="!!legal" :street="room.street"/>
        <p v-if="current?.online && !legal" class="actor"><bdi>{{current.name}}</bdi> 行动中</p>
      </div>
      <div v-if="legal && own" class="bet-line">
        <span><Coins/>剩余 {{own.stack}}</span>
        <span v-if="own.bet">已下 {{own.bet}}</span>
        <span v-if="legal.call">最高 {{room.currentBet}}</span>
      </div>
    </template>
    <template v-if="waiting">
      <button v-if="host && canStart" class="wood-button gold" :disabled="locked" @click="send({type:'start'})"><Play fill="currentColor"/>开始发牌</button>
    </template>
    <template v-else-if="playing && legal">
      <button class="wood-button" :disabled="locked" @click="legal.call?send({type:'fold'}):modal='fold'">弃牌</button>
      <button v-if="!callAllIn" class="wood-button gold" :disabled="locked" @click="send({type:legal.call?'call':'check'})">{{legal.call?'跟注 '+legal.call:'过牌'}}</button>
      <button v-if="canAdjust" class="wood-button moss" :disabled="locked" @click="openChips"><CirclePlus/>{{room.currentBet?'加注':'下注'}}</button>
      <button v-else-if="legal.canAllIn" class="wood-button coral" :disabled="locked" @click="modal='allin'">{{callAllIn?'全下跟注 '+legal.call:'全下'}}</button>
    </template>
    <template v-else-if="room.phase==='finished'">
      <button class="wood-button" @click="inspect"><Trophy/>结算详情</button>
      <span v-if="hasNextHand" role="timer" class="next-hand"><Clock3/>{{nextHandLabel}}</span>
      <button v-else-if="host" class="wood-button gold" :disabled="locked" @click="modal='reset'"><RotateCcw/>重置牌桌</button>
      <span v-else class="next-hand">等待房主重置</span>
    </template>
  </RoomTable>
  <ChipTray v-if="modal==='raise'" :room="room" :locked="locked" @close="modal=undefined" @raise="raise"/>
  <Modal v-else-if="modal" :title="confirmTitles[modal]" @close="modal=undefined">
    <span v-if="hasNextHand" role="timer" class="next-hand"><Clock3/>{{nextHandLabel}}</span>
    <template v-if="modal==='result'||modal==='board'">
      <p class="row"><Coins/>第 {{room.handNo}} 手 · {{streetNames[room.street]}} · 底池 {{room.pot}}</p>
      <div v-if="hand" class="hand-info">
        <h3>{{folded ? '已弃牌' : '我的牌'}} · {{hand.name}}</h3>
        <p>{{hand.detail}}</p>
      </div>
      <div class="deal">
        <div v-for="group in cardGroups" :key="group.label">
          <small>{{group.label}}</small>
          <div class="row">
            <PlayingCard v-for="card in group.cards" :key="card" :card="card" :highlight="hand?.best.includes(card)"/>
          </div>
        </div>
      </div>
      <p v-if="!room.board.length" class="small-copy">还没有发公共牌。</p>
      <p v-else-if="bestFiveNote" class="small-copy best-five">{{bestFiveNote}}</p>
      <div v-for="(pot,i) in room.results" :key="i" class="pot">
        {{i===0?'主池':'边池 '+i}} · {{pot.amount}}
        <div v-for="w in pot.winners" :key="w.id">
          <p class="row"><Trophy/><bdi>{{name(w.id)}}</bdi> +{{w.amount}} · {{w.hand}}</p>
          <div v-if="w.best.length" class="row cards"><PlayingCard v-for="card in w.best" :key="card" :card="card"/></div>
        </div>
      </div>
      <div v-for="s in room.seats" :key="s.id" class="table-line">
        <div><bdi>{{name(s.id)}}</bdi> {{room.dealer===s.id?'庄家':''}} {{s.id===room.me?'（我）':''}}
          <small>{{seatNote(room,s)}} · {{s.stack}} 筹码 · 本手投入 {{s.committed}}</small></div>
        <span v-if="s.status!=='out'" class="pocket"><PlayingCard v-for="i in 2" :key="i" :card="s.cards[i-1]" back/></span>
      </div>
    </template>
    <template v-else>
      <p v-if="modal==='reset'">回到等待室，所有人恢复 {{BUY_IN}} 枚虚拟筹码，可以邀请新玩家。</p>
      <p v-if="modal==='allin' && own">投入剩余的 {{own.stack}} 枚筹码{{callAllIn?'跟注':''}}，本轮共投入 {{own.bet+own.stack}} 枚。</p>
      <p v-if="modal==='fold'">不用再投入筹码就能继续。仍然要弃牌吗？</p>
      <div class="room-confirm">
        <button class="wood-button" @click="modal=undefined">取消</button>
        <button class="wood-button coral" :disabled="locked" @click="act">{{modal==='reset'?'确认重置':modal==='allin'?'确认全下':'仍然弃牌'}}</button>
      </div>
    </template>
  </Modal>
</template>
<style scoped>
.next-hand{
  display:flex;align-items:center;justify-content:center;gap:.4em;min-width:9.5em;color:var(--brass);
  font-size:clamp(14px,3.8vw,18px);font-variant-numeric:tabular-nums;white-space:nowrap;text-shadow:0 1px 4px #000;
}
.next-hand .lucide{width:1em;height:1em}
.popup .next-hand{
  position:sticky;top:0;z-index:1;width:fit-content;margin:0 auto 12px;padding:5px 12px;border-radius:18px;
  font-size:14px;background:#184639;color:#ffe0a1;text-shadow:none;
}
.hand-hint{
  display:flex;align-items:center;gap:9px;min-height:46px;padding:5px 12px 5px 16px;border-radius:26px;
  background:var(--deep);border:1px solid var(--edge);box-shadow:0 4px 12px #210b0a29;font-size:15px;white-space:nowrap;
}
.hand-hint:hover{border-color:var(--brass)}
.hand-hint span{font-size:13px;font-weight:600}
.hand-hint strong{color:var(--brass);font-size:18px}
.hand-hint .lucide{width:16px;height:16px}
.hand-info{margin-top:16px}
.hand-info h3{color:#226050}
.hand-info p{margin-top:4px;font-size:15px}
.deal{container-type:inline-size;display:flex;gap:16px;margin:12px 0}
/* 给五处牌间距、两组牌之间的间距和两侧绿框留出 45px。 */
.deal .row{--card:min(54px,(100cqw - 45px) / 7);gap:5px;margin-top:11px}
.deal .highlight{bottom:3px;border-color:#28745b;outline:2px solid #28745b;outline-offset:0;box-shadow:0 3px #164634}
.deal:has(.highlight) .p-card:not(.highlight){opacity:.55}
p.best-five{display:flex;align-items:center;gap:6px;font-size:clamp(12px,3.5vw,14px)}
.best-five:before{content:'';width:9px;height:12px;flex:none;border-radius:3px;border:2px solid #28745b}
.cards{--card:min(12vw,59px);gap:6px;margin:12px 0 22px}
.pot{border-top:1px dashed #af9167;padding-top:13px;margin-top:12px}
.pot p{overflow-wrap:anywhere;color:#326555}
.table-line small{display:block;font-size:12px}
.bet-line,.bet-line span{display:flex;align-items:center;justify-content:center}
.bet-line{margin:0 auto 12px;color:#fff0d6;font-size:16px;font-variant-numeric:tabular-nums;text-shadow:0 1px 4px #000}
.bet-line span{gap:6px;line-height:1;padding:0 12px;white-space:nowrap}
.bet-line span+span{border-left:1px solid var(--edge)}
.bet-line span:first-child{color:var(--brass)}
.bet-line svg.lucide{width:15px;height:15px}
.actor{font-size:14px;text-shadow:0 1px 4px #000}
.actor bdi{color:var(--brass)}
@media(min-width:960px) and (min-height:540px) and (aspect-ratio>6/5){
  .actor{display:none}
}
@media(max-width:720px),(max-height:540px){
  .hand-hint{gap:5px;min-height:40px;padding:4px 8px 4px 11px;font-size:13px}
  .hand-hint strong{font-size:15px}
  .hand-hint .lucide{width:13px}
  .bet-line{font-size:13px;margin-bottom:9px}
  .bet-line span{padding:0 7px;gap:3px}
}
@media(max-width:420px){
  /* 牌型和点数放不下时，整段点数移到下一行，右侧工具栏保留原来的点击范围。 */
  .hand-hint{flex-wrap:wrap;justify-content:center;row-gap:0;padding:3px 8px;line-height:1.1;font-size:12px}
  .hand-hint span{font-size:12px}
  .hand-hint .lucide{display:none}
}
@media(max-width:380px){
  .bet-line span{padding:0 5px}
  .bet-line svg.lucide{display:none}
}
</style>
