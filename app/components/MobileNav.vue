<script setup lang="ts">
import { isNavGroup, type NavItem } from '~/composables/useAppNav'

// The navigation on a phone: a tab per area at the bottom of the screen. A tab
// opens a sheet with the pages of its area; an area with a single page opens
// that page right away.
const { t } = useI18n()
const route = useRoute()
const { sections, accountLinks, isActive, signOut } = useAppNav()

interface Tab {
  key: string
  /** Under the tab's icon. */
  label: string
  /** Heads the sheet. */
  title: string
  icon: string
  /** The pages of the area, in the blocks the sheet shows them in. */
  groups: { label?: string; links: NavItem[] }[]
  links: NavItem[]
  account?: boolean
}

const tabs = computed<Tab[]>(() => {
  const areas = sections.value.map((section): Tab => {
    const plain = section.items.filter((e): e is NavItem => !isNavGroup(e))
    const groups = [
      ...(plain.length ? [{ links: plain }] : []),
      ...section.items.filter(isNavGroup).map((g) => ({ label: g.label, links: g.children }))
    ]
    return {
      key: section.key,
      label: section.tabLabel ?? section.label,
      title: section.label,
      icon: section.icon,
      groups,
      links: groups.flatMap((g) => g.links)
    }
  })
  return [
    ...areas,
    {
      key: 'account',
      label: t('user.profile'),
      title: t('user.profile'),
      icon: 'i-lucide-circle-user',
      groups: [{ links: accountLinks.value }],
      links: accountLinks.value,
      account: true
    }
  ]
})

const isCurrent = (tab: Tab) => tab.links.some((l) => isActive(l.to))
const hasCount = (tab: Tab) => tab.links.some((l) => l.count != null)

const open = ref(false)
// Kept while the sheet slides away, so it does not empty on its way out.
const shownKey = ref('')
const shown = computed(() => tabs.value.find((tab) => tab.key === shownKey.value))

function onTab(tab: Tab) {
  if (open.value && shownKey.value === tab.key) {
    open.value = false
    return
  }
  const only = !tab.account && tab.links.length === 1 ? tab.links[0] : undefined
  if (only) {
    open.value = false
    navigateTo(only.to)
    return
  }
  shownKey.value = tab.key
  open.value = true
}

watch(
  () => route.fullPath,
  () => (open.value = false)
)
</script>

<template>
  <nav class="mobile-nav" :aria-label="$t('nav.mobile')">
    <button
      v-for="tab in tabs"
      :key="tab.key"
      type="button"
      class="mobile-nav__tab"
      :class="{ 'is-current': isCurrent(tab), 'is-open': open && shownKey === tab.key }"
      :aria-current="isCurrent(tab) ? 'page' : undefined"
      @click="onTab(tab)"
    >
      <span class="mobile-nav__pill">
        <UIcon :name="tab.icon" class="mobile-nav__icon" />
        <!-- The count is fetched on mount (client-only): keep it out of SSR. -->
        <ClientOnly>
          <span v-if="hasCount(tab)" class="mobile-nav__dot" />
        </ClientOnly>
      </span>
      <span class="mobile-nav__label">{{ tab.label }}</span>
    </button>

    <UDrawer
      v-model:open="open"
      :title="shown?.title"
      :ui="{
        content: 'mobile-nav__sheet rounded-t-[22px] max-h-[88dvh]',
        container: 'mobile-nav__container gap-3',
        header: 'min-h-0',
        title: 'mobile-nav__title eyebrow'
      }"
    >
      <template #body>
        <div v-if="shown" class="mobile-nav__groups">
          <div v-for="(group, n) in shown.groups" :key="n" class="mobile-nav__group">
            <div v-if="group.label" class="mobile-nav__heading eyebrow">{{ group.label }}</div>
            <NuxtLink
              v-for="link in group.links"
              :key="link.to"
              :to="link.to"
              class="mobile-nav__row"
              :class="{ 'is-current': isActive(link.to) }"
              :aria-current="isActive(link.to) ? 'page' : undefined"
              @click="open = false"
            >
              <UIcon :name="link.icon" class="mobile-nav__row-icon" />
              <span class="mobile-nav__row-text">{{ link.label }}</span>
              <ClientOnly>
                <span v-if="link.count != null" class="mobile-nav__count mono">
                  {{ link.count }}
                </span>
              </ClientOnly>
              <UIcon
                :name="isActive(link.to) ? 'i-lucide-check' : 'i-lucide-chevron-right'"
                class="mobile-nav__row-end"
              />
            </NuxtLink>
          </div>
          <div v-if="shown.account" class="mobile-nav__group">
            <button type="button" class="mobile-nav__row mobile-nav__row--leave" @click="signOut">
              <UIcon name="i-lucide-log-out" class="mobile-nav__row-icon" />
              <span class="mobile-nav__row-text">{{ $t('user.logout') }}</span>
            </button>
          </div>
        </div>
      </template>
    </UDrawer>
  </nav>
</template>
