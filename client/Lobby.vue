<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, CircleHelp, Clock3, Layers, LogIn, Play, Plus, User, Users, X } from '@lucide/vue'
import { catalog, defaultGame, isRoomGame, type GameId } from '../shared/catalog'
import type { PackChoice } from '../shared/workshop'
import { games } from './games'
import { connecting, enter, invite } from './socket'
import type { Profile } from './profile'
import Modal from './Modal.vue'

const props = defineProps<{ profile: Profile; gameId?: GameId; pack?: PackChoice }>()
const emit = defineEmits<{ pick: [id: GameId]; play: []; back: []; rules: []; removePack: [] }>()
const ids = Object.keys(catalog) as GameId[]
const solo = computed(() => {
  const game = props.gameId && catalog[props.gameId]
  return game?.mode === 'solo' ? game : null
})
function players(id: GameId) {
  const game = catalog[id]
  return game.mode === 'solo' ? '单人' : `${game.minPlayers}–${game.maxPlayers} 人`
}
const joining = ref(!!invite.value)
const code = ref(invite.value)
watch(() => props.gameId, () => { joining.value = false; code.value = '' })
function cancelJoin() {
  if (connecting.value) return
  if (invite.value) {
    if (props.gameId) emit('pick', props.gameId)
    else emit('back')
  }
  joining.value = false
  code.value = ''
}
function submit() {
  if (joining.value && !/^\d{6}$/.test(code.value)) return
  const game = props.gameId ?? defaultGame
  if (!isRoomGame(game)) return
  const { name, avatar } = props.profile
  void enter(game, name, avatar, joining.value ? code.value : undefined, props.pack?.id)
}
</script>

<template>
  <main :class="gameId ? 'landing' : 'shell lobby'">
    <template v-if="!gameId">
      <div class="row spread lobby-head">
        <h1>今天玩什么？</h1>
        <button class="btn blank" :disabled="connecting" @click="joining=true"><LogIn/>加入房间</button>
      </div>
      <section class="games" aria-label="选择游戏">
        <button v-for="id in ids" :key="id" class="paper game" :disabled="connecting" @click="emit('pick',id)">
          <span class="illustration">
            <span class="genre row"><component :is="games[id].icon"/>{{catalog[id].genre}}</span>
            <img :src="games[id].cover" alt="">
          </span>
          <span class="game-body">
            <strong>{{catalog[id].title}}</strong>
            <span class="meta">
              <span><User v-if="catalog[id].mode==='solo'"/><Users v-else/>{{players(id)}}</span>
              <i></i><span><Clock3/>{{catalog[id].duration}}</span>
            </span>
            <span class="open"><ArrowRight/></span>
          </span>
        </button>
      </section>
    </template>
    <section v-else class="cover">
      <h1 :aria-label="catalog[gameId].title"><span v-for="(char,i) in catalog[gameId].title" :key="i">{{ char }}</span></h1>
      <div class="meta">
        <span><User v-if="solo"/><Users v-else/>{{players(gameId)}}</span><i></i>
        <span><Clock3/>{{catalog[gameId].duration}}</span><i></i><span>{{catalog[gameId].genre}}</span>
      </div>
      <img class="friends" :src="games[gameId].cover" :alt="games[gameId].alt"/>
      <p>{{catalog[gameId].description}}</p>
    </section>
    <component v-if="gameId || joining" :is="gameId ? 'section' : Modal" :class="gameId ? 'paper entry' : undefined"
      :title="gameId ? undefined : '加入房间'" @close="cancelJoin">
      <template v-if="gameId">
        <span class="tape"></span>
        <div class="row spread entry-heading">
          <h2>{{ solo ? '单人挑战' : joining ? '加入房间' : '和朋友一起玩' }}</h2>
          <button class="link" @click="emit('rules')"><CircleHelp/>怎么玩</button>
        </div>
      </template>
      <template v-if="solo">
        <p v-if="gameId && games[gameId].intro" class="muted">{{games[gameId].intro}}</p>
        <button class="btn primary" @click="emit('play')"><Play fill="currentColor"/>开始游戏</button>
        <button class="link back" @click="emit('back')"><ArrowLeft/>返回大厅</button>
      </template>
      <form v-else-if="joining" class="join" @submit.prevent="submit">
        <label for="code">{{invite ? '朋友邀请你加入房间' : '输入 6 位房间号'}}</label>
        <input id="code" v-model="code" required autofocus placeholder="000000" class="code-input" inputmode="numeric"
          maxlength="6" pattern="[0-9]{6}" :disabled="connecting" @input="code=($event.target as HTMLInputElement).value.replace(/\D/g,'')"/>
        <button class="btn primary full" :disabled="connecting || code.length!==6"><LogIn/>{{ connecting ? '连接中…' : '进入房间' }}</button>
        <button v-if="gameId" type="button" class="link back" :disabled="connecting" @click="cancelJoin"><ArrowLeft/>返回</button>
      </form>
      <template v-else>
        <p class="muted">创建房间后，把邀请链接或房间号发给朋友。</p>
        <div v-if="pack" class="chosen row">
          <Layers/><span>{{pack.title}} · {{pack.count}} 词</span>
          <button class="icon-btn" aria-label="移除词包" :disabled="connecting" @click="emit('removePack')"><X/></button>
        </div>
        <button class="btn primary" :disabled="connecting" @click="submit"><Plus/>{{ connecting ? '连接中…' : '创建房间' }}</button>
        <button class="btn blank" :disabled="connecting" @click="joining=true"><LogIn/>加入房间</button>
        <button class="link back" :disabled="connecting" @click="emit('back')"><ArrowLeft/>返回大厅</button>
      </template>
    </component>
  </main>
