<script setup lang="ts">
const { t } = useI18n()
const emit = defineEmits<{ (e: 'open-palette'): void }>()
const { isCollapsed, toggle: toggleCollapse } = useSidebarCollapse()

const now = new Date()
const monoDate = now
  .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
  .toUpperCase()

function openPalette() {
  emit('open-palette')
}

const panelLabel = computed(() => (isCollapsed.value ? t('sidebar.expand') : t('sidebar.collapse')))
</script>

<template>
  <header class="topbar">
    <!-- Desktop: collapses the sidebar. On mobile the brand takes its place. -->
    <button class="topbar__panel" type="button" :aria-label="panelLabel" @click="toggleCollapse">
      <UIcon name="i-lucide-panel-left" class="topbar__panel-icon" />
    </button>
    <NuxtLink to="/" class="topbar__brand" aria-label="chohle">
      <img src="/chohle.svg" alt="chohle" class="topbar__brand-logo" />
    </NuxtLink>
    <button class="search" @click="openPalette">
      <UIcon name="i-lucide-search" class="search-icon" />
      <span class="search-text">{{ t('search.placeholder') }}</span>
      <kbd class="search-kbd mono">⌘K</kbd>
    </button>
    <div class="topbar-right">
      <!-- `new Date()` differs between the SSR render and client hydration
           (timezone / across midnight); render it client-only. -->
      <ClientOnly>
        <span class="date mono">{{ monoDate }}</span>
      </ClientOnly>
    </div>
  </header>
</template>
