<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Check, Minus, Plus, Spade } from '@lucide/vue'
import type { RoomView } from '../../../shared/protocol'

const props = defineProps<{ room: RoomView<'holdem'>; locked: boolean }>()
const emit = defineEmits<{ close: []; raise: [amount: number] }>()
const dialog = ref<HTMLDialogElement>()
const legal = computed(() => props.room.legal)
const own = computed(() => props.room.seats.find(seat => seat.id === props.room.me))
const amount = ref(legal.value!.minRaiseTo)
const label = computed(() => props.room.currentBet ? '加注到' : '下注')
const progress = computed(() => {
  const limits = legal.value
  if (!limits || limits.maxRaiseTo === limits.minRaiseTo) return '100%'
  return 100 * (amount.value - limits.minRaiseTo) / (limits.maxRaiseTo - limits.minRaiseTo) + '%'
})
function preset(fraction: number) {
  const { call, minRaiseTo, maxRaiseTo } = legal.value!
  // 半池和满池均以跟注后的底池为基准，提交的是本轮总额。
  const total = props.room.currentBet + Math.round((props.room.pot + call) * fraction)
  amount.value = Math.max(minRaiseTo, Math.min(maxRaiseTo, total))
}
onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => dialog.value?.close())
</script>

<template>
  <dialog ref="dialog" aria-labelledby="bet-heading" @cancel.prevent="emit('close')" @click.self="emit('close')">
    <div v-if="legal?.canRaise && own" class="tray">
      <div class="felt">
        <header>
          <h2 id="bet-heading" tabindex="-1" autofocus><Spade fill="currentColor"/>本轮{{label}}</h2>
          <div class="totals">
            <span>已投入 <b>{{own.bet}}</b></span>
            <output for="wager" aria-label="本轮总额">{{amount}}</output>
            <span>再投入 <b>+{{amount-own.bet}}</b></span>
          </div>
        </header>
        <div class="chips" role="group" aria-label="添加筹码">
          <button v-for="value in [1,5,25,100]" :key="value" :aria-label="'增加 '+value"
            :disabled="amount+value>legal.maxRaiseTo" @click="amount+=value">
            <i aria-hidden="true">{{value}}</i>
          </button>
        </div>
        <div class="slider">
          <button aria-label="减少 1" :disabled="amount===legal.minRaiseTo" @click="amount--"><Minus/></button>
          <input id="wager" v-model.number="amount" aria-label="调整筹码" type="range" :style="{'--progress':progress}"
            :min="legal.minRaiseTo" :max="legal.maxRaiseTo" :disabled="legal.minRaiseTo===legal.maxRaiseTo" step="1"/>
          <button aria-label="加 1" :disabled="amount===legal.maxRaiseTo" @click="amount++"><Plus/></button>
        </div>
        <div class="presets">
          <button @click="amount=legal.minRaiseTo">最小</button>
          <button @click="preset(.5)">半池</button>
          <button @click="preset(1)">满池</button>
          <button @click="amount=legal.maxRaiseTo">最大</button>
        </div>
        <footer>
          <button class="cancel" @click="emit('close')">取消</button>
          <button class="confirm" :disabled="locked" @click="emit('raise',amount)">
            <Check/>{{amount===legal.maxRaiseTo ? '全下' : label}} {{amount}}
          </button>
        </footer>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
