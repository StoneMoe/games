<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { BookOpen, BriefcaseBusiness, ChefHat, Check, Hammer, Layers, Package, PawPrint, Play, Shuffle, Trophy } from '@lucide/vue'
import type { RoomView } from '../../shared/protocol'
import { decks, type Deck } from '../../shared/games/headwords'
import { send, sending, connecting } from '../socket'
import Modal from '../Modal.vue'
import RoomTable from './table/RoomTable.vue'
import WordBook from './table/WordBook.vue'
import WordSeats from './table/WordSeats.vue'
import { rankedPlayers } from './table/layout'

const props = defineProps<{ room: RoomView<'headwords'> }>()
const emit = defineEmits<{ browse: []; rules: [] }>()
const modal = ref<'deck' | 'book' | 'rank'>()
const host = computed(() => props.room.host === props.room.me)
const bookmark = ref(0)
const waiting = computed(() => props.room.phase === 'waiting')
const finished = computed(() => props.room.phase === 'finished')
const online = computed(() => props.room.players.filter(p => p.online).length)
const ready = computed(() => online.value >= 2 && online.value === props.room.players.length)
const locked = computed(() => sending.value || connecting.value)
const current = computed(() => props.room.players.find(p => p.id === props.room.turn))
const paused = computed(() => online.value < 2 || !current.value?.online)
const canGuess = computed(() => props.room.turn === props.room.me && !paused.value)
const icons = { mixed: Shuffle, animals: PawPrint, food: ChefHat, objects: Package, jobs: BriefcaseBusiness }
const deckName = computed(() => props.room.pack?.title || decks[props.room.deck] + '词库')
const cue = ref<HTMLElement>()
const recentGuess = ref<RoomView<'headwords'>['lastGuess']>(null)
const title = computed(() => {
  if (waiting.value) {
    if (online.value < 2) return '至少 2 人 · 自备语音'
    if (!ready.value) return '等待重连'
    return host.value ? '' : '等房主开局'
  }
  if (finished.value) return '你的词是「' + props.room.words[props.room.me] + '」'
  if (paused.value) return '等待重连'
  return ''
})

watch([() => props.room.lastGuess?.id, () => props.room.turn, () => props.room.phase], ([id], [previous], onCleanup) => {
  recentGuess.value = null
  if (id === previous || props.room.phase !== 'playing') return
  recentGuess.value = props.room.lastGuess
  const timer = window.setTimeout(() => { recentGuess.value = null }, 1350)
  onCleanup(() => window.clearTimeout(timer))
})

