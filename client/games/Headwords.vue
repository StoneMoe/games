<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { BookOpen, Layers, Play, Trophy } from '@lucide/vue'
import type { RoomView } from '../../shared/protocol'
import { send, sending, connecting } from '../socket'
import Modal from '../Modal.vue'
import RoomTable from './table/RoomTable.vue'
import PackPicker from './table/PackPicker.vue'
import WordBook from './table/WordBook.vue'
import TurnCue from './table/TurnCue.vue'
import { packActionLabel, rankedPlayers } from './table/layout'

const props = defineProps<{ room: RoomView<'headwords'> }>()
const emit = defineEmits<{ rules: [] }>()
const modal = ref<'packs' | 'book' | 'rank'>()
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
const recentGuess = ref<RoomView<'headwords'>['lastGuess']>(null)
const title = computed(() => {
  if (waiting.value) {
    if (online.value < 2) return '至少 2 人 · 自备语音'
    if (!ready.value) return '等待重连'
    if (host.value) return ''
    return props.room.pack ? '等房主开局' : '等房主选词包'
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

function open() {
  modal.value = waiting.value ? 'packs' : finished.value ? 'rank' : 'book'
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
  <RoomTable :room="room" :title="title" :guess="recentGuess" @rules="emit('rules')" @center="open">
    <template #signal>
      <div class="signals" role="status">
        <p v-if="recentGuess?.playerId===room.me && !paused" :key="recentGuess.id" class="turn-cue feedback">{{recentGuess.correct?'猜中了！':'没猜中'}}</p>
        <TurnCue v-else :active="canGuess"/>
      </div>
    </template>
    <template v-if="waiting">
      <button class="wood-button" :class="host && ready && !room.pack ? 'gold' : 'moss'" @click="open">
        <Layers/>{{packActionLabel(room)}}
      </button>
      <button v-if="host && room.pack" class="wood-button gold" :disabled="locked||!ready" @click="send({type:'start'})"><Play fill="currentColor"/>开始游戏</button>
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
  <PackPicker v-if="modal==='packs'" :room="room" :locked="locked" @close="modal=undefined"/>
  <Modal v-else-if="modal==='rank'" title="本局揭晓" @close="modal=undefined">
    <div v-for="p in rankedPlayers(room)" :key="p.id" class="table-line">
      <strong v-if="room.solved.includes(p.id)">第 {{room.solved.indexOf(p.id)+1}} 名</strong>
      <span v-else>未猜中</span><bdi>{{p.id===room.me?'你':p.name}}</bdi><b>{{room.words[p.id]}}</b>
    </div>
  </Modal>
</template>
<style scoped>
.feedback{animation:arrive .16s ease-out}
</style>
