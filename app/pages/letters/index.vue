<script setup lang="ts">
import { LETTER_PLACEHOLDERS } from '~~/shared/utils/letter'

interface LetterRow {
  id: number
  customer_id: number | null
  customer_name: string | null
  recipient: string
  subject: string
  letter_date: string
  status: 'draft' | 'final'
  created_by_name: string
}
interface Template {
  id: number
  name: string
}

const { t } = useI18n()
const toast = useToast()
const confirm = useConfirm()

const { data: letters, error } = await useFetch<LetterRow[]>('/api/letters', {
  default: () => []
})
const { data: templates, refresh: refreshTemplates } = await useFetch<Template[]>(
  '/api/letter-templates',
  { default: () => [] }
)

// A letter starts from a customer: the address and the language come from there.
const pickerOpen = ref(false)
const customerId = ref<number>()
const { data: customers } = useFetch<{ id: number; name: string }[]>('/api/customers', {
  default: () => [],
  lazy: true
})
const customerItems = computed(() => customers.value.map((c) => ({ value: c.id, label: c.name })))
const creating = ref(false)
async function create() {
  if (!customerId.value || creating.value) return
  creating.value = true
  try {
    const { id } = await $fetch<{ id: number }>('/api/letters', {
      method: 'POST',
      body: { customerId: customerId.value }
    })
    await navigateTo(`/letters/${id}`)
  } catch {
    toast.add({ title: t('letters.failed'), color: 'error' })
  } finally {
    creating.value = false
  }
}

async function removeTemplate(id: number) {
  if (!(await confirm())) return
  await $fetch(`/api/letter-templates/${id}`, { method: 'DELETE' })
  await refreshTemplates()
}

// The first line of the address stands in when the customer is gone.
const who = (l: LetterRow) => l.customer_name || l.recipient.split('\n')[0] || '—'
const open = (id: number) => navigateTo(`/letters/${id}`)
// Written here: a closing brace inside the template would end the interpolation.
const braced = (name: string) => '{' + name + '}'
</script>

<template>
  <div class="page-letters">
    <UiPageHead
      :crumb="`${$t('nav.mail')} / ${$t('letters.title')}`"
      :title="$t('letters.title')"
      :subtitle="$t('letters.subtitle')"
    >
      <template #actions>
        <button data-write class="ed-btn-primary" type="button" @click="pickerOpen = true">
          <UIcon name="i-lucide-plus" class="size-3.5" /> {{ $t('letters.new') }}
        </button>
      </template>
    </UiPageHead>

    <FetchError v-if="error" />
    <UiCard v-else>
      <EmptyState
        v-if="!letters.length"
        :bordered="false"
        icon="i-lucide-mailbox"
        :title="$t('letters.emptyTitle')"
        :description="$t('letters.emptyText')"
      />
      <div v-else class="ed-scroll">
        <table class="ed-table">
          <thead>
            <tr>
              <th>{{ $t('common.date') }}</th>
              <th>{{ $t('customers.colCustomer') }}</th>
              <th>{{ $t('letters.subject') }}</th>
              <th>{{ $t('invoices.statusLabel') }}</th>
              <th>{{ $t('letters.writtenBy') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="l in letters"
              :key="l.id"
              tabindex="0"
              role="button"
              class="row"
              @click="open(l.id)"
              @keydown.enter="open(l.id)"
              @keydown.space.prevent="open(l.id)"
            >
              <td class="mono">{{ dateCh(l.letter_date) }}</td>
              <td>{{ who(l) }}</td>
              <td class="page-letters__muted">{{ l.subject || $t('letters.noSubject') }}</td>
              <td>
                <UiOutlinedChip :status="l.status === 'final' ? 'paid' : 'draft'">{{
                  l.status === 'final' ? $t('letters.statusFinal') : $t('status.draft')
                }}</UiOutlinedChip>
              </td>
              <td class="page-letters__muted">{{ l.created_by_name || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiCard>

    <UiSectionLabel>{{ $t('letters.templates') }}</UiSectionLabel>
    <UiCard>
      <p class="page-letters__hint">
        {{ $t('letters.templatesHint') }}
        <code v-for="p in LETTER_PLACEHOLDERS" :key="p" class="mono">{{ braced(p) }}</code>
      </p>
      <p v-if="!templates.length" class="page-letters__muted">{{ $t('letters.noTemplates') }}</p>
      <ul v-else class="page-letters__templates">
        <li v-for="tpl in templates" :key="tpl.id">
          <span>{{ tpl.name }}</span>
          <button
            data-write
            type="button"
            class="ed-btn-ghost"
            :aria-label="`${$t('common.delete')}: ${tpl.name}`"
            @click="removeTemplate(tpl.id)"
          >
            <UIcon name="i-lucide-trash-2" class="size-3.5" /> {{ $t('common.delete') }}
          </button>
        </li>
      </ul>
    </UiCard>

    <UModal v-model:open="pickerOpen" :title="$t('letters.new')">
      <template #body>
        <UFormField :label="$t('customers.colCustomer')">
          <USelectMenu
            v-model="customerId"
            :items="customerItems"
            value-key="value"
            class="w-full"
            :placeholder="$t('letters.chooseCustomer')"
          />
        </UFormField>
        <div class="page-letters__modal-foot">
          <button class="ed-btn-ghost" type="button" @click="pickerOpen = false">
            {{ $t('common.cancel') }}
          </button>
          <button
            class="ed-btn-primary"
            type="button"
            :disabled="!customerId || creating"
            @click="create"
          >
            {{ $t('letters.create') }}
          </button>
        </div>
      </template>
    </UModal>
  </div>
</template>
