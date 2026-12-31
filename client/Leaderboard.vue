<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { RefreshCw, Trophy, Upload } from '@lucide/vue'
import { catalog, type RankedGameId } from '../shared/catalog'
import { better, leaderboardSize, type Leaderboard } from '../shared/leaderboard'
import { LeaderboardError, requestBoard } from './leaderboard'
import { profile } from './profile'
import Avatar from './Avatar.vue'

const props = defineProps<{ gameId: RankedGameId; attempt?: { score: number; result: unknown } }>()
const settings = catalog[props.gameId].leaderboard
const board = shallowRef<Leaderboard>()
const me = computed(() => board.value?.me)
const canPost = computed(() => props.attempt && (!me.value || better(settings.order, props.attempt.score, me.value.score)))
const pending = ref(false)
const removing = ref(false)
const error = ref('')
const message = ref('')
const list = ref<HTMLElement>()

function format(score: number) {
  return score.toLocaleString() + ' ' + settings.unit
}

async function update(method: 'GET' | 'POST' | 'DELETE') {
  pending.value = true
  error.value = message.value = ''
  const data = method === 'POST' && profile.value ? { ...profile.value, result: props.attempt?.result } : undefined
  try {
    board.value = await requestBoard(props.gameId, method, data)
    if (method === 'POST') message.value = '已上榜'
    if (method === 'DELETE') message.value = '已撤下成绩'
    if (list.value) list.value.scrollTop = 0
  } catch (e) {
    error.value = e instanceof LeaderboardError ? e.message : '暂时连不上排行榜，请重试'
  } finally {
    pending.value = removing.value = false
  }
}
onMounted(() => update('GET'))
</script>

<template>
  <div class="standings" :aria-busy="pending">
    <div v-if="error" role="alert" class="row spread warning">
      {{error}}<button class="link" :disabled="pending" @click="update('GET')"><RefreshCw/>重新加载</button>
    </div>
    <p v-else-if="!board" role="status" class="placeholder">正在加载排行榜…</p>
    <template v-if="board">
      <p v-if="message && !me" role="status" class="muted">{{message}}</p>
      <div v-if="removing" class="personal confirm">
        <strong>撤下你在本游戏的成绩？</strong>
        <div class="row">
          <button class="link" :disabled="pending" @click="removing=false">取消</button>
          <button class="btn red" :disabled="pending" @click="update('DELETE')">确认撤下</button>
        </div>
      </div>
      <div v-else-if="attempt && canPost" class="personal submit">
        <div>
          <strong>本局 {{format(attempt.score)}}</strong>
          <p v-if="me">榜上最佳 {{format(me.score)}} · 第 {{me.rank.toLocaleString()}} 名</p>
          <p>提交后公开昵称、头像和成绩</p>
        </div>
        <button class="btn primary" :disabled="pending" @click="update('POST')"><Upload/>提交成绩</button>
      </div>
      <div v-else-if="me" class="personal" role="status">
        <div>
          <strong>{{message || '我的排名'}} · 第 {{me.rank.toLocaleString()}} 名</strong>
          <p v-if="attempt && attempt.score!==me.score">本局 {{format(attempt.score)}}，已保留最佳成绩</p>
        </div>
        <b>{{format(me.score)}}</b>
        <button class="link" :disabled="pending" aria-label="撤下我的成绩" @click="removing=true">撤下</button>
      </div>
      <div v-if="board.entries.length" class="row spread caption">
        <span>个人最佳 · 前 {{leaderboardSize}} 位 · 同分并列</span>
        <button class="icon-btn" title="刷新" aria-label="刷新排行榜" :disabled="pending" @click="update('GET')"><RefreshCw/></button>
      </div>
      <ol v-if="board.entries.length" ref="list" aria-label="公开排名" tabindex="0">
        <li v-for="(entry,index) in board.entries" :key="index" :class="{mine:entry.mine}">
          <span class="rank" :data-rank="entry.rank" :aria-label="'第 '+entry.rank+' 名'">{{entry.rank}}</span>
          <Avatar :index="entry.avatar"/>
          <div class="row player"><bdi>{{entry.name}}</bdi><small v-if="entry.mine">我</small></div>
          <b>{{format(entry.score)}}</b>
        </li>
      </ol>
      <div v-else class="placeholder">
        <Trophy/>
        <strong>还没有人上榜</strong>
        <span v-if="canPost">来拿下第一名吧！</span>
        <button v-else class="link" :disabled="pending" @click="update('GET')"><RefreshCw/>刷新排行榜</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.standings {font-variant-numeric:tabular-nums;container-type:inline-size}
