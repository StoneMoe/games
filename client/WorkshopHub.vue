<script setup lang="ts">
import { ArrowLeft, ArrowRight, Layers, ShieldCheck } from '@lucide/vue'
import { catalog, isWordPackGame, workshopGames, type GameId, type PackGameId } from '../shared/catalog'
import { games } from './games'

defineProps<{ gameId?: GameId }>()
const emit = defineEmits<{ back: []; select: [game: PackGameId]; publish: [] }>()
const unsupported = (Object.keys(catalog) as GameId[]).filter(id => !isWordPackGame(id))
</script>

<template>
  <div class="row spread">
    <button class="link" @click="emit('back')"><ArrowLeft/>返回游戏大厅</button>
    <button class="link" @click="emit('publish')"><ShieldCheck/>发布管理</button>
  </div>
  <h1>创意工坊</h1>
  <p v-if="gameId" class="muted">「{{catalog[gameId].title}}」暂不支持创作。可以看看其他游戏的作品。</p>
  <p v-else class="muted">选择游戏，浏览玩家作品或创建自己的内容。</p>
  <section class="sections" aria-label="游戏分区">
    <button v-for="id in workshopGames" :key="id" class="paper section" @click="emit('select', id)">
      <span class="art"><img :src="games[id].cover" alt=""></span>
      <span class="description">
        <strong>{{catalog[id].title}}</strong>
        <span class="row"><Layers/>词包</span>
      </span>
      <span class="go"><ArrowRight/></span>
    </button>
  </section>
  <section v-if="unsupported.length" class="unavailable">
    <h2>暂不支持创作</h2>
    <ul class="row">
      <li v-for="id in unsupported" :key="id" class="row">
        <component :is="games[id].icon"/>{{catalog[id].title}}
      </li>
    </ul>
  </section>
</template>

<style scoped>
h1 {margin:24px 0 7px}
.link,.unavailable {color:var(--gray)}
.sections {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(440px,100%),1fr));gap:24px;margin:28px 0 42px}
.section {display:flex;align-items:center;overflow:hidden;max-width:570px;text-align:left}
.section:hover {transform:translateY(-4px)}
.art {width:40%;display:grid;place-items:center;background-color:#abebd8;border-right:var(--line);background-image:linear-gradient(#fff4 1.5px,transparent 1.5px),linear-gradient(90deg,#fff4 1.5px,transparent 1.5px);background-size:22px 22px}
.art img {width:95%;aspect-ratio:auto 640/410;margin:12% 0 5%}
.description {padding:10px 5%}
strong {font-size:clamp(20px,4vw,30px);font-weight:950}
.description span {font-size:15px;gap:6px;margin-top:5px}
.go {margin-left:auto;margin-right:5%;display:grid;place-items:center;background:var(--yellow);width:42px;height:42px;border-radius:50%;border:var(--line);box-shadow:2px 2px}
.unavailable h2 {font-size:15px}
ul {padding:0;list-style:none;margin-top:12px;flex-wrap:wrap}
li {border-radius:12px;padding:9px 15px;background:#eee7d8;font-size:15px}
@media(max-width:460px){
  .art {width:37%}
  .description {padding:5px 4%}
  .description span,li {font-size:13px}
  .go {width:32px;height:32px}
  svg.lucide {width:17px;height:17px}
}
</style>
