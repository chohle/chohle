<script setup lang="ts">
// History: every change, sign-in and refused attempt, newest first. For admins.
interface Entry {
  id: number
  at: string
  user_id: number | null
  actor: string
  action: string
  target: string
  status: number
  ip: string
}
interface Payload {
  entries: Entry[]
  users: Array<{ id: number; name: string; username: string }>
}

const { t, te, locale } = useI18n()
const toast = useToast()

const q = ref('')
const user = ref<number | undefined>()
const refusedOnly = ref(false)
const query = computed(() => ({
  q: q.value.trim() || undefined,
  user: user.value,
  refused: refusedOnly.value ? '1' : undefined
}))
// Typing must not fire a request per key.
const debounced = ref(query.value)
let timer: ReturnType<typeof setTimeout> | undefined
watch(query, (next) => {
  clearTimeout(timer)
  timer = setTimeout(() => (debounced.value = next), 250)
})

const { data, error, refresh } = await useFetch<Payload>('/api/audit', { query: debounced })
const older = ref<Entry[]>([])
const exhausted = ref(false)
const loadingMore = ref(false)
watch(debounced, () => {
  older.value = []
  exhausted.value = false
})
const entries = computed(() => [...(data.value?.entries ?? []), ...older.value])
const userItems = computed(() => [
  { value: undefined, label: t('audit.everyone') },
  ...(data.value?.users ?? []).map((u) => ({ value: u.id, label: u.name || u.username }))
])

async function more() {
  const last = entries.value.at(-1)
  if (!last) return
  loadingMore.value = true
  try {
    // The filter the list on screen was loaded with, not what is being typed.
    const filter = debounced.value
    const page = await $fetch<Payload>('/api/audit', { query: { ...filter, before: last.id } })
    // The filter changed while this was on its way: these rows belong to
    // another list.
    if (filter !== debounced.value) return
    older.value.push(...page.entries)
    if (page.entries.length < 100) exhausted.value = true
  } catch {
    toast.add({ title: t('audit.moreFailed'), color: 'error' })
  } finally {
    loadingMore.value = false
  }
}

// Stored as UTC without a zone marker.
function when(utc: string): string {
  return new Date(utc.replace(' ', 'T') + 'Z').toLocaleString(locale.value, {
    dateStyle: 'medium',
    timeStyle: 'medium'
  })
}

// The areas of the app, by the first word of the address, in words the rest
// of the interface already uses.
const AREA: Record<string, string> = {
  customers: 'nav.customers',
  invoices: 'nav.invoices',
  quotes: 'nav.quotes',
  articles: 'nav.articles',
  projects: 'nav.pipeline',
  conversations: 'nav.conversations',
  letters: 'letters.title',
  'letter-templates': 'letters.templates',
  triage: 'nav.triage',
  expenses: 'nav.expenses',
  income: 'nav.income',
  categories: 'nav.categories',
  bank: 'nav.banking',
  reminders: 'nav.reminders',
  'tax-export': 'nav.taxExport',
  assistant: 'nav.assistant',
  team: 'team.tab',
  mcp: 'settings.mcp.tab',
  mailboxes: 'settings.mailSync.tab',
  signatures: 'settings.signatures.tab',
  sender: 'audit.area.profile',
  'email-template': 'settings.emailTemplate',
  'reminder-templates': 'settings.reminderTemplates.tab',
  auth: 'audit.area.account',
  _auth: 'audit.area.account',
  invite: 'audit.area.account',
  locale: 'audit.area.account'
}
const LINKED = new Set(['customers', 'invoices', 'quotes'])
// Requests that deserve their own words rather than "added" or "deleted".
const NAMED: Record<string, string> = {
  'DELETE /api/_auth/session': 'logout',
  'DELETE /api/auth/sessions': 'sessions_ended',
  'DELETE /api/auth/sessions/:id': 'session_ended',
  'POST /api/auth/change-password': 'password_changed',
  'POST /api/auth/2fa/enable': 'two_factor_on',
  'POST /api/auth/2fa/disable': 'two_factor_off',
  'POST /api/invite/:value': 'invite_accepted'
}

