<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowRight, Check, CirclePlus, Coins, Crown, History, LogOut, Plus, RotateCcw, Share2, Spade, Trophy, Users } from '@lucide/vue'
import type { RoomView } from '../../shared/protocol'
import { BIG_BLIND, BUY_IN, SMALL_BLIND, type PokerSeat } from '../../shared/games/holdem'
import { connecting, copyLink, send, sending, shareLink } from '../socket'
import Avatar from '../Avatar.vue'
import Modal from '../Modal.vue'
import PlayingCard from './PlayingCard.vue'

const props = defineProps<{room: RoomView<'holdem'>}>()
const isHost = computed(() => props.room.host===props.room.me)
const waiting = computed(() => props.room.phase==='waiting')
const playing = computed(() => props.room.phase==='playing')
const locked = computed(() => connecting.value || sending.value)
const canStart = computed(() => props.room.players.length>=2 && props.room.players.every(p=>p.online))
const own = computed(() => props.room.seats.find(s=>s.id===props.room.me))
const players = computed(() => new Map(props.room.players.map(p=>[p.id,p])))
const nameOf = (id:string) => players.value.get(id)?.name ?? '已离开'
const others = computed(() => {
  const {seats, me} = props.room
  const i = seats.findIndex(s=>s.id===me)
  return [...seats.slice(i+1),...seats.slice(0,i)]
})
const remaining = computed(() => props.room.seats.filter(s=>s.stack>0 && players.value.has(s.id)))
const canContinue = computed(() => remaining.value.length>=2 && remaining.value.every(s=>players.value.get(s.id)?.online))
const streetNames = { preflop:'翻牌前',flop:'翻牌',turn:'转牌',river:'河牌',showdown:'摊牌' }
const viewer = computed(() => props.room.legal)
const myTurn = computed(() => props.room.turn===props.room.me && !!viewer.value)
const invite = () => copyLink(shareLink('room',props.room.code))
const dealer = (id:string) => props.room.dealer===id
const blind = (id:string) => props.room.sb===id ? '小盲' : props.room.bb===id ? '大盲' : ''
function won(id:string) {
  return props.room.results.flatMap(p=>p.winners).filter(w=>w.id===id).reduce((n,w)=>n+w.amount,0)
}
function status(seat:PokerSeat) {
  if (seat.status==='out') return '旁观'
  if (seat.status==='folded') return '已弃牌'
  if (!playing.value) return won(seat.id) ? '赢得 '+won(seat.id) : '已结算'
  if (!players.value.get(seat.id)?.online) return players.value.has(seat.id) ? '暂时离线' : '已离开'
  if (props.room.turn===seat.id) return '行动中'
  if (seat.status==='allin') return '已全下'
  if (seat.lastAction?.startsWith('大盲') || seat.lastAction?.startsWith('小盲')) return '等待行动'
  return seat.lastAction || '等待行动'
}
const notice = computed(() => {
  const id = props.room.turn
  if (!id) return ''
  if (!players.value.get(id)?.online) return '等待 ' + nameOf(id) + ' 重新连接'
  if (myTurn.value) return '轮到你了'
  return '等待 ' + nameOf(id) + ' 行动'
})
const confirmTitles = {leave:'要离开牌桌吗？',allin:'确认全下？',reset:'重置牌桌？',fold:'现在可以过牌',log:'本手记录',raise:'调整下注'}
const modal = ref<keyof typeof confirmTitles>()
const amount = ref<number>(BIG_BLIND)
const betLabel = computed(() => props.room.currentBet ? '加注到' : '下注')
const valid = computed(() => !!viewer.value?.canRaise && Number.isSafeInteger(amount.value) &&
  amount.value>=viewer.value.minRaiseTo && amount.value<=viewer.value.maxRaiseTo)
