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

const { data: templates, refresh } = await useFetch<Template[]>('/api/letter-templates', {
  default: () => []
})

const form = reactive<{
  id: number | null
  name: string
  subject: string
  body: string
  closing: string
}>({ id: null, name: '', subject: '', body: '', closing: '' })
function edit(tpl?: Template) {
  form.id = tpl?.id ?? null
  form.name = tpl?.name ?? ''
  form.subject = tpl?.subject ?? ''
  form.body = tpl?.body ?? ''
  form.closing = tpl?.closing ?? ''
}
if (templates.value[0]) edit(templates.value[0])

const saving = ref(false)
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
    await refresh()
    toast.add({ title: t('letters.templateSaved'), color: 'success' })
  } catch {
    toast.add({ title: t('letters.failed'), color: 'error' })
  } finally {
    saving.value = false
  }
}
async function remove(id: number) {
  if (!(await confirm())) return
  await $fetch(`/api/letter-templates/${id}`, { method: 'DELETE' })
  if (form.id === id) edit()
  await refresh()
}
// Written here: a closing brace inside the template would end the interpolation.
const braced = (name: string) => '{' + name + '}'
</script>

<template>
  <div class="pane settings-letter-templates">
    <p class="note">{{ $t('letters.templatesIntro') }}</p>
    <UiCard :flush="true">
      <ul class="settings-letter-templates__list">
        <li
          v-for="tpl in templates"
          :key="tpl.id"
          class="settings-letter-templates__row"
          :class="{ 'settings-letter-templates__row--active': form.id === tpl.id }"
        >
          <button class="settings-letter-templates__name" type="button" @click="edit(tpl)">
            {{ tpl.name }}
          </button>
          <button
            class="ed-btn-ghost ed-btn-sm"
            type="button"
            :aria-label="`${$t('common.delete')}: ${tpl.name}`"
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
        <button class="ed-btn ed-btn-sm" type="button" @click="edit()">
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
  </div>
</template>
