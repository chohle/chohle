<script setup lang="ts">
interface Summary {
  month: string
  income: number
  invoiceIncome: number
  expenses: number
  net: number
  expected: number
  outstanding: number
  byCategory: { name: string; color: string; icon: string; total: number }[]
  trend: { month: string; income: number; expenses: number }[]
  recurring: {
    company: string
    salary_rappen: number
    paid: boolean
    pay_date: string
    reason: string | null
  }[]
}

interface YearSummary {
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

const money = (rappen: number) => `CHF ${chf(rappen)}`
const series = computed(() => [
  { label: t('dashboard.income'), values: months.value.map((m) => m.income) },
  { label: t('dashboard.expenses'), values: months.value.map((m) => m.expenses), muted: true }
])
const labels = computed(() => months.value.map((m) => monthName(m.ym, 'short', false)))
const titles = computed(() => months.value.map((m) => monthName(m.ym, 'long')))

const categoryTotal = computed(() =>
  (data.value?.byCategory ?? []).reduce((sum, c) => sum + c.total, 0)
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

      <UiSubStrip>
        <UiSubStripItem
          :label="$t('dashboard.kpiFromCustomers')"
          currency="CHF"
          :value="chf(data.invoiceIncome || data.income)"
          :delta="deltaText(incomeDelta)"
        />
        <UiSubStripItem
          :label="$t('dashboard.kpiExpected')"
          currency="CHF"
          :value="chf(data.expected)"
          :delta="
            data.outstanding
              ? $t('dashboard.outstandingShort', { amount: chf(data.outstanding) })
              : ''
          "
        />
        <UiSubStripItem
          :label="$t('dashboard.kpiExpensesOut')"
          currency="CHF"
          :value="chf(data.expenses)"
          :delta="deltaText(expensesDelta)"
        />
      </UiSubStrip>

      <UiSectionLabel>{{ periodLabel }}</UiSectionLabel>

      <div class="page-overview__grid">
        <UiCard>
          <div class="page-overview__card-head">
            <div class="eyebrow">{{ $t('dashboard.byCategory') }}</div>
          </div>
          <EmptyState
            v-if="!data.byCategory.length"
            :bordered="false"
            icon="i-lucide-receipt"
            :title="$t('expenses.emptyTitle')"
          />
          <ul v-else class="page-overview__list">
            <li v-for="c in data.byCategory" :key="c.name" class="page-overview__row">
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
            v-if="!data.recurring.length"
            :bordered="false"
            icon="i-lucide-banknote"
            :title="$t('dashboard.noIncomeTitle')"
            :description="$t('dashboard.noIncomeText')"
          />
          <ul v-else class="page-overview__list">
            <li v-for="r in data.recurring" :key="r.company" class="page-overview__row">
              <span class="page-overview__row-main">
                <span class="page-overview__row-title">{{ r.company }}</span>
                <span class="page-overview__row-sub">
                  {{ $t('dashboard.pays', { date: dateCh(r.pay_date) }) }}
                </span>
              </span>
              <span class="page-overview__row-value mono">{{ money(r.salary_rappen) }}</span>
            </li>
          </ul>
        </UiCard>
      </div>
    </template>

    <template v-else>
      <UiHero :eyebrow="$t('dashboard.netPeriod')" currency="CHF" :value="chf(totals.net)" />

      <UiSubStrip>
        <UiSubStripItem
          :label="$t('dashboard.income')"
          currency="CHF"
          :value="chf(totals.income)"
        />
        <UiSubStripItem
          :label="$t('dashboard.expenses')"
          currency="CHF"
          :value="chf(totals.expenses)"
        />
        <UiSubStripItem
          :label="$t('dashboard.avgNet')"
          currency="CHF"
          :value="chf(totals.average)"
        />
      </UiSubStrip>

      <UiSectionLabel>{{ periodLabel }}</UiSectionLabel>

      <UiCard>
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
        <UiBarChart :series="series" :labels="labels" :titles="titles" :format="money" />
      </UiCard>
    </template>
  </div>
</template>
