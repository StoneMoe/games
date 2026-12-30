<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { BookOpen, BriefcaseBusiness, ChefHat, Check, ChevronLeft, ChevronRight, Package, PawPrint } from '@lucide/vue'
import type { RoomView } from '../../../shared/protocol'
import { decks } from '../../../shared/games/headwords'

const props = defineProps<{ room: RoomView<'headwords'>; locked: boolean }>()
const emit = defineEmits<{ close: []; guess: [index: number] }>()
const dialog = ref<HTMLDialogElement>()
const sections = [
  { title: decks.animals, icon: PawPrint },
  { title: decks.food, icon: ChefHat },
  { title: decks.objects, icon: Package },
  { title: decks.jobs, icon: BriefcaseBusiness },
]
const mixed = computed(() => !props.room.pack && props.room.deck === 'mixed')
const browsing = computed(() => props.room.turn !== props.room.me)
const section = ref(0)
const page = ref(0)
const back = ref(false)
const selected = ref<number>()
const title = computed(() => props.room.pack?.title ?? (mixed.value ? sections[section.value].title : decks[props.room.deck]))
// 综合词库按四个原始词库连续排列。翻页只改变切片范围，确认仍使用整本词册中的索引。
const count = computed(() => mixed.value ? props.room.choices.length / sections.length : props.room.choices.length)
const size = ref(16)
const pageCount = computed(() => Math.ceil(count.value / size.value))
const canBack = computed(() => page.value > 0 || section.value > 0)
const canForward = computed(() => page.value < pageCount.value - 1 || (mixed.value && section.value < sections.length - 1))
const start = computed(() => section.value * count.value + page.value * size.value)
const words = computed(() => props.room.choices.slice(start.value, start.value + size.value))

function resize() {
  const style = getComputedStyle(dialog.value!)
  const first = page.value * size.value
  size.value = Number(style.getPropertyValue('--columns')) * Number(style.getPropertyValue('--rows'))
  page.value = Math.floor(first / size.value)
}
function jump(index: number) {
  if (section.value === index) return
  back.value = index < section.value
  section.value = index
  page.value = 0
}
async function turn(step: number) {
  if (!(step < 0 ? canBack.value : canForward.value)) return
  const focusWord = document.activeElement?.classList.contains('word')
  back.value = step < 0
  page.value += step
  if (page.value < 0) {
    section.value--
    page.value = pageCount.value - 1
  } else if (page.value === pageCount.value) {
    section.value++
    page.value = 0
  }
  if (focusWord) {
    await nextTick()
    dialog.value?.querySelector<HTMLButtonElement>('.leaf:not([inert]) .word')?.focus()
  }
}
let touch: Touch | undefined
function swipe(event: TouchEvent) {
  if (!touch || event.touches.length) return
  const end = event.changedTouches[0]
  const distance = touch.clientX - end.clientX
  if (Math.abs(distance) > 45 && Math.abs(distance) > Math.abs(touch.clientY - end.clientY) * 1.4) {
    if (event.cancelable) event.preventDefault()
    turn(Math.sign(distance))
  }
  touch = undefined
}
onMounted(() => {
  dialog.value?.showModal()
  resize()
  window.addEventListener('resize', resize)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
  dialog.value?.close()
})
</script>

