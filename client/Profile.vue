<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowRight, Check, Dices, Monitor } from '@lucide/vue'
import Avatar from './Avatar.vue'
import { cleanName, profile, saveProfile } from './profile'

defineProps<{ editing: boolean; invited?: boolean; destination?: string }>()
const emit = defineEmits<{ saved: []; cancel: [] }>()
const faces = ['橘猫', '白兔', '蓝熊', '青蛙', '小鸡', '小猪', '熊猫', '柴犬']
const adjectives = ['迷糊的', '快乐的', '机智的', '勇敢的', '困困的', '爱笑的', '慢半拍的', '好奇的', '神秘的', '贪吃的']

function initialDraft() {
  if (profile.value) return profile.value
  // Pre-fill the old tab's preferences, but wait for confirmation before saving.
  try {
    const avatar = Number(sessionStorage.getItem('avatar'))
    return { name: sessionStorage.getItem('nickname') || '', avatar: faces[avatar] ? avatar : 0 }
  } catch {
    return { name: '', avatar: 0 }
  }
}

const initial = initialDraft()
const avatar = ref(initial.avatar)
const name = ref(initial.name)
const input = ref<HTMLInputElement>()
const error = ref('')
const displayName = computed(() => cleanName(name.value))
const length = computed(() => [...displayName.value].length)
let generated = !initial.name

function roll() {
  const possible = adjectives.map(word => word + faces[avatar.value]).filter(word => word !== name.value)
  name.value = possible[Math.floor(Math.random() * possible.length)]
  generated = true
  error.value = ''
}
if (generated) roll()

function pick(index: number) {
  if (avatar.value === index) return
  avatar.value = index
  if (generated) roll()
}

function submit() {
  try {
    saveProfile({ name: name.value, avatar: avatar.value })
  } catch (e) {
    error.value = e instanceof Error ? e.message : '保存失败，请重试'
    input.value?.focus()
    return
  }
  emit('saved')
}
</script>

<template>
  <main class="profile-page">
    <section class="paper player-card" aria-labelledby="profile-title">
      <div class="preview">
        <h1 id="profile-title">
          <span v-for="(letter, i) in editing ? '修改名片' : '玩家名片'" :key="i">{{ letter }}</span>
        </h1>
        <div class="snapshot" aria-hidden="true">
          <div class="picture"><Avatar :index="avatar"/></div>
          <svg class="doodles" viewBox="0 0 320 232" fill="none" stroke="currentColor"
               stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
            <path d="M44 83Q35 67 18 64M44 101L14 103M50 118L30 133" />
            <path fill="#ffd347" d="M273 25Q270 54 244 59Q269 61 276 87Q280 63 304 57Q279 53 273 25Z" />
            <path fill="#ffaca7" d="M300 80Q297 95 285 96Q297 99 300 112Q303 99 315 96Q303 94 300 80Z" stroke-width="3"/>
            <path fill="#ffaca7" d="M40 158L49 175L69 174L56 190L62 210L42 202L25 214L26 193L9 181L30 177Z" />
            <path d="M263 181Q288 167 284 187T301 191" />
          </svg>
          <div class="photo-tape"></div>
        </div>
        <p class="printed-name" :class="{long:length>7}">
          <bdi>{{ displayName || '你的昵称' }}</bdi>
        </p>
      </div>
      <form class="settings" @submit.prevent="submit">
        <h2 id="avatar-title">选个头像</h2>
        <div class="avatars" role="group" aria-labelledby="avatar-title">
          <button v-for="(face, i) in faces" :key="face" type="button" :aria-label="face"
            :aria-pressed="avatar===i" :class="{picked:avatar===i}" @click="pick(i)">
            <Avatar :index="i"/><b v-if="avatar===i"><Check/></b>
          </button>
        </div>
        <div class="name-line">
          <label for="nickname">你的昵称</label>
          <span id="length" :class="{ invalid:length>10 }">{{ length }} / 10</span>
        </div>
        <div class="field">
          <input id="nickname" ref="input" v-model="name" autocomplete="off" placeholder="输入 1 到 10 个字"
            :aria-invalid="!!error || length>10" :aria-describedby="error ? 'profile-error' : 'length'"
            @input="generated=false; error=''" />
          <button class="roll" type="button" @click="roll" title="随机昵称" aria-label="随机昵称">
            <Dices/><span>随机</span>
          </button>
        </div>
        <p v-if="error" id="profile-error" class="invalid" role="alert">{{ error }}</p>
        <div class="actions">
          <button v-if="editing" class="btn blank" type="button" @click="emit('cancel')">取消</button>
          <button class="btn primary" type="submit">
            {{ editing ? '保存修改' : invited ? '查看邀请' : destination || '进入大厅' }}
            <Check v-if="editing"/><ArrowRight v-else/>
          </button>
        </div>
        <p class="notice"><Monitor/>名片仅保存在当前浏览器</p>
      </form>
    </section>
  </main>
</template>