</template>

<style scoped>
.lobby {max-width:1170px;padding-top:clamp(40px,8vh,96px)}
.lobby-head {margin-bottom:38px}
.lobby-head h1 {position:relative;isolation:isolate;font-size:clamp(32px,4vw,45px);letter-spacing:.04em}
.lobby-head h1:before {content:'';position:absolute;inset:auto 6% 0 -1%;background:#ffdf74;height:31%;border-radius:50% 25% 38% 20%;transform:rotate(-2deg);z-index:-1}
.games {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(24px,2.7vw,36px)}
.game {overflow:hidden;text-align:left;display:flex;flex-direction:column}
.game:hover:enabled {transform:translate(-2px,-5px);box-shadow:8px 12px var(--ink)}
.game:active:enabled {transform:translate(2px,3px);box-shadow:3px 4px var(--ink)}
.illustration {
  width:100%;aspect-ratio:1.54;display:grid;place-items:end center;position:relative;
  border-bottom:var(--line);background-color:#abebd8;
  background-image:linear-gradient(#fff4 1.5px,transparent 1.5px),linear-gradient(90deg,#fff4 1.5px,transparent 1.5px);
  background-size:28px 28px;
}
.game:nth-child(2n) .illustration {background-color:#cbc4ff}
.game:nth-child(4n+3) .illustration {background-color:#ffbcb7}
.game:nth-child(4n) .illustration {background-color:#ffdd91}
.illustration img {width:83%;margin-bottom:3%;transition:transform .2s}
.game:hover img {transform:scale(1.03)}
.genre {position:absolute;left:5%;top:7%;border-radius:30px;border:2px solid;background:var(--paper);font-size:14px;gap:6px;padding:5px 12px;transform:rotate(-5deg);box-shadow:2px 2px;z-index:1}
.genre svg {width:17px;height:17px}
.game-body {width:100%;display:grid;grid-template-columns:1fr auto;align-items:center;padding:20px 6% 23px;gap:4px}
.game-body strong {font-size:clamp(24px,2.3vw,30px);font-weight:950;letter-spacing:.05em}
.game-body .meta {justify-content:start;color:var(--gray);gap:8px;margin-top:2px;font-size:14px}
.game-body .meta i {background:#bdb8ac}
.open {grid-column:2;grid-row:1 / 3;display:grid;place-items:center;width:45px;height:45px;border:var(--line);border-radius:50%;background:var(--yellow);box-shadow:2px 2px}
.open svg {width:27px;height:27px;stroke-width:3}
.entry-heading {margin-bottom:12px}
.back {margin:22px auto -6px;color:var(--gray)}
.code-input {text-align:center;letter-spacing:.25em;font-size:24px}
.join .primary {margin-top:20px}
@media(max-width:1000px){
  .games {grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media(max-width:820px){
  .lobby {padding-top:40px}.lobby-head {margin-bottom:30px}
  .game-body {padding:17px 6% 19px}
  .genre {font-size:12px;padding:3px 9px;gap:4px;left:4%}
  .genre svg {width:15px;height:15px}
  .game-body .meta {font-size:13px;gap:7px}
  .open {width:42px;height:42px}
  .open svg {width:22px;height:22px}
}
@media(max-width:680px){
  .lobby {padding-top:30px;max-width:505px}
  .lobby-head {margin-bottom:25px}
  .lobby-head h1 {font-size:clamp(23px,6.9vw,30px)}
  .lobby-head .btn {font-size:14px;padding:0 12px;height:41px;gap:5px}
  .lobby-head svg {width:17px}
  .games {grid-template-columns:minmax(0,1fr);gap:26px}
  .illustration {aspect-ratio:1.83}
  .illustration img {width:73%;margin-bottom:2%}
  .game-body {padding:13px 6% 17px;gap:2px}
  .game-body strong {font-size:24px}
}
</style>
