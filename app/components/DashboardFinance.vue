<script setup lang="ts">
interface Summary {
  month: string
  income: number
  invoiceIncome: number
  expenses: number
  net: number
  expected: number
  outstanding: number
  invoices: { open: number; overdue: number }
  byCategory: { name: string; color: string; icon: string; total: number }[]
  trend: { month: string; income: number; expenses: number }[]
  recurring: {
    company: string
    salary_rappen: number
    paid: boolean
    pay_date: string
    reason: string | null
  }[]
  half: Breakdown
}

// Expenses per category and what each income source paid, over several months.
interface Breakdown {
  byCategory: { name: string; total: number }[]
  recurring: { company: string; total: number; payments: number }[]
}

interface YearSummary extends Breakdown {
  year: number
  months: { ym: string; income: number; expenses: number; net: number }[]
  totals: { income: number; expenses: number; net: number }
}

const { t, locale } = useI18n()
const { user } = useUserSession()
const username = computed(() => user.value?.username ?? '')

// One period for the whole page: a month, the six months up to it, or its year.
type Range = 'month' | 'half' | 'year'
const range = ref<Range>('month')
const month = ref(new Date().toISOString().slice(0, 7))
const year = computed(() => Number(month.value.slice(0, 4)))
const ranges = computed(() => [
  { value: 'month', label: t('dashboard.rangeMonth') },
  { value: 'half', label: t('dashboard.rangeHalf') },
  { value: 'year', label: t('dashboard.rangeYear') }
])

const {
  data,
  error: summaryError,
  refresh: refreshSummary
} = await useFetch<Summary>('/api/summary', { query: { month } })
const {
  data: yearData,
  error: yearError,
  refresh: refreshYear
} = await useFetch<YearSummary>('/api/summary/year', { query: { year } })

const loadError = computed(() => summaryError.value || yearError.value)
function reloadAll() {
  refreshSummary()
  refreshYear()
}

const monthDate = (ym: string) => new Date(`${ym}-01`)
const monthName = (ym: string, month: 'short' | 'long', withYear = true) =>
  monthDate(ym).toLocaleDateString(locale.value, { month, year: withYear ? 'numeric' : undefined })

// The months a longer period is made of; empty while a single month shows.
const months = computed(() => {
  if (range.value === 'half') return (data.value?.trend ?? []).map((m) => ({ ym: m.month, ...m }))
  if (range.value === 'year') return yearData.value?.months ?? []
  return []
})
const totals = computed(() => {
  const income = months.value.reduce((sum, m) => sum + m.income, 0)
  const expenses = months.value.reduce((sum, m) => sum + m.expenses, 0)
  // Months without any booking (the rest of a running year) do not pull the
  // average down.
  const booked = months.value.filter((m) => m.income || m.expenses).length
  return { income, expenses, net: income - expenses, average: (income - expenses) / (booked || 1) }
})

const periodLabel = computed(() => {
  if (range.value === 'year') return String(year.value)
  const first = months.value[0]?.ym
  if (range.value === 'month' || !first) return monthName(month.value, 'long')
  const sameYear = first.slice(0, 4) === month.value.slice(0, 4)
  return `${monthName(first, 'short', !sameYear)} – ${monthName(month.value, 'short')}`
})

const prevMonth = computed(() => {
  const trend = data.value?.trend ?? []
  return trend[trend.length - 2]
})
function pctDelta(current: number, previous?: number) {
  if (previous == null || previous === 0) return null
  return Math.round(((current - previous) / previous) * 100)
}
function deltaText(d: number | null) {
  if (d == null) return ''
  return t('dashboard.vsLastMonth', { delta: `${d >= 0 ? '+' : ''}${d}%` })
}
const incomeDelta = computed(() => pctDelta(data.value?.income ?? 0, prevMonth.value?.income))
const expensesDelta = computed(() => pctDelta(data.value?.expenses ?? 0, prevMonth.value?.expenses))
const netDelta = computed(() => {
  const p = prevMonth.value
  return pctDelta(data.value?.net ?? 0, p ? p.income - p.expenses : undefined)
})

const overdueText = computed(() =>
  data.value?.invoices.overdue
    ? t('dashboard.overdueShort', { amount: chf(data.value.invoices.overdue) })
    : ''
)

const money = (rappen: number) => `CHF ${chf(rappen)}`
const series = computed(() => [
  { label: t('dashboard.income'), values: months.value.map((m) => m.income) },
  { label: t('dashboard.expenses'), values: months.value.map((m) => m.expenses), muted: true }
])
const labels = computed(() => months.value.map((m) => monthName(m.ym, 'short', false)))
const titles = computed(() => months.value.map((m) => monthName(m.ym, 'long')))

// The two lists under the figures, for whichever period shows.
const breakdown = computed(() => (range.value === 'half' ? data.value?.half : yearData.value))
const categories = computed(
  () => (range.value === 'month' ? data.value?.byCategory : breakdown.value?.byCategory) ?? []
)
const categoryTotal = computed(() => categories.value.reduce((sum, c) => sum + c.total, 0))
const incomeRows = computed(() =>
  range.value === 'month'
    ? (data.value?.recurring ?? []).map((r) => ({
        company: r.company,
        sub: t('dashboard.pays', { date: dateCh(r.pay_date) }),
        amount: r.salary_rappen
      }))
    : (breakdown.value?.recurring ?? []).map((r) => ({
        company: r.company,
        sub: t('dashboard.paymentsReceived', { n: r.payments }),
        amount: r.total
      }))
)

