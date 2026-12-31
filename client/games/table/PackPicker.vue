<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { Check, Hammer, X } from '@lucide/vue'
import type { RoomView } from '../../../shared/protocol'
import type { PackDetail } from '../../../shared/workshop'
import Modal from '../../Modal.vue'
import PackPreview from '../../PackPreview.vue'
import PackShelf from '../../PackShelf.vue'
import { notify, send, toast } from '../../socket'
import { usePackList, workshopRequest } from '../../wordPacks'
import './pack-case.css'

const props = defineProps<{ room: RoomView<'headwords'>; locked: boolean }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
const host = computed(() => props.room.host === props.room.me)
const packs = usePackList(6, params => workshopRequest('headwords', '/packs?' + params))
const detail = ref<PackDetail>()
const busy = ref(false)

async function preview(id: string) {
  if (busy.value) return
  busy.value = true
  try {
    detail.value = await workshopRequest<PackDetail>('headwords', '/packs/' + id)
  } catch (e) {
    notify((e as Error).message)
  } finally {
    busy.value = false
  }
}
function choose(id: string) {
  if (!host.value || props.locked) return
  send({ type: 'pack', id })
  emit('close')
}
function reload() {
  if (!detail.value) void packs.refresh()
}
onMounted(() => {
  dialog.value?.showModal()
  window.addEventListener('focus', reload)
})
onUnmounted(() => window.removeEventListener('focus', reload))
</script>

<template>
  <dialog ref="dialog" class="pack-case" aria-labelledby="picker-title"
    @click.self="emit('close')" @cancel.prevent="emit('close')">
    <div class="tray">
      <header class="tray-heading">
        <Hammer/>
        <h2 id="picker-title" tabindex="-1" autofocus>创意工坊</h2>
        <span v-if="room.pack" class="current-pack" :title="room.pack.title">本桌 · {{room.pack.title}}</span>
        <button class="icon-btn" aria-label="关闭" @click="emit('close')"><X/></button>
      </header>
      <div class="tray-body">
        <PackShelf :packs="packs" :current="room.pack?.id" @preview="preview($event.id)">
          <template #badge="{item}">
            <span v-if="room.pack?.id===item.id" class="chosen-pack" aria-label="本桌词包"><Check/></span>
          </template>
          <template #default="{item}"><span class="byline">{{item.count}} 词</span></template>
        </PackShelf>
      </div>
      <div v-if="toast" class="toast" role="status">{{toast}}</div>
    </div>
    <Modal v-if="detail" :title="detail.title" @close="detail=undefined">
      <p class="muted">{{detail.author}} · {{detail.count}} 个词</p>
      <PackPreview :detail="detail" shareable/>
      <button v-if="host" class="btn primary full" :disabled="locked" @click="choose(detail.id)">选为本桌词包</button>
      <p v-else class="muted">把链接分享给房主，由房主选择词包。</p>
    </Modal>
  </dialog>
</template>
