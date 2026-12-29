<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import {
  ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, EyeOff, Gamepad2, Inbox, KeyRound,
  LogOut, RefreshCw, Search, ShieldCheck, Undo2, Zap,
} from '@lucide/vue'
import { catalog, workshopGames, type PackGameId } from '../shared/catalog'
import {
  statusText, type PackDetail, type PackList, type PackStatus, type ReviewAction, type WorkshopSettings,
} from '../shared/workshop'
import Modal from './Modal.vue'
import { notify } from './socket'

const props = defineProps<{ gameId: PackGameId }>()
const emit = defineEmits<{ back: []; select: [game: PackGameId] }>()
const admin = '/api/workshop/admin'
const pass = ref<HTMLInputElement>()
const authenticated = ref(false)
const settings = ref<WorkshopSettings>()
const busy = ref(false)
const error = ref('')
const loading = ref(false)
const listError = ref('')
const filter = ref<PackStatus | 'all'>('all')
const filters = { all: '全部', ...statusText }
const query = ref('')
const page = ref(1)
const pageSize = 10
const list = ref<PackList>({ items: [], total: 0 })
const pages = computed(() => Math.max(1, Math.ceil(list.value.total / pageSize)))
const detail = ref<PackDetail>()
const live = ref<PackDetail>()
const visible = computed(() => live.value ?? detail.value)
const decision = ref<ReviewAction['action']>()
const reason = ref('')
const toggles = [
  { key: 'accepting', title: '接受新词包', icon: Inbox, hint: '关闭后，作者仍可编辑已有词包' },
  { key: 'autoApprove', title: '自动批准', icon: Zap, hint: '关闭后，新投稿需经人工审核' },
] as const
const actions = { approve: '批准发布', reject: '退回修改', hide: '下架词包' }

// Keep the credential out of reactive state, URLs, persistent storage and public requests.
let secret = ''
let scope = new AbortController()
let round = 0
let debounce = 0
function resetGame() {
  scope.abort()
  scope = new AbortController()
  round++
  window.clearTimeout(debounce)
  busy.value = loading.value = false
  settings.value = detail.value = live.value = decision.value = undefined
  query.value = reason.value = error.value = listError.value = ''
  filter.value = 'all'
  page.value = 1
  list.value = { items: [], total: 0 }
}
function logout() {
  secret = ''
  if (pass.value) pass.value.value = ''
  authenticated.value = false
  resetGame()
}
watch(() => props.gameId, () => {
  if (!authenticated.value) return logout()
  resetGame()
  loadSettings()
}, { flush: 'sync' })
window.addEventListener('pagehide', logout)
onUnmounted(() => {
  window.removeEventListener('pagehide', logout)
  logout()
})

