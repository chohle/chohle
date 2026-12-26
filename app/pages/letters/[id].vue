<script setup lang="ts">
import { fillLetterPlaceholders } from '~~/shared/utils/letter'

interface Letter {
  id: number
  customer_id: number | null
  customer_name: string | null
  customer_contact: string | null
  recipient: string
  language: string
  format: 'c5' | 'c4'
  window_side: 'left' | 'right'
  letter_date: string
  subject: string
  body: string
  closing: string
  status: 'draft' | 'final'
  finalized_at: string | null
  created_by_name: string
  post_status: string | null
  deletable: boolean
  signature: boolean
  signature_available: boolean
  duplicates: { id: number; letter_date: string; status: 'draft' | 'final' }[]
  post_postage: string | null
  post_sent_at: string | null
  post_error: string | null
  post_available: boolean
  post_unclear: boolean
  invoice_id: number | null
  invoice_number: string | null
  reminder_level: 1 | 2 | 3 | null
  admin_only: boolean
}
interface Template {
  id: number
  name: string
  subject: string
  body: string
  closing: string
}

const { t } = useI18n()
const route = useRoute()
const toast = useToast()
const confirm = useConfirm()
const canWrite = useCanWrite()
const id = route.params.id as string

const { data: letter, refresh } = await useFetch<Letter>(`/api/letters/${id}`)
if (!letter.value) throw createError({ statusCode: 404, statusMessage: 'Not found', fatal: true })

const form = reactive({
  recipient: letter.value.recipient,
  language: letter.value.language,
  format: letter.value.format,
  windowSide: letter.value.window_side,
  date: letter.value.letter_date,
  subject: letter.value.subject,
  body: letter.value.body,
  closing: letter.value.closing,
  signature: letter.value.signature
})
const saved = ref(JSON.stringify(form))
const dirty = computed(() => JSON.stringify(form) !== saved.value)
const isFinal = computed(() => letter.value?.status === 'final')
// A reminder's draft is an admin's to work on.
const isOpen = computed(() => !isFinal.value && !letter.value?.admin_only)
// Only a draft can be edited, and only by someone who may write.
const editable = computed(() => isOpen.value && canWrite.value)

const languages = [
  { value: 'de', label: 'Deutsch' },
  { value: 'fr', label: 'Français' },
  { value: 'it', label: 'Italiano' },
  { value: 'en', label: 'English' }
]
const formats = computed(() => [
  { value: 'c5', label: t('letters.c5') },
  { value: 'c4', label: t('letters.c4') }
])
const sides = computed(() => [
  { value: 'left', label: t('letters.windowLeft') },
  { value: 'right', label: t('letters.windowRight') }
])

const busy = ref(false)
// While a save or the finishing runs, the fields are locked: what is on screen
// is then what the server has.
const locked = computed(() => !editable.value || busy.value)
async function save() {
  if (!dirty.value) return true
  // What is sent is what counts as saved, not what the form holds afterwards.
  const sent = JSON.stringify(form)
  try {
    await $fetch(`/api/letters/${id}`, { method: 'PUT', body: JSON.parse(sent) })
    saved.value = sent
    return true
  } catch {
    toast.add({ title: t('letters.failed'), color: 'error' })
    return false
  }
}
async function saveNow() {
  busy.value = true
  try {
    if (await save()) toast.add({ title: t('letters.saved'), color: 'success' })
  } finally {
    busy.value = false
  }
}

// What the address block lacks, as far as its form shows.
const addressNotes = computed(() => addressProblems(form.recipient))
const sameAs = computed(() =>
  (letter.value?.duplicates ?? []).map((d) => dateCh(d.letter_date)).join(', ')
)

