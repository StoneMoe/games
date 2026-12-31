<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowRight, CirclePlus, Coins, Play, RotateCcw, Spade, Trophy } from '@lucide/vue'
import type { RoomView } from '../../shared/protocol'
import { BUY_IN } from '../../shared/games/holdem'
import { send, sending, connecting } from '../socket'
import Modal from '../Modal.vue'
import RoomTable from './table/RoomTable.vue'
import TurnCue from './table/TurnCue.vue'
import ChipTray from './table/ChipTray.vue'
import PlayingCard from './PlayingCard.vue'
import { gains, seatNote } from './table/layout'

const props = defineProps<{ room: RoomView<'holdem'> }>()
const emit = defineEmits<{ rules: [] }>()
const host = computed(() => props.room.host === props.room.me)
const waiting = computed(() => props.room.phase === 'waiting')
const playing = computed(() => props.room.phase === 'playing')
const locked = computed(() => connecting.value || sending.value)
const canStart = computed(() => props.room.players.length >= 2 && props.room.players.every(p => p.online))
const own = computed(() => props.room.seats.find(s => s.id === props.room.me))
const player = (id: string | null) => props.room.players.find(p => p.id === id)
const current = computed(() => player(props.room.turn))
const name = (id: string) => player(id)?.name ?? '已离开'
const remaining = computed(() => props.room.seats.filter(s => s.stack > 0 && player(s.id)))
const canContinue = computed(() => remaining.value.length >= 2 && remaining.value.every(s => player(s.id)?.online))
const streetNames = { preflop: '翻牌前', flop: '翻牌', turn: '转牌', river: '河牌', showdown: '摊牌' }
const legal = computed(() => props.room.legal)
const callAllIn = computed(() => !!legal.value && legal.value.call === own.value?.stack)
// 最小加注已经要用完筹码时，直接保留「全下」这一个入口。
const canAdjust = computed(() => legal.value?.canRaise && legal.value.minRaiseTo < legal.value.maxRaiseTo)
const title = computed(() => {
  if (waiting.value) return waitingTitle()
  if (playing.value) return current.value?.online ? '' : '等待重连'
  const r = props.room
  if (r.results.length > 1) return '主池和 ' + (r.results.length - 1) + ' 个边池已结算'
  const winners = r.results[0].winners
  if (winners.length > 1) return winners.length + ' 人平分底池'
  const winner = winners[0]
  return (winner.id === r.me ? '你' : name(winner.id)) + ' 赢得 ' + winner.amount
})
const result = computed(() => {
  const r = props.room
  if (r.phase !== 'finished' || !own.value) return ''
  if (own.value.status === 'out') return '本手旁观'
  const hand = r.results.length === 1 ? r.results[0].winners[0].hand + ' · ' : ''
  const net = gains(r, r.me) - own.value.committed
  return hand + '本手净额 ' + (net > 0 ? '+' : '') + net + ' · 剩余 ' + own.value.stack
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
    <template #menu>
      <button v-if="playing" @click="inspect"><Spade/>查看牌面</button>
      <button v-if="host && room.phase==='finished' && remaining.length>=2" @click="modal='reset'"><RotateCcw/>重置牌桌</button>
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
      <template v-if="host">
        <button v-if="remaining.length>=2" class="wood-button gold" :disabled="locked||!canContinue" @click="send({type:'next'})">{{canContinue?'下一手':'等待上线'}}<ArrowRight/></button>
        <button v-else class="wood-button gold" :disabled="locked" @click="modal='reset'"><RotateCcw/>重置牌桌</button>
      </template>
    </template>
  </RoomTable>
  <ChipTray v-if="modal==='raise'" :room="room" :locked="locked" @close="modal=undefined" @raise="raise"/>
  <Modal v-else-if="modal" :title="confirmTitles[modal]" @close="modal=undefined">
    <template v-if="modal==='result'||modal==='board'">
      <p class="row"><Coins/>第 {{room.handNo}} 手 · {{streetNames[room.street]}} · 底池 {{room.pot}}</p>
      <div v-if="room.board.length" class="row cards" aria-label="公共牌">
        <PlayingCard v-for="card in room.board" :key="card" :card="card"/>
      </div>
      <p v-else class="small-copy">还没有发公共牌。</p>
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
  .bet-line{font-size:13px;margin-bottom:9px}
  .bet-line span{padding:0 7px;gap:3px}
}
@media(max-width:380px){
  .bet-line span{padding:0 5px}
  .bet-line svg.lucide{display:none}
}
</style>
