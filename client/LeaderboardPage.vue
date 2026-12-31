<script setup lang="ts">
import { ArrowRight, Share2, Trophy } from '@lucide/vue'
import { catalog, rankedGames, type RankedGameId } from '../shared/catalog'
import { games } from './games'
import { copyLink } from './socket'
import Leaderboard from './Leaderboard.vue'

const props = defineProps<{ gameId: RankedGameId }>()
const emit = defineEmits<{ select: [id: RankedGameId]; play: [] }>()

function share() {
  const url = new URL('/', location.origin)
  url.searchParams.set('game', props.gameId)
  url.searchParams.set('leaderboard', '1')
  void copyLink(url.href)
}
</script>

<template>
  <main class="shell rankings">
    <section class="challenge">
      <div v-if="rankedGames.length>1" class="row games" aria-label="选择排行榜">
        <button v-for="id in rankedGames" :key="id" :aria-pressed="gameId===id" @click="emit('select',id)">{{catalog[id].title}}</button>
      </div>
      <h1 v-else>{{catalog[gameId].title}}</h1>
      <img :src="games[gameId].cover" alt="">
      <button class="btn primary" @click="emit('play')">去挑战<ArrowRight/></button>
    </section>
    <section class="paper chart">
      <span class="tape"></span>
      <div class="row spread heading">
        <h2 class="row"><Trophy/>排行榜</h2>
        <button class="link" @click="share"><Share2/>分享榜单</button>
      </div>
      <Leaderboard :key="gameId" :game-id="gameId"/>
    </section>
  </main>
</template>

<style scoped>
.rankings {
  max-width:1080px;display:grid;grid-template-columns:minmax(0, .77fr) minmax(0, 1.23fr);
  align-items:center;gap:7%;min-height:calc(100dvh - 87px);padding-block:56px 65px;
}
.challenge {display:grid;justify-items:center;gap:26px}
.challenge img {width:100%}
.challenge h1 {background:linear-gradient(transparent 63%,var(--yellow) 63% 92%,transparent 92%);transform:rotate(-4deg);padding:0 8px}
.challenge .btn {min-width:172px}
.games {flex-wrap:wrap;justify-content:center}
.games button {border:2px solid;border-radius:20px;padding:5px 13px;background:var(--paper)}
.games [aria-pressed=true] {background:var(--mint);box-shadow:2px 2px}
.chart {position:relative;padding:30px 32px}
.heading {margin-bottom:14px}
.heading h2 {font-size:29px}
.heading h2 svg {fill:var(--yellow);width:31px;height:31px;transform:rotate(-10deg)}
.heading .link {color:var(--gray)}
@media(max-width:820px) {
  .rankings {grid-template-columns:minmax(0,1fr);max-width:610px;gap:27px;min-height:auto;padding-block:15px 36px}
  .challenge {grid-template-columns:auto 1fr auto;gap:9px;align-items:center;justify-items:start}
  .challenge img {grid-area:1 / 1;width:clamp(62px,19vw,104px)}
  .challenge h1 {font-size:clamp(20px,5.5vw,27px);padding:0 2px}
  .challenge .btn {min-width:0;font-size:15px;padding:0 11px;height:40px;gap:3px}
  .chart {padding:23px 16px 18px}
  .heading h2 {font-size:23px}
  .heading h2 svg {width:24px;height:24px}
  .chart :deep(ol) {max-height:none}
  .games {grid-column:1/3;justify-content:start}
  .games+img {display:none}
}
</style>
