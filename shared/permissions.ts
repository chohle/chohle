// What a member and an accountant may reach. An admin may reach everything, so
// only the other roles are written down, as allow-lists: a new endpoint or
// page is admin-only until it is added here on purpose.
//
// The idea follows what Swiss business tools do for sales staff: a member
// works with customers, quotes, invoices, articles and projects. The company's
// money (income, expenses, bank, payments, reminders, tax export), the shared
// inbox, the settings and the user administration stay with the admin.
//
// An accountant (a Treuhänder, a bookkeeper) reads the books and takes the tax
// export along, and changes nothing. The mailboxes, the assistant, the
// settings and the user administration are not part of the books.
import { withoutTrailingSlashes } from './utils/path'

export type Role = 'admin' | 'member' | 'accountant'
export const ROLES: Role[] = ['admin', 'member', 'accountant']

// Carved out of the areas below: a reminder is dunning, which is the admin's.
const MEMBER_DENIED = [
  /^\/api\/invoices\/[^/]+\/remind(\/|$)/,
  // Sending a letter by post is billed per letter.
  /^\/api\/letters\/[^/]+\/post(\/|$)/
]

interface ApiRule {
  path: RegExp
  /** Allowed methods; all when left out. */
  methods?: string[]
}

const READ = ['GET', 'HEAD']

// Every account's own things, whatever the role.
const OWN_ACCOUNT: ApiRule[] = [
  // An invitation or password link opened while signed in.
  { path: /^\/api\/invite\/[^/]+$/ },
  { path: /^\/api\/auth\/change-password$/ },
  { path: /^\/api\/auth\/2fa(\/|$)/ },
  { path: /^\/api\/auth\/sessions(\/|$)/ },
  { path: /^\/api\/locale$/ },
  { path: /^\/api\/_auth\// },
  // Icons the interface loads on demand.
  { path: /^\/api\/_nuxt_icon\// }
]

const MEMBER_API: ApiRule[] = [
  { path: /^\/api\/customers(\/|$)/ },
  { path: /^\/api\/articles(\/|$)/ },
  { path: /^\/api\/quotes(\/|$)/ },
  { path: /^\/api\/invoices(\/|$)/ },
  { path: /^\/api\/projects(\/|$)/ },
  { path: /^\/api\/conversations(\/|$)/ },
  { path: /^\/api\/letters(\/|$)/ },
  { path: /^\/api\/letter-templates(\/|$)/ },
  { path: /^\/api\/email-asset(\/|$)/ },
  // The preview in the send dialogs.
  { path: /^\/api\/email\/preview$/ },
  { path: /^\/api\/uploads(\/|$)/ },
  { path: /^\/api\/search$/ },
  // Their own start page. The rest of /api/summary is the company's finances.
  { path: /^\/api\/summary\/work$/, methods: READ },
  // Needed to write and send documents, but not to change.
  { path: /^\/api\/sender$/, methods: READ },
  { path: /^\/api\/sender\/logo$/, methods: READ },
  { path: /^\/api\/signatures(\/|$)/, methods: READ },
  ...OWN_ACCOUNT
]

// Mail filed under a project is correspondence, not the books.
const ACCOUNTANT_DENIED = [/^\/api\/projects\/[^/]+\/emails(\/|$)/]

// Reading only, whatever comes after the first words of the address.
const ACCOUNTANT_READ = [
  /^\/api\/customers(\/|$)/,
  /^\/api\/articles(\/|$)/,
  /^\/api\/quotes(\/|$)/,
  /^\/api\/invoices(\/|$)/,
  /^\/api\/projects(\/|$)/,
  /^\/api\/expenses(\/|$)/,
  /^\/api\/attachments(\/|$)/,
  /^\/api\/income(\/|$)/,
  /^\/api\/categories(\/|$)/,
  /^\/api\/payments$/,
  /^\/api\/reminders(\/|$)/,
  // Letters that went out by post are part of the record.
  /^\/api\/letters(\/|$)/,
  /^\/api\/letter-templates$/,
  /^\/api\/summary(\/|$)/,
  /^\/api\/activity$/,
  /^\/api\/tax-export(\/|$)/,
  /^\/api\/search$/,
  /^\/api\/email-asset(\/|$)/,
  /^\/api\/sender$/,
  /^\/api\/sender\/logo$/,
  // The statements and the state of the connection, not its key letter.
  /^\/api\/bank\/(transactions|imports|connection)$/
]

/** Pages an accountant may open: the books, without mail, assistant and history. */
const ACCOUNTANT_PAGES = [
  '',
  'customers',
  'quotes',
  'invoices',
  'articles',
  'sales',
  'procurement',
  'income',
  'expenses',
  'payments',
  'banking',
  'reminders',
  'letters',
  'categories',
  'tax-export',
  'activity',
  'profile',
  'settings'
]

/** Pages a member may open, by first path segment. */
const MEMBER_PAGES = [
  // The start page shows a member their own work (app/pages/index.vue).
  '',
  'customers',
  'quotes',
  'invoices',
  'articles',
  'conversations',
  'letters',
  // The sales pipeline only: closing a procurement project books an expense.
  'sales',
  'profile',
  'settings'
]

function clean(path: string): string {
  return withoutTrailingSlashes(path.split('?')[0] || '/') || '/'
}

export function memberMayCallApi(method: string, path: string): boolean {
  if (MEMBER_DENIED.some((re) => re.test(clean(path)))) return false
  const p = clean(path)
  const m = method.toUpperCase()
  return allows(MEMBER_API, m, p)
}

function allows(rules: ApiRule[], method: string, path: string): boolean {
  return rules.some(
    (rule) => rule.path.test(path) && (!rule.methods || rule.methods.includes(method))
  )
}

export function accountantMayCallApi(method: string, path: string): boolean {
  const p = clean(path)
  const m = method.toUpperCase()
  if (allows(OWN_ACCOUNT, m, p)) return true
  if (ACCOUNTANT_DENIED.some((re) => re.test(p))) return false
  return READ.includes(m) && ACCOUNTANT_READ.some((re) => re.test(p))
}

/** What a role may call. The middleware asks this for every request under /api. */
export function mayCallApi(role: Role | undefined, method: string, path: string): boolean {
  if (role === 'member') return memberMayCallApi(method, path)
  if (role === 'accountant') return accountantMayCallApi(method, path)
  return true
}

/** False for an accountant: the mail filed under a project is not theirs to read. */
export function mayReadProjectMail(role: Role | undefined): boolean {
  return role !== 'accountant'
}

/** False for a role that only reads: the interface then shows no way to change anything. */
export function mayWrite(role: Role | undefined): boolean {
  return role !== 'accountant'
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
  if (role === 'member') return memberMayOpenPage(path)
  if (role === 'accountant') return ACCOUNTANT_PAGES.includes(clean(path).split('/')[1] ?? '')
  return true
}
