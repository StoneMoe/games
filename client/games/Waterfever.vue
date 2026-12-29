<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import {
  ArrowLeft, ArrowUp, Crosshair, Flame, Pause, Play, RotateCcw, Smartphone, Timer, Trophy,
  Volume2, VolumeX, Waves,
} from '@lucide/vue'
import type { Profile } from '../profile'
import Avatar from '../Avatar.vue'
import { useTilt } from './waterfever/useTilt'
import type { GameState } from './waterfever/main'

const props = defineProps<{ profile: Profile; rulesOpen: boolean }>()
defineEmits<{ back: [] }>()
const { enabled, requesting, toggle, calibrate, gravity } = useTilt()
const container = ref<HTMLDivElement>()
const tank = ref<HTMLDivElement>()
const canvas = ref<HTMLCanvasElement>()
const banner = ref<HTMLDivElement>()
const error = ref(false)
const sound = ref(true)
const state = shallowRef<GameState>({
  phase: 'loading',
  score: 0, best: 0, caught: 0, remaining: 90, combo: 0, multiplier: 1, energy: 0,
  feverRemaining: 0, feedback: '',
})
const idle = computed(() => state.value.phase === 'idle')
const paused = computed(() => state.value.phase === 'paused')
const finished = computed(() => state.value.phase === 'finished')
const playing = computed(() => state.value.phase === 'playing')
const canFire = computed(() => (idle.value || playing.value) && !props.rulesOpen && state.value.caught < 12)
const fever = computed(() => state.value.feverRemaining > 0)
const sides = ['左', '右']
const inputs = reactive([new Set<string>(), new Set<string>()])
const keys: Record<string, number[]> = { KeyA: [0], ArrowLeft: [0], KeyD: [1], ArrowRight: [1], Space: [0, 1] }
type Runtime = ReturnType<typeof import('./waterfever/main.ts').createGame>
let game: Runtime | undefined
let disposed = false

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
  if (props.rulesOpen || event.metaKey || event.altKey || event.ctrlKey) return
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
      container: container.value!, canvas: canvas.value!, tank: tank.value!, banner: banner.value!,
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
    <div class="row spread game-nav">
      <button class="link" @click="$emit('back')"><ArrowLeft/>返回大厅</button>
      <div class="row player"><Avatar :index="profile.avatar"/><bdi>{{profile.name}}</bdi></div>
    </div>
    <section class="machine" aria-label="喷水玩具">
      <div class="screws" aria-hidden="true"><i/><i/></div>
      <div ref="tank" class="tank">
        <div ref="container" class="scene" aria-label="三维水箱"></div>
        <canvas ref="canvas" class="effects" aria-hidden="true"></canvas>
        <div ref="banner" class="banner" aria-live="polite"></div>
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
            <strong v-if="paused">游戏已暂停</strong>
            <strong v-else>{{state.caught===12 ? '全部套中！' : '时间到！'}}</strong>
            <p>{{state.score.toLocaleString()}} 分 · 已套中 {{state.caught}} / 12 环</p>
            <button class="btn primary" @click="paused ? game?.resume() : restart()">
              <Play v-if="paused"/><RotateCcw v-else/>{{paused ? '继续游戏' : '再来一局'}}
            </button>
          </div>
        </div>
      </div>
      <div class="controls">
        <button v-for="(label,i) in sides" :key="label" class="jet"
          :class="{ pressed:inputs[i].size }" :disabled="!canFire" :aria-label="label+'侧喷水'"
          @pointerdown.prevent="press($event,i)" @lostpointercapture="inputs[i].delete(String($event.pointerId))"
          @keydown.enter="$event.repeat && $event.preventDefault()"
          @contextmenu.prevent @click="!$event.detail && canFire && game?.fire(i)">
          <ArrowUp/>{{label}}侧喷水<kbd>{{i ? 'D' : 'A'}}</kbd>
        </button>
        <div class="speaker" aria-hidden="true"><i v-for="n in 5" :key="n"/></div>
      </div>
    </section>

    <aside class="paper scorecard" :class="{hot:fever}" aria-label="本局成绩">
      <span class="tape"></span>
      <div class="score">
        <div class="row spread">
          <span>本局得分</span>
          <span class="row best"><Trophy/>最高 {{state.best.toLocaleString()}}</span>
        </div>
        <strong>{{state.score.toLocaleString()}}</strong>
      </div>
      <div class="stats">
        <div :class="{urgent: state.remaining<=15}">
          <span class="row"><Timer/>剩余时间</span>
          <strong>{{Math.ceil(state.remaining)}}<small> 秒</small></strong>
        </div>
        <div>
          <span class="row"><i class="ring"/>已套中</span>
          <strong>{{state.caught}}<small> / 12</small></strong>
        </div>
      </div>
      <div class="fever">
        <div class="row spread">
          <span class="row"><Flame/>FEVER <b v-if="fever">{{Math.ceil(state.feverRemaining)}} 秒</b></span>
          <span class="factor">×{{state.multiplier}}</span>
        </div>
        <div v-if="fever" class="cooldown"><i :style="{width:state.feverRemaining/12*100+'%'}"/></div>
        <div v-else class="meter"><i v-for="n in 4" :key="n" :class="{lit:n<=state.energy}"/></div>
      </div>
    </aside>
    <div class="tools">
      <div class="row spread">
        <button class="btn blank" :disabled="!playing && !paused" @click="paused ? game?.resume() : pause()">
          <Play v-if="paused"/><Pause v-else/>{{paused?'继续':'暂停'}}
        </button>
        <button class="btn blank" :disabled="!game || state.phase==='loading' || idle" @click="restart"><RotateCcw/>重开</button>
      </div>
      <div class="row spread">
        <button class="btn blank" :aria-pressed="sound" :disabled="state.phase==='loading'"
          @click="game && (sound=game.toggleSound())"><Volume2 v-if="sound"/><VolumeX v-else/>音效</button>
        <button class="btn blank" :disabled="requesting" :aria-pressed="enabled" @click="toggle"><Smartphone/>重力感应</button>
        <button v-if="enabled" class="btn blank calibrate" title="校准握姿" aria-label="校准握姿" @click="calibrate"><Crosshair/></button>
      </div>
    </div>
    <p class="hint" role="status">
      <template v-if="idle">按下任意喷水键开始<span class="keyboard">，空格键同时双喷</span></template>
      <template v-else-if="playing">{{state.feedback}}</template>
      <template v-else-if="paused">已暂停，继续后恢复计时</template>
      <template v-else-if="finished">{{state.caught===12 ? '全收集奖励 +3,000 分' : '再挑战一次吧！'}}</template>
    </p>
  </main>
</template>

<style scoped src="./waterfever.css"></style>
