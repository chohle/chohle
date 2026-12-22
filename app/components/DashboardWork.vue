<script setup lang="ts">
// A member's start page: what waits for someone, and their own latest
// documents. The company's finances stay on the admin's dashboard.
interface WorkDocument {
  kind: 'invoice' | 'quote'
  id: number
  number: string
  title: string
  customer: string
  status: 'draft' | 'sent' | 'paid' | 'accepted' | 'declined'
  created_at: string
}
interface WorkSummary {
  draftQuotes: number
  quotesWaiting: number
  quotesExpiring: number
  draftInvoices: number
  invoicesOpen: number
  invoicesOverdue: number
  mine: WorkDocument[]
}

const { user } = useUserSession()
const { data, error, refresh } = await useFetch<WorkSummary>('/api/summary/work')

const chip = (status: WorkDocument['status']) =>
  status === 'accepted' ? 'paid' : status === 'declined' ? 'overdue' : status
</script>

<template>
  <FetchError v-if="error" @retry="refresh()" />
  <div v-else-if="data" class="dashboard dashboard--work">
    <UiPageHead
      :title="$t('dashboard.work.title', { name: user?.name || user?.username })"
      :doc-title="$t('nav.dashboard')"
      :subtitle="$t('dashboard.work.subtitle')"
    />

    <div class="dashboard__stats dashboard__stats--even">
      <NuxtLink to="/quotes" class="dashboard__stat-link">
        <UiStatTile :label="$t('dashboard.work.draftQuotes')" :value="data.draftQuotes" />
      </NuxtLink>
      <NuxtLink to="/quotes" class="dashboard__stat-link">
        <UiStatTile
          :label="$t('dashboard.work.quotesWaiting')"
          :value="data.quotesWaiting"
          :note="
            data.quotesExpiring
              ? $t('dashboard.work.quotesExpiring', { n: data.quotesExpiring })
              : undefined
          "
        />
      </NuxtLink>
      <NuxtLink to="/invoices" class="dashboard__stat-link">
        <UiStatTile :label="$t('dashboard.work.draftInvoices')" :value="data.draftInvoices" />
      </NuxtLink>
      <NuxtLink to="/invoices" class="dashboard__stat-link">
        <UiStatTile
          :label="$t('dashboard.work.invoicesOpen')"
          :value="data.invoicesOpen"
          :note="
            data.invoicesOverdue
              ? $t('dashboard.work.invoicesOverdue', { n: data.invoicesOverdue })
              : undefined
          "
        />
      </NuxtLink>
    </div>

    <section class="dashboard__card">
      <div class="dashboard__card-head">
        <h2 class="dashboard__card-title">{{ $t('dashboard.work.mine') }}</h2>
      </div>
      <EmptyState
        v-if="!data.mine.length"
        :bordered="false"
        icon="i-lucide-file-pen"
        :title="$t('dashboard.work.emptyTitle')"
        :description="$t('dashboard.work.emptyText')"
      />
      <ul v-else class="dashboard__list">
        <li v-for="d in data.mine" :key="`${d.kind}-${d.id}`">
          <NuxtLink :to="`/${d.kind}s/${d.id}`" class="dashboard__row dashboard__row--link">
            <UIcon
              :name="d.kind === 'invoice' ? 'i-lucide-file-text' : 'i-lucide-file-pen'"
              class="dashboard__row-icon"
            />
            <span class="dashboard__row-main">
              <span class="dashboard__row-title">
                {{ d.number || d.title || $t(`dashboard.work.${d.kind}`) }}
                <template v-if="d.number && d.title"> · {{ d.title }}</template>
              </span>
              <span class="dashboard__row-sub">{{ d.customer }}</span>
            </span>
            <UiOutlinedChip :status="chip(d.status)">{{ $t(`status.${d.status}`) }}</UiOutlinedChip>
          </NuxtLink>
        </li>
      </ul>
    </section>
  </div>
</template>
