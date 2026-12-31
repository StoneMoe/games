<script setup lang="ts">
import { ref, watch } from 'vue'
import type { Street } from '../../../shared/games/holdem'

const props = defineProps<{ active: boolean; street?: Street }>()
const cue = ref<HTMLElement>()

// 德州换轮后有时仍是同一人先行动。提示从公共牌下方出现，避开发牌动画。
watch([() => props.active, () => props.street], () => {
  const el = cue.value
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  // 从最终位置反推起点，转场期间按钮原地可点。
  const rect = el.getBoundingClientRect()
  const x = props.street ? 0 : (innerWidth - rect.width) / 2 - rect.left
  const y = props.street ? Math.min(0, innerHeight * .72 - rect.top) : (innerHeight - rect.height) / 2 - rect.top
  const start = 'translate(' + x + 'px,' + y + 'px)'
  const scale = props.street ? 1.28 : 1.65
  el.animate([
    { transform: start + ' scale(1.12)', opacity: 0, offset: 0 },
    { transform: start + ' scale(' + scale + ')', opacity: 1, offset: .15 },
    { transform: start + ' scale(' + (scale - .07) + ')', offset: .58, easing: 'cubic-bezier(.42,0,.17,1)' },
    { transform: 'none', offset: 1 },
  ], { duration: props.street ? 950 : 1420 })
}, { flush: 'post' })
</script>

<template>
  <h2 v-if="active" ref="cue" class="turn-cue">轮到你了</h2>
</template>

<style scoped>
.turn-cue:before,.turn-cue:after{content:'✦';font-size:.72em;margin:0 .6em;color:#efbc6f;vertical-align:.11em}
</style>