async function finish() {
  busy.value = true
  try {
    // Saved first, so that the warning about a letter that says the same is
    // about the text as it is now.
    if (!(await save())) return
    await refresh()
    const warnings = [
      ...addressNotes.value.map((p) => t(`letters.address.${p}`)),
      ...(sameAs.value ? [t('letters.duplicate', { dates: sameAs.value })] : [])
    ]
    const text = letter.value?.reminder_level
      ? t('letters.reminder.finishText')
      : t('letters.finishText')
    if (
      !(await confirm({
        title: t('letters.finishTitle'),
        description: [...warnings, text].join(' '),
        confirmLabel: t('letters.finish')
      }))
    )
      return
    await $fetch(`/api/letters/${id}/finalize`, { method: 'POST' })
    await refresh()
    // Show the letter as it was finished.
    if (letter.value) {
      Object.assign(form, {
        recipient: letter.value.recipient,
        language: letter.value.language,
        format: letter.value.format,
        windowSide: letter.value.window_side,
        date: letter.value.letter_date,
        subject: letter.value.subject,
        body: letter.value.body,
        closing: letter.value.closing,
        signature: letter.value.signature
      })
      saved.value = JSON.stringify(form)
    }
  } catch (error) {
    toast.add({
      title: t('letters.failed'),
      // For a reminder: paid in the meantime, or already sent.
      description: (error as { statusMessage?: string })?.statusMessage,
      color: 'error'
    })
  } finally {
    busy.value = false
  }
}

async function remove() {
  const sure = isFinal.value
    ? await confirm({
        title: t('letters.deleteFinalTitle'),
        description: letter.value?.reminder_level
          ? t('letters.deleteFinalReminder')
          : t('letters.deleteFinalText')
      })
    : await confirm()
  if (!sure) return
  try {
    await $fetch(`/api/letters/${id}`, { method: 'DELETE' })
  } catch (error) {
    toast.add({
      title: t('letters.failed'),
      // A letter at ePost, or a reminder with a later one after it.
      description: (error as { statusMessage?: string })?.statusMessage,
      color: 'error'
    })
    return
  }
  saved.value = JSON.stringify(form)
  await navigateTo('/letters')
}

// --- By post: ePost prints and posts the finished letter, and bills it. ---
const postOpen = ref(false)
const postage = ref<'A_POST' | 'B_POST' | 'REGISTERED'>('A_POST')
const postages = computed(() => [
  { value: 'A_POST', label: t('letters.post.A_POST') },
  { value: 'B_POST', label: t('letters.post.B_POST') },
  { value: 'REGISTERED', label: t('letters.post.REGISTERED') }
])
// Not yet sent, or refused by ePost: it can go out.
const canPost = computed(
  () =>
    isFinal.value &&
    letter.value?.post_available &&
    (!letter.value.post_status || letter.value.post_status === 'ERROR')
)
// ePost's own quote for this letter with the chosen postage. Undefined while
// it is being asked for, null when ePost names no price, 'failed' when the
// question itself did not get through.
const price = ref<number | null | 'failed'>()
let priceRun = 0
async function loadPrice() {
  const run = ++priceRun
  price.value = undefined
  try {
    const res = await $fetch<{ price: number | null }>(`/api/letters/${id}/post/price`, {
      method: 'POST',
      body: { postage: postage.value }
    })
    if (run === priceRun) price.value = res.price
  } catch {
    if (run === priceRun) price.value = 'failed'
  }
}
watch([postOpen, postage], ([open]) => open && loadPrice())

const posting = ref(false)
async function sendByPost() {
  posting.value = true
  try {
    await $fetch(`/api/letters/${id}/post`, { method: 'POST', body: { postage: postage.value } })
    postOpen.value = false
    toast.add({ title: t('letters.post.sent'), color: 'success' })
  } catch (error) {
    toast.add({
      title: t('letters.post.failed'),
      description: (error as { statusMessage?: string })?.statusMessage,
      color: 'error'
    })
  } finally {
    await refresh()
    posting.value = false
  }
}
// Handed over, as far as ePost has confirmed.
const posted = computed(
  () => !['SENDING', 'UNKNOWN', 'ERROR'].includes(letter.value?.post_status ?? '')
)
async function releasePost() {
  if (
    !(await confirm({
      title: t('letters.post.releaseTitle'),
      description: t('letters.post.releaseText'),
      confirmLabel: t('letters.post.release')
    }))
  )
    return
  posting.value = true
  try {
    await $fetch(`/api/letters/${id}/post/release`, { method: 'POST' })
  } catch {
    toast.add({ title: t('letters.failed'), color: 'error' })
  } finally {
    await refresh()
    posting.value = false
  }
}
async function refreshPost() {
  posting.value = true
  try {
    await $fetch(`/api/letters/${id}/post/refresh`, { method: 'POST' })
    await refresh()
  } catch {
    toast.add({ title: t('letters.failed'), color: 'error' })
  } finally {
    posting.value = false
  }
}

