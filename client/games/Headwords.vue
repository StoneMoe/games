<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { BookOpen, BriefcaseBusiness, ChefHat, Check, Hammer, Layers, Package, PawPrint, Play, Shuffle, Trophy } from '@lucide/vue'
import type { RoomView } from '../../shared/protocol'
import { decks, type Deck } from '../../shared/games/headwords'
import { send, sending, connecting } from '../socket'
import Modal from '../Modal.vue'
import RoomTable from './table/RoomTable.vue'
import WordBook from './table/WordBook.vue'

const props = defineProps<{ room: RoomView<'headwords'> }>()
const emit = defineEmits<{ browse: []; rules: [] }>()
const modal = ref<'deck' | 'book' | 'rank'>()
const host = computed(() => props.room.host === props.room.me)
const myTurn = computed(() => props.room.turn === props.room.me)
const waiting = computed(() => props.room.phase === 'waiting')
const finished = computed(() => props.room.phase === 'finished')
const online = computed(() => props.room.players.filter(p => p.online).length)
const ready = computed(() => online.value >= 2 && online.value === props.room.players.length)
const locked = computed(() => sending.value || connecting.value)
const current = computed(() => props.room.players.find(p => p.id === props.room.turn))
const paused = computed(() => online.value < 2 || !current.value?.online)
const icons = { mixed: Shuffle, animals: PawPrint, food: ChefHat, objects: Package, jobs: BriefcaseBusiness }
const deckName = computed(() => props.room.pack?.title || decks[props.room.deck] + '词库')
const name = (id: string) => id === props.room.me ? '你' : props.room.players.find(p => p.id === id)?.name ?? '已离开'
const title = computed(() => {
  if (waiting.value) return online.value < 2 ? '等朋友来入座' : !ready.value ? '等待朋友重新连线' : host.value ? '准备好了吗？' : '等房主开始游戏'
  if (finished.value) return '你的词是「' + props.room.words[props.room.me] + '」'
  if (paused.value) return '等朋友重新连线…'
  return myTurn.value ? '轮到你提问了' : current.value?.name + ' 正在猜词'
})
const hint = computed(() => {
  if (waiting.value) return '当面或自备语音，至少 2 人开局'
  if (finished.value) return '猜中 ' + props.room.solved.length + ' / ' + Object.keys(props.room.words).length + ' 人'
  if (paused.value) return '座位已保留，重连后继续'
  if (myTurn.value) return '可以接着问，想好了就选词'
  return '对方是「' + props.room.words[props.room.turn!] + '」，请口头回答是或否'
})
const note = computed(() => {
  if (waiting.value) {
    const pack = props.room.pack
    if (!pack) return ''
    const tip = pack.count <= props.room.players.length * 2 ? ' · 词少，容易用排除法猜中' : ''
    return deckName.value + ' · ' + pack.count + ' 词' + tip
  }
  const last = props.room.history.at(-1)
  if (!last) return deckName.value + ' · ' + props.room.choices.length + ' 词'
  return name(last.playerId) + (last.result === 'correct' ? ' 猜中了 ' : ' 没猜中 ') + '「' + last.text + '」'
})
function open() {
  modal.value = waiting.value ? 'deck' : finished.value ? 'rank' : 'book'
}
function choose(deck: Deck) {
  send({ type: 'deck', deck })
  modal.value = undefined
}
function guess(index: number) {
  if (!myTurn.value || paused.value || locked.value) return
  send({ type: 'guess', index })
  modal.value = undefined
}
watch(() => props.room.phase, () => { modal.value = undefined })
watch(() => props.room.turn, () => { if (modal.value === 'book') modal.value = undefined })
</script>

<template>
  <RoomTable :room="room" :title="title" :hint="hint" :note="note" @rules="emit('rules')" @center="open">
    <template #self>{{waiting ? (host?'房主':'已入座') : room.solved.includes(room.me) ? '第 '+(room.solved.indexOf(room.me)+1)+' 名':'我的词卡'}}</template>
    <template v-if="waiting">
      <button class="wood-button moss" @click="open"><Layers/>{{host?'选择词包':'查看词包'}}</button>
      <button v-if="host" class="wood-button gold" :disabled="locked||!ready" @click="send({type:'start'})"><Play fill="currentColor"/>开始游戏</button>
    </template>
    <template v-else-if="finished">
      <button class="wood-button" @click="open"><Trophy/>本局排名</button>
      <button v-if="host" class="wood-button gold" :disabled="locked" @click="send({type:'reset'})">再来一局</button>
    </template>
    <template v-else>
      <button class="wood-button gold" @click="open"><BookOpen/>{{myTurn?'猜词':'查看词册'}}</button>
    </template>
  </RoomTable>
  <WordBook v-if="modal==='book'" :room="room" :locked="locked||!myTurn||paused" @close="modal=undefined" @guess="guess"/>
  <Modal v-if="modal==='deck'" title="选择词包" @close="modal=undefined">
    <p class="small-copy">本桌使用「{{deckName}}」{{!host?'，由房主选择':''}}</p>
    <div class="packs">
      <button v-for="(label,deck) in decks" :key="deck" :disabled="!host||locked" :aria-pressed="!room.pack&&room.deck===deck"
        @click="choose(deck)"><component :is="icons[deck]"/>{{label}}<Check v-if="!room.pack&&room.deck===deck"/></button>
      <button :aria-pressed="!!room.pack" @click="emit('browse')"><Hammer/>创意工坊</button>
    </div>
  </Modal>
  <Modal v-else-if="modal==='rank'" title="本局揭晓" @close="modal=undefined">
    <div v-for="(id,i) in room.solved" :key="id" class="table-line"><strong>第 {{i+1}} 名</strong><bdi>{{name(id)}}</bdi><b>{{room.words[id]}}</b></div>
    <div v-for="p in room.players.filter(p=>!room.solved.includes(p.id))" :key="p.id" class="table-line">
      <span>未猜中</span><bdi>{{name(p.id)}}</bdi><b>{{room.words[p.id]}}</b>
    </div>
  </Modal>
</template>
<style scoped>
.packs{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:22px auto 4px}
.packs button{position:relative;border:1px solid #d7b894;border-radius:12px;display:grid;justify-items:center;gap:9px;background:#f6e1c4;box-shadow:0 4px #bb8964;padding:18px 3px}
.packs button:nth-child(even){transform:rotate(2deg)}
.packs button[aria-pressed=true],.packs button:enabled:hover{color:#fff5dc;background:#347665;box-shadow:0 4px #174735}
.packs button svg{width:32px;height:32px}
.packs button svg:last-child{width:18px;height:18px;position:absolute;right:6px;top:6px}
@media(max-width:520px){.packs{grid-template-columns:repeat(2,1fr)}}
</style>
