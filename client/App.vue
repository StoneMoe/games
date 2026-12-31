<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { ArrowRight, CircleHelp, Gamepad2, Hammer, Pencil, Trophy } from '@lucide/vue'
import Avatar from './Avatar.vue'
import Modal from './Modal.vue'
import Profile from './Profile.vue'
import Lobby from './Lobby.vue'
import Workshop from './Workshop.vue'
import WorkshopHub from './WorkshopHub.vue'
import { profile } from './profile'
import { games } from './games'
import { catalog, defaultGame, isRankedGame, isRoomGame, isWordPackGame, rankedGames, workshopGames, type GameId } from '../shared/catalog'
import type { PackChoice } from '../shared/workshop'
import { room, resume, toast, connecting, invite, send } from './socket'

const siteTitle = '偷偷地玩'
const Publish = defineAsyncComponent(() => import('./Publish.vue'))
const LeaderboardPage = defineAsyncComponent(() => import('./LeaderboardPage.vue'))
const initial = new URL(location.href).searchParams
const requested = initial.get('game')
const selected = ref<GameId | undefined>(requested && Object.hasOwn(catalog, requested)
  && (!invite.value || isRoomGame(requested)) ? requested as GameId : undefined)
const directPack = ref(initial.get('pack') || '')
type Page = 'lobby' | 'game' | 'workshop' | 'publish' | 'leaderboard' | 'room' | 'solo'
function initialPage(): Page {
  if (!invite.value) {
    if (initial.has('publish')) return requested !== null && !isWordPackGame(requested) ? 'workshop' : 'publish'
    if (directPack.value || initial.has('workshop')) return 'workshop'
    if (initial.has('leaderboard')) return 'leaderboard'
  }
  return selected.value ? 'game' : 'lobby'
}
const page = ref<Page>(initialPage())
const editing = ref(false)
const showProfile = computed(() => editing.value || (!profile.value && page.value !== 'publish'))
const gameId = computed(() => room.value?.gameId ?? selected.value ?? defaultGame)
const rankedGame = computed(() => isRankedGame(selected.value) ? selected.value : rankedGames[0])
const workshopGame = computed(() => {
  const id = room.value?.gameId ?? selected.value
  return isWordPackGame(id) ? id : undefined
})
const choice = ref<PackChoice>()
const rules = ref(false)
const workshopActive = computed(() => page.value === 'workshop' || page.value === 'publish')
const canBrowse = computed(() => !room.value || (room.value.phase === 'waiting' && isWordPackGame(room.value.gameId)))
const playingSolo = computed(() => page.value === 'solo' && catalog[gameId.value].mode === 'solo')

function go(target: Page, game?: GameId, pack?: PackChoice) {
  if (connecting.value && !room.value) return
  rules.value = false
  page.value = target
  directPack.value = ''
  invite.value = ''
  if (room.value) return // Browsing from a waiting room keeps its invitation URL.
  selected.value = game
  choice.value = pack
  const params = new URLSearchParams()
  if (game) params.set('game', game)
  if (target === 'workshop' || target === 'publish' || target === 'leaderboard') params.set(target, '1')
  history.replaceState(null, '', params.size ? '/?' + params : '/')
}
function home() {
  go(room.value ? 'room' : 'lobby')
}
function browse() {
  if (canBrowse.value && page.value !== 'workshop') go('workshop', page.value === 'leaderboard' ? undefined : selected.value)
}
function usePack(pack: PackChoice) {
  if (!workshopGame.value) return
  if (room.value) {
    send({ type:'pack', id:pack.id })
    home()
  } else go('game', workshopGame.value, pack)
}
function saved() {
  if (!editing.value) resume()
  editing.value = false
}
watch(() => room.value?.phase, (phase, previous) => {
  if (room.value && (!previous || phase !== 'waiting')) {
    page.value = 'room'
    rules.value = false
    choice.value = undefined
    selected.value = room.value.gameId
  } else if (!phase && previous) home()
})
watch([page, showProfile, () => room.value?.phase], () => window.scrollTo(0,0))
watch([room, page, showProfile, gameId], () => {
  const title = showProfile.value ? '玩家名片' : page.value === 'workshop' ? '创意工坊' :
    page.value === 'leaderboard' ? catalog[rankedGame.value].title + '排行榜' :
    page.value === 'publish' ? '发布管理' : page.value === 'lobby' ? '游戏大厅' :
    catalog[gameId.value].title + (room.value ? ' #' + room.value.code : '')
  document.title = title + ' · ' + siteTitle
}, { immediate:true })
if (profile.value) resume()
</script>

