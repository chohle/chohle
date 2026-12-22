<script setup lang="ts">
interface ThreadRow {
  project_id: number
  project_name: string
  project_direction: 'sales' | 'procurement'
  project_stage: string
  customer_id: number | null
  customer_name: string | null
  total: number
  inbound: number
  outbound: number
  last_at: string
  last_subject: string
  last_direction: 'inbound' | 'outbound'
}

interface ProjectEmail {
  id: number
  project_id: number
  direction: 'outbound' | 'inbound'
  from_address: string | null
  to_address: string | null
  subject: string
  body_html: string
  body_text: string
  sent_at: string
  created_at: string
}

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const { data: threads } = await useFetch<ThreadRow[]>('/api/conversations', { default: () => [] })

// `?project=` in the URL is the open conversation. Without it the page shows
// the list.
const selectedId = computed<number | null>(() => {
  const q = Number(route.query.project)
  return Number.isFinite(q) && q > 0 ? q : null
})

function pick(id: number) {
  router.replace({ query: { ...route.query, project: String(id) } })
}
function backToList() {
  const { project: _, ...query } = route.query
  router.replace({ query })
}

// The filters above the list: one customer, only the conversations awaiting a
// reply (their last message came from the contact), and a text search over
// customer, project and last subject.
const ALL = 'all'
const company = ref<string>(ALL)
const companyOptions = computed(() => {
  const names = new Map<string, string>()
  for (const row of threads.value) {
    if (row.customer_id && row.customer_name) names.set(String(row.customer_id), row.customer_name)
  }
  const sorted = [...names].sort((a, b) => a[1].localeCompare(b[1]))
  return [
    { value: ALL, label: t('conversations.allCustomers') },
    ...sorted.map(([value, label]) => ({ value, label }))
  ]
})
const ofCompany = computed(() =>
  company.value === ALL
    ? threads.value
    : threads.value.filter((row) => String(row.customer_id) === company.value)
)

const listFilter = ref<'all' | 'awaiting'>('all')
const listFilterOptions = computed(() => [
  { value: 'all', label: `${t('conversations.filterAll')} ${ofCompany.value.length}` },
  {
    value: 'awaiting',
    label: `${t('conversations.awaiting')} ${ofCompany.value.filter((row) => row.last_direction === 'inbound').length}`
  }
])

const search = ref('')
const shownThreads = computed(() => {
  const q = search.value.trim().toLowerCase()
  const rows =
    listFilter.value === 'awaiting'
      ? ofCompany.value.filter((row) => row.last_direction === 'inbound')
      : ofCompany.value
  if (!q) return rows
  return rows.filter((row) =>
    [row.customer_name, row.project_name, row.last_subject].some((v) =>
      v?.toLowerCase().includes(q)
    )
  )
})

// Choosing a customer with a single conversation opens it straight away;
// any other change to the filters returns to the list they narrow.
watch(company, () => {
  const only = ofCompany.value.length === 1 ? ofCompany.value[0] : null
  if (company.value !== ALL && only) pick(only.project_id)
  else if (selectedId.value) backToList()
})
watch([listFilter, search], () => {
  if (selectedId.value) backToList()
})

// Right pane filter
const filter = ref<'all' | 'inbound' | 'outbound'>('all')
const filterOptions = computed(() => [
  { value: 'all', label: t('conversations.filterAll') },
  { value: 'inbound', label: t('conversations.filterReceived') },
  { value: 'outbound', label: t('conversations.filterSent') }
])

// The open conversation's messages; nothing is requested while the list shows.
const requestFetch = useRequestFetch()
const {
  data: thread,
  error: threadError,
  refresh: refreshThread
} = await useAsyncData<{ rows: ProjectEmail[] }>(
  'conversation-thread',
  () =>
    selectedId.value
      ? requestFetch<{ rows: ProjectEmail[] }>(`/api/projects/${selectedId.value}/emails`)
      : Promise.resolve({ rows: [] }),
  { default: () => ({ rows: [] }), watch: [selectedId] }
)