<style scoped>
.profile-page {display:grid;grid-template-columns:minmax(0,1fr);place-items:center;min-height:calc(100dvh - 87px);padding:40px 5% 60px}
.player-card {
  display:grid;grid-template-columns:43% 57%;width:min(900px,100%);overflow:hidden;
  min-width:0;position:relative;
}
.preview {
  position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;
  gap:23px;min-width:0;border-right:var(--line);
  background-color:#a3ead5;
  background-image:linear-gradient(#fff5 1.5px,transparent 1.5px),linear-gradient(90deg,#fff5 1.5px,transparent 1.5px);
  background-size:32px 32px;
}
.preview h1 {display:flex;gap:5px;justify-content:center;margin-bottom:6px;white-space:nowrap}
.preview h1 span {
  display:block;font-size:clamp(43px,5.3vw,57px);font-weight:1000;line-height:1.25;
  color:var(--yellow);-webkit-text-stroke:5px var(--ink);paint-order:stroke fill;
  text-shadow:3px 4px 0 var(--ink);transform:rotate(-8deg);
}
.preview h1 span:nth-child(2){color:var(--coral);transform:rotate(4deg) translateY(-4px)}
.preview h1 span:nth-child(3){color:var(--paper);transform:rotate(-5deg)}
.preview h1 span:nth-child(4){color:var(--lilac);transform:rotate(7deg) translateY(-4px)}
.snapshot {position:relative;display:grid;place-items:center;width:min(93%,340px);aspect-ratio:320/232}
.picture {
  width:63%;aspect-ratio:1;transform:rotate(-5deg);border:var(--line);background:var(--paper);
  box-shadow:5px 6px var(--ink);padding:3.4%;border-radius:50%;
}
.picture .avatar{border:var(--line);border-radius:50%}
.doodles {position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.photo-tape {
  position:absolute;top:2%;left:34%;width:28%;height:11%;transform:rotate(-9deg);
  background:repeating-linear-gradient(-45deg,#ffdc60ea 0 9px,#ffed9cea 9px 18px);
  clip-path:polygon(0 0,100% 0,97% 20%,100% 40%,97% 60%,100% 80%,97% 100%,0 100%,3% 80%,0 60%,3% 40%,0 20%);
}
.printed-name {
  display:flex;align-items:center;max-width:88%;min-height:49px;padding:5px 23px;transform:rotate(-2deg);
  background:var(--paper);border:var(--line);border-radius:14px;box-shadow:3px 4px var(--ink);
  font-size:23px;font-weight:900;letter-spacing:.03em;
}
.printed-name.long {font-size:19px}
.printed-name bdi {display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.settings {min-width:0;padding:38px clamp(29px,5vw,56px) 28px}
.settings h2 {font-size:23px}
.settings .avatars {gap:18px 15px;margin:20px -3px 26px}
.settings .avatars button {max-width:74px}
.name-line,.roll,.actions,.notice {display:flex;align-items:center}
.name-line {justify-content:space-between;margin:0 0 8px}
.name-line label {margin:0;font-size:17px}
.name-line span,.notice {font-size:14px;color:var(--gray);font-weight:550}
.roll {justify-content:center;gap:5px;padding:4px 9px;min-height:36px;flex:none;border-radius:8px;font-size:14px;background:#fff1b2}
.roll:hover {background:var(--yellow)}
.roll svg {width:19px;height:19px}
.settings .invalid {color:#ae3326;font-size:14px}
p.invalid {margin-top:7px}
.actions {gap:13px;margin-top:24px}
.actions .primary {flex:1}
.notice {justify-content:center;gap:7px;margin-top:21px;font-size:13px}
.notice svg {width:16px;height:16px}
@media (max-width:820px) {
  .profile-page {min-height:calc(100dvh - 71px);padding:24px 4% 38px}
  .settings {padding:31px 28px 23px}
  .printed-name {font-size:19px;min-height:44px;padding-inline:14px}
  .printed-name.long {font-size:16px}
}
@media (max-width:700px) {
  .profile-page {min-height:calc(100dvh - 65px);padding:20px 5% 32px}
  .player-card {grid-template-columns:minmax(0,1fr);max-width:440px}
  .preview {
    display:grid;grid-template-columns:43% 57%;grid-template-rows:auto auto;
    gap:6px 0;padding:12px 11px 13px 5px;justify-items:center;
    border-right:none;border-bottom:var(--line);background-size:24px 24px;
  }
  .snapshot {grid-column:1;grid-row:1 / 3;width:100%}
  .picture {padding:3px;width:67%;box-shadow:2px 3px var(--ink)}
  .picture,.picture .avatar {border-width:2px}
  .preview h1 {grid-column:2;grid-row:1;align-self:end;gap:3px}
  .preview h1 span {font-size:clamp(27px,8vw,36px);-webkit-text-stroke:3px var(--ink);text-shadow:2px 3px 0 var(--ink)}
  .printed-name {grid-column:2;grid-row:2;align-self:start;max-width:100%;border-width:2px;min-height:32px;padding:3px 10px;font-size:16px;border-radius:10px;box-shadow:2px 2px var(--ink)}
  .printed-name.long {font-size:13px}
  .settings {padding:21px 6% 18px}
  .settings h2 {font-size:20px}
  .settings .avatars {gap:15px 13px;margin:16px 0 21px}
  .settings .avatars button {max-width:64px}
  .name-line label {font-size:15px}
  .actions {margin-top:19px}
  .notice {margin-top:16px}
  .actions .btn {padding:0 15px}
}
@media(max-width:350px) {
  .roll span {display:none}
  .settings .avatars {gap:14px 11px}
}
</style>