function describe(e: Entry): { area: string; what: string; link?: string } {
  // A named event: a sign-in, the command line, an assistant.
  if (!e.action.includes(' ')) {
    const key = `audit.event.${e.action.replaceAll('.', '_').replaceAll('-', '_')}`
    return { area: t('audit.area.account'), what: te(key) ? t(key) : e.action }
  }
  if (NAMED[e.action]) {
    return { area: t('audit.area.account'), what: t(`audit.event.${NAMED[e.action]}`) }
  }
  const [method = '', pattern = ''] = e.action.split(' ')
  const words = pattern.split('/').slice(2)
  const area = words[0] ?? ''
  // What was done, beyond "create, change, delete": send, accept, sync ...
  const step = words
    .slice(1)
    .filter((w) => !w.startsWith(':'))
    .join(' / ')
  const verb = t(`audit.verb.${method}`)
  const id = /^\/api\/([a-z-]+)\/(\d+)/.exec(e.target)
  return {
    area: AREA[area] ? t(AREA[area]) : area,
    what: step ? `${verb}: ${step}` : verb,
    link: id && LINKED.has(id[1]!) && method !== 'DELETE' ? `/${id[1]}/${id[2]}` : undefined
  }
}
</script>

<template>
  <div class="page-audit">
    <UiPageHead
      :crumb="`${$t('nav.admin')} / ${$t('nav.history')}`"
      :title="$t('nav.history')"
      :subtitle="$t('audit.subtitle')"
    />

    <div class="page-audit__filters">
      <UInput v-model="q" :placeholder="$t('audit.search')" icon="i-lucide-search" class="w-64" />
      <USelect
        v-model="user"
        :items="userItems"
        :aria-label="$t('audit.filterUser')"
        class="w-48"
      />
      <label class="page-audit__check">
        <UCheckbox v-model="refusedOnly" /> {{ $t('audit.refusedOnly') }}
      </label>
    </div>

    <UiCard>
      <FetchError v-if="error" :bordered="false" @retry="refresh()" />
      <EmptyState
        v-else-if="!entries.length"
        :bordered="false"
        icon="i-lucide-history"
        :title="$t('audit.emptyTitle')"
        :description="$t('audit.emptyText')"
      />
      <div v-else class="ed-scroll">
        <table class="ed-table">
          <thead>
            <tr>
              <th>{{ $t('audit.colWhen') }}</th>
              <th>{{ $t('audit.colWho') }}</th>
              <th>{{ $t('audit.colWhat') }}</th>
              <th>{{ $t('audit.colWhere') }}</th>
              <th>{{ $t('audit.colFrom') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="e in entries"
              :key="e.id"
              :class="{ 'page-audit__refused': e.status >= 400 }"
            >
              <!-- Times are shown in the viewer's time zone, which the server does not know. -->
              <td class="mono page-audit__when">
                <ClientOnly>{{ when(e.at) }}</ClientOnly>
              </td>
              <td>{{ e.actor }}</td>
              <td>
                <span class="page-audit__area">{{ describe(e).area }}</span>
                {{ describe(e).what }}
                <span v-if="e.status >= 400" class="page-audit__status">
                  {{
                    $t(e.status >= 499 ? 'audit.incomplete' : 'audit.refused', { status: e.status })
                  }}
                </span>
              </td>
              <td class="mono">
                <NuxtLink v-if="describe(e).link" :to="describe(e).link">{{ e.target }}</NuxtLink>
                <template v-else>{{ e.target }}</template>
              </td>
              <td class="mono">{{ e.ip }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <button
        v-if="entries.length >= 100 && !exhausted"
        class="ed-btn page-audit__more"
        type="button"
        :disabled="loadingMore"
        @click="more"
      >
        {{ $t('audit.more') }}
      </button>
    </UiCard>
  </div>
</template>
