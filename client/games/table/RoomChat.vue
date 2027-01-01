<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue'
import { MessageCircle, Send, X } from '@lucide/vue'
import { CHAT_MAX_LENGTH, type ChatMessage } from '../../../shared/protocol'
import Avatar from '../../Avatar.vue'
import { chatMessages, connecting, sendChat } from '../../socket'

const props = defineProps<{ me: string }>()
const input = ref<HTMLInputElement>()
const log = ref<HTMLElement>()
const open = ref(false)
const visibleHeight = ref<string>()
const draft = ref('')
const unread = ref(chatMessages.value.length)
const preview = shallowRef<ChatMessage>()

watch(open, (visible, _, onCleanup) => {
  if (!visible) return
  unread.value = 0
  preview.value = undefined
  // 手机软键盘可能只缩小可见区域，布局视口仍保持原高。
  const viewport = window.visualViewport
  if (!viewport) return
  const resize = () => { visibleHeight.value = viewport.height + 'px' }
  resize()
  viewport.addEventListener('resize', resize)
  onCleanup(() => viewport.removeEventListener('resize', resize))
})

watch(chatMessages, (messages, _, onCleanup) => {
  const last = messages.at(-1)
  if (open.value || !last || last.sender.id === props.me) return
  unread.value++
  preview.value = last
  const timer = window.setTimeout(() => { preview.value = undefined }, 4500)
  onCleanup(() => {
    window.clearTimeout(timer)
    preview.value = undefined
  })
})

function submit() {
  const text = draft.value.trim()
  if (!text || !sendChat(text)) return
  draft.value = ''
  if (log.value) log.value.scrollTop = 0
  input.value?.focus()
}
</script>

<template>
  <button class="chat-toggle" title="房间聊天" popovertarget="room-chat"
    :aria-label="unread ? '房间聊天，' + unread + ' 条未读' : '房间聊天'">
    <MessageCircle/><small v-if="unread">{{unread > 99 ? '99+' : unread}}</small>
  </button>
  <div v-if="preview" class="chat-preview" role="status">
    <bdi>{{preview.sender.name}}</bdi><span dir="auto">{{preview.text}}</span>
  </div>
  <section id="room-chat" class="room-panel chat" popover aria-label="房间聊天"
    :style="{'--visible-height':visibleHeight}" @toggle="open = $event.newState === 'open'">
    <header class="row spread">
      <h2>房间聊天</h2>
      <button aria-label="收起聊天" popovertarget="room-chat" popovertargetaction="hide"><X/></button>
    </header>
    <div v-if="open" ref="log" class="messages">
      <div role="log" aria-label="聊天记录">
        <p v-if="!chatMessages.length" class="welcome">和同桌打个招呼吧</p>
        <div v-for="{seq, sender, text} in chatMessages" :key="seq" class="message" :class="{mine:sender.id===me}">
          <Avatar :index="sender.avatar"/>
          <div>
            <bdi>{{sender.name}}</bdi>
            <p dir="auto">{{text}}</p>
          </div>
        </div>
      </div>
    </div>
    <form class="row" @submit.prevent="submit">
      <input ref="input" v-model="draft" :maxlength="CHAT_MAX_LENGTH" aria-label="聊天内容" placeholder="发给本桌玩家"
        enterkeyhint="send" autocomplete="off" autofocus/>
      <button aria-label="发送" title="发送" :disabled="connecting || !draft.trim()"><Send/></button>
    </form>
  </section>
</template>

