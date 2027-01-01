export type VoiceMode = 'room' | 'team' | 'nearby'

export type TurnServer = { urls: string[]; username: string; credential: string }
export type TurnLease = { iceServers: TurnServer[]; renewAt: number } // renewAt 使用浏览器 performance.now() 的毫秒时间。

export type VoicePeer = {
  id: string // 房间座位
  session: string // 每次加入语音时重新分配
  position?: { x: number; y: number; z: number } // 相对听者的位置，可听半径为 1，正前方为 -Z。
}

// 每条连接只有一条双向音轨，ICE 候选地址都属于同一个媒体段。
export type VoiceSignal =
  | { type: 'offer' | 'answer'; sdp: string }
  | { type: 'ice'; candidate: string }
  | { type: 'retry' }

export type VoiceRequest =
  | { type: 'voice'; action: 'join'; mode: VoiceMode }
  | { type: 'voice'; action: 'leave' }
  | { type: 'voice'; action: 'turn'; self: string; to: string }
  | { type: 'voice'; action: 'signal'; to: string; signal: VoiceSignal }

export type VoiceEvent =
  | { type: 'voice'; action: 'peers'; self: string; peers: VoicePeer[] }
  | { type: 'voice'; action: 'turn'; self: string; to: string; iceServers: TurnServer[] | null; ttl: number }
  | { type: 'voice'; action: 'signal'; from: string; signal: VoiceSignal }
  | { type: 'voice'; action: 'error'; message: string }