// Chosen once on the server and hydrated as-is via useState, so the greeting
// cannot differ between the server's render and the browser's.
const greeting = useState('dashboard-greeting', () => {
  const h = new Date().getHours()
  return h < 12 ? 'greetingMorning' : h < 18 ? 'greetingAfternoon' : 'greetingEvening'
})
</script>

<template>
  <FetchError v-if="loadError" @retry="reloadAll()" />
  <div v-else-if="data" class="page-overview">
    <UiPageHead
      :crumb="`${$t('nav.workspace')} / ${$t('nav.dashboard')}`"
      :title="`${$t(`dashboard.${greeting}`)}, ${username}.`"
      :doc-title="$t('nav.dashboard')"
      :subtitle="$t('dashboard.subtitle')"
    >
      <template #actions>
        <UiSegmentedControl
          v-model="range"
          :options="ranges"
          :aria-label="$t('dashboard.period')"
        />
        <MonthSelect
          v-model="month"
          :step="range === 'year' ? 12 : 1"
          :label="periodLabel"
          :prev-label="$t('dashboard.prevPeriod')"
          :next-label="$t('dashboard.nextPeriod')"
        />
      </template>
    </UiPageHead>

    <template v-if="range === 'month'">
      <UiHero
        :eyebrow="$t('dashboard.netHeroEyebrow')"
        currency="CHF"
        :value="chf(data.net)"
        :delta="deltaText(netDelta)"
      />

      <UiKpiRow>
        <UiKpiCell
          :label="$t('dashboard.income')"
          currency="CHF"
          :value="chf(data.income)"
          :delta="deltaText(incomeDelta)"
        />
        <UiKpiCell
          :label="$t('dashboard.expenses')"
          currency="CHF"
          :value="chf(data.expenses)"
          :delta="deltaText(expensesDelta)"
        />
        <UiKpiCell
          :label="$t('dashboard.openInvoices')"
          currency="CHF"
          :value="chf(data.invoices.open)"
          :delta="overdueText"
          warn
        />
        <UiKpiCell
          :label="$t('dashboard.kpiExpected')"
          currency="CHF"
          :value="chf(data.expected)"
          :delta="
            data.outstanding
              ? $t('dashboard.outstandingShort', { amount: chf(data.outstanding) })
              : ''
          "
        />
      </UiKpiRow>
    </template>

    <template v-else>
      <UiHero :eyebrow="$t('dashboard.netPeriod')" currency="CHF" :value="chf(totals.net)" />

      <UiKpiRow>
        <UiKpiCell :label="$t('dashboard.income')" currency="CHF" :value="chf(totals.income)" />
        <UiKpiCell :label="$t('dashboard.expenses')" currency="CHF" :value="chf(totals.expenses)" />
        <UiKpiCell :label="$t('dashboard.avgNet')" currency="CHF" :value="chf(totals.average)" />
        <UiKpiCell
          :label="$t('dashboard.openInvoices')"
          currency="CHF"
          :value="chf(data.invoices.open)"
          :delta="overdueText"
          warn
        />
      </UiKpiRow>

      <UiCard class="page-overview__chart">
        <div class="page-overview__card-head">
          <div class="eyebrow">{{ $t('dashboard.incomeVsExpenses') }}</div>
          <div class="page-overview__legend mono">
            <span>
              <span class="page-overview__lg-dot page-overview__lg-dot--ink" />
              {{ $t('dashboard.income') }}
            </span>
            <span>
              <span class="page-overview__lg-dot page-overview__lg-dot--muted" />
              {{ $t('dashboard.expenses') }}
            </span>
          </div>
        </div>
        <UiBarChart
          :series="series"
          :labels="labels"
          :titles="titles"
          :format="money"
          :figure="chf"
        />
      </UiCard>
    </template>

    <UiSectionLabel>{{ periodLabel }}</UiSectionLabel>

    <div class="page-overview__grid">
      <UiCard>
        <div class="page-overview__card-head">
          <div class="eyebrow">{{ $t('dashboard.byCategory') }}</div>
        </div>
        <EmptyState
          v-if="!categories.length"
          :bordered="false"
          icon="i-lucide-receipt"
          :title="$t('expenses.emptyTitle')"
        />
        <ul v-else class="page-overview__list">
          <li v-for="c in categories" :key="c.name" class="page-overview__row">
            <span class="page-overview__row-main">
              <span class="page-overview__row-title">{{ c.name }}</span>
              <span class="page-overview__share">
                <span :style="{ width: `${(c.total / (categoryTotal || 1)) * 100}%` }" />
              </span>
            </span>
            <span class="page-overview__row-value mono">{{ money(c.total) }}</span>
          </li>
        </ul>
      </UiCard>

      <UiCard>
        <div class="page-overview__card-head">
          <div class="eyebrow">{{ $t('dashboard.recurringIncome') }}</div>
        </div>
        <EmptyState
          v-if="!incomeRows.length"
          :bordered="false"
          icon="i-lucide-banknote"
          :title="$t('dashboard.noIncomeTitle')"
          :description="$t('dashboard.noIncomeText')"
        />
        <ul v-else class="page-overview__list">
          <li v-for="r in incomeRows" :key="r.company" class="page-overview__row">
            <span class="page-overview__row-main">
              <span class="page-overview__row-title">{{ r.company }}</span>
              <span class="page-overview__row-sub">{{ r.sub }}</span>
            </span>
            <span class="page-overview__row-value mono">{{ money(r.amount) }}</span>
          </li>
        </ul>
      </UiCard>
    </div>
  </div>
</template>
