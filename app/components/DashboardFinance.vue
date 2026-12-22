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
const username = computed(() => user.value?.username ?? 'there')
const month = ref(new Date().toISOString().slice(0, 7))
const year = ref(new Date().getFullYear())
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

const prevMonth = computed(() => {
  const trend = data.value?.trend ?? []
  return trend[trend.length - 2]
})
// How a figure moved since last month, as the note and arrow of its tile.
function change(current: number, previous?: number) {
  if (previous == null || previous === 0) return {}
  const pct = Math.round(((current - previous) / Math.abs(previous)) * 100)
  return {
    note: t('dashboard.vsLastMonth', { delta: `${pct >= 0 ? '+' : ''}${pct}%` }),
    trend: pct >= 0 ? ('up' as const) : ('down' as const)
  }
}
const incomeChange = computed(() =>
  change(data.value?.invoiceIncome || data.value?.income || 0, prevMonth.value?.income)
)
const expensesChange = computed(() => change(data.value?.expenses ?? 0, prevMonth.value?.expenses))
const netChange = computed(() => {
  const p = prevMonth.value
  return change(data.value?.net ?? 0, p ? p.income - p.expenses : undefined)
})

function monthLabel(ym: string) {
  return new Date(`${ym}-01`).toLocaleDateString(locale.value, { month: 'short' })
}
const money = (rappen: number) => `CHF ${chf(rappen)}`

const trendSeries = computed(() => [
  { label: t('dashboard.income'), values: (data.value?.trend ?? []).map((m) => m.income) },
  {
    label: t('dashboard.expenses'),
    values: (data.value?.trend ?? []).map((m) => m.expenses),
    muted: true
  }
])
const trendLabels = computed(() => (data.value?.trend ?? []).map((m) => monthLabel(m.month)))

const yearSeries = computed(() => [
  { label: t('dashboard.income'), values: (yearData.value?.months ?? []).map((m) => m.income) },
  {
    label: t('dashboard.expenses'),
    values: (yearData.value?.months ?? []).map((m) => m.expenses),
    muted: true
  }
])
const yearLabels = computed(() => (yearData.value?.months ?? []).map((m) => monthLabel(m.ym)))
// This year opens on the current month, any other year on December.
const yearStart = computed(() =>
  yearData.value?.year === new Date().getFullYear() ? new Date().getMonth() : undefined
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
  <div v-else-if="data" class="dashboard">
    <UiPageHead
      :title="`${$t(`dashboard.${greeting}`)}, ${username}.`"
      :doc-title="$t('nav.dashboard')"
    >
      <template #title>
        {{ $t(`dashboard.${greeting}`) }}, <em class="dashboard__name">{{ username }}</em>.
      </template>
      <template #subtitle>{{ $t('dashboard.subtitle') }}</template>
      <template #actions>
        <MonthSelect v-model="month" />
      </template>
    </UiPageHead>

    <div class="dashboard__stats">
      <UiStatTile
        featured
        :label="$t('dashboard.netHeroEyebrow')"
        currency="CHF"
        :value="chf(data.net)"
        v-bind="netChange"
      />
      <UiStatTile
        row
        :label="$t('dashboard.kpiFromCustomers')"
        currency="CHF"
        :value="chf(data.invoiceIncome || data.income)"
        v-bind="incomeChange"
      />
      <UiStatTile
        row
        :label="$t('dashboard.kpiExpected')"
        currency="CHF"
        :value="chf(data.expected)"
        :note="
          data.outstanding
            ? $t('dashboard.outstandingShort', { amount: chf(data.outstanding) })
            : undefined
        "
      />
      <UiStatTile
        row
        :label="$t('dashboard.kpiExpensesOut')"
        currency="CHF"
        :value="chf(data.expenses)"
        v-bind="expensesChange"
      />
    </div>

    <div class="dashboard__split">
      <section class="dashboard__card">
        <div class="dashboard__card-head">
          <div>
            <h2 class="dashboard__card-title">{{ $t('dashboard.incomeVsExpenses') }}</h2>
            <div class="dashboard__card-sub">{{ $t('dashboard.last6Months') }}</div>
          </div>
        </div>
        <UiBarChart :series="trendSeries" :labels="trendLabels" :format="money" />
      </section>

      <section class="dashboard__card">
        <div class="dashboard__card-head">
          <h2 class="dashboard__card-title">{{ $t('dashboard.recurringIncome') }}</h2>
          <span class="dashboard__count mono">{{ data.recurring.length }}</span>
        </div>
        <EmptyState
          v-if="!data.recurring.length"
          :bordered="false"
          icon="i-lucide-banknote"
          :title="$t('dashboard.noIncomeTitle')"
          :description="$t('dashboard.noIncomeText')"
        />
        <ul v-else class="dashboard__list">
          <li v-for="r in data.recurring" :key="r.company" class="dashboard__row">
            <span class="dashboard__row-main">
              <span class="dashboard__row-title">{{ r.company }}</span>
              <span class="dashboard__row-sub">
                {{ $t('dashboard.pays', { date: dateCh(r.pay_date) }) }}
              </span>
            </span>
            <span class="dashboard__row-value tabular">{{ money(r.salary_rappen) }}</span>
          </li>
        </ul>
      </section>
    </div>

    <section v-if="yearData" class="dashboard__card">
      <div class="dashboard__card-head">
        <div>
          <h2 class="dashboard__card-title">
            {{ $t('dashboard.cashflow', { year: yearData.year }) }}
          </h2>
          <div class="dashboard__year">
            <button class="icon-btn" :aria-label="$t('dashboard.prevYear')" @click="year--">
              <UIcon name="i-lucide-chevron-left" />
            </button>
            <span class="mono">{{ yearData.year }}</span>
            <button class="icon-btn" :aria-label="$t('dashboard.nextYear')" @click="year++">
              <UIcon name="i-lucide-chevron-right" />
            </button>
          </div>
        </div>
        <dl class="dashboard__totals">
          <div>
            <dt>{{ $t('dashboard.income') }}</dt>
            <dd class="tabular">{{ money(yearData.totals.income) }}</dd>
          </div>
          <div>
            <dt>{{ $t('dashboard.expenses') }}</dt>
            <dd class="tabular">{{ money(yearData.totals.expenses) }}</dd>
          </div>
          <div>
            <dt>{{ $t('dashboard.net') }}</dt>
            <dd class="tabular">{{ money(yearData.totals.net) }}</dd>
          </div>
        </dl>
      </div>
      <UiBarChart :series="yearSeries" :labels="yearLabels" :format="money" :initial="yearStart" />
    </section>
  </div>
</template>
