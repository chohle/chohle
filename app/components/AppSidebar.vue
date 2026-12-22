<script setup lang="ts">
import { mayOpenPage } from '~~/shared/permissions'
import type { DropdownMenuItem } from '@nuxt/ui'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const { user, clear } = useUserSession()
const username = computed(() => user.value?.username ?? 'Owner')
const userEmail = computed(() => (user.value as { email?: string } | null)?.email ?? '')

const { isOpen: mobileOpen, close: closeMobile } = useMobileNav()
const { isCollapsed } = useSidebarCollapse()
const router = useRouter()

// Pending inbound-triage count drives the badge next to the Triage link.
const { count: triageCount, refresh: refreshTriageCount } = useTriageCount()
// The shared inbox is the admin's; a member has no count to load.
onMounted(() => {
  if (mayOpenPage(user.value?.role, '/triage')) refreshTriageCount()
})

async function onSignOut() {
  await clear()
  await navigateTo('/login')
}

// A `Group` is a parent that holds children but isn't itself a route; it
// renders as a collapsible header in the sidebar. A regular `Item` is a
// link (with no children). `to` is required on items, omitted on groups.
interface Item {
  label: string
  icon: string
  to: string
  count?: number | string
}
interface Group {
  label: string
  icon: string
  children: Item[]
}
type Entry = Item | Group
interface Section {
  label: string
  items: Entry[]
}

function isGroup(e: Entry): e is Group {
  return 'children' in e
}

// The assistant link only appears when the assistant is enabled for this instance.
const assistantEnabled = computed(() => !!useRuntimeConfig().public.assistantEnabled)

const allSections = computed<Section[]>(() => [
  {
    label: t('nav.workspace'),
    items: [
      { label: t('nav.dashboard'), icon: 'i-lucide-layout-dashboard', to: '/' },
      { label: t('nav.customers'), icon: 'i-lucide-users', to: '/customers' },
      { label: t('nav.quotes'), icon: 'i-lucide-file-pen', to: '/quotes' },
      { label: t('nav.invoices'), icon: 'i-lucide-file-text', to: '/invoices' },
      { label: t('nav.articles'), icon: 'i-lucide-package', to: '/articles' },
      { label: t('nav.activity'), icon: 'i-lucide-activity', to: '/activity' },
      { label: t('nav.conversations'), icon: 'i-lucide-mail', to: '/conversations' },
      {
        label: t('nav.triage'),
        icon: 'i-lucide-inbox',
        to: '/triage',
        count: triageCount.value > 0 ? triageCount.value : undefined
      },
      {
        label: t('nav.pipeline'),
        icon: 'i-lucide-kanban',
        children: [
          { label: t('nav.vertrieb'), icon: 'i-lucide-trending-up', to: '/sales' },
          { label: t('nav.einkauf'), icon: 'i-lucide-shopping-cart', to: '/procurement' }
        ]
      }
    ]
  },
  {
    label: t('nav.finance'),
    items: [
      { label: t('nav.income'), icon: 'i-lucide-banknote', to: '/income' },
      { label: t('nav.expenses'), icon: 'i-lucide-receipt', to: '/expenses' },
      { label: t('nav.payments'), icon: 'i-lucide-wallet', to: '/payments' },
      { label: t('nav.banking'), icon: 'i-lucide-landmark', to: '/banking' },
      { label: t('nav.reminders'), icon: 'i-lucide-bell', to: '/reminders' },
      { label: t('nav.categories'), icon: 'i-lucide-tags', to: '/categories' },
      { label: t('nav.taxExport'), icon: 'i-lucide-file-down', to: '/tax-export' }
    ]
  },
  // The assistant is its own section, shown only when enabled for this instance.
  ...(assistantEnabled.value
    ? [
        {
          label: t('nav.assistantSection'),
          items: [{ label: t('nav.assistant'), icon: 'i-lucide-sparkles', to: '/assistant' }]
        }
      ]
    : []),
  // Admin-only pages; the section disappears for every other role.
  {
    label: t('nav.admin'),
    items: [{ label: t('nav.history'), icon: 'i-lucide-history', to: '/audit' }]
  }
])

// A member only sees the areas they may open (shared/permissions.ts).
const allowed = (to: string) => mayOpenPage(user.value?.role, to)
const sections = computed<Section[]>(() =>
  allSections.value
    .map((section) => ({
      ...section,
      items: section.items
        .map((e) => (isGroup(e) ? { ...e, children: e.children.filter((c) => allowed(c.to)) } : e))
        .filter((e) => (isGroup(e) ? e.children.length > 0 : allowed(e.to)))
    }))
    .filter((section) => section.items.length > 0)
)

function isActive(to: string) {
  if (to === '/') return route.path === '/'
  return route.path === to || route.path.startsWith(to + '/')
}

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

const userMenu = computed<DropdownMenuItem[][]>(() => [
  [
    { label: t('user.profile'), icon: 'i-lucide-user', to: '/profile' },
    { label: t('user.billing'), icon: 'i-lucide-credit-card', to: '/billing' },
    { label: t('user.settings'), icon: 'i-lucide-settings', to: '/settings' }
  ].filter((item) => allowed(item.to)),
  [{ label: t('user.logout'), icon: 'i-lucide-log-out', onSelect: onSignOut }]
])
</script>

<template>
  <aside class="app-sidebar" :class="{ 'is-open': mobileOpen, 'is-collapsed': isCollapsed }">
    <div class="brand">
      <NuxtLink to="/" class="brand-link" aria-label="chohle">
        <img v-if="!isCollapsed" src="/chohle.svg" alt="chohle" class="brand-logo" />
        <span v-else class="brand-mark" aria-hidden="true">c</span>
      </NuxtLink>
      <button
        class="app-sidebar__close"
        type="button"
        :aria-label="$t('common.close')"
        @click="closeMobile"
      >
        <UIcon name="i-lucide-x" class="size-4" />
      </button>
    </div>

    <nav class="nav">
      <div v-for="s in sections" :key="s.label" class="nav-section">
        <div class="nav-label eyebrow">— {{ s.label }}</div>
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
      <UDropdownMenu :items="userMenu" :ui="{ content: 'w-56' }">
        <UTooltip
          :text="username"
          :delay-duration="0"
          :disabled="!isCollapsed"
          :content="{ side: 'right', sideOffset: 12 }"
        >
          <button class="user-btn" :aria-label="username">
            <UAvatar :alt="username" size="2xs" />
            <span class="user-meta">
              <span class="user-name">{{ username }}</span>
              <span v-if="userEmail" class="user-email mono">{{ userEmail }}</span>
            </span>
            <UIcon name="i-lucide-chevrons-up-down" class="user-icon" />
          </button>
        </UTooltip>
      </UDropdownMenu>
    </div>
  </aside>
</template>