async function request<T>(url: string, method = 'GET', body?: object): Promise<T> {
  const current = scope
  const endpoint = new URL(url, location.origin)
  endpoint.searchParams.set('gameId', props.gameId)
  const privateRequest = url.startsWith(admin + '/')
  const headers = new Headers()
  if (privateRequest) headers.set('X-Workshop-Admin', secret)
  if (body) headers.set('Content-Type', 'application/json')
  const response = await fetch(endpoint, {
    method, headers, body: body && JSON.stringify(body), cache: 'no-store', redirect: 'error',
    signal: AbortSignal.any([current.signal, AbortSignal.timeout(12000)]),
  })
  const data = await response.json()
  current.signal.throwIfAborted()
  if (!response.ok) {
    if (privateRequest && response.status === 401) {
      logout()
      error.value = '管理员口令无效，请重新输入。'
    }
    throw new Error(data.message || '请求失败，请稍后重试。')
  }
  return data
}
function explain(e: unknown) {
  return e instanceof Error && /[\u4e00-\u9fa5]/.test(e.message) ? e.message : '连接失败，请稍后重试。'
}
async function run<T>(url: string, apply: (data: T) => void, method = 'GET', body?: object) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  const current = scope
  try {
    const data = await request<T>(url, method, body)
    if (current === scope) apply(data)
  } catch (e) {
    if (current !== scope) return
    if (!authenticated.value) secret = ''
    error.value = explain(e)
  } finally {
    if (current === scope) busy.value = false
  }
}
function login() {
  const input = pass.value
  if (!input || busy.value) return
  const token = input.value.trim()
  input.value = ''
  if (!/^[!-~]{32,}$/.test(token)) {
    error.value = '口令至少 32 位，只能包含英文字母、数字和半角符号。'
    return
  }
  secret = token
  loadSettings()
}
function loadSettings() {
  void run<WorkshopSettings>(admin + '/settings', data => {
    authenticated.value = true
    settings.value = data
    void refresh()
  })
}
function toggle(key: keyof WorkshopSettings) {
  const previous = settings.value
  if (!previous) return
  const next = { ...previous, [key]: !previous[key] }
  void run<WorkshopSettings>(admin + '/settings', data => {
    settings.value = data
    notify(catalog[props.gameId].title + '的发布设置已更新')
  }, 'PUT', next)
}
async function refresh(target = page.value) {
  window.clearTimeout(debounce)
  if (!settings.value) return
  const id = ++round
  loading.value = true
  listError.value = ''
  const params = new URLSearchParams({ q: query.value.trim(), page: String(target), limit: String(pageSize) })
  if (filter.value !== 'all') params.set('status', filter.value)
  try {
    const data = await request<PackList>(admin + '/packs?' + params)
    if (id !== round) return
    if (data.items.some(item => item.gameId !== props.gameId)) throw new Error('词包与当前游戏不符，请重新加载。')
    const lastPage = Math.max(1, Math.ceil(data.total / pageSize))
    if (target > lastPage) return void refresh(lastPage)
    page.value = target
    list.value = data
  } catch (e) {
    if (id === round) listError.value = explain(e)
  } finally {
    if (id === round) loading.value = false
  }
}
function search() {
  round++
  window.clearTimeout(debounce)
  debounce = window.setTimeout(() => refresh(1), 300)
}
function openPack(id: string) {
  void run<PackDetail>(admin + '/packs/' + encodeURIComponent(id), item => {
    if (item.gameId !== props.gameId || item.id !== id) throw new Error('请刷新当前游戏的词包列表。')
    detail.value = item
    live.value = decision.value = undefined
    reason.value = ''
  })
}
function closePack() {
  if (busy.value) return
  detail.value = live.value = decision.value = undefined
  reason.value = error.value = ''
}
function compare() {
  const item = detail.value
  if (!item) return
  if (live.value) {
    live.value = undefined
    return
  }
  void run<PackDetail>('/api/workshop/packs/' + encodeURIComponent(item.id), data => {
    if (data.gameId !== props.gameId || data.id !== item.id) throw new Error('词包与当前游戏不符，请重新加载。')
    live.value = data
  })
}
function review() {
  const item = detail.value
  const action = decision.value
  if (!item || item.gameId !== props.gameId || !action || live.value || (action === 'reject' && !reason.value.trim())) return
  const body: ReviewAction = { action, revision: item.revision }
  if (action !== 'approve' && reason.value.trim()) body.reason = reason.value.trim()
  void run(admin + '/packs/' + encodeURIComponent(item.id), () => {
    notify({ approve: '词包已发布', reject: '词包已退回', hide: '词包已下架' }[action])
    detail.value = decision.value = undefined
    reason.value = ''
    void refresh()
  }, 'POST', body)
}
</script>

