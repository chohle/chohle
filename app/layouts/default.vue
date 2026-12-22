<script setup lang="ts">
const paletteOpen = ref(false)
const { isCollapsed } = useSidebarCollapse()
const canWrite = useCanWrite()

onMounted(() => {
  function onKey(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      paletteOpen.value = !paletteOpen.value
    }
  }
  window.addEventListener('keydown', onKey)
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
})
</script>

<template>
  <div class="app-shell" :class="{ 'is-nav-collapsed': isCollapsed, 'is-read-only': !canWrite }">
    <AppSidebar />
    <main class="app-main">
      <DemoBanner />
      <AppTopbar @open-palette="paletteOpen = true" />
      <div class="app-content">
        <slot />
      </div>
    </main>
    <MobileNav />
    <CommandPalette v-model:open="paletteOpen" />
  </div>
</template>