// 以提示的最终位置为基准。转场时不移动按钮，也不阻止点击桌上的词册。
watch(canGuess, active => {
  const el = cue.value
  if (!active || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const rect = el.getBoundingClientRect()
  const x = (innerWidth - rect.width) / 2 - rect.left
  const y = (innerHeight - rect.height) / 2 - rect.top
  const center = 'translate(' + x + 'px,' + y + 'px)'
  el.animate([
    { transform: center + ' scale(1.12)', opacity: 0, offset: 0 },
    { transform: center + ' scale(1.65)', opacity: 1, offset: .15 },
    { transform: center + ' scale(1.58)', offset: .58, easing: 'cubic-bezier(.42,0,.17,1)' },
    { transform: 'none', offset: 1 },
  ], { duration: 1420 })
}, { flush: 'post' })
function open() {
  modal.value = waiting.value ? 'deck' : finished.value ? 'rank' : 'book'
}
function choose(deck: Deck) {
  send({ type: 'deck', deck })
  modal.value = undefined
}
function guess(index: number) {
  if (!canGuess.value || locked.value) return
  send({ type: 'guess', index })
  modal.value = undefined
}
watch(() => props.room.phase, () => {
  modal.value = undefined
  bookmark.value = 0
})
watch(canGuess, () => { if (modal.value === 'book') modal.value = undefined })
</script>

<template>
  <RoomTable :room="room" :title="title" @rules="emit('rules')" @center="open">
    <template #seats="{players,look}">
      <WordSeats :room="room" :players="players" :guess="recentGuess" @look="look"/>
    </template>
    <template #signal>
      <div class="signals" role="status">
        <p v-if="recentGuess?.playerId===room.me && !paused" :key="recentGuess.id" class="feedback">{{recentGuess.correct?'猜中了！':'没猜中'}}</p>
        <h2 v-else-if="canGuess" ref="cue" class="turn-cue">轮到你了</h2>
      </div>
    </template>
    <template v-if="waiting">
      <button class="wood-button moss" @click="open"><Layers/>{{host?'选择词包':'查看词包'}}</button>
      <button v-if="host" class="wood-button gold" :disabled="locked||!ready" @click="send({type:'start'})"><Play fill="currentColor"/>开始游戏</button>
    </template>
    <template v-else-if="finished">
      <button class="wood-button" @click="open"><Trophy/>本局排名</button>
      <button v-if="host" class="wood-button gold" :disabled="locked" @click="send({type:'reset'})">再来一局</button>
    </template>
    <template v-else>
      <button class="wood-button" :class="canGuess?'gold':'browse'" @click="open"><BookOpen/>{{canGuess?'猜词':'查看词册'}}</button>
    </template>
  </RoomTable>
  <WordBook v-if="modal==='book'" v-model:bookmark="bookmark" :room="room" :browsing="!canGuess" :locked="locked" @close="modal=undefined" @guess="guess"/>
  <Modal v-if="modal==='deck'" title="选择词包" @close="modal=undefined">
    <p class="small-copy">本桌使用「{{deckName}}」{{!host?'，由房主选择':''}}</p>
    <div class="packs">
      <button v-for="(label,deck) in decks" :key="deck" :disabled="!host||locked" :aria-pressed="!room.pack&&room.deck===deck"
        @click="choose(deck)"><component :is="icons[deck]"/>{{label}}<Check v-if="!room.pack&&room.deck===deck"/></button>
      <button :aria-pressed="!!room.pack" @click="emit('browse')"><Hammer/>创意工坊</button>
    </div>
  </Modal>
  <Modal v-else-if="modal==='rank'" title="本局揭晓" @close="modal=undefined">
    <div v-for="p in rankedPlayers(room)" :key="p.id" class="table-line">
      <strong v-if="room.solved.includes(p.id)">第 {{room.solved.indexOf(p.id)+1}} 名</strong>
      <span v-else>未猜中</span><bdi>{{p.id===room.me?'你':p.name}}</bdi><b>{{room.words[p.id]}}</b>
    </div>
  </Modal>
</template>
<style scoped>
.turn-cue,.feedback{
  font-size:clamp(17px,min(2.7vh,5.6vw),24px);letter-spacing:.06em;line-height:1.3;
  width:fit-content;margin:0 auto clamp(9px,1.65vh,17px);padding:6px 18px;border-radius:28px;
  color:#ffe5a1;background:linear-gradient(160deg,#5c3a2df5,#352320f5);
  border:1px solid #efc98e;box-shadow:0 3px 0 #392119b5,0 6px 22px #25131152,inset 0 0 0 3px #ffd69817;
}
.turn-cue:before,.turn-cue:after{content:'✦';font-size:.72em;margin:0 .6em;color:#efbc6f;vertical-align:.11em}
.feedback{animation:arrive .16s ease-out}
.desk-buttons .wood-button.browse{min-width:0;background:var(--deep);color:var(--parchment);border:1px solid var(--edge);box-shadow:0 3px #35251b80;font-size:15px;height:42px;border-radius:22px}
.packs{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:22px auto 4px}
.packs button{position:relative;border:1px solid #d7b894;border-radius:12px;display:grid;justify-items:center;gap:9px;background:#f6e1c4;box-shadow:0 4px #bb8964;padding:18px 3px}
.packs button:nth-child(even){transform:rotate(2deg)}
.packs button[aria-pressed=true],.packs button:enabled:hover{color:#fff5dc;background:#347665;box-shadow:0 4px #174735}
.packs button svg{width:32px;height:32px}
.packs button svg:last-child{width:18px;height:18px;position:absolute;right:6px;top:6px}
@media(max-width:520px){.packs{grid-template-columns:repeat(2,1fr)}}
</style>