<template>
  <main class="shell">
    <div class="row spread">
      <button class="link" @click="logout(); emit('back')"><ArrowLeft/>返回创意工坊</button>
      <button v-if="authenticated" class="link" @click="logout"><LogOut/>退出管理</button>
    </div>
    <form v-if="!authenticated" class="paper access" autocomplete="off" @submit.prevent="login">
      <span class="tape"></span>
      <ShieldCheck class="shield" aria-hidden="true"/>
      <h1>发布管理</h1>
      <p class="muted">登录后管理「{{catalog[gameId].title}}」的投稿与发布。</p>
      <label for="admin-pass">管理员口令</label>
      <div class="field"><KeyRound/>
        <input id="admin-pass" ref="pass" type="password" required autocomplete="off" placeholder="请输入管理员口令" :disabled="busy"/>
      </div>
      <p v-if="error" role="alert">{{error}}</p>
      <button class="btn primary full" :disabled="busy">{{busy?'验证中…':'进入管理面板'}}<ArrowRight/></button>
      <p class="muted">口令仅在当前页面使用，刷新或退出后需重新输入。</p>
    </form>
    <template v-else>
      <div class="row heading">
        <h1>发布管理</h1>
        <div v-if="workshopGames.length > 1" class="row switch games" role="group" aria-label="切换管理的游戏">
          <button v-for="game in workshopGames" :key="game" :aria-pressed="gameId===game"
            :class="{on:gameId===game}" :disabled="busy && !!settings" @click="emit('select', game)">
            {{catalog[game].title}}
          </button>
        </div>
        <span v-else class="row game"><Gamepad2 aria-hidden="true"/>{{catalog[gameId].title}}</span>
      </div>
      <p v-if="!settings && busy" role="status">正在读取「{{catalog[gameId].title}}」的发布设置…</p>
      <p v-else-if="!settings" role="alert">{{error}}<button class="link" @click="loadSettings">重试</button></p>
    </template>
    <template v-if="settings">
      <section class="paper options" :aria-label="catalog[gameId].title+'的发布设置'">
        <button v-for="t in toggles" :key="t.key" role="switch" :aria-label="t.title" :aria-checked="settings[t.key]"
          :disabled="busy" @click="toggle(t.key)">
          <span class="tile"><component :is="t.icon"/></span>
          <span><strong>{{t.title}}</strong><span class="muted">{{t.hint}}</span></span>
          <span class="track" aria-hidden="true"><i/></span>
        </button>
      </section>
      <div class="row spread tools">
        <div class="row switch" aria-label="按发布状态筛选" role="group">
          <button v-for="(label,status) in filters" :key="status" :aria-pressed="filter===status"
            :class="{on:filter===status}" @click="filter=status; refresh(1)">{{label}}</button>
        </div>
        <div class="field">
          <Search/><input type="search" v-model="query" placeholder="搜索词包或作者" aria-label="搜索词包或作者"
            maxlength="80" @input="search" @keydown.enter.prevent="refresh(1)"/>
          <button class="icon-btn" aria-label="刷新列表" :disabled="loading" @click="refresh()"><RefreshCw/></button>
        </div>
      </div>
      <p v-if="error && !detail" role="alert">{{error}}</p>
      <section class="paper queue" aria-label="词包列表" :aria-busy="loading">
        <p v-if="loading" class="empty" role="status">正在读取词包…</p>
        <div v-else-if="listError" class="empty" role="alert">{{listError}}<button class="link" @click="refresh()">重试</button></div>
        <div v-else-if="!list.items.length" class="empty"><Inbox/>
          {{query ? '没有找到匹配的词包' : filter==='pending' ? '暂时没有待审核的词包' : '这里还没有词包'}}
          <button v-if="query" class="link" @click="query=''; refresh(1)">清除搜索</button>
        </div>
        <template v-else>
          <button v-for="item in list.items" :key="item.id" class="entry-row" :disabled="busy" @click="openPack(item.id)">
            <span class="info">
              <strong>{{item.title}}</strong>
              <span class="muted">{{catalog[item.gameId].title}} · {{item.author}} · {{item.count}} 词</span>
            </span>
            <span class="muted time">{{new Date(item.updatedAt).toLocaleString('zh-CN', {dateStyle:'short',timeStyle:'short'})}}</span>
            <span v-if="item.status" class="badge" :class="item.status">{{statusText[item.status]}}</span>
            <ChevronRight/>
          </button>
          <footer class="row spread">
            <span class="muted">共 {{list.total}} 个词包</span>
            <div v-if="pages>1" class="row">
              <button class="icon-btn" aria-label="上一页" :disabled="page===1" @click="refresh(page-1)"><ChevronLeft/></button>
              {{page}} / {{pages}}
              <button class="icon-btn" aria-label="下一页" :disabled="page===pages" @click="refresh(page+1)"><ChevronRight/></button>
            </div>
          </footer>
        </template>
      </section>
    </template>

    <Modal v-if="detail && visible" :title="visible.title" @close="closePack">
      <div class="row spread">
        <span class="muted">{{catalog[visible.gameId].title}} · {{visible.author}} · {{visible.count}} 词</span>
        <span v-if="live" class="badge published">当前公开版</span>
        <span v-else-if="detail.status" class="badge" :class="detail.status">{{statusText[detail.status]}}</span>
      </div>
      <p class="intro" v-if="visible.description">{{visible.description}}</p>
      <div class="words" tabindex="0" aria-label="全部词条">
        <span v-for="word in visible.words" :key="word">{{word}}</span>
      </div>
      <p class="feedback" v-if="!live && detail.reason">处理原因 · {{detail.reason}}</p>
      <div v-if="detail.publishedRevision != null && detail.status !== 'published' && !decision" class="compare">
        <p class="muted">{{live ? '这是玩家在工坊看到的版本。请返回最新投稿进行审核。' : '旧版仍在工坊公开，批准后会替换旧版。'}}</p>
        <button class="link" :disabled="busy" @click="compare">{{live?'返回最新投稿':'查看当前公开版'}}<ArrowRight/></button>
      </div>
      <div v-if="error" role="alert">{{error}}
        <button class="link" :disabled="busy" @click="openPack(detail.id)">重新读取词包</button>
      </div>
      <form v-if="decision" @submit.prevent="review">
        <p v-if="decision==='approve'">确认将这份词包发布到「{{catalog[gameId].title}}」的创意工坊吗？</p>
        <template v-else>
          <p class="muted" v-if="decision==='hide'">下架后，玩家将无法在工坊查看或选用这份词包。</p>
          <p class="muted" v-else-if="detail.publishedRevision != null">本次只退回最新投稿，旧版继续公开。</p>
          <label for="review-reason">{{decision==='reject'?'退回原因':'下架原因（选填）'}}</label>
          <input id="review-reason" v-model="reason" :required="decision==='reject'" maxlength="120" :disabled="busy" placeholder="给作者的说明，最多 120 字"/>
        </template>
        <div class="row actions">
          <button type="button" class="btn blank" :disabled="busy" @click="decision=undefined; reason=''">取消</button>
          <button class="btn" :class="decision==='approve'?'green':'red'" :disabled="busy || (decision==='reject'&&!reason.trim())">
            {{busy?'处理中…':'确认'+actions[decision]}}
          </button>
        </div>
      </form>
      <div v-else-if="!live" class="row actions">
        <button v-if="detail.publishedRevision != null" class="btn red" :disabled="busy" @click="decision='hide'"><EyeOff/>下架</button>
        <button v-if="detail.status==='pending'" class="btn blank" :disabled="busy" @click="decision='reject'"><Undo2/>退回</button>
        <button v-if="detail.status!=='published'" class="btn green" :disabled="busy" @click="decision='approve'">
          <Check/>{{detail.status==='hidden'?'重新发布':'批准发布'}}
        </button>
      </div>
    </Modal>
  </main>