// --- Templates: applied into the fields, which stay editable. ---
const {
  data: templates,
  refresh: refreshTemplates,
  error: templatesError
} = await useFetch<Template[]>('/api/letter-templates', { default: () => [] })
const { data: sender, error: senderError } = await useFetch<{ name: string }>('/api/sender')
// Without these a template cannot be applied properly; say so instead of
// offering none, or filling {sender} with nothing.
onMounted(() => {
  if (editable.value && (templatesError.value || senderError.value)) {
    toast.add({ title: t('letters.templatesFailed'), color: 'error' })
  }
})
const templateItems = computed(() => templates.value.map((x) => ({ value: x.id, label: x.name })))
const templateId = ref<number>()
watch(templateId, (chosen) => {
  const tpl = templates.value.find((x) => x.id === chosen)
  if (!tpl) return
  if (senderError.value) {
    toast.add({ title: t('letters.templatesFailed'), color: 'error' })
    templateId.value = undefined
    return
  }
  const customer = letter.value?.customer_name || form.recipient.split('\n')[0] || ''
  const vars = {
    customer,
    // A person has no contact person: they are addressed by their own name.
    contact: letter.value?.customer_contact || customer,
    date: dateCh(form.date),
    sender: sender.value?.name || ''
  }
  form.subject = fillLetterPlaceholders(tpl.subject, vars)
  form.body = fillLetterPlaceholders(tpl.body, vars)
  form.closing = fillLetterPlaceholders(tpl.closing, vars)
  templateId.value = undefined
})

const templateOpen = ref(false)
const templateName = ref('')
async function saveTemplate() {
  const name = templateName.value.trim()
  if (!name) return
  try {
    await $fetch('/api/letter-templates', {
      method: 'POST',
      body: { name, subject: form.subject, body: form.body, closing: form.closing }
    })
    templateOpen.value = false
    templateName.value = ''
    await refreshTemplates()
    toast.add({ title: t('letters.templateSaved'), color: 'success' })
  } catch {
    toast.add({ title: t('letters.failed'), color: 'error' })
  }
}

// --- Preview: the PDF of what is in the editor, a moment after the last change.
// A finished letter, and a draft seen by someone who may not write, show the
// PDF the server has. ---
const pdfUrl = `/api/letters/${id}/pdf`
const previewUrl = ref<string>()
const previewFailed = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
// Only the latest request may show its result: an older one that answers late
// (or after the page is left) is dropped.
let previewRun = 0
async function renderPreview() {
  const run = ++previewRun
  try {
    const blob = await $fetch<Blob>('/api/letters/preview', {
      method: 'POST',
      body: { ...form, letterId: Number(id) },
      responseType: 'blob'
    })
    if (run !== previewRun) return
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
    previewUrl.value = URL.createObjectURL(blob)
    previewFailed.value = false
  } catch {
    if (run === previewRun) previewFailed.value = true
  }
}
onMounted(() => {
  if (!editable.value) return
  renderPreview()
  watch(form, () => {
    clearTimeout(timer)
    timer = setTimeout(renderPreview, 600)
  })
})
onBeforeUnmount(() => {
  previewRun++
  clearTimeout(timer)
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
})
// Without the browser's PDF bar and with the sheet as wide as the frame:
// "view" is what Chrome and Safari read, "zoom" what Firefox reads.
const VIEW = '#toolbar=0&navpanes=0&view=FitH&zoom=page-width'
const frameSrc = computed(() =>
  editable.value ? previewUrl.value && previewUrl.value + VIEW : pdfUrl + VIEW
)
</script>

