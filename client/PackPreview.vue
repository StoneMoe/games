<script setup lang="ts">
import { ref, watch } from 'vue'
import { Eye, EyeOff, Share2 } from '@lucide/vue'
import type { PackDetail } from '../shared/workshop'
import { shareLink, copyLink } from './socket'

const props = defineProps<{ detail: PackDetail; shareable: boolean }>()
const peek = ref(false)
watch(() => props.detail, () => { peek.value = false })
</script>

<template>
  <p v-if="detail.description" class="intro">{{detail.description}}</p>
  <button class="link see" @click="peek=!peek"><EyeOff v-if="peek"/><Eye v-else/>{{peek?'收起词条':'预览词条（可能剧透）'}}</button>
  <div v-if="peek" class="word-list"><span v-for="w in detail.words" :key="w">{{w}}</span></div>
  <div class="row spread pack-actions">
    <button v-if="shareable" class="link" @click="copyLink(shareLink('pack',detail.id,detail.gameId))"><Share2/>复制链接</button>
    <slot/>
  </div>
</template>

<style scoped>
.intro {line-height:1.7;overflow-wrap:anywhere}
.see {margin:10px 0}
.word-list {max-height:220px;overflow:auto;display:flex;flex-wrap:wrap;gap:6px}
.word-list span {padding:6px 11px;border-radius:9px;background:#fff1bf;overflow-wrap:anywhere}
.pack-actions {margin:22px 0}
@media(max-width:610px){.pack-actions{flex-wrap:wrap}}
</style>