</template>

<style scoped>
.heading{margin:10px 0 25px;flex-wrap:wrap;gap:14px}
.games{max-width:100%;flex-wrap:wrap}
.game{gap:7px;border:2px solid;background:var(--mint);border-radius:30px;padding:5px 13px;font-weight:800}
.access{position:relative;max-width:460px;margin:clamp(40px,8vh,90px) auto;padding:36px;text-align:center}
.access h1{font-size:30px;margin:10px 0 8px}
.access .shield{width:74px;height:74px;stroke-width:1.9;fill:var(--mint);transform:rotate(-8deg);filter:drop-shadow(3px 3px var(--ink));margin:auto}
.access label{text-align:left;margin-top:28px}
.access .btn{margin:24px 0 18px}
.field{padding-left:14px}
[role=alert]{color:#9b2727;background:#ffe4dc;border-radius:11px;margin:12px 0;padding:10px 14px;font-size:14px}
.options{display:grid;grid-template-columns:1fr 1fr;margin-bottom:34px;padding:20px 0}
.options button{display:flex;align-items:center;gap:16px;text-align:left;padding:5px 25px}
.options button+button{border-left:2px dashed #d9d0bc}
.tile{display:grid;place-items:center;width:46px;height:46px;flex-shrink:0;border:2px solid;border-radius:14px;background:var(--lilac);transform:rotate(-5deg)}
.options button+button .tile{background:var(--yellow)}
.options strong,.entry-row strong{font-size:18px;font-weight:850;display:block}
.track{flex-shrink:0;margin-left:auto;border:2px solid;border-radius:50px;width:50px;background:#e5e3df;padding:3px}
.track i{display:block;border:2px solid;border-radius:50%;background:white;width:21px;height:21px;transition:transform .15s}
[aria-checked=true] .track{background:var(--mint)}
[aria-checked=true] i{transform:translateX(19px)}
.tools{margin-bottom:20px}
.tools .field{width:min(340px,42%)}
.tools input{height:43px;font-size:15px;font-weight:500}
.tools .switch button{padding-inline:12px}
.queue{overflow:hidden}
.empty{margin:0;padding:60px 20px}
.entry-row{width:100%;display:grid;grid-template-columns:1fr auto auto auto;align-items:center;gap:24px;padding:17px 25px;text-align:left;border-bottom:1px dashed #cbbfa6}
.entry-row:hover{background:#fff4cc}
.info,.intro,.words span,.feedback{overflow-wrap:anywhere}
.badge{display:inline-block;background:#eae5da;border-radius:30px;padding:5px 12px;font-size:13px;font-weight:750;white-space:nowrap}
.pending{background:#ffdf7f}.published{background:#a2edcd}.rejected{background:#ffb9ad}
footer{padding:12px 25px}
.intro{margin-top:10px}
.words{display:flex;flex-wrap:wrap;gap:7px;max-height:28dvh;overflow:auto;margin:18px 0;padding:3px 0}
.words span{font-weight:600;background:#fff0b9;border-radius:9px;padding:6px 12px}
.feedback,.compare{margin:14px 0;padding:12px 15px;background:#f4f1e7;border-radius:12px;font-size:14px}
.actions{margin-top:22px;flex-wrap:wrap;gap:14px}
.actions .btn{flex:1;padding-inline:12px;font-size:16px;gap:6px}
@media(max-width:890px){
  .tools{flex-direction:column;align-items:stretch}
  .tools .field{width:100%}
  .options button{gap:12px;padding-inline:15px}
  .options button .tile{display:none}
}
@media(max-width:640px){
  .access{padding:28px 20px}
  .options{grid-template-columns:1fr;padding:4px 16px;margin-bottom:24px}
  .options button{padding:15px 0}
  .options button+button{border:0;border-top:1px dashed #cbbfa6}
  .tools .switch button{font-size:13px;padding-inline:2px}
  .entry-row{padding:14px;gap:10px;grid-template-columns:1fr auto auto}
  .entry-row strong{font-size:16px}
  .time{display:none}
  .muted{font-size:13px}
  .badge{padding:4px 8px}
  footer{padding:11px 14px}
  .actions .btn{font-size:15px}
}
</style>
