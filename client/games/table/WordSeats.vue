<script setup lang="ts">
import { MessageCircleMore, WifiOff, X } from '@lucide/vue'
import type { Player, RoomView } from '../../../shared/protocol'
import Avatar from '../../Avatar.vue'

const props = defineProps<{ room: RoomView<'headwords'>; players: Player[]; guess: RoomView<'headwords'>['lastGuess'] }>()
const emit = defineEmits<{ look: [id: string] }>()
const place = (id: string) => props.room.solved.indexOf(id) + 1

function label(p: Player) {
  const rank = place(p.id)
  return [
    p.name, p.id === props.room.me && '我', p.id === props.room.host && '房主',
    !p.online && '离线', rank && '第 ' + rank + ' 名', props.room.turn === p.id && '当前回合',
  ].filter(Boolean).join(' · ')
}
</script>

<template>
  <TransitionGroup tag="aside" aria-label="座位与排名" name="seat" class="word-seats" :style="{'--seats':players.length}">
    <button v-for="p in players" :key="p.id" type="button" class="seat"
      :class="{mine:p.id===room.me, playing:p.id===room.turn, placed:place(p.id), offline:!p.online}"
      :aria-label="label(p)" :title="label(p)" :aria-current="p.id===room.turn" @click="emit('look',p.id)">
      <Avatar :index="p.avatar"/>
      <bdi>{{p.name}}</bdi>
      <small v-if="p.id===room.me" class="me">我</small>
      <span v-if="place(p.id)" class="medal" :data-rank="place(p.id)">{{place(p.id)}}</span>
      <WifiOff v-else-if="!p.online" class="away"/>
      <MessageCircleMore v-else-if="p.id===room.turn" class="asking"/>
      <span v-if="guess?.playerId===p.id && !guess.correct" :key="guess.id" class="miss" aria-label="没猜中"><X/></span>
    </button>
  </TransitionGroup>
</template>

<style scoped>
.word-seats {
  position:absolute;left:var(--side);top:46%;transform:translateY(-50%);
  display:flex;align-items:flex-start;flex-direction:column;gap:clamp(5px,1vh,11px);
  --badge:clamp(28px,4.5vh,40px);--width:calc(var(--rail) - var(--side) - 28px);
}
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
.seat bdi {white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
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
@keyframes miss {0%,100%{opacity:0} 12%,76%{opacity:1}}
@media(hover:hover) {.seat:hover{border-color:#ffe7b0;box-shadow:0 0 0 2px #ffe7b073}}
/* 竖屏把队列横排在窗边，矮屏则保留一列头像，让词牌和猜词本都可点。 */
@media(max-width:959px),(max-height:539px),(max-aspect-ratio:6/5) {
  .word-seats {--badge:min(36px,calc((100vw - 42px) / var(--seats) - 8px));inset:calc(max(12px,2.8vh,env(safe-area-inset-top)) + 53px) 0 auto;
    transform:none;gap:4px;align-items:center;flex-direction:row;justify-content:center}
  .seat,.seat.playing {padding:3px;width:calc(var(--badge) + 8px);border-radius:50%}
  .seat.playing {box-shadow:0 0 0 2px #ffd379,0 4px 7px #45231080}
  .seat.playing:before {content:'';position:absolute;left:50%;top:calc(100% + 6px);border:6px solid transparent;border-top:7px solid #ffd379;transform:translateX(-50%)}
  .seat bdi,.asking {display:none}
  .me {top:-4px;bottom:auto;font-size:10px;padding:1px 3px}
  .medal,.away.lucide {position:absolute;right:-3px;bottom:-4px;width:18px;height:18px;font-size:11px}
  .away.lucide {padding:2px;border-radius:50%;background:#533930;color:#ffebba}
  .miss {left:3px}
}
@media(max-height:659px) and (orientation:portrait) {
  .word-seats {--badge:min(28px,calc((100vw - 42px) / var(--seats) - 8px));top:calc(max(12px,2.8vh,env(safe-area-inset-top)) + 46px)}
}
@media(orientation:landscape) and ((max-height:539px) or (max-width:959px) or (max-aspect-ratio:6/5)) {
  .word-seats {inset:calc(max(7px,env(safe-area-inset-top)) + 49px) auto max(10px,env(safe-area-inset-bottom)) var(--side);flex-direction:column;
    --badge:min(32px,calc((100dvh - 65px - env(safe-area-inset-bottom)) / var(--seats) - 12px))}
  .seat.playing:before {left:calc(100% + 6px);top:50%;transform:translateY(-50%);border-color:transparent;border-left-color:#ffd379}
}
</style>
