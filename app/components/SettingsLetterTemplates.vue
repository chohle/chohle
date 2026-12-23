<script setup lang="ts">
// Settings > Letter templates: texts a letter can start from.
import { LETTER_PLACEHOLDERS } from '~~/shared/utils/letter'

interface Template {
  id: number
  name: string
  subject: string
  body: string
  closing: string
}

const { t } = useI18n()
const toast = useToast()
const confirm = useConfirm()

const {
  data: templates,
  refresh,
  error
} = await useFetch<Template[]>('/api/letter-templates', {
  default: () => []
})

const form = reactive<{
  id: number | null
  name: string
  subject: string
  body: string
  closing: string
}>({ id: null, name: '', subject: '', body: '', closing: '' })
const baseline = ref('')
const dirty = computed(() => JSON.stringify(form) !== baseline.value)
function show(tpl?: Template) {
  form.id = tpl?.id ?? null
  form.name = tpl?.name ?? ''
  form.subject = tpl?.subject ?? ''
  form.body = tpl?.body ?? ''
  form.closing = tpl?.closing ?? ''
  baseline.value = JSON.stringify(form)
}
show(templates.value[0])

const saving = ref(false)
// Another template, or a new one: asks first when the open one has edits.
async function edit(tpl?: Template) {
  if (saving.value) return
  if (
    dirty.value &&
    !(await confirm({
      title: t('common.leaveDirtyTitle'),
      description: t('common.leaveDirty'),
      confirmLabel: t('common.leaveAnyway')
    }))
  )
    return
  show(tpl)
}
async function save() {
  if (!form.name.trim()) {
    toast.add({ title: t('letters.templateNameRequired'), color: 'error' })
    return
  }
  saving.value = true
  const body = { name: form.name, subject: form.subject, body: form.body, closing: form.closing }
  try {
    if (form.id) {
      await $fetch(`/api/letter-templates/${form.id}`, { method: 'PUT', body })
    } else {
      const { id } = await $fetch<{ id: number }>('/api/letter-templates', { method: 'POST', body })
      form.id = id
    }
    // What was sent is what is saved; an edit made meanwhile stays unsaved.
    baseline.value = JSON.stringify({ id: form.id, ...body })
    await refresh()
    toast.add({ title: t('letters.templateSaved'), color: 'success' })
  } catch {
    toast.add({ title: t('letters.failed'), color: 'error' })
  } finally {
    saving.value = false
  }
}
async function remove(id: number) {
  if (saving.value || !(await confirm())) return
  try {
    await $fetch(`/api/letter-templates/${id}`, { method: 'DELETE' })
  } catch {
    toast.add({ title: t('letters.failed'), color: 'error' })
    return
  }
  if (form.id === id) show()
  await refresh()
}
// Written here: a closing brace inside the template would end the interpolation.
const braced = (name: string) => '{' + name + '}'
</script>

<template>
  <div class="pane settings-letter-templates">
    <p class="note">{{ $t('letters.templatesIntro') }}</p>
    <FetchError v-if="error" @retry="refresh()" />
    <UiCard v-else :flush="true">
      <ul class="settings-letter-templates__list">
        <li
          v-for="tpl in templates"
          :key="tpl.id"
          class="settings-letter-templates__row"
          :class="{ 'settings-letter-templates__row--active': form.id === tpl.id }"
        >
          <button
            class="settings-letter-templates__name"
            type="button"
            :disabled="saving"
            @click="edit(tpl)"
          >
            {{ tpl.name }}
          </button>
          <button
            class="ed-btn-ghost ed-btn-sm"
            type="button"
            :aria-label="`${$t('common.delete')}: ${tpl.name}`"
            :disabled="saving"
            @click="remove(tpl.id)"
          >
            <UIcon name="i-lucide-trash-2" class="size-3" />
          </button>
        </li>
        <li v-if="!templates.length" class="settings-letter-templates__empty note">
          {{ $t('letters.noTemplates') }}
        </li>
      </ul>
      <div class="settings-letter-templates__foot">
        <button class="ed-btn ed-btn-sm" type="button" :disabled="saving" @click="edit()">
          <UIcon name="i-lucide-plus" class="size-3" />
          {{ $t('letters.templateNew') }}
        </button>
      </div>
    </UiCard>

    <UiCard>
      <div class="settings-letter-templates__form">
        <UFormField :label="$t('letters.templateName')">
          <UInput v-model="form.name" class="w-full" />
        </UFormField>
        <UFormField :label="$t('letters.subject')">
          <UInput v-model="form.subject" class="w-full" />
        </UFormField>
        <UFormField :label="$t('letters.body')">
          <UTextarea v-model="form.body" :rows="12" class="w-full" />
        </UFormField>
        <UFormField :label="$t('letters.closing')">
          <UInput v-model="form.closing" class="w-full" />
        </UFormField>
        <div class="settings-letter-templates__actions">
          <div>
            <div class="eyebrow">{{ $t('settings.emailTemplatePlaceholders') }}</div>
            <div class="settings-letter-templates__placeholders mono">
              <code v-for="p in LETTER_PLACEHOLDERS" :key="p">{{ braced(p) }}</code>
            </div>
          </div>
          <button class="ed-btn-primary" type="button" :disabled="saving" @click="save">
            {{ $t('common.save') }}
          </button>
        </div>
      </div>
    </UiCard>

    <UnsavedChangesGuard :dirty="dirty" />
  </div>
</template>
