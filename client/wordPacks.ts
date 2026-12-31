import { onMounted, onUnmounted, ref, watch } from 'vue'
import type { PackGameId } from '../shared/catalog'
import type { PackList } from '../shared/workshop'

export async function workshopRequest<T>(gameId: PackGameId, path: string, init?: RequestInit): Promise<T> {
  try {
    const url = new URL('/api/workshop' + path, location.origin)
    url.searchParams.set('gameId', gameId)
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(12000), redirect: 'error' })
    const result = await res.json()
    if (!res.ok) throw new Error(result.message)
    return result
  } catch (error) {
    if (error instanceof Error && /[\u4e00-\u9fa5]/.test(error.message)) throw error
    throw new Error('工坊暂时连不上，请稍后重试')
  }
}

export function usePackList(pageSize: number, load: (params: URLSearchParams) => Promise<PackList>) {
  const search = ref('')
  const page = ref(1)
  const list = ref<PackList>({ items: [], total: 0 })
  const loading = ref(true)
  const loadError = ref('')
  let debounce = 0
  let round = 0

  async function refresh() {
    window.clearTimeout(debounce)
    const current = ++round
    loading.value = true
    loadError.value = ''
    const params = new URLSearchParams({
      kind: 'word-pack', q: search.value, page: String(page.value), limit: String(pageSize),
    })
    try {
      const result = await load(params)
      if (current !== round) return
      list.value = result
      if (!result.items.length && page.value > 1) {
        page.value--
        void refresh()
      }
    } catch (e) {
      if (current === round) loadError.value = (e as Error).message
    } finally {
      if (current === round) loading.value = false
    }
  }

  function reset() {
    page.value = 1
    round++
    window.clearTimeout(debounce)
    debounce = window.setTimeout(refresh, search.value ? 250 : 0)
  }
  watch(search, reset)
  onMounted(refresh)
  onUnmounted(() => {
    round++
    window.clearTimeout(debounce)
  })

  return { search, page, pageSize, list, loading, loadError, refresh, reset }
}
