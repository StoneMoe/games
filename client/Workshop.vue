<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, Pencil, Plus, RefreshCw, ShieldCheck, Trash2, WandSparkles, X } from '@lucide/vue'
import { catalog, type PackGameId } from '../shared/catalog'
import { limits, statusText, type PackChoice, type PackDetail, type PackInput, type WorkshopSettings } from '../shared/workshop'
import { uuid, notify } from './socket'
import { usePackList, workshopRequest } from './wordPacks'
import Modal from './Modal.vue'
import PackShelf from './PackShelf.vue'
import PackPreview from './PackPreview.vue'

const props = defineProps<{ gameId: PackGameId; playerName: string; packId: string }>()
const emit = defineEmits<{ back: []; use: [pack: PackChoice]; publish: []; closePack: [] }>()
const key = authorKey()
function authorKey() {
  const stored = localStorage.getItem('workshop.author')
  if (stored) return stored
  const key = uuid()
  localStorage.setItem('workshop.author', key)
  return key
}
function api<T>(path: string, method='GET', data?: object) {
  return workshopRequest<T>(props.gameId, path, {
    method, body: data && JSON.stringify(data),
    headers: {
      ...(path.startsWith('/packs') ? { Authorization: 'Bearer ' + key } : {}),
      ...(data ? { 'Content-Type': 'application/json' } : {}),
    },
  })
}
const mine = ref(false)
const packs = usePackList(9, params => {
  if (mine.value) params.set('mine', '1')
  return api('/packs?' + params)
})
watch(mine, packs.reset)
const { search, page, list, refresh } = packs
const detail = ref<PackDetail>()
const editing = ref(false)
const deleting = ref(false)
const busy = ref(false)
const policy = ref<WorkshopSettings>()
const policyError = ref('')
const isLive = computed(() => !!detail.value && (!detail.value.status || detail.value.status === 'published'))
const paused = computed(() => !detail.value && !policy.value?.accepting)
const reviewRequired = computed(() => !policy.value?.autoApprove || detail.value?.manualOnly)
let policyRound = 0
async function readPolicy() {
  const current = ++policyRound
  try {
    const result = await api<WorkshopSettings>('/settings')
    if (current !== policyRound) return
    policy.value = result
    policyError.value = ''
  } catch(e) {
    if (current !== policyRound) return
    policy.value = undefined
    policyError.value = (e as Error).message
  }
}
function reload() {
  void readPolicy()
  if (!editing.value && !detail.value) void refresh()
}
onMounted(() => {
  void readPolicy()
  window.addEventListener('focus', reload)
  if (props.packId) void preview(props.packId)
})
onUnmounted(() => {
  policyRound++
  window.removeEventListener('focus', reload)
})
async function preview(id: string, latest=false) {
  if (busy.value) return
  busy.value = true
  try {
    detail.value = await api<PackDetail>('/packs/'+ encodeURIComponent(id) + (latest ? '?mine=1' : ''))
    if (latest && mine.value) {
      const index = list.value.items.findIndex(item => item.id === id)
      if (index !== -1) list.value.items[index] = detail.value
    }
    deleting.value = false
  } catch(e) {
    notify((e as Error).message)
    if (props.packId && !detail.value) emit('closePack')
  }
  finally { busy.value = false }
}
function close() {
  if (!busy.value) clearDetail()
}
function clearDetail() {
  detail.value = undefined
  deleting.value = false
  editing.value = false
  if (props.packId) emit('closePack')
}