const filteredRows = computed<ProjectEmail[]>(() => {
  const rows = thread.value?.rows ?? []
  if (filter.value === 'all') return rows
  return rows.filter((r: ProjectEmail) => r.direction === filter.value)
})

// Group the (filtered) thread into per-subject conversations so a reply sits
// under the email it answers, and a new subject starts its own block.
const emailGroups = computed(() => groupEmailsBySubject(filteredRows.value))

const selectedThread = computed(
  () => threads.value.find((t) => t.project_id === selectedId.value) ?? null
)

const DIR_TO_SLUG: Record<'sales' | 'procurement', string> = {
  sales: 'sales',
  procurement: 'procurement'
}

// Where the "open project" header link points: the full project detail page,
// which carries the whole conversation plus quotes, invoices and budget.
const projectHref = computed(() =>
  selectedThread.value
    ? `/${DIR_TO_SLUG[selectedThread.value.project_direction]}/${selectedThread.value.project_id}`
    : '#'
)

// Replying happens in the project detail (which owns the composer): jump there
// with ?reply=<id> so it opens the composer pre-filled for this message.
function replyToMessage(ev: ProjectEmail) {
  if (!selectedThread.value) return
  router.push({ path: projectHref.value, query: { reply: ev.id } })
}

function senderLabel(ev: ProjectEmail) {
  if (ev.direction === 'outbound') return t('pipeline.detail.you')
  return selectedThread.value?.customer_name || ev.from_address || ''
}

// The newest message from the contact: what the head's Reply button answers.
const lastInbound = computed(() =>
  [...(thread.value?.rows ?? [])]
    .filter((r) => r.direction === 'inbound')
    .sort((a, b) => a.sent_at.localeCompare(b.sent_at))
    .at(-1)
)

function fmtTimestamp(s: string) {
  const ymd = s.slice(0, 10)
  const hm = s.slice(11, 16)
  return hm ? `${dateCh(ymd)} · ${hm}` : dateCh(ymd)
}
</script>