.personal,.warning {padding:13px 15px;border-radius:14px;background:#d6f6ea;margin-bottom:10px;display:flex;align-items:center;gap:10px}
.personal {border:2px solid var(--ink)}
.personal strong {font-weight:900}
.personal>div:first-child {margin-right:auto}
.personal p {font-size:13px;font-weight:600;color:#4f5249}
.personal b {white-space:nowrap}
.personal .link {font-size:13px;color:#635452}
.personal .btn {font-size:15px;gap:5px;height:40px;padding:0 12px;border-width:2px;border-radius:11px;box-shadow:2px 3px}
.personal .btn svg {width:17px}
.confirm {justify-content:space-between}
.submit {background:#fff0bd}
.confirm,.warning {background:#ffe3de}
.warning {font-size:14px}
.caption {font-size:13px;color:var(--gray);padding:0 1px 6px}
.caption svg {width:17px;height:17px}
ol {
  --row-height:62px;padding:0;list-style:none;margin:0;overflow:auto;
  max-height:min(52dvh,496px);max-height:round(down,min(52dvh,496px),var(--row-height));
}
li {display:grid;grid-template-columns:36px 40px 1fr auto;align-items:center;gap:10px;min-height:var(--row-height);padding:10px 9px;font-weight:850}
li+li {border-top:2px dashed #e2dccc}
.player {min-width:0;gap:6px}
bdi {white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.rank {display:grid;place-items:center;width:32px;height:32px;color:var(--gray);font-weight:950}
.rank:is([data-rank="1"],[data-rank="2"],[data-rank="3"]) {
  color:var(--ink);border:2px solid;border-radius:50%;background:var(--yellow);box-shadow:1px 2px;transform:rotate(-8deg)
}
.rank[data-rank="2"] {background:#dce7f6}
.rank[data-rank="3"] {background:#ffb68b}
.avatar {border-radius:50%;border:2px solid;width:100%}
li b {font-size:18px;font-weight:950}
.mine {background:#dcf7ed;border-radius:13px}
.mine small {background:var(--mint);border-radius:6px;padding:0 5px;font-size:12px;flex:none}
.placeholder {display:grid;justify-items:center;gap:6px;padding:44px 0;color:var(--gray);font-size:14px;text-align:center}
.placeholder strong {font-size:21px;color:var(--ink);font-weight:900}
.placeholder svg {width:52px;height:52px;fill:var(--yellow);color:var(--ink);transform:rotate(-9deg);margin-bottom:10px}
@container(max-width:400px) {
  ol {--row-height:52px}
  li {grid-template-columns:26px 32px 1fr auto;gap:7px;padding:9px 4px;font-size:14px}
  li b {font-size:15px}
  .rank {width:25px;height:25px}
  .personal {gap:6px;padding:10px;font-size:14px;flex-wrap:wrap}
  .personal .btn {font-size:14px;height:36px;padding:0 9px}
  .personal p,.caption {font-size:12px}
  .submit>div {display:contents}
  .submit p {order:1;flex-basis:100%}
  .submit .btn {margin-left:auto}
  .submit .btn svg {display:none}
  .placeholder {padding:26px 0}
}
</style>