const draft = reactive({title:'',author:'',description:'',text:''})
const draftKey = () => 'draft.' + props.gameId + (detail.value ? '.'+detail.value.id+'.'+detail.value.revision : '')
function edit() {
  const info = detail.value
  if (busy.value || paused.value || (info && (!info.mine || !info.status))) return
  let saved: typeof draft | null = null
  try {
    const data = JSON.parse(localStorage.getItem(draftKey()) || 'null')
    if (data && Object.keys(draft).every(field => typeof data[field] === 'string')) {
      saved = { title:data.title, author:data.author, description:data.description, text:data.text }
    }
  } catch { /* An unreadable draft should not block editing the server copy. */ }
  Object.assign(draft, saved ?? (info
    ? {title:info.title, author:info.author, description:info.description, text:info.words.join('\n')}
    : {title:'',author:props.playerName,description:'',text:''}))
  editing.value = true
}
watch(draft, () => {
  if (editing.value) localStorage.setItem(draftKey(),JSON.stringify(draft))
})
function discard() {
  localStorage.removeItem(draftKey())
  editing.value = false
}
const words = computed(() => draft.text.split(/[\n\r,，、;；]+/).map(w => w.trim().normalize('NFKC')).filter(Boolean))
const issue = computed(() => {
  const seen = new Set<string>()
  for (const w of words.value) {
    if ([...w].length>limits.word) return '单个词最多 ' + limits.word + ' 字'
    if (seen.has(w.toLowerCase())) return '重复词条「' + w + '」'
    seen.add(w.toLowerCase())
  }
  if (words.value.length > limits.max) return '最多 ' + limits.max + ' 个词'
  if (words.value.length < limits.min) return '还差 ' + (limits.min - words.value.length) + ' 个词'
  return ''
})
async function save() {
  if (busy.value || issue.value || paused.value || !policy.value) return
  const content: PackInput = {
    gameId: props.gameId, kind: catalog[props.gameId].kind, title: draft.title, author: draft.author,
    description: draft.description, words:words.value,
  }
  busy.value = true
  const item = detail.value
  try {
    const pack = item
      ? await api<PackDetail>('/packs/'+item.id,'PUT',{...content, revision:item.revision})
      : await api<PackDetail>('/packs','POST',content)
    localStorage.removeItem(draftKey())
    detail.value = pack
    editing.value = false
    notify(pack.status === 'published' ? '词包已公开发布' : '已提交审核，可在「我的作品」查看进度')
    mine.value = true
    search.value = ''
    page.value = 1
    await nextTick()
    await refresh()
  } catch(e) { notify((e as Error).message); void readPolicy() }
  finally { busy.value=false }
}
async function remove() {
  const item = detail.value
  if (!item || busy.value) return
  busy.value = true
  try {
    await api('/packs/'+item.id+'?revision='+item.revision,'DELETE')
    localStorage.removeItem(draftKey())
    clearDetail()
    notify('词包已删除')
    await refresh()
  } catch(e) { notify((e as Error).message) }
  finally { busy.value = false }
}
</script>

<template>
  <div class="row spread">
    <button class="link back" @click="emit('back')"><ArrowLeft/>返回创意工坊</button>
    <button class="link back" @click="emit('publish')"><ShieldCheck/>发布管理</button>
  </div>
  <div class="row spread title-row">
    <div>
      <h1>{{catalog[gameId].title}}<span class="section-label">词包</span></h1>
      <p v-if="policy" class="muted policy">
        {{ !policy.accepting ? '暂停接收新词包，已有作品仍可编辑' : policy.autoApprove ? '新词包提交后自动公开' : '新词包审核通过后公开' }}
      </p>
    </div>
    <button class="btn primary" :disabled="!policy?.accepting || busy" @click="edit">
      <Plus v-if="policy?.accepting"/>{{policy?.accepting===false?'暂停投稿':'制作词包'}}
    </button>
  </div>
  <p v-if="policyError" class="row muted" role="alert">{{policyError}}<button class="link" @click="readPolicy">重试</button></p>
  <PackShelf :packs="packs" @preview="preview($event.id, !!$event.status)" @refresh="readPolicy">
    <template #filters>
      <div class="row switch">
        <button :class="{on:!mine}" :aria-pressed="!mine" @click="mine=false">全部词包</button>
        <button :class="{on:mine}" :aria-pressed="mine" @click="mine=true">我的作品</button>
      </div>
    </template>
    <template #empty>
      {{mine ? '当前浏览器还没提交过词包' : '还没有公开词包'}}
      <button v-if="policy?.accepting" class="link" @click="edit">制作第一个词包</button>
    </template>
    <template #badge="{item}"><span class="count">{{item.count}} 词</span></template>
    <template #default="{item}">
      <span class="byline">{{catalog[item.gameId].title}} · {{item.author}}</span>
      <span class="description">{{item.description || '打开查看词包详情'}}</span>
      <span class="row spread pack-foot">
        <span v-if="item.status" class="badge" :class="item.status">{{statusText[item.status]}}</span>
        <span v-else>{{item.mine ? '我的作品' : '查看词包'}}</span>
        <small v-if="item.status && item.status!=='published' && item.publishedRevision">旧版公开中</small>
        <ArrowRight/>
      </span>
    </template>
  </PackShelf>
  <Modal v-if="editing" :title="detail?'编辑词包':'制作词包'" @close="close">
    <form class="editor" @submit.prevent="save">
      <div class="row spread">
        <div class="row muted"><WandSparkles/>适用于「{{catalog[gameId].title}}」</div>
        <button type="button" class="link" :disabled="busy" @click="discard">丢弃草稿</button>
      </div>
      <div class="pair">
        <label>词包名称<input v-model="draft.title" :maxlength="limits.title" required placeholder="例如，海底世界"/></label>
        <label>作者名<input v-model="draft.author" :maxlength="limits.author" required placeholder="你的昵称"/></label>
      </div>
      <label>简介（选填）<input v-model="draft.description" :maxlength="limits.description" placeholder="用一句话介绍这个词包"/></label>
      <label><span class="row spread">词条 <small>{{words.length}} / {{limits.max}}</small></span>
        <textarea v-model="draft.text" rows="6" required :placeholder="'写入 8–120 个词，换行或用逗号分隔。\n例如：水母、海星、章鱼、鲸鱼…'"></textarea>
      </label>
      <div class="row spread"><small>每个词最多 {{limits.word}} 字</small><small :class="{issue}">{{issue||'词条已就绪'}}</small></div>
      <p class="muted">
        <strong v-if="!policy">发布设置暂不可用。<button type="button" class="link" @click="readPolicy">重试</button></strong>
        <strong v-else-if="paused">工坊暂停投稿，草稿已保存在本机。</strong>
        <strong v-else-if="reviewRequired">审核通过后公开。{{detail?.publishedRevision?'审核期间旧版仍可使用。':''}}</strong>
        <strong v-else>提交后自动公开。</strong>
        草稿和作者权限只保存在当前浏览器，清除网站数据后会丢失。
      </p>
      <button class="btn primary full" :disabled="!policy || paused || !!issue || busy">
        {{busy?'提交中…':paused?'暂停投稿':reviewRequired?'提交审核':detail?'提交修改':'公开发布'}}
      </button>
    </form>
  </Modal>
  <Modal v-else-if="detail" :title="detail.title" @close="close">
    <p class="byline">{{catalog[detail.gameId].title}} · {{detail.author}} · {{ detail.count }} 个词</p>
    <div v-if="detail.status" class="review">
      <div class="row spread">
        <span class="badge" :class="detail.status">{{statusText[detail.status]}}</span>
        <button class="link" :disabled="busy" @click="preview(detail.id,true)"><RefreshCw/>刷新状态</button>
      </div>
      <p v-if="detail.reason">审核说明 · {{detail.reason}}</p>
      <p v-if="!isLive && detail.publishedRevision">新版尚未发布，之前的版本仍可公开使用。</p>
      <p v-else-if="detail.status==='pending'">管理员批准后就可以分享和开房了。</p>
      <p v-else-if="!isLive">目前仅你和管理员可见，可以编辑后重新提交。</p>
      <button v-if="!isLive && detail.publishedRevision" class="link" :disabled="busy" @click="preview(detail.id)">查看当前公开版<ArrowRight/></button>
    </div>
    <PackPreview :detail="detail" :shareable="isLive">
      <button v-if="detail.mine && !detail.status" class="link" :disabled="busy" @click="preview(detail.id,true)"><Pencil/>管理作品</button>
      <div v-else-if="detail.mine" class="row">
        <button class="link" :disabled="busy" @click="edit"><Pencil/>编辑</button>
        <button class="link danger" :disabled="busy" @click="deleting=!deleting"><Trash2/>删除</button>
      </div>
    </PackPreview>
    <template v-if="deleting">
      <p>删除后，投稿和已发布的版本都会被移除，无法恢复。确认删除吗？</p>
      <div class="row"><button class="btn blank" @click="deleting=false"><X/>取消</button><button class="btn red" :disabled="busy" @click="remove">确认删除</button></div>
    </template>
    <button v-else-if="isLive" class="btn primary full" :disabled="busy" @click="emit('use',detail)">用这个词包开房<ArrowRight/></button>
  </Modal>