<style scoped>
.chat-toggle{position:relative}
.chat-toggle small{position:absolute;right:-3px;top:-3px;padding:0 4px;min-width:18px;background:#c24939;border:1px solid #ffd6a3;border-radius:12px;color:white;font-size:11px;line-height:16px}
.chat-preview{position:absolute;top:calc(100% + 10px);right:0;display:flex;gap:8px;max-width:min(320px,30vw);width:max-content;
  padding:9px 14px;border:1px solid var(--edge);border-radius:16px;background:var(--deep);pointer-events:none;font-size:14px}
.chat-preview bdi,.chat-preview span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chat-preview bdi{color:var(--brass);max-width:min(140px,24vw);flex:none}
.chat{width:min(350px,100vw - 2 * var(--side));height:min(420px,54dvh);padding:0;overflow:hidden;
  max-height:calc(var(--visible-height,100dvh) - var(--header-top) - 64px)}
.chat:popover-open{display:flex;flex-direction:column}
.chat header{padding:4px 6px 4px 15px;border-bottom:1px solid var(--edge)}
.chat h2{font-size:16px;color:var(--brass)}
.chat button{display:grid;place-items:center;width:38px;height:38px;border-radius:50%;flex:none}
.chat header button:hover{background:#ffffff23}
/* 让滚动起点贴住底部。横竖屏切换时最新消息仍可见，正文保持时间顺序。 */
.messages{flex:1;display:flex;flex-direction:column-reverse;overflow:auto;overscroll-behavior:contain;user-select:text;scrollbar-width:thin}
.messages>div{flex:none;min-height:100%;padding:14px}
.welcome{text-align:center;margin-top:24px;font-weight:500}
.message{display:flex;gap:8px;align-items:flex-start;overflow-wrap:anywhere}
.message+.message{margin-top:12px}
.message .avatar{flex:none;width:30px;height:30px}
.message>div{max-width:80%}
.message bdi{display:block;color:var(--brass);font-size:12px;margin-bottom:3px}
.message p{padding:7px 11px;border-radius:3px 14px 14px;background:#fff2dd;color:#432b22;font-weight:500;white-space:pre-wrap}
.mine{flex-direction:row-reverse}
.mine bdi{text-align:right}
.mine p{background:var(--brass);border-radius:14px 3px 14px 14px}
form{padding:10px;border-top:1px solid var(--edge)}
form input{height:40px;padding:0 12px;outline:none;background:#fff6e5;border:2px solid transparent;color:#432b22;font-size:16px;font-weight:500}
form input:focus{border-color:#e9ad4b}
form button{background:linear-gradient(#ffda82,#f4b452);color:#492f25}
@media(max-width:959px),(max-height:539px),(max-aspect-ratio:6/5){
  .chat-preview{max-width:min(320px,100vw - 2 * var(--side) - 64px);gap:6px;padding:5px 10px;font-size:13px;line-height:18px}
  .chat-preview bdi{max-width:5em}
  @media(orientation:landscape) and (min-width:540px){
    /* 横屏预览放在房间号或牌型与工具栏之间。100% 是工具栏的实际宽度。 */
    .chat-preview{top:50%;transform:translateY(-50%);right:calc(100% + 8px);
      max-width:min(320px,36vw,100vw - 2 * var(--side) - 100% - 240px)}
    @media(min-width:721px) and (min-height:521px){
      .chat-preview{max-width:min(320px,36vw,100vw - 2 * var(--side) - 100% - 280px)}
    }
  }
  /* 左上角没有房间号或牌型时，预览可以占用整段空位。 */
  .room-tools:first-child .chat-preview{
    top:50%;transform:translateY(-50%);right:calc(100% + 8px);
    max-width:min(320px,100vw - 2 * var(--side) - 100% - 8px)
  }
}
@media(orientation:portrait){
  /* 竖屏时头像横排在工具栏下方，预览再往下留出回合箭头的位置。 */
  .room-tools:not(:first-child) .chat-preview{top:calc(100% + 80px);max-width:min(320px,100vw - 2 * var(--side))}
}
@media(orientation:portrait) and (max-height:659px){
  .room-tools:not(:first-child) .chat-preview{top:calc(100% + 65px)}
}
@media(max-height:520px){
  .chat{height:calc(100dvh - 128px)}
  .chat header{padding-block:0}
  .messages>div,form{padding:7px}
}
</style>
