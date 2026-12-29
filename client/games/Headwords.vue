<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  ArrowRight, Check, ChefHat, CircleHelp, Crown, Flag, Hammer, Layers, LogOut, MessageCircleQuestion,
  Package, PawPrint, Play, Plus, Share2, Shuffle, SkipForward, Trophy, Users, X, BriefcaseBusiness, Send,
} from '@lucide/vue'
import type { RoomView } from '../../shared/protocol'
import { decks, type Answer } from '../../shared/games/headwords'
import { copyLink, send, sending, shareLink, connecting } from '../socket'
import Modal from '../Modal.vue'
import Avatar from '../Avatar.vue'

const props = defineProps<{ room: RoomView<'headwords'> }>()
defineEmits<{ browse: [] }>()
const host = computed(() => props.room.host === props.room.me)
const myTurn = computed(() => props.room.turn === props.room.me)
const online = computed(() => props.room.players.filter(p => p.online).length)
const ready = computed(() => online.value >= 2 && online.value === props.room.players.length)
const waiting = computed(() => props.room.phase === 'waiting')
const playing = computed(() => props.room.phase === 'playing')
const locked = computed(() => sending.value || connecting.value)
const mode = ref<'ask'|'guess'>('ask')
const text = ref('')
const choice = ref<'end'|'leave'>()
const icons = {mixed:Shuffle,animals:PawPrint,food:ChefHat,objects:Package,jobs:BriefcaseBusiness}
const results = {yes:'是',no:'否',unsure:'不确定',correct:'猜对了',wrong:'猜错了',skipped:'已跳过'}
const playerName = (id?:string|null) => props.room.players.find(p => p.id===id)?.name ?? '已离开'
const deckName = computed(() => props.room.pack?.title || decks[props.room.deck] + '词库')
const invite = () => copyLink(shareLink('room',props.room.code))
const ownHistory = ref(false)
const history = computed(() => props.room.history.filter(h=>!ownHistory.value || h.playerId===props.room.me).reverse())
const last = computed(() => props.room.history.at(-1))
const offTurn = computed(() => props.room.players.find(p => p.id===props.room.turn)?.online===false)
function reset() {
  mode.value='ask'
  text.value=''
}
watch(() => [props.room.phase, props.room.turn, props.room.pending?.id, props.room.history.at(-1)?.id].join('/'), reset)
watch(() => props.room.phase, () => {choice.value=undefined; ownHistory.value=false})
function submit() {
  if (text.value.trim()) send({type:mode.value,text:text.value.trim()})
}
function answer(answer: Answer) { send({type:'answer',answer}) }
function confirm() {
  if (choice.value) send({type:choice.value})
  choice.value=undefined
}
</script>

