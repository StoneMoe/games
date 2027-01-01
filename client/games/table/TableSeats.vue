<script setup lang="ts">
import { computed } from 'vue'
import { AudioLines, Coins, MessageCircleMore, Trophy, WifiOff, X } from '@lucide/vue'
import type { Player, RoomView } from '../../../shared/protocol'
import Avatar from '../../Avatar.vue'
import { gains, seatNote } from './layout'

const props = defineProps<{
  room: RoomView
  players: Player[]
  guess?: RoomView<'headwords'>['lastGuess']
  speaking: ReadonlySet<string>
}>()
const emit = defineEmits<{ look: [id: string] }>()
const seats = computed(() => props.players.map(entry))

function entry(p: Player) {
  const room = props.room
  const rank = room.gameId === 'headwords' ? room.solved.indexOf(p.id) + 1 : 0
  const seat = room.gameId === 'holdem' ? room.seats.find(s => s.id === p.id) : undefined
  const won = room.gameId === 'holdem' && room.phase === 'finished' && gains(room, p.id) > 0
  const position = room.gameId === 'holdem' && room.phase === 'playing' ? pokerPosition(room, p.id) : ''
  const note = room.gameId === 'holdem' && seat ? seatNote(room, seat) : ''
  const label = [
    p.name, p.id === room.me && '我', p.id === room.host && '房主',
    !p.online && '离线', props.speaking.has(p.id) && '正在说话',
    rank && '第 ' + rank + ' 名', p.id === room.turn && '当前回合',
    position, seat && seat.stack + ' 筹码', note, p.id === room.me ? '视角回正' : '看向该玩家',
  ].filter(Boolean).join(' · ')
  return { p, rank, seat, position, won, label }
}

function pokerPosition(room: RoomView<'holdem'>, id: string) {
  if (room.dealer === id) return '庄家'
  if (room.street !== 'preflop') return ''
  if (room.sb === id) return '小盲'
  return room.bb === id ? '大盲' : ''
}
</script>

<template>
  <TransitionGroup tag="aside" :aria-label="room.gameId==='headwords'?'座位与排名':'座位与筹码'" name="seat" class="table-seats" :style="{'--seats':players.length}">
    <button v-for="{p,rank,seat,position,won,label} in seats" :key="p.id" type="button" class="seat"
      :class="{mine:p.id===room.me, playing:p.id===room.turn, placed:rank, won, offline:!p.online,
        inactive:seat && (seat.status==='folded'||seat.status==='out')}"
      :aria-label="label" :title="label" :aria-current="p.id===room.turn" @click="emit('look',p.id)">
      <Avatar :index="p.avatar"/>
      <span class="identity">
        <bdi>{{p.name}}</bdi>
        <small v-if="seat" class="stack">
          <span v-if="seat.status==='folded'">弃牌</span>
          <span v-else-if="seat.status==='out'">旁观</span>
          <span v-else-if="seat.status==='allin' && room.phase==='playing'">全下</span>
          <template v-else><Coins/>{{seat.stack.toLocaleString()}}</template>
        </small>
      </span>
      <small v-if="p.id===room.me" class="me">我</small>
      <span v-if="rank" class="medal" :data-rank="rank">{{rank}}</span>
      <Trophy v-else-if="won" class="winner"/>
      <WifiOff v-else-if="!p.online" class="away"/>
      <small v-else-if="position" class="position">{{position}}</small>
      <MessageCircleMore v-else-if="room.gameId==='headwords' && p.id===room.turn" class="asking"/>
      <span v-if="guess?.playerId===p.id && !guess.correct" :key="guess.id" class="miss" aria-label="没猜中"><X/></span>
      <AudioLines v-if="speaking.has(p.id)" class="speaking"/>
    </button>
  </TransitionGroup>
</template>