</template>

<style scoped>
.title-row { margin: 10px 0 26px }
.section-label {font-size:.48em;vertical-align:middle;display:inline-block;margin-left:10px;border:2px solid;border-radius:9px;padding:2px 7px;background:var(--mint);transform:rotate(-4deg)}
.policy {margin-top:6px}
.back {color:var(--gray)}
.badge {display:inline-block;border-radius:30px;padding:4px 11px;font-size:13px;font-weight:800;background:#eae5da}
.pending {background:#ffdf7f}.published {background:#a2edcd}.rejected {background:#ffb9ad}
.review {background:#f5f1e6;border-radius:14px;padding:11px 14px;margin:16px 0;font-weight:500;font-size:14px;overflow-wrap:anywhere}
.review p {margin-top:6px}
.review .link {font-size:14px}
.pack-foot small {margin-right:auto;font-weight:500}
.count {position:absolute;right:15px;top:14px;border:2px solid var(--ink);background:white;border-radius:30px;font-size:13px;padding:3px 11px}
.byline,.description { font-size:14px;font-weight:500;color:var(--gray) }
.description { min-height:3.2em;color:var(--ink);line-height:1.6;margin-top:6px }
.pack-foot { border-top:1px dashed #c3bba9; padding-top:13px;margin-top:8px;font-size:15px }
.pair {display:grid;grid-template-columns:1.5fr 1fr;gap:14px}
.editor input,.editor textarea {margin-top:7px;width:100%;font-weight:500}
.editor label {margin:15px 0 6px}
.editor textarea {display:block;padding:13px;line-height:1.55;resize:vertical}
.editor small {font-size:13px;font-weight:500;color:var(--gray)}
.editor .issue,.danger {color:#b33c3c}
.editor p { margin:13px 0 18px }
@media(max-height:820px){
  .editor textarea {height:clamp(100px,18dvh,145px)}
  .editor label {margin-top:10px}
  .editor p {margin:10px 0 14px}
}
@media(max-width:610px){.title-row .btn{padding:0 14px}.description{min-height:0}}
</style>
