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
  <div v-else-if="data" class="dashboard-work">
    <UiPageHead
      :crumb="`${$t('nav.overview')} / ${$t('nav.dashboard')}`"
      :title="$t('dashboard.work.title', { name: user?.name || user?.username })"
      :doc-title="$t('nav.dashboard')"
      :subtitle="$t('dashboard.work.subtitle')"
    />

    <UiKpiRow :cols="4">
      <NuxtLink to="/quotes" class="dashboard-work__cell">
        <UiKpiCell :label="$t('dashboard.work.draftQuotes')" :value="data.draftQuotes" />
      </NuxtLink>
      <NuxtLink to="/quotes" class="dashboard-work__cell">
        <UiKpiCell
          :label="$t('dashboard.work.quotesWaiting')"
          :value="data.quotesWaiting"
          :delta="
            data.quotesExpiring
              ? $t('dashboard.work.quotesExpiring', { n: data.quotesExpiring })
              : undefined
          "
        />
      </NuxtLink>
      <NuxtLink to="/invoices" class="dashboard-work__cell">
        <UiKpiCell :label="$t('dashboard.work.draftInvoices')" :value="data.draftInvoices" />
      </NuxtLink>
      <NuxtLink to="/invoices" class="dashboard-work__cell">
        <UiKpiCell
          :label="$t('dashboard.work.invoicesOpen')"
          :value="data.invoicesOpen"
          :delta="
            data.invoicesOverdue
              ? $t('dashboard.work.invoicesOverdue', { n: data.invoicesOverdue })
              : undefined
          "
        />
      </NuxtLink>
    </UiKpiRow>

    <UiSectionLabel>{{ $t('dashboard.work.mine') }}</UiSectionLabel>
    <UiCard>
      <EmptyState
        v-if="!data.mine.length"
        :bordered="false"
        icon="i-lucide-file-pen"
        :title="$t('dashboard.work.emptyTitle')"
        :description="$t('dashboard.work.emptyText')"
      />
      <ul v-else class="dashboard-work__list">
        <li v-for="d in data.mine" :key="`${d.kind}-${d.id}`">
          <NuxtLink :to="`/${d.kind}s/${d.id}`" class="dashboard-work__row">
            <UIcon
              :name="d.kind === 'invoice' ? 'i-lucide-file-text' : 'i-lucide-file-pen'"
              class="size-4"
            />
            <span class="dashboard-work__what">
              <b>{{ d.number || d.title || $t(`dashboard.work.${d.kind}`) }}</b>
              <span v-if="d.number && d.title"> · {{ d.title }}</span>
            </span>
            <span class="dashboard-work__who">{{ d.customer }}</span>
            <UiOutlinedChip :status="chip(d.status)">{{
              $t(d.kind === 'quote' ? `quotes.status.${d.status}` : `status.${d.status}`)
            }}</UiOutlinedChip>
          </NuxtLink>
        </li>
      </ul>
    </UiCard>
  </div>
</template>