<template>
  <dialog ref="dialog" aria-labelledby="wordbook-title" @cancel.prevent="emit('close')" @click.self="emit('close')"
    @keydown.left.prevent="turn(-1)" @keydown.right.prevent="turn(1)"
    @keydown.page-up.prevent="turn(-1)" @keydown.page-down.prevent="turn(1)">
    <div class="book" :class="{back}">
      <div v-if="mixed" class="tabs" role="group" aria-label="词库分类">
        <button v-for="(tab,i) in sections" :key="tab.title" :aria-pressed="section===i" @click="jump(i)">
          <component :is="tab.icon"/>{{tab.title}}
        </button>
      </div>
      <div class="binding">
        <div class="sheets">
          <div class="rings" aria-hidden="true"><i v-for="n in 6" :key="n"></i></div>
          <header>
            <h2 id="wordbook-title" tabindex="-1" autofocus><BookOpen/>猜词册</h2>
            <span class="pack">{{title}} · {{count}} 词</span>
            <div class="pager">
              <button aria-label="上一页" :disabled="!canBack" @click="turn(-1)"><ChevronLeft/></button>
              <span aria-live="polite">{{page+1}} / {{pageCount}}</span>
              <button aria-label="下一页" :disabled="!canForward" @click="turn(1)"><ChevronRight/></button>
            </div>
          </header>
          <div class="pages" @touchstart.passive="touch=$event.touches.length===1 ? $event.touches[0] : undefined"
            @touchend="swipe">
            <Transition name="flip" @before-leave="el=>el.setAttribute('inert','')" @before-enter="el=>el.removeAttribute('inert')">
              <div :key="start" class="leaf">
                <button v-for="(word,i) in words" :key="i" class="word" :class="{long:[...word].length>6}"
                  :disabled="browsing" :aria-pressed="selected===start+i" @click="selected=start+i"><bdi>{{word}}</bdi></button>
              </div>
            </Transition>
          </div>
          <footer>
            <span aria-live="polite" class="selection">
              <template v-if="browsing">现在可以翻阅词册</template>
              <bdi v-else-if="selected!==undefined">{{room.choices[selected]}}</bdi>
              <template v-else>选出你头顶的词</template>
            </span>
            <button class="cancel" @click="emit('close')">{{browsing?'合上词册':'取消'}}</button>
            <button v-if="!browsing" class="confirm" :disabled="locked || selected===undefined"
              @click="selected!==undefined && emit('guess',selected)"><Check/>确认猜词</button>
          </footer>
        </div>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
