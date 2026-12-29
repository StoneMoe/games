import { onBeforeUnmount, ref } from 'vue'
import { gravityFromTilt } from './tilt.ts'
import { notify } from '../../socket'

type Orientation = { beta: number; gamma: number }
type Permission = { requestPermission?: () => Promise<string> }
const down = { x: 0, y: -9.81, z: 0 }

export function useTilt() {
  const enabled = ref(false)
  const requesting = ref(false)
  let latest: Orientation | undefined
  let neutral: Orientation | undefined
  let gravity = down
  let timeout = 0
  let disposed = false

  function orient({ beta, gamma }: DeviceOrientationEvent) {
    if (beta == null || gamma == null || !enabled.value) return
    window.clearTimeout(timeout)
    latest = { beta, gamma }
    neutral ??= latest
    gravity = gravityFromTilt(beta, gamma, neutral, screen.orientation?.angle ?? window.orientation ?? 0)
  }
  function reset() {
    latest = neutral = undefined
    gravity = down
  }
  function disable() {
    enabled.value = false
    window.clearTimeout(timeout)
    window.removeEventListener('deviceorientation', orient)
    window.removeEventListener('orientationchange', reset)
    reset()
  }
  async function toggle() {
    if (enabled.value) return disable()
    if (requesting.value) return
    if (!window.isSecureContext) return notify('请通过 HTTPS 开启手机重力感应')
    if (!window.DeviceOrientationEvent) return notify('此设备不支持重力感应，可直接按键喷水')
    requesting.value = true
    try {
      const sensor = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & Permission
      if (sensor.requestPermission && await sensor.requestPermission() !== 'granted') {
        if (!disposed) notify('未获得传感器权限，仍可使用喷水键')
        return
      }
      if (disposed) return
      enabled.value = true
      window.addEventListener('deviceorientation', orient)
      window.addEventListener('orientationchange', reset)
      timeout = window.setTimeout(() => {
        disable()
        notify('没有收到方向数据，可直接按键喷水')
      }, 2500)
    } catch {
      if (!disposed) notify('无法开启感应，请检查设备权限')
    } finally {
      requesting.value = false
    }
  }
  function calibrate() {
    neutral = latest
    gravity = down
    notify(latest ? '已将当前握姿设为中立位置' : '正在等待方向数据')
  }
  onBeforeUnmount(() => { disposed = true; disable() })
  return { enabled, requesting, toggle, calibrate, gravity: () => gravity }
}
