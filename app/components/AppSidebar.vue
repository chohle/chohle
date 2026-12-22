<script setup lang="ts">
import { mayOpenPage } from '~~/shared/permissions'
import { isNavGroup, type NavGroup, type NavItem } from '~/composables/useAppNav'
import type { DropdownMenuItem } from '@nuxt/ui'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const { user } = useUserSession()
const username = computed(() => user.value?.username ?? 'Owner')
const userEmail = computed(() => (user.value as { email?: string } | null)?.email ?? '')

const { isCollapsed } = useSidebarCollapse()
const router = useRouter()

// The Triage badge's count is loaded here once; the mobile bar shows the same state.
const { refresh: refreshTriageCount } = useTriageCount()
// The shared inbox is the admin's; a member has no count to load.
onMounted(() => {
  if (mayOpenPage(user.value?.role, '/triage')) refreshTriageCount()
})

const { sections, accountLinks, isActive, signOut } = useAppNav()
type Item = NavItem
type Group = NavGroup
const isGroup = isNavGroup

function groupContainsRoute(g: Group) {
  return g.children.some((c) => isActive(c.to))
}

// Per-group expanded state. Defaults to expanded if the current route lives
// inside it, but the user can toggle freely from there. Map key = group label.
const expanded = reactive<Record<string, boolean>>({})
function isExpanded(g: Group) {
  return expanded[g.label] ?? groupContainsRoute(g)
}
function toggleGroup(g: Group) {
  expanded[g.label] = !isExpanded(g)
}

// When the sidebar is collapsed we expose the group's children through a
// dropdown menu so they remain reachable by click / keyboard instead of
// being orphaned behind a label-only tooltip.
function groupMenu(g: Group): DropdownMenuItem[][] {
  return [
    g.children.map((c) => ({
      label: c.label,
      icon: c.icon,
      onSelect: () => {
        router.push(c.to)
      }
    }))
  ]
}

const userMenuOpen = ref(false)
const userMenu = computed<DropdownMenuItem[][]>(() => [
  accountLinks.value,
  [
    {
      label: t('user.logout'),
      icon: 'i-lucide-log-out',
      class: 'user-menu__item--leave',
      onSelect: signOut
    }
  ]
])
</script>

<template>
  <aside class="app-sidebar" :class="{ 'is-collapsed': isCollapsed }">
    <div class="brand">
      <NuxtLink to="/" class="brand-link" aria-label="chohle">
        <img v-if="!isCollapsed" src="/chohle.svg" alt="chohle" class="brand-logo" />
        <span v-else class="brand-mark" aria-hidden="true">c</span>
      </NuxtLink>
    </div>

    <nav class="nav">
      <div v-for="s in sections" :key="s.key" class="nav-section">
        <div v-if="!s.plain" class="nav-label eyebrow">— {{ s.label }}</div>
        <template v-for="i in s.items" :key="(i as Group).label || (i as Item).to">
          <!-- Group (collapsible parent) -->
          <template v-if="isGroup(i)">
            <!-- Collapsed sidebar: render the group as a dropdown menu so the
                 children stay clickable and keyboard-reachable. -->
            <UDropdownMenu
              v-if="isCollapsed"
              :items="groupMenu(i)"
              :content="{ side: 'right', sideOffset: 12 }"
            >
              <UTooltip
                :text="i.label"
                :delay-duration="0"
                :content="{ side: 'right', sideOffset: 12 }"
              >
                <button
                  type="button"
                  class="nav-item nav-group-trigger"
                  :class="{ active: groupContainsRoute(i) }"
                  :aria-label="i.label"
                >
                  <UIcon :name="i.icon" class="nav-icon" />
                </button>
              </UTooltip>
            </UDropdownMenu>
            <template v-else>
              <button
                type="button"
                class="nav-item nav-group-trigger"
                :class="{ active: groupContainsRoute(i), 'is-expanded': isExpanded(i) }"
                :aria-expanded="isExpanded(i)"
                @click="toggleGroup(i)"
              >
                <UIcon :name="i.icon" class="nav-icon" />
                <span class="nav-text">{{ i.label }}</span>
                <UIcon
                  name="i-lucide-chevron-down"
                  class="nav-chevron"
                  :class="{ open: isExpanded(i) }"
                />
              </button>
              <ul v-if="isExpanded(i)" class="nav-children">
                <li v-for="c in i.children" :key="c.to">
                  <NuxtLink
                    :to="c.to"
                    class="nav-item nav-child"
                    :class="{ active: isActive(c.to) }"
                  >
                    <UIcon :name="c.icon" class="nav-icon" />
                    <span class="nav-text">{{ c.label }}</span>
                  </NuxtLink>
                </li>
              </ul>
            </template>
          </template>

          <!-- Regular item -->
          <UTooltip
            v-else
            :text="i.label"
            :delay-duration="0"
            :disabled="!isCollapsed"
            :content="{ side: 'right', sideOffset: 12 }"
          >
            <NuxtLink :to="i.to" class="nav-item" :class="{ active: isActive(i.to) }">
              <UIcon :name="i.icon" class="nav-icon" />
              <span class="nav-text">{{ i.label }}</span>
              <!-- Count is fetched on mount (client-only), so keep it out of SSR
                   to avoid a hydration mismatch on the badge. -->
              <ClientOnly>
                <span v-if="i.count != null" class="nav-count mono">{{ i.count }}</span>
              </ClientOnly>
            </NuxtLink>
          </UTooltip>
        </template>
      </div>
    </nav>

    <div class="user">
      <UDropdownMenu
        v-model:open="userMenuOpen"
        :items="userMenu"
        size="sm"
        :content="{ side: 'top', align: 'start', sideOffset: 6 }"
        :ui="{
          content: 'user-menu',
          item: 'user-menu__item',
          itemLeadingIcon: 'user-menu__icon'
        }"
      >
        <UTooltip
          :text="username"
          :delay-duration="0"
          :disabled="!isCollapsed"
          :content="{ side: 'right', sideOffset: 12 }"
        >
          <button class="user-btn" :class="{ 'is-open': userMenuOpen }" :aria-label="username">
            <UAvatar :alt="username" size="2xs" />
            <span class="user-meta">
              <span class="user-name">{{ username }}</span>
              <span v-if="userEmail" class="user-email mono">{{ userEmail }}</span>
            </span>
            <UIcon name="i-lucide-chevron-down" class="user-icon" />
          </button>
        </UTooltip>
      </UDropdownMenu>
    </div>
  </aside>
</template>
