<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import {
  ArrowDownLeft, ArrowDownRight, ArrowLeft, ArrowUp, Crosshair, Flame, Pause, Play, RotateCcw, Smartphone, Timer, Trophy,
  Volume2, VolumeX, Waves, Zap,
} from '@lucide/vue'
import type { Profile } from '../profile'
import Avatar from '../Avatar.vue'
import Modal from '../Modal.vue'
import Leaderboard from '../Leaderboard.vue'
import { COMBO_SECONDS, FEVER_SECONDS, JACKPOT_POINTS, RING_COUNT, ROUND_SECONDS } from '../../shared/games/waterfever'
import { useTilt } from './waterfever/useTilt'
import type { GameState } from './waterfever/main'

const props = defineProps<{ profile: Profile; rulesOpen: boolean }>()
defineEmits<{ back: [] }>()
const { enabled, requesting, toggle, calibrate, gravity } = useTilt()
const container = ref<HTMLDivElement>()
const tank = ref<HTMLDivElement>()
const canvas = ref<HTMLCanvasElement>()
const error = ref(false)
const sound = ref(true)
const ranking = ref(false)
const state = shallowRef<GameState>({
  phase: 'loading',
  score: 0, best: 0, newBest: false, caught: 0, jackpot: false, remaining: ROUND_SECONDS,
  combo: 0, comboMultiplier: 1, comboRemaining: 0, energy: 0, feverRemaining: 0,
})
const idle = computed(() => state.value.phase === 'idle')
const paused = computed(() => state.value.phase === 'paused')
const finished = computed(() => state.value.phase === 'finished')
const playing = computed(() => state.value.phase === 'playing')
const inRound = computed(() => playing.value && !state.value.jackpot)
const canFire = computed(() => (idle.value || inRound.value) && !props.rulesOpen && !ranking.value)
const fever = computed(() => state.value.feverRemaining > 0)
const score = computed(() => state.value.score.toLocaleString())
const sides = ['左', '右']
const inputs = reactive([new Set<string>(), new Set<string>()])
const keys: Record<string, number[]> = { KeyA: [0], ArrowLeft: [0], KeyD: [1], ArrowRight: [1], Space: [0, 1] }
type Runtime = ReturnType<typeof import('./waterfever/main.ts').createGame>
let game: Runtime | undefined
let disposed = false

const attempt = computed(() => {
  const result = finished.value && game?.result()
  if (result && state.value.score > 0) return { score: state.value.score, result }
})

function fire(side: number, source: string) {
  if (!canFire.value || inputs[side].has(source)) return
  inputs[side].add(source)
  game?.fire(side)
}
function press(event: PointerEvent, side: number) {
  if (event.button !== 0) return
  const button = event.currentTarget as HTMLElement
  button.setPointerCapture(event.pointerId)
  fire(side, String(event.pointerId))
}
function clearKeys() {
  inputs.forEach(set => set.clear())
}
function pause() {
  clearKeys()
  game?.pause()
}
function restart() {
  clearKeys()
  game?.restart()
}
function keyDown(event: KeyboardEvent) {
  if (props.rulesOpen || ranking.value || event.metaKey || event.altKey || event.ctrlKey) return
  if (event.code === 'Escape') {
    if (!event.repeat) paused.value ? game?.resume() : pause()
    return
  }
  if (!canFire.value || !Object.hasOwn(keys, event.code)) return
  event.preventDefault()
  if (!event.repeat) keys[event.code].forEach(side => fire(side, event.code))
}
function keyUp(event: KeyboardEvent) {
  inputs.forEach(set => set.delete(event.code))
}
function hide() {
  if (document.hidden) pause()
}
watch(() => props.rulesOpen, open => { if (open) pause() })
async function load() {
  error.value = false
  try {
    const { createGame } = await import('./waterfever/main.ts')
    if (disposed) return
    game = createGame({
      container: container.value!, canvas: canvas.value!, tank: tank.value!,
      gravity, onState(next) { state.value = next },
    })
    await game.ready
  } catch {
    if (disposed) return
    game?.dispose()
    game = undefined
    error.value = true
  }
}
onMounted(() => {
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', keyUp)
  window.addEventListener('blur', pause)
  document.addEventListener('visibilitychange', hide)
  void load()
})
onBeforeUnmount(() => {
  disposed = true
  window.removeEventListener('keydown', keyDown)
  window.removeEventListener('keyup', keyUp)
  window.removeEventListener('blur', pause)
  document.removeEventListener('visibilitychange', hide)
  game?.dispose()
})
</script>

