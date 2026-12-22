import { mayOpenPage } from '~~/shared/permissions'

// The navigation of the app, defined once: the desktop sidebar and the mobile
// tab bar both render it, so a page can never be reachable in one and missing
// in the other.

/** A link to a page. */
export interface NavItem {
  label: string
  icon: string
  to: string
  count?: number | string
}
/** A parent that holds links but is not a page itself. */
export interface NavGroup {
  label: string
  icon: string
  children: NavItem[]
}
export type NavEntry = NavItem | NavGroup
export interface NavSection {
  key: string
  label: string
  /** Shown without a heading in the sidebar. */
  plain?: boolean
  /** On a phone, part of the last tab ("More") instead of a tab of its own. */
  more?: boolean
  icon: string
  items: NavEntry[]
}

export function isNavGroup(e: NavEntry): e is NavGroup {
  return 'children' in e
}

export function useAppNav() {
  const { t } = useI18n()
  const route = useRoute()
  const { user, clear } = useUserSession()
  // The number of unassigned inbound mails drives the badge next to their link.
  const { count: triageCount } = useTriageCount()
  // The assistant link only appears when the assistant is enabled for this instance.
  const assistantEnabled = computed(() => !!useRuntimeConfig().public.assistantEnabled)

  // Grouped by task: what you look at first, billing a customer, the books,
  // the mail, and the lists that are set up once.
  const allSections = computed<NavSection[]>(() => [
    {
      key: 'overview',
      label: t('nav.overview'),
      plain: true,
      icon: 'i-lucide-layout-dashboard',
      items: [
        { label: t('nav.dashboard'), icon: 'i-lucide-layout-dashboard', to: '/' },
        { label: t('nav.activity'), icon: 'i-lucide-activity', to: '/activity' }
      ]
    },
    {
      key: 'invoicing',
      label: t('nav.invoicing'),
      icon: 'i-lucide-file-text',
      items: [
        { label: t('nav.invoices'), icon: 'i-lucide-file-text', to: '/invoices' },
        { label: t('nav.quotes'), icon: 'i-lucide-file-pen', to: '/quotes' },
        { label: t('nav.customers'), icon: 'i-lucide-users', to: '/customers' },
        {
          label: t('nav.pipeline'),
          icon: 'i-lucide-kanban',
          children: [
            { label: t('nav.vertrieb'), icon: 'i-lucide-trending-up', to: '/sales' },
            { label: t('nav.einkauf'), icon: 'i-lucide-shopping-cart', to: '/procurement' }
          ]
        },
        { label: t('nav.reminders'), icon: 'i-lucide-bell', to: '/reminders' }
      ]
    },
    {
      key: 'finance',
      label: t('nav.finance'),
      icon: 'i-lucide-wallet',
      items: [
        { label: t('nav.expenses'), icon: 'i-lucide-receipt', to: '/expenses' },
        { label: t('nav.income'), icon: 'i-lucide-banknote', to: '/income' },
        { label: t('nav.payments'), icon: 'i-lucide-wallet', to: '/payments' },
        { label: t('nav.banking'), icon: 'i-lucide-landmark', to: '/banking' },
        { label: t('nav.taxExport'), icon: 'i-lucide-file-down', to: '/tax-export' }
      ]
    },
    {
      key: 'mail',
      label: t('nav.mail'),
      icon: 'i-lucide-mail',
      items: [
        { label: t('nav.conversations'), icon: 'i-lucide-mail', to: '/conversations' },
        {
          label: t('nav.triage'),
          icon: 'i-lucide-inbox',
          to: '/triage',
          count: triageCount.value > 0 ? triageCount.value : undefined
        }
      ]
    },
    {
      key: 'catalog',
      label: t('nav.catalog'),
      plain: true,
      more: true,
      icon: 'i-lucide-library',
      items: [
        {
          label: t('nav.catalog'),
          icon: 'i-lucide-library',
          children: [
            { label: t('nav.articles'), icon: 'i-lucide-package', to: '/articles' },
            { label: t('nav.categories'), icon: 'i-lucide-tags', to: '/categories' }
          ]
        }
      ]
    },
    // The assistant is its own section, shown only when enabled for this instance.
    ...(assistantEnabled.value
      ? [
          {
            key: 'assistant',
            label: t('nav.assistantSection'),
            more: true,
            icon: 'i-lucide-sparkles',
            items: [{ label: t('nav.assistant'), icon: 'i-lucide-sparkles', to: '/assistant' }]
          }
        ]
      : []),
    // Admin-only pages; the section disappears for every other role.
    {
      key: 'admin',
      label: t('nav.admin'),
      more: true,
      icon: 'i-lucide-shield',
      items: [{ label: t('nav.history'), icon: 'i-lucide-history', to: '/audit' }]
    }
  ])

  // A member only sees the areas they may open (shared/permissions.ts).
  const allowed = (to: string) => mayOpenPage(user.value?.role, to)
  const sections = computed<NavSection[]>(() =>
    allSections.value
      .map((section) => ({
        ...section,
        items: section.items
          .map((e) =>
            isNavGroup(e) ? { ...e, children: e.children.filter((c) => allowed(c.to)) } : e
          )
          .filter((e) => (isNavGroup(e) ? e.children.length > 0 : allowed(e.to)))
      }))
      .filter((section) => section.items.length > 0)
  )

  /** The account's own pages: what the user menu and the profile tab offer. */
  const accountLinks = computed<NavItem[]>(() =>
    [
      { label: t('user.profile'), icon: 'i-lucide-user', to: '/profile' },
      { label: t('user.billing'), icon: 'i-lucide-credit-card', to: '/billing' },
      { label: t('user.settings'), icon: 'i-lucide-settings', to: '/settings' }
    ].filter((item) => allowed(item.to))
  )

  function isActive(to: string) {
    if (to === '/') return route.path === '/'
    return route.path === to || route.path.startsWith(to + '/')
  }

  async function signOut() {
    await clear()
    await navigateTo('/login')
  }

  return { sections, accountLinks, isActive, signOut }
}