<template>
  <header v-if="!room || workshopActive" class="topbar">
    <div class="top-inner">
      <div v-if="showProfile" class="brand"><img src="/dice.svg" alt="">{{ siteTitle }}</div>
      <button v-else class="brand" :disabled="connecting && !room" @click="home"><img src="/dice.svg" alt="">{{ siteTitle }}</button>
      <strong v-if="playingSolo" class="solo-title">{{catalog[gameId].title}}</strong>
      <nav v-else-if="!showProfile && canBrowse" aria-label="主导航">
        <button :class="{active:!workshopActive && page!=='leaderboard'}" :disabled="connecting && !room" @click="home">
          <Gamepad2/>{{ room ? '我的房间' : '游戏大厅' }}
        </button>
        <button :class="{active:workshopActive}" :disabled="connecting && !room" @click="browse"><Hammer/>创意工坊</button>
        <button v-if="!room" :class="{active:page==='leaderboard'}" :disabled="connecting"
          @click="go('leaderboard',rankedGame)"><Trophy/>排行榜</button>
      </nav>
      <button v-if="room || playingSolo" class="help" aria-label="游戏规则" @click="rules=true"><CircleHelp/><span>怎么玩</span></button>
      <button v-else-if="!showProfile && profile && page!=='publish'" class="profile-link row"
        aria-label="修改玩家名片" title="修改玩家名片" :disabled="connecting" @click="editing=true">
        <Avatar :index="profile.avatar"/><bdi>{{profile.name}}</bdi><Pencil/>
      </button>
    </div>
  </header>
  <Profile v-if="showProfile" :editing="editing" :invited="!!invite"
    :destination="page==='workshop' ? '进入工坊' : page==='leaderboard' ? '查看排行榜' : page==='game' ? '继续' : undefined"
    @saved="saved" @cancel="editing=false"/>
  <Publish v-else-if="page==='publish'" :game-id="workshopGame ?? workshopGames[0]"
    @select="go('publish', $event)" @back="browse"/>
  <LeaderboardPage v-else-if="page==='leaderboard'" :game-id="rankedGame"
    @select="go('leaderboard', $event)" @play="go('game', rankedGame)"/>
  <main v-else-if="page==='workshop' && profile" class="shell">
    <Workshop v-if="workshopGame" :key="workshopGame" :game-id="workshopGame"
      :player-name="profile.name" :pack-id="directPack" :in-room="!!room"
      :can-use="!room || room.host===room.me" @back="room ? home() : go('workshop')" @use="usePack"
      @publish="go('publish', workshopGame)" @close-pack="go('workshop', workshopGame)"/>
    <WorkshopHub v-else :game-id="selected" @back="home" @select="go('workshop', $event)" @publish="go('publish')"/>
  </main>
  <main v-else-if="room" class="game-view">
    <component :is="games[room.gameId].board" :room="room" v-on="canBrowse ? { browse } : {}" @rules="rules=true"/>
  </main>
  <component v-else-if="playingSolo && profile" :is="games[gameId].board" :profile="profile" :rules-open="rules" @back="home"/>
  <Lobby v-else-if="profile" :profile="profile" :game-id="selected" :pack="choice" @play="go('solo', selected)"
    @pick="go('game', $event)" @back="home" @rules="rules=true" @remove-pack="choice=undefined"/>
  <Modal v-if="rules" :title="catalog[gameId].title+'怎么玩？'" @close="rules=false">
    <ol class="instructions">
      <li v-for="[title,body] in games[gameId].rules" :key="title"><strong>{{title}}</strong>{{body}}</li>
    </ol>
    <button class="btn primary full" @click="rules=false">知道了<ArrowRight/></button>
  </Modal>
  <div v-if="toast" class="toast" role="status">{{ toast }}</div>
  <div v-if="room && connecting" class="toast" role="status">网络断开，正在重连… <button class="link" @click="send({type:'leave'})">退出</button></div>
</template>
