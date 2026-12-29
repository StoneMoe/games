<script setup lang="ts">
import { computed } from 'vue'
import type { Card } from '../../shared/games/holdem'
const props = defineProps<{ card?: Card; back?: boolean; highlight?: boolean }>()
const suits = {
  s: { label:'黑桃', glyph:'♠' },
  h: { label:'红桃', glyph:'♥' },
  d: { label:'方块', glyph:'♦' },
  c: { label:'梅花', glyph:'♣' },
}
const suit = computed(() => props.card && suits[props.card[1] as keyof typeof suits])
const rank = computed(() => props.card?.[0]==='T' ? '10' : props.card?.[0])
</script>
<template>
  <span v-if="suit && card" class="p-card face" role="img" :aria-label="suit.label + rank" :class="{ scarlet:'hd'.includes(card[1]), highlight }">
    <strong>{{rank}}</strong><i>{{suit.glyph}}</i><strong aria-hidden="true">{{rank}}</strong>
  </span>
  <span v-else-if="back" class="p-card face back" role="img" aria-label="盖着的底牌"><i>♠</i></span>
  <span v-else class="p-card placeholder" aria-hidden="true"></span>
</template>
<style scoped>
.p-card{font-family:Arial,'Segoe UI Symbol',sans-serif;display:inline-flex;flex:none;width:var(--card,58px);aspect-ratio: .72;position:relative;align-items:center;justify-content:center;border-radius:calc(var(--card,58px) * .136);line-height:1;color:var(--ink);font-variant-numeric:tabular-nums;user-select:none}
.p-card strong{position:absolute;left:7%;top:5%;font-size:calc(var(--card,58px)*.315);font-weight:900;letter-spacing:-.05em}
.p-card strong:last-child{left:auto;top:auto;right:7%;bottom:5%;transform:rotate(180deg)}
.p-card i{font-size:calc(var(--card,58px)*.76);font-family:'Segoe UI Symbol',Arial,sans-serif;font-style:normal;line-height:1}
.face{background:#fffef9;box-shadow:1px 2px 0 var(--ink);border:clamp(1px,calc(var(--card,58px)*.036),2.5px) solid var(--ink)}
.scarlet{color:#df3646}
.placeholder{background:#00483a4a;border:2px dashed #bcf2d97a}
.highlight{outline:3px solid var(--yellow);outline-offset:1px}
.back{background:repeating-linear-gradient(45deg,#6854bc 0 3px,#856fdf 3px 6px);box-shadow:inset 0 0 0 2px white,1px 2px var(--ink);color:white}
.back i{font-size:calc(var(--card)*.51)}
@media(prefers-reduced-motion:no-preference){.face{animation:reveal .24s ease-out both}@keyframes reveal{0%{opacity:0;transform:translateY(-8px) rotateY(70deg)}100%{opacity:1;transform:none}}}
</style>
