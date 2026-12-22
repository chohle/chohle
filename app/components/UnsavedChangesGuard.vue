<script setup lang="ts">
// Asks before a form with unsaved edits is left: a dialog for navigation
// inside the app, the browser's own prompt for closing or reloading the tab.
const props = defineProps<{ dirty: boolean }>()

const open = ref(false)
let resolveLeave: ((leave: boolean) => void) | null = null

function confirmLeave(): Promise<boolean> {
  // A second navigation while the dialog is open cancels the first.
  resolveLeave?.(false)
  return new Promise((resolve) => {
    resolveLeave = resolve
    open.value = true
  })
}
function answer(leave: boolean) {
  open.value = false
  resolveLeave?.(leave)
  resolveLeave = null
}
useDirtyGuard(() => props.dirty, confirmLeave)
</script>

<template>
  <UModal
    v-model:open="open"
    :title="$t('common.leaveDirtyTitle')"
    :description="$t('common.leaveDirty')"
    :dismissible="false"
  >
    <template #footer>
      <button class="ed-btn-ghost" @click="answer(false)">{{ $t('common.cancel') }}</button>
      <button class="ed-btn-primary" @click="answer(true)">
        {{ $t('common.leaveAnyway') }}
      </button>
    </template>
  </UModal>
</template>
