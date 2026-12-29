<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { ArrowRight, CircleHelp, Gamepad2, Hammer, Pencil } from '@lucide/vue'
import Avatar from './Avatar.vue'
import Modal from './Modal.vue'
import Profile from './Profile.vue'
import Lobby from './Lobby.vue'
import Workshop from './Workshop.vue'
import { profile } from './profile'
import { games } from './games'
import { catalog, defaultGame, isWordPackGame, type GameId } from '../shared/catalog'
import type { PackChoice } from '../shared/workshop'
import { room, resume, toast, connecting, invite, send } from './socket'

const Publish = defineAsyncComponent(() => import('./Publish.vue'))
const initial = new URL(location.href).searchParams
const requested = initial.get('game')
const selected = ref<GameId | undefined>(requested && Object.hasOwn(catalog, requested) ? requested as GameId : undefined)
const directPack = ref(initial.get('pack') || '')
type Page = 'lobby' | 'game' | 'workshop' | 'publish' | 'room'
function initialPage(): Page {
  if (!invite.value) {
    if (initial.has('publish')) return 'publish'
    if (directPack.value || initial.has('workshop')) return 'workshop'
  }
  return selected.value ? 'game' : 'lobby'
}
const page = ref<Page>(initialPage())
const editing = ref(false)
const showProfile = computed(() => editing.value || (!profile.value && page.value !== 'publish'))
const gameId = computed(() => room.value?.gameId ?? selected.value ?? defaultGame)
const workshopGame = computed(() => isWordPackGame(gameId.value) ? gameId.value : 'headwords')
const choice = ref<PackChoice>()
const rules = ref(false)
const workshopActive = computed(() => page.value === 'workshop' || page.value === 'publish')
const canBrowse = computed(() => !room.value || (room.value.phase === 'waiting' && isWordPackGame(room.value.gameId)))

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
  if (target === 'workshop' || target === 'publish') params.set(target, '1')
  history.replaceState(null, '', params.size ? '/?' + params : '/')
}
function home() {
  go(room.value ? 'room' : 'lobby')
}
function browse() {
  if (canBrowse.value && page.value !== 'workshop') go('workshop', workshopGame.value)
}
function usePack(pack: PackChoice) {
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
    page.value === 'publish' ? '发布管理' : page.value === 'lobby' ? '游戏大厅' :
    catalog[gameId.value].title + (room.value ? ' #' + room.value.code : '')
  document.title = title + ' · 一桌好戏'
}, { immediate:true })
if (profile.value) resume()
</script>

<template>
  <header class="topbar">
    <div class="top-inner">
      <div v-if="showProfile" class="brand"><img src="/dice.svg" alt="">一桌好戏</div>
      <button v-else class="brand" :disabled="connecting && !room" @click="home"><img src="/dice.svg" alt="">一桌好戏</button>
      <nav v-if="!showProfile && canBrowse" aria-label="主导航">
        <button :class="{active:!workshopActive}" :disabled="connecting && !room" @click="home">
          <Gamepad2/>{{ room ? '我的房间' : '游戏大厅' }}
        </button>
        <button :class="{active:workshopActive}" :disabled="connecting && !room" @click="browse"><Hammer/>创意工坊</button>
      </nav>
      <button v-if="room" class="help" aria-label="游戏规则" @click="rules=true"><CircleHelp/><span>怎么玩</span></button>
      <button v-else-if="!showProfile && profile && page!=='publish'" class="profile-link row"
        aria-label="修改玩家名片" title="修改玩家名片" :disabled="connecting" @click="editing=true">
        <Avatar :index="profile.avatar"/><bdi>{{profile.name}}</bdi><Pencil/>
      </button>
    </div>
  </header>
  <Profile v-if="showProfile" :editing="editing" :invited="!!invite"
    :destination="page==='workshop' ? '进入工坊' : page==='game' ? '继续' : undefined"
    @saved="saved" @cancel="editing=false"/>
  <Publish v-else-if="page==='publish'" @back="browse"/>
  <main v-else-if="page==='workshop' && profile" class="shell">
    <Workshop :player-name="profile.name" :game-id="workshopGame" :pack-id="directPack" :in-room="!!room"
      :can-use="!room || room.host===room.me" @back="home" @use="usePack" @publish="go('publish')"
      @close-pack="directPack=''"/>
  </main>
  <main v-else-if="room" class="shell">
    <component :is="games[room.gameId].board" :room="room" @browse="browse"/>
  </main>
  <Lobby v-else-if="profile" :profile="profile" :game-id="selected" :pack="choice"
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