<template>
  <div class="row spread room-head">
    <div class="row table-name"><h1>头顶有词</h1><span class="tag">房间 {{room.code}}</span></div>
    <div class="row">
      <button v-if="playing && host" class="link" @click="choice='end'"><Flag/>结束本局</button>
      <button class="link" @click="choice='leave'"><LogOut/>离开</button>
    </div>
  </div>
  <div class="room-grid">
    <section class="paper seats">
      <div class="row spread">
        <h2 class="row"><Users/>{{ waiting ? '等待入座' : '本桌玩家' }} <small>{{online}} / {{waiting ? 8 : room.players.length}}</small></h2>
        <button v-if="waiting" class="link" @click="invite"><Share2/>邀请好友</button>
        <span v-else class="row pack-name"><Layers/>{{ deckName }}</span>
      </div>
      <div class="players" :class="{during:!waiting}">
        <div v-for="p in room.players" :key="p.id" class="player" :class="{turn:p.id===room.turn, offline:!p.online, solved:room.solved.includes(p.id)}">
          <div v-if="!waiting" :class="['card',{'hidden-card':!room.words[p.id]}]">{{room.words[p.id] || '？'}}</div>
          <div class="portrait">
            <Avatar :index="p.avatar"/>
            <Crown v-if="room.host===p.id" class="crown" aria-label="房主"/>
          </div>
          <b>{{p.name}}{{p.id===room.me ? '（我）':''}}</b>
          <small v-if="!p.online">暂时离线</small>
          <small v-else-if="room.solved.includes(p.id)">第 {{room.solved.indexOf(p.id)+1}} 名</small>
          <small v-else-if="p.id===room.turn">正在猜词</small>
          <small v-else-if="waiting">{{p.id===room.host ? '房主' : '已入座'}}</small>
        </div>
        <template v-if="waiting">
          <button class="player vacant" v-for="i in 8-room.players.length" :key="i" @click="invite">
            <span class="portrait"><Plus/></span>邀请好友
          </button>
        </template>
      </div>
    </section>
    <section class="paper side" v-if="waiting">
      <h2 class="row"><Layers/>选择词包</h2>
      <div class="decks">
        <button v-for="(label,deck) in decks" :key="deck" :disabled="!host || locked"
          :class="{selected:!room.pack && room.deck===deck}" @click="send({type:'deck',deck})">
          <component :is="icons[deck]"/>{{label}}
        </button>
        <button :class="{selected:room.pack}" @click="$emit('browse')"><Hammer/>工坊</button>
      </div>
      <div v-if="room.pack" class="chosen row"><Check/>{{room.pack.title}} · {{room.pack.count}} 词</div>
      <p v-if="!host" class="muted">当前为「{{deckName}}」，等待房主开始游戏。</p>
      <p v-else class="muted">{{ online<2 ? '至少需要 2 人，复制邀请链接发给朋友吧！' : !ready ? '有人暂时离线，请稍等片刻。' : '大家到齐了就可以发词了！' }}</p>
      <button v-if="host" class="btn primary full" :disabled="!ready || locked" @click="send({type:'start'})"><Play/>开始游戏</button>
      <button v-else class="btn blank full" @click="invite"><Share2/>邀请好友</button>
    </section>
    <section class="paper side" v-else-if="playing" aria-live="polite">
      <div v-if="last?.result && last.result !== 'skipped'" class="latest">
        <span>{{last.playerId===room.me?'你':playerName(last.playerId)}}{{last.kind==='ask'?'问':'猜'}}「{{last.text}}」</span>
        <b :class="['answer',last.result]">{{ results[last.result] }}</b>
      </div>
      <template v-if="online<2 || offTurn">
        <h2>等朋友回来…</h2>
        <p class="muted">有玩家掉线了。重新连接后可以继续本局。</p>
      </template>
      <template v-else-if="room.pending">
        <h2>{{myTurn?'等待回答':playerName(room.turn)+' 问'}}</h2>
        <blockquote>{{room.pending.text}}</blockquote>
        <template v-if="!myTurn">
          <p class="muted">对方的词是「{{room.words[room.turn!]}}」，你怎么回答？</p>
          <div class="replies">
            <button class="btn green" :disabled="locked" @click="answer('yes')"><Check/>是</button>
            <button class="btn red" :disabled="locked" @click="answer('no')"><X/>否</button>
            <button class="btn blank" :disabled="locked" @click="answer('unsure')">不确定</button>
          </div>
        </template>
        <p v-else class="muted">其他任意一位玩家都可以回答。</p>
      </template>
      <form v-else-if="myTurn" @submit.prevent="submit">
        <h2>轮到你了！</h2>
        <div class="row switch">
          <button type="button" :class="{on:mode==='ask'}" @click="mode='ask';text=''">提问</button>
          <button type="button" :class="{on:mode==='guess'}" @click="mode='guess';text=''">猜词</button>
        </div>
        <input class="full" v-model="text" :maxlength="mode==='ask'?60:20" :aria-label="mode==='ask'?'你的问题':'你的猜测'" :placeholder="mode==='ask'?'比如，我能吃吗？':'直接输入你猜的词'" autocomplete="off"/>
        <p class="muted">{{mode==='ask'?'问一个能用「是」或「否」回答的问题。':'只填词本身，猜错会换到下一位。'}}</p>
        <button class="btn primary full" :disabled="locked || !text.trim()"><Send/>{{mode==='ask'?'发出问题':'提交答案'}}</button>
      </form>
      <template v-else>
        <h2>{{playerName(room.turn)}} 正在想…</h2>
        <div class="thinking"><MessageCircleQuestion/></div>
        <p class="muted">对方的词是「{{room.words[room.turn!]}}」。等对方提问，再帮忙回答吧！</p>
      </template>
      <button class="link pass" v-if="myTurn && online>=2" :disabled="locked" @click="send({type:'pass'})"><SkipForward/>跳过本轮</button>
    </section>
    <section class="paper side" v-else>
      <h2 class="row"><Trophy/>本局揭晓</h2>
      <p>你的词是「<strong>{{room.words[room.me]}}</strong>」</p>
      <ol v-if="room.solved.length" class="rank">
        <li v-for="id in room.solved" :key="id">{{playerName(id)}} · {{room.words[id]}}</li>
      </ol>
      <p v-else class="muted">本局提前结束，还没有人猜中。</p>
      <button v-if="host" class="btn primary full" :disabled="locked" @click="send({type:'reset'})">再来一局<ArrowRight/></button>
      <p v-else class="muted">等待房主开启下一局。</p>
    </section>
    <section v-if="!waiting" class="paper history">
      <div class="row spread">
        <h2 class="row"><CircleHelp/>问答记录</h2>
        <button class="link" :aria-pressed="ownHistory" @click="ownHistory=!ownHistory">{{ownHistory?'显示全部':'只看我的'}}</button>
      </div>
      <p class="muted" v-if="!history.length">已回答的问题和猜词结果会记在这里。</p>
      <div v-for="item in history" :key="item.id" class="log">
        <span>{{playerName(item.playerId)}}{{item.kind==='guess'?' 猜':item.kind==='ask'?' 问':''}}</span>
        <b>{{item.text||'跳过本轮'}}</b>
        <span v-if="item.result" :class="['answer',item.result]" :title="item.by ? playerName(item.by)+' 回答' : ''">{{results[item.result]}}</span>
      </div>
    </section>
  </div>
  <Modal v-if="choice" :title="choice==='leave'?'要离开房间吗？':'要提前结束吗？'" @close="choice=undefined">
    <p>{{choice==='end'?'所有人的词都会立即公开，本局将进入结算。':playing?'离开后无法再加入这一局。如果只剩一位玩家，本局会中止。':'你将离开这张桌子，返回游戏大厅。'}}</p>
    <div class="row confirm">
      <button class="btn blank" @click="choice=undefined">取消</button>
      <button class="btn red" :disabled="locked" @click="confirm">{{choice==='end'?'结束本局':'离开房间'}}</button>
    </div>
  </Modal>