<style scoped>
.table-seats {
  position:absolute;left:var(--side);top:50%;transform:translateY(-50%);
  display:flex;align-items:flex-start;flex-direction:column;gap:clamp(5px,1vh,11px);
  --badge:clamp(28px,4.5vh,40px);--width:calc(156px - var(--side));
}
@media(min-width:1200px){.table-seats{--width:calc(184px - var(--side))}}
@media(min-width:1480px){.table-seats{--width:calc(214px - var(--side))}}
.seat {
  display:flex;align-items:center;gap:9px;position:relative;
  background:linear-gradient(100deg,#442c23f2,#422e28d9);color:#fff0d6;border-radius:30px;
  border:1px solid #ffdb9e69;box-shadow:0 3px 7px #3a211638,inset 0 1px #f9c98629;
  padding:4px 12px 4px 5px;width:var(--width);font-size:clamp(14px,1.16vw,17px);
  transition:width .36s cubic-bezier(.2,.75,.2,1),color .25s,box-shadow .2s;
}
.seat-move {transition:transform .52s cubic-bezier(.22,.76,.23,1),width .36s ease}
.seat-enter-active {transition:opacity .23s,transform .3s}
.seat-enter-from {opacity:0;transform:translateX(-16px)}
.avatar {width:var(--badge);height:var(--badge);border-radius:50%;flex:none}
.identity {min-width:0;text-align:left}
.seat bdi {display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.stack {display:flex;align-items:center;gap:4px;font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap}
.stack .lucide {width:13px;height:13px}
.night .seat {background:linear-gradient(100deg,#123b35f7,#112623ed);line-height:1.25}
.position {position:absolute;bottom:-2px;right:-5px;font-size:11px;line-height:1.4;border-radius:6px;padding:1px 3px;background:#ffdc98;color:#55311e}
.playing .position {color:#fff3d9;background:#654221}
.night .seat:not(.playing) .stack {color:var(--brass)}
.night .seat.inactive {background:#172a29df;color:#d2c8b6}
.inactive .avatar {filter:grayscale(1);opacity:.65}
.night .seat.won {border-color:#ffda89;box-shadow:0 0 10px #efac554d,inset 0 0 0 2px #f4c67736}
.winner {margin-left:auto;color:#ffe8a2;fill:#d88e34}
.seat.mine .avatar {box-shadow:0 0 0 2px #6ed4bf}
.me {position:absolute;left:-3px;bottom:-2px;font-size:11px;padding:1px 4px;line-height:1.4;border-radius:8px;color:#174d43;background:#a3e4cd}
.seat.playing {width:calc(var(--width) + 25px);background:linear-gradient(110deg,#ffe2a5,#efb462);border-color:#ffdc92;color:#573121;box-shadow:0 3px #9e5633,0 6px 15px #38190747,inset 0 1px #fff2cf}
.asking,.away,.medal {margin-left:auto;flex:none}
.away.lucide {width:16px}
.offline .avatar,.offline bdi {opacity:.65}
.seat.placed {z-index:1;background:linear-gradient(100deg,#24554cf5,#274a3fea);color:#fff0d1}
.medal {
  display:grid;place-items:center;border-radius:50%;width:24px;height:24px;font-size:14px;
  font-weight:900;background:#a9d8bd;color:#204d3f;box-shadow:inset 0 0 0 2px #fffae481,0 2px #2d1d1c88;
}
.medal[data-rank="1"] {background:linear-gradient(#ffe69b,#f2ae4c);color:#6b391b}
.medal[data-rank="2"] {background:linear-gradient(#eef0e8,#b8ccd7);color:#3b505e}
.medal[data-rank="3"] {background:linear-gradient(#f9c293,#ca8865);color:#582e24}
.miss {position:absolute;display:grid;place-items:center;left:5px;width:var(--badge);height:var(--badge);border-radius:50%;background:#a24c3a;color:#ffe4cc;animation:miss 1.4s both;pointer-events:none}
.miss .lucide {width:70%;stroke-width:3.5}
.speaking.lucide {position:absolute;left:calc(var(--badge) - 6px);top:-3px;width:18px;height:18px;
  border-radius:50%;padding:2px;background:#86f5cc;color:#12372c;box-shadow:0 0 0 1px #174d43;stroke-width:3}
@keyframes miss {0%,100%{opacity:0} 12%,76%{opacity:1}}
@media(hover:hover) {.seat:hover{border-color:#ffe7b0;box-shadow:0 0 0 2px #ffe7b073}}
/* 竖屏横排，矮横屏只留一列头像，让桌上的牌和操作都可点。 */
@media(max-width:959px),(max-height:539px),(max-aspect-ratio:6/5) {
  .table-seats {--badge:min(36px,calc((100vw - 42px) / var(--seats) - 8px));inset:calc(max(12px,2.8vh,env(safe-area-inset-top)) + 53px) 0 auto;
    transform:none;gap:4px;align-items:center;flex-direction:row;justify-content:center}
  .seat,.seat.playing {padding:3px;width:calc(var(--badge) + 8px);border-radius:50%}
  .seat.playing {box-shadow:0 0 0 2px #ffd379,0 4px 7px #45231080}
  .seat.playing:before {content:'';position:absolute;left:50%;top:calc(100% + 6px);border:6px solid transparent;border-top:7px solid #ffd379;transform:translateX(-50%)}
  .identity,.asking {display:none}
  .position {bottom:-4px;right:-3px;font-size:10px;line-height:1.3}
  .me {top:-4px;bottom:auto;font-size:10px;padding:1px 3px}
  .medal,.away.lucide,.winner.lucide {position:absolute;right:-3px;bottom:-4px;width:18px;height:18px;font-size:11px}
  .away.lucide,.winner.lucide {padding:2px;border-radius:50%;background:#533930;color:#ffebba}
  .miss {left:3px}
  .speaking.lucide {left:auto;right:-2px;width:15px;height:15px}
}
@media(max-height:659px) and (orientation:portrait) {
  .table-seats {--badge:min(28px,calc((100vw - 42px) / var(--seats) - 8px));top:calc(max(12px,2.8vh,env(safe-area-inset-top)) + 46px)}
}
@media(orientation:landscape) and ((max-height:539px) or (max-width:959px) or (max-aspect-ratio:6/5)) {
  .table-seats {inset:calc(max(7px,env(safe-area-inset-top)) + 49px) auto max(10px,env(safe-area-inset-bottom)) var(--side);flex-direction:column;
    --badge:min(32px,calc((100dvh - 65px - env(safe-area-inset-bottom)) / var(--seats) - 12px))}
  .seat.playing:before {left:calc(100% + 6px);top:50%;transform:translateY(-50%);border-color:transparent;border-left-color:#ffd379}
}
</style>