<template>
  <div class="page-conversations">
    <UiPageHead
      :crumb="`${$t('nav.workspace')} / ${$t('conversations.title')}`"
      :title="$t('conversations.title')"
      :subtitle="$t('conversations.subtitle')"
    />

    <EmptyState
      v-if="!threads.length"
      icon="i-lucide-mail"
      :title="$t('conversations.emptyTitle')"
      :description="$t('conversations.emptyText')"
    />

    <template v-else>
      <div class="page-conversations__bar">
        <USelect
          v-model="company"
          :items="companyOptions"
          value-key="value"
          class="page-conversations__company"
          :aria-label="$t('conversations.customer')"
          icon="i-lucide-building-2"
        />
        <UiSegmentedControl v-model="listFilter" :options="listFilterOptions" />
        <label class="page-conversations__search">
          <UIcon name="i-lucide-search" class="size-4" />
          <input
            v-model="search"
            type="search"
            :placeholder="$t('conversations.search')"
            :aria-label="$t('conversations.search')"
          />
        </label>
      </div>

      <div v-if="!selectedId" class="conv-list">
        <p v-if="!shownThreads.length" class="conv-list__none">
          {{ $t('conversations.noneFound') }}
        </p>
        <button
          v-for="t in shownThreads"
          :key="t.project_id"
          type="button"
          class="conv-list__row"
          @click="pick(t.project_id)"
        >
          <span class="conv-list__name">
            <span
              v-if="t.last_direction === 'inbound'"
              class="conv-list__dot"
              :title="$t('conversations.awaiting')"
            />
            {{ t.customer_name || t.project_name }}
          </span>
          <span class="conv-list__project mono">{{ t.project_name }}</span>
          <span class="conv-list__snippet">
            <span class="conv-list__dir mono">{{
              t.last_direction === 'inbound' ? '←' : '→'
            }}</span>
            {{ t.last_subject || $t('conversations.noSubject') }}
          </span>
          <span class="conv-list__count mono">{{ t.total }}</span>
          <span class="conv-list__time mono">{{ dateCh(t.last_at.slice(0, 10)) }}</span>
        </button>
      </div>

      <section v-else class="conv-thread">
        <button type="button" class="conv-thread__back ed-btn-ghost" @click="backToList">
          <UIcon name="i-lucide-arrow-left" class="size-3.5" />
          {{ $t('conversations.allConversations') }}
        </button>
        <header v-if="selectedThread" class="conv-thread__head">
          <NuxtLink
            :to="projectHref"
            class="conv-thread__open"
            :aria-label="`${$t('conversations.openProject')} — ${selectedThread.project_name}`"
          >
            <span class="conv-thread__open-main">
              <h2 class="conv-thread__title">
                {{ selectedThread.customer_name || selectedThread.project_name }}
              </h2>
              <span class="conv-thread__project mono">
                <UIcon name="i-lucide-kanban" class="size-3.5" />
                {{ selectedThread.project_name }}
              </span>
            </span>
            <span class="conv-thread__open-cue mono">
              {{ $t('conversations.openProject') }}
              <UIcon name="i-lucide-arrow-right" class="size-3.5" />
            </span>
          </NuxtLink>
          <div class="conv-thread__meta mono">
            <span>{{ selectedThread.total }} {{ $t('conversations.messages') }}</span>
            <span>· {{ selectedThread.inbound }} {{ $t('conversations.received') }}</span>
            <span>· {{ selectedThread.outbound }} {{ $t('conversations.sent') }}</span>
          </div>
          <div class="conv-thread__filter">
            <UiSegmentedControl v-model="filter" :options="filterOptions" />
            <button
              v-if="lastInbound"
              data-write
              type="button"
              class="ed-btn-primary"
              @click="replyToMessage(lastInbound)"
            >
              <UIcon name="i-lucide-reply" class="size-3.5" /> {{ $t('pipeline.detail.reply') }}
            </button>
          </div>
        </header>

        <FetchError v-if="threadError" :bordered="false" @retry="refreshThread()" />

        <div v-else-if="filteredRows.length" class="chat">
          <section v-for="g in emailGroups" :key="g.key" class="email-group">
            <header class="email-group__head">
              <h4 class="email-group__subject">{{ g.subject || $t('conversations.noSubject') }}</h4>
              <span class="email-group__count mono"
                >{{ g.messages.length }} {{ $t('conversations.messages') }}</span
              >
            </header>
            <ul class="chat-thread">
              <li
                v-for="ev in g.messages"
                :key="ev.id"
                class="chat-msg"
                :class="`is-${ev.direction}`"
              >
                <div class="chat-msg__meta mono">
                  <span class="chat-msg__who">{{ senderLabel(ev) }}</span>
                  <span>{{ fmtTimestamp(ev.sent_at) }}</span>
                </div>
                <div class="chat-msg__bubble">
                  <InboundHtml
                    v-if="ev.body_html"
                    :html="ev.body_html"
                    :inbound="ev.direction === 'inbound'"
                  />
                  <pre v-else-if="ev.body_text" class="chat-msg__bubble--text">{{
                    ev.body_text
                  }}</pre>
                </div>
                <button
                  v-if="ev.direction === 'inbound'"
                  data-write
                  type="button"
                  class="chat-msg__reply"
                  @click="replyToMessage(ev)"
                >
                  <UIcon name="i-lucide-reply" class="size-3.5" />
                  {{ $t('pipeline.detail.reply') }}
                </button>
              </li>
            </ul>
          </section>
        </div>

        <div v-else-if="selectedThread" class="conv-thread__empty">
          {{ $t('conversations.noneInFilter') }}
        </div>
      </section>
    </template>
  </div>
</template>
