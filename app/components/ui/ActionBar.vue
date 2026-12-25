<script setup lang="ts">
// The line at the bottom of an editor: what state the form is in on the left,
// its buttons on the right. It stays at the bottom of the window.
defineProps<{ dirty?: boolean }>()
</script>

<template>
  <div class="action-bar">
    <div class="action-bar__line">
      <span class="action-bar__state">{{ dirty ? $t('common.leaveDirtyTitle') : '' }}</span>
      <div class="action-bar__buttons"><slot /></div>
    </div>
  </div>
</template>
