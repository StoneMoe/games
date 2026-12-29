<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ index: number }>()
const colors = ['#acebde', '#ffc2db', '#ffdb94', '#b6e7ff', '#d3befc', '#bbd2ff', '#c9ed93', '#ffc8ac']
const animal = computed(() => colors[props.index] ? props.index : 0)
</script>

<template>
  <svg class="avatar" viewBox="0 0 80 80" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <circle cx="40" cy="40" r="40" :fill="colors[animal]" />
    <g stroke="#242123" stroke-width="2.9" stroke-linecap="round" stroke-linejoin="round" fill="#242123">
      <!-- 橘猫 -->
      <g v-if="animal === 0">
        <path fill="#ffad52" d="M13 38Q10 24 16 15Q19 12 30 22Q40 19 50 22Q61 12 64 15Q70 24 67 38C79 62 56 69 40 69S1 62 13 38Z" />
        <path fill="#f98173" stroke="none" d="M17 31Q16 25 18 20L25 25ZM63 31Q64 25 62 20L55 25Z" />
        <path fill="#dc712f" stroke="none" d="M30 24L35 30Q36 32 35 23ZM38 22Q40 40 42 22ZM45 23Q44 32 45 30L50 24Z" />
        <ellipse fill="#fff4d8" stroke="none" cx="40" cy="54" rx="14" ry="9" />
        <path d="M38 48H42L40 50Z" />
        <path fill="none" stroke-width="2.3" d="M40 50Q38 56 33 53M40 50Q42 56 47 53M6 46L17 48M8 57L18 55M74 46L63 48M72 57L62 55" />
      </g>

      <!-- 白兔 -->
      <g v-else-if="animal === 1">
        <path fill="#fffdf3" d="M22 31C12 4 30 -4 36 25Q40 24 44 25C50 -4 68 4 58 31C80 52 62 70 40 70S0 52 22 31Z" />
        <path stroke="#ffaaa9" stroke-width="5" d="M26 16Q26 21 29 26M54 16Q54 21 51 26" />
        <path d="M38 48H42L40 50Z" />
        <path fill="none" stroke-width="2.4" d="M40 50Q39 56 34 54M40 50Q41 56 46 54" />
        <path fill="#fff" stroke-width="1.8" d="M37 54Q40 52 43 54V57Q40 60 37 57Z" />
      </g>

      <!-- 蓝熊 -->
      <g v-else-if="animal === 2">
        <g fill="#7dbaf6">
          <circle cx="21" cy="24" r="11" />
          <circle cx="59" cy="24" r="11" />
        </g>
        <g fill="#ffbfbb" stroke="none">
          <circle cx="21" cy="24" r="6" />
          <circle cx="59" cy="24" r="6" />
        </g>
        <path fill="#7dbaf6" d="M11 48C11 31 24 20 40 20S69 31 69 48C69 62 56 69 40 69S11 62 11 48Z" />
        <ellipse fill="#fff9ea" stroke="none" cx="40" cy="53" rx="12" ry="10" />
        <path d="M36 48Q40 46 44 48Q44 51 40 52Q36 51 36 48" />
        <path fill="none" stroke-width="2.4" d="M40 52V55Q38 58 35 56M40 55Q42 58 45 56" />
      </g>

      <!-- 青蛙 -->
      <g v-else-if="animal === 3">
        <path fill="#92dc72" d="M12 38C7 15 30 10 35 24Q40 23 45 24C50 10 73 15 68 38C81 61 56 68 40 68S-1 61 12 38Z" />
        <g fill="#fffdf1" stroke="none">
          <circle cx="24" cy="31" r="9" />
          <circle cx="56" cy="31" r="9" />
        </g>
        <circle cx="25" cy="32" r="3.3" />
        <circle cx="55" cy="32" r="3.3" />
        <circle cx="24" cy="30.8" r="1.3" stroke="none" fill="white" />
        <circle cx="54" cy="30.8" r="1.3" stroke="none" fill="white" />
        <path stroke-width="2" d="M37 42v1M43 42v1" />
        <path fill="#ff8987" stroke-width="2.5" d="M27 48C33 52 47 52 53 48Q40 69 27 48Z" />
      </g>

      <!-- 小鸡 -->
      <g v-else-if="animal === 4">
        <path fill="#ffda4e" d="M10 46C10 32 20 22 32 20C25 13 34 10 38 15C37 4 49 5 46 16C54 11 59 18 51 22Q70 28 70 46C70 62 56 70 40 70S10 62 10 46Z" />
        <path fill="#ff9140" stroke-width="2.6" d="M31 49Q40 40 49 49Q40 61 31 49Z" />
        <path fill="none" stroke-width="2" d="M32 49Q40 51 48 49" />
      </g>

      <!-- 粉猪 -->
      <g v-else-if="animal === 5">
        <path fill="#ffafb9" d="M10 47Q11 20 40 20T70 47Q70 69 40 69T10 47Z" />
        <path fill="#ff8e9f" d="M31 21Q17 9 11 28Q9 35 15 35Q21 35 31 21ZM49 21Q63 9 69 28Q71 35 65 35Q59 35 49 21Z" />
        <ellipse cx="40" cy="53" rx="12" ry="8.5" fill="#ff8393" stroke-width="2.6" />
        <path stroke-width="3.4" d="M36 52V55M44 52V55" />
      </g>

      <!-- 熊猫 -->
      <g v-else-if="animal === 6">
        <circle cx="20" cy="24" r="10" />
        <circle cx="60" cy="24" r="10" />
        <path fill="#fffdf5" d="M10 47C10 29 24 19 40 19S70 29 70 47S54 69 40 69S10 65 10 47Z" />
        <ellipse cx="27" cy="42" rx="6.6" ry="9" transform="rotate(32 27 42)" />
        <ellipse cx="53" cy="42" rx="6.6" ry="9" transform="rotate(-32 53 42)" />
        <g stroke="none" fill="#fff">
          <circle cx="29" cy="40" r="2.6" />
          <circle cx="51" cy="40" r="2.6" />
        </g>
        <path d="M37 49Q40 48 43 49L40 51Z" />
        <path fill="none" stroke-width="2.3" d="M35 55Q40 60 45 55" />
      </g>

      <!-- 柴犬 -->
      <g v-else>
        <path fill="#e58b42" d="M14 35L16 17Q17 10 23 16L31 23Q40 20 49 23L57 16Q63 10 64 17L66 35C81 62 55 69 40 69S-1 62 14 35Z" />
        <path fill="#fff6df" stroke="none" d="M20 29L21 20L27 25ZM60 29L59 20L53 25ZM12 48Q22 51 32 46Q40 41 48 46Q58 51 68 48C69 60 54 67 40 67S11 60 12 48Z" />
        <path stroke="#fff6df" stroke-width="4.3" d="M27 33L30 34M53 33L50 34" />
        <path d="M36 47Q40 45 44 47Q44 50 40 51Q36 50 36 47" />
        <path fill="#ff8a8d" stroke-width="2" d="M36 54V57C36 64 44 64 44 57V54Z" />
        <path fill="none" stroke-width="2.4" d="M40 51Q37 56 32 53M40 51Q43 56 48 53" />
      </g>

      <g v-if="animal !== 3 && animal !== 6" stroke="none">
        <ellipse cx="28" cy="42" rx="3.4" ry="4" />
        <ellipse cx="52" cy="42" rx="3.4" ry="4" />
        <circle cx="27.4" cy="40.6" r="1.1" fill="white" />
        <circle cx="51.4" cy="40.6" r="1.1" fill="white" />
      </g>
      <g fill="#ff747c" stroke="none" opacity=".75" :transform="animal === 3 ? 'translate(0 -6)' : animal === 6 ? 'translate(0 4)' : undefined">
        <ellipse cx="21.5" cy="51" rx="4.5" ry="2.8" />
        <ellipse cx="58.5" cy="51" rx="4.5" ry="2.8" />
      </g>
    </g>
  </svg>
</template>

<style scoped>
.avatar { width: 100%; height: 100%; display: block; }
</style>
