<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  CircleHelp, Copy, Ellipsis, History, LogOut, Share2, Users, Volume2, VolumeX, Flag,
} from '@lucide/vue'
import type { RoomView } from '../../../shared/protocol'
import { catalog } from '../../../shared/catalog'
import { copyLink, shareLink, send, connecting, sending } from '../../socket'
import { useVoice } from '../../voice'
import Avatar from '../../Avatar.vue'
import Modal from '../../Modal.vue'
import PlayingCard from '../PlayingCard.vue'
import RoomChat from './RoomChat.vue'
import RoomVoice from './RoomVoice.vue'
import TableSeats from './TableSeats.vue'
import { createTable } from './scene'
import { seatNote, rankedPlayers, type Pick } from './layout'
import { createSounds } from './sounds'
import './table.css'

const props = defineProps<{
  room: RoomView
  title?: string
  hint?: string
  guess?: RoomView<'headwords'>['lastGuess']
}>()
const emit = defineEmits<{ rules: []; center: []; chips: [] }>()
const waiting = computed(() => props.room.phase === 'waiting')
const poker = computed(() => props.room.gameId === 'holdem')
const host = computed(() => props.room.me === props.room.host)
const online = computed(() => props.room.players.filter(p => p.online).length)
const canvas = ref<HTMLCanvasElement>()
const menu = ref<HTMLElement>()
const failed = ref(false)
const locked = computed(() => connecting.value || sending.value)
const dialog = ref<'players' | 'log' | 'leave' | 'end'>()
const headings = { players: '本桌玩家', log: '本手记录', leave: '要离开房间吗？', end: '要提前结束吗？' }
const focus = ref('')
const copy = () => copyLink(shareLink('room', props.room.code))
const roster = computed(() => props.room.gameId === 'headwords' ? rankedPlayers(props.room) : props.room.players)
const sound = createSounds()
const voice = useVoice()
const audible = ref(true)
let table: ReturnType<typeof createTable> | undefined

function toggleSound() {
  audible.value = !audible.value
  if (audible.value) sound.play('tap')
  else sound.mute()
}
function showPlayers(id = '') {
  dialog.value = 'players'
  focus.value = id
}
function look(id: string) {
  table?.turnTo(id)
  dialog.value = undefined
}
function select(hit: Pick) {
  if (typeof hit === 'object') return showPlayers(hit.player)
  if (hit === 'invite') return copy()
  if (hit === 'chips') return emit('chips')
  emit('center')
}
function keyboard(e: KeyboardEvent) {
  if (document.querySelector('dialog[open],:popover-open') || e.altKey || e.metaKey || e.ctrlKey) return
  if (e.key === 'ArrowLeft') table?.pan(-.28)
  if (e.key === 'ArrowRight') table?.pan(.28)
  if (e.key === 'Escape') table?.center()
}
function confirm() {
  if (dialog.value === 'leave' || dialog.value === 'end') send({ type: dialog.value })
  dialog.value = undefined
}
function compare(id: string) {
  const game = props.room
  if (game.gameId === 'headwords') {
    const index = game.solved.indexOf(id)
    const rank = index >= 0 ? '第 ' + (index + 1) + ' 名' : ''
    if (game.phase === 'waiting') return rank || '已入座'
    return [rank, game.words[id] || '？'].filter(Boolean).join(' · ')
  }
  const seat = game.seats.find(s => s.id === id)
  if (!seat) return ''
  const badge = game.sb === id ? '小盲' : game.bb === id ? '大盲' : ''
  return [game.dealer === id ? '庄家' : '', badge, seatNote(game, seat), seat.stack + ' 筹码', seat.bet ? '已下 ' + seat.bet : ''].filter(Boolean).join(' · ')
}
function actionSound(current: RoomView, old: RoomView) {
  if (!audible.value) return
  if (current.phase === 'finished' && old.phase !== 'finished') return sound.play('win')
  if (current.phase !== 'playing') return
  if (current.gameId === 'headwords' && old.gameId === 'headwords' && current.solved.length > old.solved.length) {
    return sound.play('win')
  }
  if (current.gameId === 'holdem' && old.gameId === 'holdem') {
    if (current.handNo !== old.handNo || current.board.length > old.board.length) return sound.play('deal')
    if (current.pot > old.pot) return sound.play('chips')
  }
  if (current.turn !== old.turn) sound.play(current.turn === current.me ? 'turn' : 'tap')
}
watch(() => props.room, (next, previous) => {
  if (next.phase !== previous.phase && dialog.value !== 'leave') dialog.value = undefined
  if (next.turn === next.me && previous.turn !== next.turn) {
    menu.value?.hidePopover()
    if (dialog.value === 'players' || dialog.value === 'log') dialog.value = undefined
  }
  table?.update(next)
  actionSound(next, previous)
})
onMounted(() => {
  try {
    table = createTable(canvas.value!, props.room, select)
    window.addEventListener('keydown', keyboard)
  } catch {
    failed.value = true
  }
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', keyboard)
  table?.dispose()
  sound.dispose()
})
</script>