dialog {
  --green:#176052;--text:#503527;--sheet:#f7e8cc;--row:clamp(56px,9dvh,78px);
  --binding:41px;--edge:24px;--columns:4;--rows:4;
  border:0;background:none;color:var(--text);max-width:none;max-height:none;width:100%;height:100dvh;
  padding:max(16px,env(safe-area-inset-top)) max(18px,env(safe-area-inset-right)) max(32px,env(safe-area-inset-bottom)) max(18px,env(safe-area-inset-left));
  overscroll-behavior:contain;user-select:none;
}
dialog[open] {display:flex}
dialog::backdrop {background:radial-gradient(ellipse,#33201555,#22130fd4);backdrop-filter:blur(3px)}
button:focus-visible {outline:3px solid #147267;outline-offset:1px;z-index:2}
.book {width:min(812px,100%);margin:auto;perspective:1400px;animation:lift .32s cubic-bezier(.18,.86,.38,1.13)}
@keyframes lift {from {opacity:0;transform:translateY(18vh) rotateX(-19deg) scale(.86)}}
.tabs {display:flex;align-items:end;justify-content:center;gap:8px;margin-bottom:-6px}
.tabs button {
  --tab:#f3bb66;display:flex;align-items:center;justify-content:center;gap:6px;position:relative;
  color:#5a422b;background:var(--tab);width:21%;max-width:117px;height:53px;border-radius:12px 12px 0 0;padding-bottom:7px;
  box-shadow:inset 0 3px 1px #fff6,inset 0 -10px 9px -6px #4b1f1255,0 1px 6px #2d180d54;
  transition:transform .18s;transform:translateY(6px)
}
.tabs button:nth-child(2){--tab:#ffa593}
.tabs button:nth-child(3){--tab:#bdd7ea}
.tabs button:nth-child(4){--tab:#c9bbef}
.tabs button[aria-pressed=true] {color:var(--green);background:var(--sheet);transform:translateY(0)}
.tabs button[aria-pressed=true]:before {content:"";position:absolute;top:5px;left:22%;right:22%;height:4px;border-radius:3px;background:var(--tab)}
.tabs svg.lucide {width:18px;height:18px}
.binding {
  position:relative;padding:12px 12px 18px 14px;
  background:linear-gradient(120deg,#448a76,#205f57);border-radius:22px;
  box-shadow:inset 0 2px 3px #c8ffe17a,0 5px #0e3a35,0 20px 28px #190d0a80;
}
.binding:before {content:"";position:absolute;inset:6px;border:1px dashed #fae5ba91;border-radius:17px}
.sheets {
  position:relative;isolation:isolate;padding:14px var(--edge) 16px var(--binding);
  background:linear-gradient(90deg,#d9c19c,#eddfc2 14px,var(--sheet) 6%,#f9edd8 90%,#f3e0bc);border-radius:9px 14px 14px 9px;
  box-shadow:0 1px #b9a27e,0 3px #f1e1c4,0 4px #b9a27e,0 6px #f8eaca,0 9px 7px #182a2480
}
.sheets:before {content:'';position:absolute;top:0;bottom:0;left:calc(var(--binding) - 6px);width:1px;background:#dd867951}
.sheets:after {
  content:"";position:absolute;bottom:-32px;left:10%;width:28px;height:32px;
  background:linear-gradient(#982e27,#dc5845 66%,#f47462);clip-path:polygon(0 0,100% 0,100% 100%,50% 75%,0 100%)
}
.rings {position:absolute;inset:10px auto 10px 14px;display:flex;flex-direction:column;justify-content:space-around}
.rings i {width:11px;height:11px;background:#53331b;border-radius:50%;box-shadow:0 1px #fff,0 -1px 2px #44251170}
.rings i:before {
  content:"";display:block;width:37px;height:9px;transform:translate(-30px,-1px) rotate(-5deg);
  border-radius:10px;background:linear-gradient(#a2632b,#f6d390 20%,#fffae0 34%,#e4a244 60%,#85572d);box-shadow:0 3px 2px #744b2863
}
header,footer,h2,.pager,.confirm {display:flex;align-items:center;gap:13px}
header {padding-bottom:12px;border-bottom:2px solid #97603d4d}
h2 {flex:none;gap:7px;color:var(--green);font-size:24px;letter-spacing:.05em;outline:none}
h2 svg.lucide {width:28px;height:28px;transform:rotate(-9deg)}
.pack {color:#8b674e;min-width:0;text-overflow:ellipsis;white-space:nowrap;overflow:hidden;font-size:15px}
.pager {margin-left:auto;gap:3px;font-variant-numeric:tabular-nums}
.pager span {min-width:56px;text-align:center;white-space:nowrap}
.pager button {display:grid;place-items:center;width:42px;height:42px;border-radius:50%;background:#f7e8c9;box-shadow:0 2px #ddbf95}
.pager button:disabled {opacity:.35}
.pages {position:relative;perspective:1300px;touch-action:pan-y pinch-zoom}
.leaf {
  display:grid;grid-template-columns:repeat(var(--columns),minmax(0,1fr));grid-template-rows:repeat(var(--rows),var(--row));
  background:repeating-linear-gradient(transparent 0 calc(var(--row) - 1px),#bea78278 calc(var(--row) - 1px) var(--row));
  transform-origin:left
}
.flip-leave-active {position:absolute;inset:0;z-index:1;pointer-events:none;background-color:var(--sheet);animation:flip .22s ease-in both}
.flip-enter-active {animation:reveal .28s ease-out both}
.back .flip-enter-active {animation:flip .22s ease-out reverse both;background-color:var(--sheet)}
.back .flip-leave-active {animation:reveal .2s ease-out reverse both;z-index:-1}
@keyframes flip {from {transform:rotateY(0)}to {transform:rotateY(-90deg);box-shadow:16px 0 12px #663c1b45}}
@keyframes reveal {from {opacity:.5;transform:rotateY(6deg)}}
.word {
  position:relative;min-width:0;display:grid;place-items:center;overflow-wrap:anywhere;
  font-size:clamp(17px,2.1vw,21px);line-height:1.24;padding:2px 6px;font-weight:750;
}
.word.long {font-size:15px;line-height:1.13}
.word:disabled {opacity:1;cursor:default}
.word[aria-pressed=true] {color:var(--green)}
.word:before {content:'';position:absolute;inset:10% 3%;border-radius:12px;z-index:-1}
.word[aria-pressed=true]:before {
  border-radius:56% 39% 51% 42%;border:2px solid #258776;transform:rotate(-3deg);
  box-shadow:inset 0 -3px #73ccc683;background:#ceefe3;animation:circle .16s ease-out
}
.word.long[aria-pressed=true]:before {inset:5% 1%;transform:rotate(-1deg);border-radius:12px}
@keyframes circle {from {opacity:.4;transform:scale(1.16) rotate(-7deg)}}
footer {padding-top:16px;gap:14px}
.selection {font-size:16px;color:#87674c;overflow-wrap:anywhere;min-width:0;line-height:1.3}
.selection bdi {color:var(--green);font-size:19px;background:linear-gradient(transparent 60%,#ffda83 61% 95%,transparent)}
footer button {min-height:46px;border-radius:13px;padding:0 16px;flex:none}
.cancel {margin-left:auto}
.confirm {
  gap:7px;color:#fffef2;background:#227767;box-shadow:0 4px #124c40,0 6px 8px #552f181c,inset 0 2px #ffffff30;
}
.confirm:disabled {opacity:.54}
@media(hover:hover) {
  .tabs button:hover {transform:translateY(0)}
  .word:enabled:hover:before,.cancel:hover {background-color:#dbf1e3}
  .pager button:hover:enabled {background:#ffda8c}
  .confirm:hover:enabled {transform:translateY(-2px)}
}
@media(max-width:659px) {
  dialog {--columns:2;--binding:26px;--edge:10px;--row:clamp(57px,9.6dvh,76px);padding-inline:max(10px,env(safe-area-inset-left)) max(10px,env(safe-area-inset-right))}
  .book {max-width:472px}
  .binding {padding:8px 8px 13px 10px;border-radius:16px}
  .binding:before {inset:4px;border-radius:13px}
  .rings {left:7px}
  .rings i:before {width:23px;transform:translate(-16px,-1px) rotate(-6deg)}
  .tabs {gap:4px}
  .tabs button {width:23%;gap:4px;font-size:14px}
  .tabs svg.lucide {width:16px;height:16px}
  h2 {font-size:19px}
  h2 svg.lucide {display:none}
  header {gap:6px;flex-wrap:wrap}
  .pack {order:3;flex-basis:100%;font-size:13px}
  .word.long {font-size:14px}
  footer {gap:5px;flex-wrap:wrap;padding-top:11px}
  .selection {width:100%;text-align:center;font-size:15px;min-height:32px}
  .selection bdi {font-size:16px}
  footer button {flex:1 0 auto}
  .confirm {justify-content:center}
}
@media(max-height:499px), (max-height:557px) and (max-width:659px) {
  dialog {--rows:2;--row:clamp(54px,14dvh,68px);padding-block:max(5px,env(safe-area-inset-top)) max(13px,env(safe-area-inset-bottom))}
  .book {max-width:820px}
  .binding {padding-block:7px 13px}
  .sheets {padding-block:5px 9px}
  .sheets:after {display:none}
  .tabs button {height:44px;font-size:14px}
  header {gap:10px;padding-bottom:5px;flex-wrap:nowrap}
  h2 {font-size:19px}
  .pack {order:0;flex-basis:auto;font-size:13px}
  .pager button {width:36px;height:36px}
  footer {gap:8px;flex-wrap:nowrap;padding-top:6px}
  footer button {min-height:39px;flex:0 0 auto}
  .selection {width:auto;min-height:0;font-size:14px}
  .selection bdi {font-size:15px}
}
@media(max-width:379px) {
  .tabs svg.lucide {display:none}
  .word.long {font-size:13px}
  .confirm {padding:0 8px}
  .selection bdi {font-size:14px}
}
@media(prefers-reduced-motion:reduce) {
  .book,.leaf,.back .leaf,.word[aria-pressed=true]:before {animation:none}
}
</style>