<template>
  <main class="water-game" aria-label="水中套圈">
    <div class="game-nav">
      <button v-if="!playing" class="link" @click="$emit('back')"><ArrowLeft/>返回大厅</button>
      <div v-if="state.phase!=='loading'" class="row tools" :class="{playing}">
        <button v-if="playing" class="btn blank" title="暂停 (Esc)" aria-label="暂停" @click="pause">
          <Pause/><span>暂停</span>
        </button>
        <template v-else>
          <button class="btn blank" aria-label="音效" title="音效" :aria-pressed="sound"
            @click="game && (sound=game.toggleSound())"><Volume2 v-if="sound"/><VolumeX v-else/><span>音效</span></button>
          <button class="btn blank" title="重力感应" aria-label="重力感应" :disabled="requesting" :aria-pressed="enabled" @click="toggle">
            <Smartphone/><span class="tilt-label">重力感应</span>
          </button>
        </template>
        <button v-if="enabled" class="btn blank" title="校准握姿" aria-label="校准握姿" @click="calibrate"><Crosshair/></button>
      </div>
    </div>
    <section class="machine" aria-label="喷水玩具">
      <div class="screws" aria-hidden="true"><i/><i/></div>
      <div ref="tank" class="tank">
        <div ref="container" class="scene" aria-label="三维水箱"></div>
        <canvas ref="canvas" class="effects" aria-hidden="true"></canvas>
        <div v-if="state.jackpot && playing" class="banner" role="status">JACKPOT</div>
        <div v-if="error || state.phase==='loading'" class="overlay" role="status">
          <div v-if="error" class="paper message">
            <strong>水箱加载失败</strong>
            <p>请检查网络，并使用支持 WebGL 2 的浏览器。</p>
            <button class="btn primary" @click="load">重新加载</button>
          </div>
          <div v-else class="loading"><Waves/>正在装满水箱…</div>
        </div>
        <div v-else-if="paused || finished" class="overlay">
          <div class="paper message">
            <span class="tape"></span>
            <div role="status">
              <strong v-if="paused">游戏已暂停</strong>
              <strong v-else>{{state.jackpot ? '全部套中！' : '时间到！'}}</strong>
              <span v-if="finished && state.newBest" class="record">新纪录</span>
              <p v-if="finished && state.jackpot" class="bonus">含全收集奖励 {{JACKPOT_POINTS.toLocaleString()}} 分</p>
            </div>
            <div class="row">
              <button v-if="paused" class="btn blank" @click="restart"><RotateCcw/>重开</button>
              <button v-else class="btn blank" @click="ranking=true"><Trophy/>排行榜</button>
              <button v-if="paused" class="btn primary" @click="game?.resume()"><Play/>继续游戏</button>
              <button v-else class="btn primary" @click="restart"><RotateCcw/>再来一局</button>
            </div>
          </div>
        </div>
      </div>
      <div class="controls">
        <button v-for="(label,i) in sides" :key="label" class="jet"
          :class="{ pressed:inputs[i].size }" :disabled="!canFire" :aria-label="label+'侧喷水'"
          :aria-keyshortcuts="i ? 'D ArrowRight Space' : 'A ArrowLeft Space'" title="空格双喷"
          @pointerdown.prevent="press($event,i)" @lostpointercapture="inputs[i].delete(String($event.pointerId))"
          @keydown.enter="$event.repeat && $event.preventDefault()"
          @contextmenu.prevent @click="!$event.detail && canFire && game?.fire(i)">
          <ArrowUp/>{{label}}侧喷水<kbd v-if="idle">{{i ? 'D' : 'A'}}</kbd>
        </button>
        <div class="clock" :class="{urgent: state.remaining<=15}">
          <div v-if="idle" class="start-cue" role="status"><ArrowDownLeft/>按喷水键开始<ArrowDownRight/></div>
          <strong role="timer" aria-label="剩余时间"><Timer/>{{Math.ceil(state.remaining)}}<small>秒</small></strong>
        </div>
      </div>
    </section>

    <aside class="paper scorecard" :class="{hot:fever && inRound}" aria-label="本局成绩">
      <span class="tape"></span>
      <div class="row spread stats" aria-live="polite" aria-atomic="true">
        <strong class="score">{{score}}<small> 分</small></strong>
        <div class="row caught"><i class="ring"/>套中 <strong>{{state.caught}}<small> / {{RING_COUNT}}</small></strong></div>
      </div>
      <div v-if="!playing" class="row spread owner">
        <div class="row player"><Avatar :index="profile.avatar"/><bdi>{{profile.name}}</bdi></div>
        <span class="row best"><Trophy/>本机最高 {{state.best.toLocaleString()}}</span>
      </div>
      <div v-if="inRound && state.comboRemaining" class="gauge combo">
        <div class="row spread">
          <span class="row" aria-live="polite" aria-atomic="true"><Zap/>{{state.combo>1 ? state.combo+' 连击' : '再中连击'}}
            <b v-if="state.combo>1">×{{state.comboMultiplier}}</b>
          </span>
          <small>{{Math.ceil(state.comboRemaining)}} 秒</small>
        </div>
        <div class="cooldown"><i :style="{width:state.comboRemaining/COMBO_SECONDS*100+'%'}"/></div>
      </div>
      <div v-if="inRound && (fever || state.energy)" class="gauge fever-meter">
        <div class="row spread">
          <span class="row" aria-live="polite" aria-atomic="true"><Flame/>FEVER <b v-if="fever">×2</b></span>
          <small>{{fever ? Math.ceil(state.feverRemaining)+' 秒' : '还差 '+(4-state.energy)+' 环'}}</small>
        </div>
        <div v-if="fever" class="cooldown"><i :style="{width:state.feverRemaining/FEVER_SECONDS*100+'%'}"/></div>
        <div v-else class="meter"><i v-for="n in 4" :key="n" :class="{lit:n<=state.energy}"/></div>
      </div>
    </aside>
    <Modal v-if="ranking" title="水中套圈排行榜" @close="ranking=false">
      <p v-if="!state.score" class="muted">本局 0 分，至少套中一个环才能上榜。</p>
      <Leaderboard game-id="waterfever" :attempt="attempt"/>
    </Modal>
  </main>
</template>

<style scoped src="./waterfever.css"></style>
