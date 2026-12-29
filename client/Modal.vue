<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { X } from '@lucide/vue'
import { toast } from './socket'
defineProps<{title:string}>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
onMounted(() => dialog.value?.showModal())
</script>

<template>
  <dialog ref="dialog" class="paper popup" @cancel.prevent="emit('close')" @click.self="emit('close')">
    <div class="inside">
      <div class="row spread modal-heading">
        <h2>{{ title }}</h2>
        <button class="icon-btn" aria-label="关闭" @click="emit('close')"><X /></button>
      </div>
      <slot />
      <div v-if="toast" class="toast" role="status">{{ toast }}</div>
    </div>
  </dialog>
</template>