function promptRaise() {
  if (!viewer.value?.canRaise) return
  amount.value=viewer.value.minRaiseTo
  modal.value='raise'
}
function preset(fraction:number) {
  const actions = viewer.value
  if (!actions) return
  const suggested = props.room.currentBet + Math.round((props.room.pot + actions.call) * fraction)
  amount.value = Math.max(actions.minRaiseTo,Math.min(actions.maxRaiseTo,suggested))
}
function act() {
  const action = modal.value
  if (!action || action==='log') return
  if (action==='raise') {
    if (!valid.value) return
    if (amount.value===viewer.value?.maxRaiseTo) { modal.value='allin'; return }
    send({type:'raise',to:amount.value})
  } else send({type:action})
  modal.value=undefined
}
function checkCall() {
  if (!viewer.value || !own.value) return
  if (viewer.value.call===own.value.stack && viewer.value.canAllIn) modal.value='allin'
  else send({type:viewer.value.call?'call':'check'})
}
watch(() => [props.room.phase, props.room.handNo, props.room.turn,props.room.street].join('/'), () => {
  if (modal.value!=='log' && modal.value!=='leave') modal.value=undefined
})
</script>
<template>
  <div class="poker">
    <div class="row spread table-header">
      <div class="row"><h1>德州扑克</h1><span class="tag">房间 {{room.code}}</span></div>
      <div class="row">
        <button v-if="!waiting" class="link" @click="modal='log'"><History/>牌局记录</button>
        <button class="link" @click="modal='leave'"><LogOut/>离开</button>
      </div>
    </div>
    <div v-if="waiting" class="lobby">
      <section class="paper waiting">
        <div class="row spread">
          <h2 class="row"><Users/>本桌玩家 <small>{{room.players.length}} / 8</small></h2>
          <button class="link" @click="invite"><Share2/>邀请好友</button>
        </div>
        <div class="roster">
          <div v-for="p in room.players" :key="p.id" class="guest">
            <div class="portrait">
              <Avatar :index="p.avatar"/><Crown v-if="p.id===room.host" class="crown" aria-label="房主"/>
            </div>
            <b>{{p.name}}{{p.id===room.me?'（我）':''}}</b>
            <small>{{!p.online?'暂时离线':p.id===room.host?'房主':'已入座'}}</small>
          </div>
          <button v-for="i in 8-room.players.length" :key="i" class="guest open" @click="invite">
            <span class="portrait"><Plus/></span>邀请好友
          </button>
        </div>
      </section>
      <section class="paper settings">
        <h2 class="row"><Spade/>无限注德州</h2>
        <div class="sample">
          <PlayingCard card="As"/><PlayingCard card="Ah"/>
          <span class="chips"><i></i><i></i><i></i></span>
        </div>
        <p class="row spread">起始筹码 <b>{{ BUY_IN.toLocaleString() }}</b></p>
        <p class="row spread">小盲 / 大盲 <b>{{SMALL_BLIND}} / {{ BIG_BLIND }}</b></p>
        <p class="muted">仅限虚拟筹码娱乐，无充值或兑换功能。</p>
        <button v-if="isHost" class="btn primary full" :disabled="locked || !canStart" @click="send({type:'start'})">{{canStart?'开始发牌':room.players.length<2?'至少 2 人开局':'等待玩家上线'}}<ArrowRight/></button>
        <p v-else class="hold">等待房主发牌…</p>
      </section>
    </div>

    <template v-else-if="own">
      <section class="felt">
        <div class="row spread marker">
          <span>第 {{room.handNo}} 手 · {{streetNames[room.street]}}</span><span>盲注 {{SMALL_BLIND}} / {{BIG_BLIND}}</span>
        </div>
        <div class="opponents" :class="{many:others.length>=4}">
          <article v-for="s in others" :key="s.id" :class="['opponent',{acting:s.id===room.turn,dimmed:s.status==='folded'||s.status==='out',victor:won(s.id)}]">
            <div class="opp-top">
              <div class="portrait">
                <Avatar :index="players.get(s.id)?.avatar ?? 0"/>
                <span v-if="dealer(s.id)" class="dealer" title="庄家">D</span>
              </div>
              <div v-if="s.status!=='out'" class="mini-pair">
                <PlayingCard v-for="i in 2" :key="room.handNo+'-'+i" :card="s.cards[i-1]" back/>
              </div>
            </div>
            <strong :title="nameOf(s.id)">{{nameOf(s.id)}}</strong>
            <div class="stack"><i></i>{{s.stack.toLocaleString()}}</div>
            <div class="state">{{status(s)}}</div>
            <div class="stake" v-if="s.bet || blind(s.id)">
              <span v-if="blind(s.id)">{{blind(s.id)}}</span>
              <span v-if="s.bet" class="wager" :aria-label="'本轮投入 '+s.bet"><i></i>{{s.bet}}</span>
            </div>
          </article>
        </div>
        <div class="community">
          <div class="pot"><Coins/>{{playing?'底池':'总底池'}} <b>{{room.pot.toLocaleString()}}</b></div>
          <div class="cards" aria-label="公共牌">
            <PlayingCard v-for="i in 5" :key="room.handNo+'-'+i" :card="room.board[i-1]"/>
          </div>
          <p v-if="playing" class="last">{{room.log.at(-1) || '等待玩家行动'}}</p>
        </div>
      </section>
      <section class="paper control-panel">
        <div class="my-seat">
          <div class="cards hand" v-if="own.cards.length">
            <PlayingCard v-for="c in own.cards" :key="room.handNo+c" :card="c"/>
          </div>
          <div class="mine-info">
            <b class="row">我 <span v-if="dealer(room.me)" class="dealer" title="庄家">D</span><small v-if="blind(room.me)">{{blind(room.me)}}</small></b>
            <div class="stack"><i></i>{{own.stack.toLocaleString()}}</div>
            <small v-if="playing">{{own.status==='active'?'本轮投入 '+own.bet:status(own)}}</small>
            <small v-else>本手净额 {{won(room.me)-own.committed>0?'+':''}}{{won(room.me)-own.committed}}</small>
          </div>
        </div>
        <div class="actions" v-if="playing">
          <h2 aria-live="polite" :class="{now:myTurn}">{{notice}}</h2>
          <div v-if="myTurn && viewer" class="options">
            <button class="btn blank" :disabled="locked" @click="viewer.call ? send({type:'fold'}) : modal='fold'">弃牌</button>
            <button class="btn green" :disabled="locked" @click="checkCall">{{viewer.call ? '跟注 '+viewer.call : '过牌'}}</button>
            <button class="btn primary" :disabled="locked || !viewer.canRaise" @click="promptRaise"><CirclePlus/>{{room.currentBet?'加注':'下注'}}</button>
            <button class="btn red" :disabled="locked || !viewer.canAllIn" @click="modal='allin'">全下</button>
          </div>
          <p v-else class="muted">{{own.status==='out' ? '你已没有筹码，本手旁观。' : own.status==='folded' ? '你已弃牌，可以继续观看本手。' : '本轮最高下注 '+room.currentBet+' · 已投入 '+own.committed}}</p>
        </div>
        <div v-else class="settle-actions">
          <h2 class="row"><Trophy/>{{room.street==='showdown'?'摊牌结算':'本手结束'}}</h2>
          <p v-if="remaining.length<2" class="muted">{{room.players.length<2?'桌上只剩一人。':'仅一位玩家还有筹码。'}}{{isHost?'重置后可以重新开局。':''}}</p>
          <div v-if="isHost" class="row next">
            <button v-if="remaining.length>=2" class="btn primary" :disabled="locked || !canContinue" @click="send({type:'next'})">{{canContinue?'下一手':'等待玩家上线'}}<ArrowRight/></button>
            <button class="btn" :class="remaining.length<2?'primary':'blank'" :disabled="locked" @click="modal='reset'"><RotateCcw/>重置牌桌</button>
          </div>
          <p v-else class="muted">等待房主继续。</p>
        </div>
      </section>
      <section v-if="!playing" class="paper summary">
        <div v-for="(pot,i) in room.results" :key="i" class="result">
          <b>{{i===0?'主池':'边池 '+i}} · {{pot.amount}}</b>
          <div v-for="w in pot.winners" :key="w.id" class="winner">
            <div class="row"><Trophy/>{{nameOf(w.id)}} <b>+{{w.amount}}</b></div>
            <div class="row best"><span>{{w.hand}}</span><PlayingCard v-for="c in w.best" :key="c" :card="c"/></div>
          </div>
        </div>
      </section>
    </template>
    <Modal v-if="modal" :title="confirmTitles[modal]" @close="modal=undefined">
      <ol v-if="modal==='log'" class="history">
        <li v-for="(entry,i) in room.log.slice().reverse()" :key="i">{{entry}}</li>
      </ol>
      <template v-else>
        <form v-if="modal==='raise' && viewer && own" class="raise-box" @submit.prevent="act">
          <label for="bet">{{betLabel}}（{{viewer.minRaiseTo}}–{{viewer.maxRaiseTo}}）</label>
          <input id="bet" v-model.number="amount" type="number" inputmode="numeric" :min="viewer.minRaiseTo" :max="viewer.maxRaiseTo" step="1" required />
          <input aria-label="调整筹码" v-model.number="amount" type="range" :min="viewer.minRaiseTo" :max="viewer.maxRaiseTo" step="1"/>
          <div class="presets">
            <button type="button" @click="amount=viewer.minRaiseTo">最小</button>
            <button type="button" @click="preset(.5)">半池</button>
            <button type="button" @click="preset(1)">满池</button>
            <button type="button" @click="amount=viewer.maxRaiseTo">最大</button>
          </div>
          <p class="muted">{{valid?'本轮已投入 '+own.bet+'，本次再投入 '+(amount-own.bet)+'。':'请输入范围内的整数。'}}</p>
          <button class="btn primary full" :disabled="locked || !valid"><Check/>{{amount===viewer.maxRaiseTo?'全下':betLabel}} {{valid?amount:''}}</button>
        </form>
        <template v-else>
          <p v-if="modal==='leave'">{{playing?'离开后无法重新加入本手，已投入的筹码留在底池。':'你将返回大厅并离开这张牌桌。'}}</p>
          <p v-if="modal==='reset'">回到等待室，所有人恢复 {{BUY_IN}} 枚虚拟筹码，可以邀请新玩家。</p>
          <p v-if="modal==='allin'">投入剩余的 {{own?.stack}} 枚虚拟筹码。本手将自动进入后续结算，无需你再操作。</p>
          <p v-if="modal==='fold'">不用再投入筹码就能继续。仍然要弃牌吗？</p>
          <div class="row confirm">
            <button class="btn blank" @click="modal=undefined">取消</button>
            <button class="btn primary" :disabled="locked" @click="act">{{modal==='leave'?'离开房间':modal==='reset'?'确认重置':modal==='allin'?'确认全下':'仍然弃牌'}}</button>
          </div>
        </template>
      </template>
    </Modal>
  </div>
</template>
<style scoped src="./holdem.css"></style>
