<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowRight, CirclePlus, Coins, Play, RotateCcw, Spade, Trophy } from '@lucide/vue'
import type { RoomView } from '../../shared/protocol'
import { BIG_BLIND, BUY_IN, SMALL_BLIND } from '../../shared/games/holdem'
import { send, sending, connecting } from '../socket'
import Modal from '../Modal.vue'
import RoomTable from './table/RoomTable.vue'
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
const player = (id: string) => props.room.players.find(p => p.id === id)
const name = (id: string) => player(id)?.name ?? '已离开'
const remaining = computed(() => props.room.seats.filter(s => s.stack > 0 && player(s.id)))
const canContinue = computed(() => remaining.value.length >= 2 && remaining.value.every(s => player(s.id)?.online))
const streetNames = { preflop: '翻牌前', flop: '翻牌', turn: '转牌', river: '河牌', showdown: '摊牌' }
const legal = computed(() => props.room.legal)
const title = computed(() => {
  const r = props.room
  if (waiting.value) return canStart.value ? (host.value ? '准备好发牌了吗？' : '等房主发牌') : '等待牌友入座'
  if (!playing.value) {
    if (r.results.length > 1) return '主池和 ' + (r.results.length - 1) + ' 个边池已结算'
    const winners = r.results[0].winners
    if (winners.length > 1) return winners.length + ' 人平分底池'
    return name(winners[0].id) + ' 赢得 ' + winners[0].amount
  }
  if (legal.value) return '轮到你了'
  const turn = player(r.turn!)
  return '等待 ' + turn?.name + (turn?.online ? ' 行动' : ' 重新连线')
})
const hint = computed(() => {
  const r = props.room
  if (waiting.value) return '起始 ' + BUY_IN.toLocaleString() + ' 枚虚拟筹码 · 盲注 ' + SMALL_BLIND + ' / ' + BIG_BLIND + ' · 仅供娱乐'
  if (!playing.value) {
    const hand = r.results.length === 1 ? r.results[0].winners[0].hand + ' · ' : ''
    return hand + '总底池 ' + r.pot + ' · 本手净额 ' + (gains(r, r.me) - own.value!.committed)
  }
  const s = own.value!
  return (s.status === 'active' ? '已下 ' + s.bet : seatNote(r, s)) + ' · 最高 ' + r.currentBet
})
const note = computed(() => {
  const r = props.room
  if (waiting.value) return ''
  const street = playing.value ? streetNames[r.street] : r.street === 'showdown' ? '摊牌结算' : '本手结束'
  return '第 ' + r.handNo + ' 手 · ' + street + (playing.value && r.log.length ? '　' + r.log.at(-1) : '')
})
const confirmTitles = { allin: '确认全下？', reset: '重置牌桌？', fold: '现在可以过牌', board: '本手牌面', result: '本手结算', raise: '调整下注' }
const modal = ref<keyof typeof confirmTitles>()
function act() {
  const type = modal.value
  if (type === 'allin' || type === 'reset' || type === 'fold') send({ type })
  modal.value = undefined
}
function raise(to: number) {
  if (!legal.value?.canRaise) return
  if (to === legal.value.maxRaiseTo) modal.value = 'allin'
  else { send({ type: 'raise', to }); modal.value = undefined }
}
function checkCall() {
  if (!legal.value || !own.value) return
  if (legal.value.call === own.value.stack && legal.value.canAllIn) modal.value = 'allin'
  else send({ type: legal.value.call ? 'call' : 'check' })
}
function inspect() {
  if (waiting.value) return emit('rules')
  modal.value = playing.value ? 'board' : 'result'
}
watch(() => [props.room.phase, props.room.handNo, props.room.turn, props.room.street].join('/'), () => { modal.value = undefined })
</script>

<template>
  <RoomTable :room="room" :title="title" :note="note" :hint="hint" @rules="emit('rules')" @center="inspect"
    @chips="legal?.canRaise?modal='raise':inspect()">
    <template #self>
      <template v-if="own"><span class="position">{{room.dealer===room.me?'庄家 ':''}}{{room.sb===room.me?'小盲 ':room.bb===room.me?'大盲 ':''}}</span><span class="bank">{{own.stack.toLocaleString()}} 筹码</span></template>
      <template v-else>{{host?'房主':'已入座'}}</template>
    </template>
    <template v-if="waiting">
      <button v-if="host" class="wood-button gold" :disabled="locked||!canStart" @click="send({type:'start'})"><Play fill="currentColor"/>开始发牌</button>
    </template>
    <template v-else-if="playing && legal">
      <button class="wood-button" :disabled="locked" @click="legal.call?send({type:'fold'}):modal='fold'">弃牌</button>
      <button class="wood-button moss" :disabled="locked" @click="checkCall">{{legal.call?'跟注 '+legal.call:'过牌'}}</button>
      <button class="wood-button gold" :disabled="locked||!legal.canRaise" @click="modal='raise'"><CirclePlus/>{{room.currentBet?'加注':'下注'}}</button>
      <button class="wood-button coral" :disabled="locked||!legal.canAllIn" @click="modal='allin'">全下</button>
    </template>
    <button v-else-if="playing" class="wood-button" @click="inspect"><Spade/>查看牌面</button>
    <template v-else>
      <button class="wood-button" @click="inspect"><Trophy/>结算详情</button>
      <template v-if="host">
        <button v-if="remaining.length>=2" class="wood-button gold" :disabled="locked||!canContinue" @click="send({type:'next'})">{{canContinue?'下一手':'等待上线'}}<ArrowRight/></button>
        <button class="wood-button" :disabled="locked" @click="modal='reset'"><RotateCcw/>重置牌桌</button>
      </template>
    </template>
  </RoomTable>
  <ChipTray v-if="modal==='raise' && legal?.canRaise" :room="room" :locked="locked" @close="modal=undefined" @raise="raise"/>
  <Modal v-else-if="modal" :title="confirmTitles[modal]" @close="modal=undefined">
    <template v-if="modal==='result'||modal==='board'">
      <p class="row"><Coins/>底池 {{room.pot}}</p>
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
      <p v-if="modal==='allin'">投入剩余的 {{own?.stack}} 枚虚拟筹码，本手不再需要你操作。</p>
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
.bank{white-space:nowrap}
@media(max-width:720px),(max-height:520px){.position{display:block}}
</style>