<template>
  <div v-if="letter" class="page-letter-detail">
    <NuxtLink to="/letters" class="page-letter-detail__back">
      <UIcon name="i-lucide-arrow-left" class="size-3.5" />
      <span class="mono">{{ $t('letters.title') }}</span>
    </NuxtLink>

    <UiPageHead
      :title="form.subject || $t('letters.noSubject')"
      :subtitle="letter.customer_name || form.recipient.split('\n')[0]"
    >
      <template #actions>
        <UiOutlinedChip :status="isFinal ? 'paid' : 'draft'">{{
          isFinal ? $t('letters.statusFinal') : $t('status.draft')
        }}</UiOutlinedChip>
        <button
          v-if="canPost"
          data-write
          class="ed-btn-primary"
          type="button"
          @click="postOpen = true"
        >
          <UIcon name="i-lucide-send" class="size-3.5" /> {{ $t('letters.post.send') }}
        </button>
        <a v-if="isFinal" class="ed-btn" :href="`${pdfUrl}?download=1`">
          <UIcon name="i-lucide-download" class="size-3.5" /> {{ $t('letters.download') }}
        </a>
        <button
          v-if="letter.deletable"
          data-write
          class="ed-btn-ghost"
          type="button"
          :disabled="busy"
          @click="remove"
        >
          <UIcon name="i-lucide-trash-2" class="size-3.5" /> {{ $t('common.delete') }}
        </button>
      </template>
    </UiPageHead>

    <p v-if="letter.reminder_level" class="page-letter-detail__note">
      {{ $t(`reminders.level${letter.reminder_level}`) }}
      <template v-if="letter.invoice_id">
        ·
        <NuxtLink :to="`/invoices/${letter.invoice_id}`">{{ letter.invoice_number }}</NuxtLink>
        · {{ $t('letters.reminder.attached') }}
      </template>
      <template v-else-if="!isFinal"> · {{ $t('letters.reminder.invoiceGone') }}</template>
    </p>

    <p v-if="isFinal && letter.finalized_at" class="page-letter-detail__note">
      {{ $t('letters.finishedOn', { date: dateCh(letter.finalized_at.slice(0, 10)) }) }}
      <span v-if="letter.created_by_name">
        · {{ $t('common.createdBy', { name: letter.created_by_name }) }}</span
      >
    </p>

    <p v-if="letter.post_status" class="page-letter-detail__note">
      <template v-if="posted && letter.post_sent_at">
        {{ $t('letters.post.sentOn', { date: dateCh(letter.post_sent_at.slice(0, 10)) }) }}
        · {{ $t(`letters.post.${letter.post_postage}`) }} ·
      </template>
      {{ $t(`letters.post.status.${letter.post_status}`) }}
      <span v-if="letter.post_error"> · {{ letter.post_error }}</span>
      <button
        v-if="letter.post_available && posted && letter.post_sent_at"
        class="ed-btn-ghost ed-btn-sm"
        type="button"
        :disabled="posting"
        @click="refreshPost"
      >
        <UIcon name="i-lucide-refresh-cw" class="size-3" /> {{ $t('letters.post.refresh') }}
      </button>
    </p>
    <p v-if="letter.post_unclear" class="page-letter-detail__note" role="alert">
      {{ $t('letters.post.unclear') }}
      <button
        v-if="letter.post_available"
        class="ed-btn-ghost ed-btn-sm"
        type="button"
        :disabled="posting"
        @click="releasePost"
      >
        {{ $t('letters.post.release') }}
      </button>
    </p>

    <p v-if="sameAs" class="page-letter-detail__note" role="status">
      {{ $t('letters.duplicateNote') }}
      <NuxtLink
        v-for="d in letter.duplicates"
        :key="d.id"
        :to="`/letters/${d.id}`"
        class="page-letter-detail__link"
        >{{ dateCh(d.letter_date) }}</NuxtLink
      >
    </p>

    <div class="page-letter-detail__grid">
      <UiCard>
        <fieldset class="page-letter-detail__form" :disabled="locked">
          <UFormField :label="$t('letters.recipient')" :help="$t('letters.recipientHelp')">
            <UTextarea v-model="form.recipient" :rows="5" class="w-full" />
          </UFormField>
          <ul v-if="isOpen && addressNotes.length" class="page-letter-detail__warn" role="status">
            <li v-for="p in addressNotes" :key="p">{{ $t(`letters.address.${p}`) }}</li>
          </ul>

          <div class="page-letter-detail__row">
            <UFormField :label="$t('common.date')">
              <UiDatePicker v-model="form.date" :disabled="locked" />
            </UFormField>
            <UFormField :label="$t('customers.language')">
              <USelect
                v-model="form.language"
                :items="languages"
                value-key="value"
                class="w-full"
                :disabled="locked"
              />
            </UFormField>
          </div>

          <div class="page-letter-detail__row">
            <UFormField :label="$t('letters.envelope')">
              <UiSegmentedControl v-model="form.format" :options="formats" />
            </UFormField>
            <UFormField :label="$t('letters.window')">
              <UiSegmentedControl v-model="form.windowSide" :options="sides" />
            </UFormField>
          </div>

          <UFormField v-if="editable && templates.length" :label="$t('letters.template')">
            <USelect
              v-model="templateId"
              :items="templateItems"
              value-key="value"
              class="w-full"
              :placeholder="$t('letters.templateApply')"
              :disabled="busy"
            />
          </UFormField>

          <UFormField :label="$t('letters.subject')">
            <UInput v-model="form.subject" class="w-full" />
          </UFormField>
          <UFormField :label="$t('letters.body')">
            <UTextarea v-model="form.body" :rows="14" class="w-full" />
          </UFormField>
          <UFormField :label="$t('letters.closing')">
            <UInput v-model="form.closing" class="w-full" />
          </UFormField>
          <UCheckbox
            v-if="letter.signature_available || form.signature"
            v-model="form.signature"
            :label="$t('letters.signature')"
            :disabled="locked"
          />
        </fieldset>

        <div v-if="isOpen" class="page-letter-detail__foot">
          <button data-write class="ed-btn-ghost" type="button" :disabled="busy" @click="saveNow">
            {{ $t('common.save') }}
          </button>
          <button
            data-write
            class="ed-btn-ghost"
            type="button"
            :disabled="busy || !form.body"
            @click="templateOpen = true"
          >
            {{ $t('letters.saveTemplate') }}
          </button>
          <button
            data-write
            class="ed-btn-primary"
            type="button"
            :disabled="busy || !form.recipient || !form.body"
            @click="finish"
          >
            <UIcon name="i-lucide-check" class="size-3.5" /> {{ $t('letters.finish') }}
          </button>
        </div>
      </UiCard>

      <div class="page-letter-detail__preview">
        <div class="eyebrow">{{ $t('letters.preview') }}</div>
        <p v-if="previewFailed" class="page-letter-detail__note">
          {{ $t('letters.previewFailed') }}
        </p>
        <ClientOnly>
          <iframe
            v-if="frameSrc"
            :src="frameSrc"
            :title="$t('letters.preview')"
            class="page-letter-detail__frame"
          />
        </ClientOnly>
      </div>
    </div>

    <UModal v-model:open="templateOpen" :title="$t('letters.saveTemplate')">
      <template #body>
        <UFormField :label="$t('letters.templateName')">
          <UInput v-model="templateName" class="w-full" @keydown.enter="saveTemplate" />
        </UFormField>
        <div class="page-letter-detail__modal-foot">
          <button class="ed-btn-ghost" type="button" @click="templateOpen = false">
            {{ $t('common.cancel') }}
          </button>
          <button
            class="ed-btn-primary"
            type="button"
            :disabled="!templateName.trim()"
            @click="saveTemplate"
          >
            {{ $t('common.save') }}
          </button>
        </div>
      </template>
    </UModal>

    <UModal v-model:open="postOpen" :title="$t('letters.post.send')">
      <template #body>
        <p class="page-letter-detail__note">{{ $t('letters.post.costs') }}</p>
        <UFormField :label="$t('letters.post.postage')">
          <USelect v-model="postage" :items="postages" value-key="value" class="w-full" />
        </UFormField>
        <p class="page-letter-detail__price">
          <template v-if="price === undefined">{{ $t('letters.post.priceLoading') }}</template>
          <template v-else-if="price === null">{{ $t('letters.post.priceUnknown') }}</template>
          <template v-else-if="price === 'failed'">{{ $t('letters.post.priceFailed') }}</template>
          <template v-else>{{ $t('letters.post.price', { amount: price.toFixed(2) }) }}</template>
        </p>
        <div class="page-letter-detail__modal-foot">
          <button class="ed-btn-ghost" type="button" @click="postOpen = false">
            {{ $t('common.cancel') }}
          </button>
          <button
            class="ed-btn-primary"
            type="button"
            :disabled="posting || price === undefined"
            @click="sendByPost"
          >
            {{ $t('letters.post.confirm') }}
          </button>
        </div>
      </template>
    </UModal>

    <UnsavedChangesGuard :dirty="dirty && editable" />
  </div>
</template>
