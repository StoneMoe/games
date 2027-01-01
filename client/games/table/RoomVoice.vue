<script setup lang="ts">
import { computed } from 'vue'
import { AudioLines, Headphones, Hourglass, Mic, MicOff, PhoneOff, X } from '@lucide/vue'
import type { Player } from '../../../shared/protocol'
import type { VoiceMode } from '../../../shared/voice'
import type { useVoice } from '../../voice'
import { connecting } from '../../socket'
import Avatar from '../../Avatar.vue'

const props = defineProps<{
  voice: ReturnType<typeof useVoice>
  scope: VoiceMode
  players: Player[]
}>()

const scopeNames = { room: '全桌语音', team: '同队语音', nearby: '附近语音' }
const micStates = { off: '只听', requesting: '等待麦克风授权', on: '已开麦' }
const peerStates = { connecting: '连接中', relaying: '尝试中继', connected: '已连接', failed: '连接失败' }
const peers = computed(() => props.players.flatMap(player => {
  const state = props.voice.peers.get(player.id)
  return state ? [{ player, state }] : []
}))
const issue = computed(() => {
  if (props.voice.error) return props.voice.error
  if (!props.voice.supported) return '当前页面不支持语音，可以用文字聊天。'
  if (peers.value.some(p => p.state === 'failed')) return '部分玩家暂时无法接通。可以退出语音后重新加入。'
  return ''
})
const label = computed(() => {
  const state = props.voice.joined ? micStates[props.voice.mic] : '未加入'
  return '房间语音，' + state + (issue.value ? '，' + issue.value : '')
})
</script>

<template>
  <button class="voice-toggle" :class="{joined:voice.joined,live:voice.mic==='on',issue}"
    :title="label" :aria-label="label" popovertarget="room-voice">
    <AudioLines v-if="!voice.joined"/>
    <Mic v-else-if="voice.mic==='on'"/>
    <Hourglass v-else-if="voice.mic==='requesting'"/>
    <Headphones v-else/>
  </button>
  <section id="room-voice" class="room-panel voice" popover aria-label="房间语音">
    <header class="row">
      <h2>{{scopeNames[scope]}}</h2>
      <small v-if="voice.joined" role="status">{{micStates[voice.mic]}}</small>
      <button aria-label="收起语音面板" popovertarget="room-voice" popovertargetaction="hide"><X/></button>
    </header>
    <div v-if="voice.joined" class="row controls">
      <button class="leave" @click="voice.leave()"><PhoneOff/>退出语音</button>
      <button class="primary" :disabled="voice.mic==='requesting'" @click="voice.toggleMic()">
        <template v-if="voice.mic==='on'"><MicOff/>关麦</template>
        <template v-else><Mic/>开麦</template>
      </button>
    </div>
    <template v-else-if="voice.supported">
      <p>语音优先直连，连不上时自动尝试中继。即使只听，通话对象也可能看到你的 IP 地址。</p>
      <div class="row controls">
        <button :disabled="connecting" @click="voice.join(false)"><Headphones/>只听</button>
        <button class="primary" :disabled="connecting" @click="voice.join(true)"><Mic/>开麦加入</button>
      </div>
    </template>
    <p v-if="issue" role="status" class="warning">{{issue}}</p>
    <div v-if="voice.joined" class="peers">
      <p v-if="!peers.length">通话范围内还没有其他人加入</p>
      <div v-for="{player,state} in peers" :key="player.id" class="row">
        <Avatar :index="player.avatar"/>
        <bdi :title="player.name">{{player.name}}</bdi>
        <small v-if="voice.speaking.has(player.id)" class="speaking"><AudioLines/>正在说话</small>
        <small v-else :class="{warning:state==='failed'}">{{peerStates[state]}}</small>
      </div>
    </div>
  </section>
</template>

<style scoped>
.voice-toggle{position:relative}
.voice-toggle.joined{color:var(--brass);background:#ffffff1a}
.voice-toggle.live{color:#8bf7ce;background:#107c6244}
.voice-toggle.issue:after{content:'';position:absolute;right:2px;top:2px;width:8px;height:8px;border-radius:50%;background:#ff937a}
.voice{width:min(312px,100vw - 2 * var(--side));padding:0 14px 14px;overscroll-behavior:contain;
  max-height:calc(100dvh - var(--header-top) - 128px - env(safe-area-inset-bottom))}
.voice:popover-open{display:flex;flex-direction:column}
.voice>:not(.peers){flex:none}
.voice header{margin:4px -8px 6px 0}
.voice h2{font-size:16px;color:var(--brass)}
.voice button{display:flex;align-items:center;justify-content:center;border-radius:12px;height:40px;gap:6px}
.voice header button{margin-left:auto;width:38px;border-radius:50%}
.voice p{font-size:14px;font-weight:500}
.controls button{flex:1;background:#ffffff1a;border:1px solid var(--edge)}
.controls button.primary{color:#492f25;background:linear-gradient(#ffda82,#f4b452)}
.voice p+.controls,.voice p.warning,.peers{margin-top:12px}
.voice .leave,.warning{color:#ffbe9c}
.voice button:hover:enabled{box-shadow:inset 0 0 0 2px var(--brass)}
.voice .lucide{width:18px;height:18px}
.peers{border-top:1px solid var(--edge);padding-top:10px;max-height:290px;min-height:48px;overflow:auto;scrollbar-width:thin}
.peers .row+.row{margin-top:9px}
.peers .avatar{width:28px;height:28px;flex:none}
.peers bdi{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.peers small{white-space:nowrap;margin:0 0 0 auto}
.peers .speaking{display:flex;align-items:center;gap:4px;color:#8bf7ce}
@media(max-height:400px){
  .voice{padding-bottom:9px}
  .voice header{margin-block:0 3px}
  .peers{padding-top:6px;margin-top:7px}
}
</style>
