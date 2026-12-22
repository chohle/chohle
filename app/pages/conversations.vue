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

// `?project=` in the URL drives which thread the right pane shows. Defaults
// to the first thread on load so the user always sees something.
const selectedId = computed<number | null>(() => {
  const q = Number(route.query.project)
  if (Number.isFinite(q) && q > 0) return q
  return threads.value[0]?.project_id ?? null
})

function pick(id: number) {
  router.replace({ query: { ...route.query, project: String(id) } })
}

// On a phone there is room for the list or for one conversation, not both:
// the conversation shows once one was picked, and "Back" returns to the list.
const picked = computed(() => !!route.query.project)
function backToList() {
  const { project: _, ...query } = route.query
  router.replace({ query })
}

// The list narrows to the conversations whose customer, project or last
// subject contains what was typed.
const search = ref('')
// A conversation waits for a reply while its last message came from the contact.
const listFilter = ref<'all' | 'awaiting'>('all')
const awaitingCount = computed(
  () => threads.value.filter((row) => row.last_direction === 'inbound').length
)
const listFilterOptions = computed(() => [
  { value: 'all', label: `${t('conversations.filterAll')} ${threads.value.length}` },
  { value: 'awaiting', label: `${t('conversations.awaiting')} ${awaitingCount.value}` }
])
const shownThreads = computed(() => {
  const q = search.value.trim().toLowerCase()
  const rows =
    listFilter.value === 'awaiting'
      ? threads.value.filter((row) => row.last_direction === 'inbound')
      : threads.value
  if (!q) return rows
  return rows.filter((row) =>
    [row.customer_name, row.project_name, row.last_subject].some((v) =>
      v?.toLowerCase().includes(q)
    )
  )
})

// Right pane filter
const filter = ref<'all' | 'inbound' | 'outbound'>('all')
const filterOptions = computed(() => [
  { value: 'all', label: t('conversations.filterAll') },
  { value: 'inbound', label: t('conversations.filterReceived') },
  { value: 'outbound', label: t('conversations.filterSent') }
])

// `messagesUrl` is `null` when no project is selected. Nuxt's `useFetch` request
// type only models string URLs, so the nullable computed is cast to the request
// shape Nuxt expects. The runtime value (including `null`) is passed through
// unchanged; the cast is purely to satisfy the overload and keep the explicit
// `{ rows: ProjectEmail[] }` response generic.
const messagesUrl = computed<string | null>(() =>
  selectedId.value ? `/api/projects/${selectedId.value}/emails` : null
)
const {
  data: thread,
  error: threadError,
  refresh: refreshThread
} = await useFetch<{ rows: ProjectEmail[] }>(messagesUrl as Ref<string>, {
  default: () => ({ rows: [] }),
  watch: [messagesUrl]
})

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

// `tabindex="0"` rows are keyboard navigable. Scroll the selected thread row
// into view when the route changes (e.g. via ?project= from the URL).
const listRef = ref<HTMLElement>()
watch(selectedId, async () => {
  await nextTick()
  listRef.value
    ?.querySelector<HTMLElement>('.conv-list__row.is-active')
    ?.scrollIntoView({ block: 'nearest' })
})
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

    <div v-else class="page-conversations__shell" :class="{ 'is-picked': picked }">
      <aside ref="listRef" class="conv-list">
        <label class="conv-list__search">
          <UIcon name="i-lucide-search" class="size-4" />
          <input
            v-model="search"
            type="search"
            :placeholder="$t('conversations.search')"
            :aria-label="$t('conversations.search')"
          />
        </label>
        <div class="conv-list__filter">
          <UiSegmentedControl v-model="listFilter" :options="listFilterOptions" />
        </div>
        <p v-if="!shownThreads.length" class="conv-list__none">
          {{ $t('conversations.noneFound') }}
        </p>
        <button
          v-for="t in shownThreads"
          :key="t.project_id"
          type="button"
          class="conv-list__row"
          :class="{ 'is-active': t.project_id === selectedId }"
          @click="pick(t.project_id)"
        >
          <div class="conv-list__row-head">
            <span class="conv-list__name">
              <span
                v-if="t.last_direction === 'inbound'"
                class="conv-list__dot"
                :title="$t('conversations.awaiting')"
              />
              {{ t.customer_name || t.project_name }}
            </span>
            <span class="conv-list__time mono">{{ dateCh(t.last_at.slice(0, 10)) }}</span>
          </div>
          <div class="conv-list__row-sub">
            <span class="conv-list__project mono">{{ t.project_name }}</span>
            <span class="conv-list__count mono">{{ t.total }}</span>
          </div>
          <div class="conv-list__row-snippet">
            <span class="conv-list__dir mono">{{
              t.last_direction === 'inbound' ? '←' : '→'
            }}</span>
            {{ t.last_subject || $t('conversations.noSubject') }}
          </div>
        </button>
      </aside>

      <section class="conv-thread">
        <button type="button" class="conv-thread__back ed-btn-ghost" @click="backToList">
          <UIcon name="i-lucide-arrow-left" class="size-3.5" /> {{ $t('conversations.title') }}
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
    </div>
  </div>
</template>
