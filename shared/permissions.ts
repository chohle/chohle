// What a member may reach. An admin may reach everything, so only the member's
// side is written down, as an allow-list: a new endpoint or page is admin-only
// until it is added here on purpose.
//
// The idea follows what Swiss business tools do for sales staff: a member
// works with customers, quotes, invoices, articles and projects. The company's
// money (income, expenses, bank, payments, reminders, tax export), the shared
// inbox, the settings and the user administration stay with the admin.
export type Role = 'admin' | 'member'

// Carved out of the areas below: a reminder is dunning, which is the admin's.
const MEMBER_DENIED = [/^\/api\/invoices\/[^/]+\/remind$/]

interface ApiRule {
  path: RegExp
  /** Allowed methods; all when left out. */
  methods?: string[]
}

const READ = ['GET', 'HEAD']

const MEMBER_API: ApiRule[] = [
  { path: /^\/api\/customers(\/|$)/ },
  { path: /^\/api\/articles(\/|$)/ },
  { path: /^\/api\/quotes(\/|$)/ },
  { path: /^\/api\/invoices(\/|$)/ },
  { path: /^\/api\/projects(\/|$)/ },
  { path: /^\/api\/conversations(\/|$)/ },
  { path: /^\/api\/email-asset(\/|$)/ },
  // The preview in the send dialogs.
  { path: /^\/api\/email\/preview$/ },
  { path: /^\/api\/uploads(\/|$)/ },
  { path: /^\/api\/search$/ },
  // Needed to write and send documents, but not to change.
  { path: /^\/api\/sender$/, methods: READ },
  { path: /^\/api\/sender\/logo$/, methods: READ },
  { path: /^\/api\/signatures(\/|$)/, methods: READ },
  // An invitation or password link opened while signed in.
  { path: /^\/api\/invite\/[^/]+$/ },
  // The member's own account.
  { path: /^\/api\/auth\/change-password$/ },
  { path: /^\/api\/auth\/2fa(\/|$)/ },
  { path: /^\/api\/auth\/sessions(\/|$)/ },
  { path: /^\/api\/locale$/ },
  { path: /^\/api\/_auth\// },
  // Icons the interface loads on demand.
  { path: /^\/api\/_nuxt_icon\// }
]

/** Pages a member may open, by first path segment. */
const MEMBER_PAGES = [
  'customers',
  'quotes',
  'invoices',
  'articles',
  'conversations',
  // The sales pipeline only: closing a procurement project books an expense.
  'sales',
  'profile',
  'settings'
]

/** Where a member lands; the dashboard shows the company's finances. */
export const MEMBER_HOME = '/invoices'

function clean(path: string): string {
  return (path.split('?')[0] || '/').replace(/\/+$/, '') || '/'
}

export function memberMayCallApi(method: string, path: string): boolean {
  if (MEMBER_DENIED.some((re) => re.test(clean(path)))) return false
  const p = clean(path)
  const m = method.toUpperCase()
  return MEMBER_API.some((rule) => rule.path.test(p) && (!rule.methods || rule.methods.includes(m)))
}

/** All an account may call while it still owes the two-factor setup. */
export function setupOnlyApi(path: string): boolean {
  return /^\/api\/(auth\/2fa(\/|$)|_auth\/|_nuxt_icon\/|locale$)/.test(clean(path))
}

/** The page on which two-factor sign-in is set up. */
export const TWO_FACTOR_PAGE = '/profile'

export function memberMayOpenPage(path: string): boolean {
  const first = clean(path).split('/')[1] ?? ''
  return MEMBER_PAGES.includes(first)
}

export function mayOpenPage(role: Role | undefined, path: string): boolean {
  return role !== 'member' || memberMayOpenPage(path)
}