<template>
  <section :class="['game-room',room.gameId,{night:poker,waiting}]" :aria-label="catalog[room.gameId].title" @pointerdown.capture="audible && sound.enable()">
    <canvas ref="canvas" class="table-view" @contextmenu.prevent @webglcontextlost="failed=true"
      aria-label="第一人称桌面，左右拖动或使用方向键转头，点角色查看座位"></canvas>
    <div class="table-shade"></div>
    <header class="table-header">
      <button v-if="waiting" class="table-brand" title="复制房间邀请链接" @click="copy">
        <img src="/dice.svg" alt=""/><span>{{catalog[room.gameId].title}}</span><b>{{room.code}}</b><Copy/>
      </button>
      <slot v-else name="status"/>
      <div class="room-tools">
        <button title="本桌玩家" aria-label="本桌玩家" @click="showPlayers()"><Users/><span v-if="waiting">{{online}} / 8</span></button>
        <RoomChat :me="room.me"/>
        <RoomVoice v-if="room.voice" :scope="room.voice" :players="room.players" :voice="voice"/>
        <button title="更多" aria-label="更多" popovertarget="room-menu"><Ellipsis/></button>
      </div>
      <div id="room-menu" ref="menu" class="room-panel room-menu" popover @click="menu?.hidePopover()">
        <small>{{catalog[room.gameId].title}} · {{room.code}}</small>
        <slot name="menu"/>
        <button v-if="poker && !waiting" @click="dialog='log'"><History/>本手记录</button>
        <button @click="emit('rules')"><CircleHelp/>游戏规则</button>
        <button :aria-pressed="audible" aria-label="音效" @click.stop="toggleSound"><Volume2 v-if="audible"/><VolumeX v-else/>{{audible?'关闭音效':'开启音效'}}</button>
        <button v-if="host && room.gameId==='headwords' && room.phase==='playing'" @click="dialog='end'"><Flag/>结束本局</button>
        <button @click="dialog='leave'"><LogOut/>离开房间</button>
      </div>
    </header>
    <div v-if="failed" class="table-error">
      <h2>三维房间暂时无法显示</h2><p>请使用支持 WebGL 2 的浏览器，并开启硬件加速。</p>
      <button class="wood-button gold" @click="send({type:'leave'})">返回大厅</button>
    </div>
    <template v-else>
      <TableSeats :room="room" :players="roster" :guess="guess" :speaking="voice.speaking" @look="look"/>
      <div class="play-dock" :class="{active:room.turn===room.me,settled:room.phase==='finished'}">
        <slot name="signal"/>
        <div v-if="title" :key="room.turn||room.phase" class="turn-legend" aria-live="polite">
          <h2>{{title}}</h2><p v-if="hint">{{hint}}</p>
        </div>
        <div class="desk-buttons">
          <button v-if="waiting" class="wood-button" :class="{gold:room.players.length===1}" @click="copy"><Share2/>邀请好友</button>
          <slot/>
        </div>
      </div>
    </template>
    <Modal v-if="dialog" :title="headings[dialog]" @close="dialog=undefined">
      <template v-if="dialog==='players'">
        <p class="small-copy">点朋友看向对方，点自己回正。</p>
        <button v-for="p in roster" :key="p.id" class="roster-line"
          :class="{highlight:focus===p.id}" @click="look(p.id)">
          <Avatar :index="p.avatar"/>
          <div><bdi>{{p.name}}</bdi>{{p.id===room.me?'（我）':''}} {{room.host===p.id?'♛':''}}
            <small>{{p.online ? compare(p.id) || '已入座' : '暂时离线 · '+compare(p.id)}}</small>
          </div>
          <span v-if="room.gameId==='holdem'" class="pocket">
            <PlayingCard v-for="c in room.seats.find(s=>s.id===p.id)?.cards" :key="c" :card="c"/>
          </span>
          <b v-if="p.id===room.turn" class="turn-badge">当前</b>
        </button>
      </template>
      <template v-else-if="dialog==='log' && room.gameId==='holdem'">
        <p v-for="(line,i) in room.log.slice().reverse()" :key="i" class="table-line">{{line}}</p>
      </template>
      <template v-else>
        <p v-if="dialog==='end'">所有词卡将立即揭晓，大家一起看本局排名。</p>
        <p v-else-if="room.phase!=='playing'">你将离开这张桌子，返回游戏大厅。</p>
        <p v-else-if="poker">离开后无法继续本手，已投入的筹码留在底池。</p>
        <p v-else>离开后不能重新加入本局。如果只剩一位玩家，本局会中止。</p>
        <div class="room-confirm"><button class="wood-button" @click="dialog=undefined">取消</button>
          <button class="wood-button coral" :disabled="locked" @click="confirm">{{dialog==='end'?'结束本局':'离开房间'}}</button></div>
      </template>
    </Modal>
  </section>
</template>