</template>

<style scoped>
.room-head{margin-bottom:30px}
.table-name{gap:17px}
.tag{font-size:16px;background:var(--yellow);border:2px solid;border-radius:10px;padding:5px 12px;white-space:nowrap}
.room-grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(320px,1fr);gap:26px;align-items:start}
.room-grid section{padding:28px;min-width:0}
.room-grid h2{font-size:22px;overflow-wrap:anywhere}
.room-grid h2 small,.player small{font-size:13px;color:var(--gray);font-weight:600}
.room-grid .muted{margin:16px 0;overflow-wrap:anywhere}
.players{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-top:24px}
.player{display:flex;align-items:center;justify-content:center;flex-direction:column;gap:5px;min-width:0;border:2px solid transparent;padding:14px 4px;border-radius:16px}
.portrait{width:min(80%,76px);aspect-ratio:1;position:relative;border-radius:50%;border:2.5px solid var(--ink);display:grid;place-items:center}
.crown{position:absolute;top:-14px;left:-4px;transform:rotate(-25deg);fill:var(--yellow);width:28px;height:28px}
.player b{font-size:15px;overflow-wrap:anywhere;text-align:center}
.offline{filter:grayscale(1);opacity:.65}
.vacant{color:#817968;gap:10px;font-size:14px}
.vacant .portrait{border:2px dashed #bdb7a7;background:#f8f5ec}
.vacant:hover .portrait{background:#fff2be;border-color:var(--ink)}
.decks,.replies{display:grid;grid-template-columns:1fr 1fr;gap:11px;margin-top:20px}
.decks button{display:flex;align-items:center;justify-content:center;gap:8px;min-height:48px;border:2px solid var(--ink);border-radius:12px;background:white}
.decks button:disabled{opacity:1;cursor:default}
.decks button.selected{background:var(--mint);box-shadow:2px 2px var(--ink)}
.decks button:hover:enabled{background:var(--yellow)}
.pack-name{font-size:14px;max-width:54%;overflow-wrap:anywhere}
.during{grid-template-columns:repeat(auto-fit,minmax(116px,1fr))}
.turn{background:#fff3bd;border-color:var(--ink)}
.turn small{color:#7e4900}
.solved{background:#d5f7e8}
.card{display:grid;place-items:center;text-align:center;min-width:80%;max-width:100%;padding:4px 6px;min-height:39px;background:white;border:2px solid;border-radius:7px;box-shadow:2px 2px;font-size:17px;overflow-wrap:anywhere;transform:rotate(-3deg);margin-bottom:9px}
.hidden-card{background:var(--yellow)}
.pass{margin:18px auto 0;display:flex}
.side{overflow-wrap:anywhere}
.latest{display:flex;justify-content:space-between;align-items:center;gap:8px;border-bottom:1px dashed #cec4ae;font-size:14px;line-height:1.6;padding-bottom:12px;margin-bottom:14px}
.latest .answer{flex-shrink:0}
.side .switch{margin:16px 0}
.thinking{margin:25px 0;text-align:center}
.thinking svg{width:76px;height:76px;stroke-width:1.7;fill:var(--lilac)}
blockquote{margin:16px 0;background:#fff0b7;line-height:1.6;font-weight:700;border-radius:15px;padding:14px;font-size:20px}
.replies .btn:last-child{grid-column:1/-1}
.history{grid-column:1/-1}
.history .spread{margin-bottom:14px}
.log{display:grid;grid-template-columns:minmax(72px,20%) 1fr auto;gap:14px;align-items:center;padding:13px 0;border-top:1px dashed #c7bfae;font-size:15px;overflow-wrap:anywhere}
.log>span:first-child{color:var(--gray);font-size:14px}
.answer{border-radius:30px;text-align:center;padding:4px 11px;background:#ebe8e1;font-size:14px}
.yes,.correct{background:var(--mint)}
.no,.wrong{background:var(--coral)}
.rank{line-height:1.9;padding-left:24px;margin-bottom:24px}
.confirm{margin-top:22px}
.confirm button{flex:1}
@media(max-width:950px){.room-grid{grid-template-columns:minmax(0,1.5fr) minmax(286px,1fr);gap:20px}.players{gap:4px}.room-grid section{padding:18px}.room-grid h2{font-size:19px}.room-grid .portrait{width:min(88%,62px)}.player b,.vacant{font-size:13px}}
@media(max-width:750px){.room-grid{grid-template-columns:1fr}.room-head{margin-bottom:18px;flex-wrap:wrap}.tag{font-size:13px;padding:4px 7px}.table-name{gap:8px}.player{padding:10px 2px}.players{margin-top:13px}.during{grid-template-columns:repeat(auto-fit,minmax(76px,1fr))}.card{font-size:15px;margin-bottom:6px}.room-grid .portrait{width:min(90%,56px)}.decks{grid-template-columns:repeat(3,1fr);gap:8px;margin-top:13px}.decks button{font-size:14px;min-height:42px;gap:5px}.decks button svg{width:17px}.room-grid section{padding:16px}.room-grid .muted{margin:12px 0}.log{gap:8px}.room-grid h2{font-size:18px}.room-head h1{font-size:25px}}
</style>
