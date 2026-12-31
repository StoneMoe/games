<script setup lang="ts">
import { BookOpen, ChevronLeft, ChevronRight, LibraryBig, Palette, RefreshCw, Search, Star } from '@lucide/vue'
import type { PackSummary } from '../shared/workshop'
import type { usePackList } from './wordPacks'

const props = defineProps<{ packs: ReturnType<typeof usePackList>; current?: string }>()
const emit = defineEmits<{ preview: [item: PackSummary]; refresh: [] }>()
const { search, page, pageSize, list, loading, loadError, refresh } = props.packs
const covers = [
  { icon: Palette, color: '#ffa8b0' },
  { icon: BookOpen, color: '#a2dfff' },
  { icon: Star, color: '#ffe378' },
]
function cover(id: string) {
  return covers[parseInt(id.slice(-1), 16) % covers.length]
}
</script>

<template>
  <div class="row spread filters">
    <div class="row">
      <slot name="filters"/>
      <button class="icon-btn" title="刷新工坊" aria-label="刷新工坊" :disabled="loading" @click="refresh(); emit('refresh')"><RefreshCw/></button>
    </div>
    <div class="field"><Search/><input type="search" v-model="search" maxlength="80"
      placeholder="搜索词包或作者" aria-label="搜索词包或作者" /></div>
  </div>
  <div v-if="loading" class="empty">正在整理词包…</div>
  <div v-else-if="loadError" class="empty">{{loadError}}<button class="link" @click="refresh">重试</button></div>
  <div v-else-if="!list.items.length" class="empty">
    <LibraryBig/>
    <template v-if="search">没有找到相关词包<button class="link" @click="search=''">清除搜索</button></template>
    <slot v-else name="empty">还没有公开词包</slot>
  </div>
  <section v-else class="packs">
    <button class="paper pack" v-for="item in list.items" :key="item.id" :aria-current="current===item.id"
      @click="emit('preview',item)">
      <span class="pack-art" :style="{backgroundColor:cover(item.id).color}">
        <component :is="cover(item.id).icon"/>
        <slot name="badge" :item="item"/>
      </span>
      <span class="pack-text">
        <strong>{{item.title}}</strong>
        <slot :item="item"/>
      </span>
    </button>
  </section>
  <div v-if="list.total>pageSize" class="pager row">
    <button class="icon-btn" aria-label="上一页" :disabled="page===1" @click="page--; refresh()"><ChevronLeft/></button>
    {{page}} / {{Math.ceil(list.total/pageSize)}}
    <button class="icon-btn" aria-label="下一页" :disabled="page*pageSize>=list.total" @click="page++; refresh()"><ChevronRight/></button>
  </div>
</template>

<style scoped>
.filters {margin-bottom:28px}
.filters .field { width: min(340px,45%); background:white; padding-left:14px }
.filters input { font-size:15px; height:44px; font-weight:500 }
.packs {display:grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap:24px}
.pack {display:flex;flex-direction:column; padding:0;text-align:left;overflow:hidden;transition:transform .18s}
@media(hover:hover){.pack:hover { transform: translateY(-4px) rotate(-1deg) }}
.pack-art { width:100%;height:132px;display:grid;place-items:center;position:relative;border-bottom:var(--line);background-image:radial-gradient(#fff8 1.5px,transparent 1.5px);background-size:15px 15px }
.pack-art>svg { width:74px;height:74px;stroke-width:1.7;fill:#fff9eb;transform:rotate(-10deg);filter:drop-shadow(3px 3px 0 var(--ink)) }
.pack-text {width:100%;display:grid;gap:6px;padding:21px;overflow-wrap:anywhere}
.pack-text strong {font-size:22px;font-weight:900}
.pager {justify-content:center;margin:30px 0}
@media(max-width:880px){.packs{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:610px){.packs{grid-template-columns:1fr}.filters{align-items:stretch;flex-direction:column}.filters .field{width:100%}.pack-art{height:104px}.pack-art>svg{width:58px;height:58px}}
</style>