dialog {
  --gold:#ffce7b;--cream:#fff0d1;--edge:clamp(15px,5vw,35px);--size:clamp(48px,15vw,76px);
  width:100%;height:100dvh;max-height:none;max-width:none;border:0;background:none;
  padding:max(12px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));
  color:var(--cream);font-variant-numeric:tabular-nums;overscroll-behavior:contain;user-select:none;
}
dialog[open] {display:flex}
dialog::backdrop {background:radial-gradient(ellipse,#1b161970,#160e0bce);backdrop-filter:blur(3px)}
.tray {
  margin:auto;width:min(100%,526px);padding:13px;border-radius:35px;
  background:repeating-linear-gradient(174deg,transparent 0 4px,#fed0920d 5px,#48180c14 7px),linear-gradient(150deg,#b37447,#6a3725 40%,#955734 82%,#562514);
  box-shadow:inset 0 2px 2px #ffde9e99,inset 0 -3px 2px #481e1480,0 6px #4d2a20,0 9px #331913,0 23px 30px #110903a3;
  animation:slide .3s cubic-bezier(.2,.85,.34,1.12)
}
@keyframes slide {from {transform:perspective(900px) rotateX(14deg) translateY(18vh);opacity:0}}
.felt {
  position:relative;display:grid;gap:14px;padding:25px var(--edge) 30px;border-radius:24px;
  background:repeating-linear-gradient(48deg,#99f6d707 0 1px,transparent 1px 3px),radial-gradient(ellipse at 40% 0,#246455,#143f39 64%,#0f302d);
  box-shadow:0 0 0 2px #472418,0 0 0 3px #d9a560,inset 0 4px 15px #041e1db0;
}
.felt:before {content:"";position:absolute;inset:8px;pointer-events:none;border:1px dashed #e9bd737f;border-radius:18px}
header {text-align:center}
h2,.totals,.chips,.slider,footer,.confirm {display:flex;align-items:center;justify-content:center}
h2 {gap:9px;font-size:17px;font-weight:700;letter-spacing:.06em;outline:none}
h2 svg.lucide {height:17px;width:17px;color:var(--gold)}
h2:before,h2:after {content:"";height:1px;width:22%;background:linear-gradient(90deg,transparent,#ebc785)}
h2:after {transform:rotate(180deg)}
.totals {gap:8px;line-height:1.25;margin-top:4px}
.totals span {flex:1;display:grid;gap:4px;font-size:13px;color:#f2dcb9}
.totals b {color:var(--cream);font-size:17px}
.totals span:last-child b {color:#baf7cf}
output {
  min-width:2.83em;font-size:clamp(38px,11vw,58px);font-weight:950;letter-spacing:.01em;color:var(--gold);
  text-shadow:0 2px #946028,0 4px 5px #17120970;font-family:Georgia,serif
}
.chips {
  gap:clamp(5px,2vw,17px);padding:11px 0 13px;border-radius:22px;
  background:#0b2928aa;box-shadow:inset 0 4px 9px #081e1d,0 1px 1px #b2e9c056
}
.chips button {
  --face:#2878bf;--rim:#1f4e90;position:relative;width:var(--size);height:var(--size);border-radius:50%;perspective:350px;
  box-shadow:0 6px 5px -2px #0a1111d9
}
.chips button:nth-child(2) {--face:#da524f;--rim:#98342f}
.chips button:nth-child(3) {--face:#15986e;--rim:#0b604f}
.chips button:nth-child(4) {--face:#635379;--rim:#422e53}
.chips i,.chips button:before {
  content:"";position:absolute;inset:0;display:grid;place-items:center;border-radius:50%;font-size:calc(var(--size)*.275);font-style:normal;
  color:white;font-weight:950;transform:rotateX(25deg) translateY(-5%);
  background:radial-gradient(circle,var(--face) 0 41%,var(--rim) 42% 45%,#f9edce 46% 48%,var(--face) 49% 52%,transparent 53%),
    repeating-conic-gradient(from -10deg,#ffeecc 0 20deg,var(--face) 20deg 45deg);
  box-shadow:inset 0 -1px 2px #09091385,inset 0 2px 2px #fff9,0 3px var(--rim),0 4px #271e27;
  transition:transform .16s ease-out
}
.chips button:before {transform:rotateX(25deg) translateY(4%);filter:brightness(.77)}
.chips i:after {position:absolute;content:'';inset:19%;border:1px dashed #fff8;border-radius:50%}
.slider {gap:13px}
.slider button,.presets button,.cancel {
  display:grid;place-items:center;border:1px solid #e4cca25e;background:#ffebc00b;box-shadow:0 2px 2px #09221e87;
  border-radius:12px;min-height:43px;
}
.slider button {flex:none;width:43px;border-radius:50%}
input {
  appearance:none;height:42px;border:0;padding:0;cursor:pointer;
  background:linear-gradient(to right,#edb35f var(--progress),#0c2c26 var(--progress)) no-repeat center / 100% 7px
}
input::-webkit-slider-thumb {
  appearance:none;width:26px;height:26px;border-radius:50%;border:2px solid #ffdf99;
  background:linear-gradient(#ffe4a3,#ecaa4e);box-shadow:inset 0 -3px #b07432,0 3px 4px #15130cc9
}
input::-moz-range-thumb {
  width:23px;height:23px;border-radius:50%;border:2px solid #ffdf99;
  background:linear-gradient(#ffe4a3,#ecaa4e);box-shadow:inset 0 -3px #b07432,0 3px 4px #15130cc9
}
.presets {display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.presets button {font-size:15px}
footer {gap:12px;margin-top:7px}
.cancel {flex:1}
footer button {height:50px}
.confirm {
  flex:2;gap:7px;background:linear-gradient(#ffe09a,#efb35c);border-radius:14px;
  color:#4d2413;font-size:18px;box-shadow:0 4px #a05d2f,0 7px 10px #061a19ad,inset 0 2px #fff0c7
}
button:disabled {opacity:.42}
button:focus-visible,input:focus-visible {outline:3px solid #ffe9ac;outline-offset:2px}
@media(hover:hover) {
  .chips button:enabled:hover i {transform:rotateX(18deg) translateY(-12%)}
  .slider button:enabled:hover,.presets button:hover,.cancel:hover {background:#fff3bd22}
  .confirm:enabled:hover {transform:translateY(-2px)}
}
.chips button:enabled:active i {transform:rotateX(25deg) translateY(2%)}
button:enabled:active {transform:translateY(2px)}
@media(max-width:399px) {
  .tray {padding:10px;border-radius:30px}
  .felt {gap:11px}
  .chips {border-radius:15px}
  .presets {gap:4px}
  .presets button {font-size:14px}
  .confirm {font-size:16px}
}
@media(max-height:520px) and (min-width:540px) {
  dialog {--size:clamp(46px,8.7vw,65px)}
  .tray {width:min(100%,756px);padding:10px}
  .felt {grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px 22px;padding:22px}
  h2 {font-size:15px}
  h2:before,h2:after {width:15%}
  output {font-size:39px}
  .chips {gap:6px;padding:7px 0}
  .slider {grid-column:1 / -1}
  .presets {gap:5px}
  footer {margin:0;gap:7px}
  footer button {height:43px;font-size:15px}
}
@media(prefers-reduced-motion:reduce) {.tray {animation:none}}
</style>
