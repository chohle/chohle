<script setup lang="ts">
// Settings > Email template: the wording around every invoice and quote email.
const { t } = useI18n()
const toast = useToast()

const { data: sender } = await useFetch<{ email_template: string }>('/api/sender')
const template = ref(sender.value?.email_template ?? '')
const savingTemplate = ref(false)
async function saveTemplate() {
  savingTemplate.value = true
  try {
    await $fetch('/api/email-template', { method: 'PUT', body: { template: template.value } })
    toast.add({ title: t('settings.emailTemplateSaved'), color: 'success' })
  } finally {
    savingTemplate.value = false
  }
}
</script>

<template>
  <div class="pane">
    <p class="note">{{ $t('settings.emailTemplateHelp') }}</p>
    <ClientOnly>
      <UEditor
        v-model="template"
        content-type="html"
        :extensions="emailEditorExtensions"
        :handlers="emailEditorHandlers"
        :ui="{
          root: 'email-editor email-editor--tall',
          content: 'flex-1 overflow-y-auto'
        }"
      >
        <template #default="{ editor }">
          <UEditorToolbar
            :editor="editor"
            :items="emailEditorItems"
            class="email-editor__toolbar flex-wrap"
          >
            <template #link><EditorLinkPopover :editor="editor" /></template>
          </UEditorToolbar>
        </template>
      </UEditor>
      <template #fallback>
        <div class="email-editor email-editor--tall email-editor--fallback" />
      </template>
    </ClientOnly>
    <div class="email-foot">
      <div>
        <div class="eyebrow">{{ $t('settings.emailTemplatePlaceholders') }}</div>
        <div class="ph mono">
          <span><code>{customer}</code> {{ $t('settings.placeholderCustomer') }}</span>
          <span><code>{number}</code> {{ $t('settings.placeholderNumber') }}</span>
          <span><code>{due}</code> {{ $t('settings.placeholderDue') }}</span>
          <span><code>{sender}</code> {{ $t('settings.placeholderSender') }}</span>
        </div>
      </div>
      <button class="ed-btn-primary" :disabled="savingTemplate" @click="saveTemplate">
        {{ $t('common.save') }}
      </button>
    </div>
  </div>
</template>
