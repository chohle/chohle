<script setup lang="ts">
// Settings > Signatures: reusable sign-off blocks picked when composing.
const { t } = useI18n()
const toast = useToast()

interface Signature {
  id: number
  name: string
  content_html: string
  is_default: number
}
const { data: signaturesData, refresh: refreshSignatures } = await useFetch<{ rows: Signature[] }>(
  '/api/signatures'
)
const signatures = computed(() => signaturesData.value?.rows ?? [])

const sigForm = reactive<{
  id: number | null
  name: string
  content_html: string
  is_default: boolean
}>({ id: null, name: '', content_html: '', is_default: false })
const savingSig = ref(false)
const sigSubTab = ref<'edit' | 'preview'>('edit')

function newSignature() {
  sigForm.id = null
  sigForm.name = ''
  sigForm.content_html = ''
  sigForm.is_default = signatures.value.length === 0
}
function editSignature(s: Signature) {
  sigForm.id = s.id
  sigForm.name = s.name
  sigForm.content_html = s.content_html
  sigForm.is_default = !!s.is_default
}
async function saveSignature() {
  if (!sigForm.name.trim()) {
    toast.add({ title: t('settings.signatures.nameRequired'), color: 'error' })
    return
  }
  savingSig.value = true
  try {
    const payload = {
      name: sigForm.name.trim(),
      content_html: sigForm.content_html,
      is_default: sigForm.is_default
    }
    if (sigForm.id) {
      await $fetch(`/api/signatures/${sigForm.id}`, { method: 'PUT', body: payload })
    } else {
      const { id } = await $fetch<{ id: number }>('/api/signatures', {
        method: 'POST',
        body: payload
      })
      sigForm.id = id
    }
    await refreshSignatures()
    toast.add({ title: t('settings.signatures.saved'), color: 'success' })
  } finally {
    savingSig.value = false
  }
}
async function deleteSignature(id: number) {
  await $fetch(`/api/signatures/${id}`, { method: 'DELETE' })
  if (sigForm.id === id) newSignature()
  await refreshSignatures()
}

// Live preview (iframe srcdoc) of the signature being edited.
const sigPreview = ref('')
let sigPreviewTimer: ReturnType<typeof setTimeout> | undefined
async function refreshSigPreview() {
  sigPreview.value = await $fetch<string>('/api/email/preview', {
    method: 'POST',
    body: { signature_html: sigForm.content_html }
  })
}
watch(
  () => sigForm.content_html,
  () => {
    clearTimeout(sigPreviewTimer)
    sigPreviewTimer = setTimeout(refreshSigPreview, 350)
  }
)
function showSigPreview() {
  sigSubTab.value = 'preview'
  refreshSigPreview()
}
onMounted(() => {
  const def = signatures.value.find((s) => s.is_default) ?? signatures.value[0]
  if (def) editSignature(def)
  else newSignature()
  refreshSigPreview()
})
</script>

<template>
  <div class="pane">
    <p class="note">{{ $t('settings.signatures.intro') }}</p>
    <UiCard :flush="true">
      <ul class="sig-list">
        <li
          v-for="s in signatures"
          :key="s.id"
          class="sig-row"
          :class="{ active: sigForm.id === s.id }"
        >
          <button class="sig-row__main" type="button" @click="editSignature(s)">
            <span class="sig-row__name">{{ s.name }}</span>
            <span v-if="s.is_default" class="sig-row__badge mono">{{
              $t('settings.signatures.default')
            }}</span>
          </button>
          <button class="ed-btn-ghost ed-btn-sm" type="button" @click="deleteSignature(s.id)">
            <UIcon name="i-lucide-trash-2" class="size-3" />
          </button>
        </li>
        <li v-if="!signatures.length" class="sig-empty note">
          {{ $t('settings.signatures.empty') }}
        </li>
      </ul>
      <div class="sig-list__foot">
        <button class="ed-btn ed-btn-sm" type="button" @click="newSignature">
          <UIcon name="i-lucide-plus" class="size-3" />
          {{ $t('settings.signatures.new') }}
        </button>
      </div>
    </UiCard>

    <div class="sub-tabs">
      <button
        class="sub-tab"
        :class="{ active: sigSubTab === 'edit' }"
        type="button"
        @click="sigSubTab = 'edit'"
      >
        {{ $t('settings.signatures.edit') }}
      </button>
      <button
        class="sub-tab"
        :class="{ active: sigSubTab === 'preview' }"
        type="button"
        @click="showSigPreview"
      >
        {{ $t('settings.signatures.preview') }}
      </button>
    </div>

    <UiCard v-if="sigSubTab === 'edit'">
      <div class="flex flex-col gap-4">
        <UFormField :label="$t('settings.signatures.name')">
          <UInput
            v-model="sigForm.name"
            :placeholder="$t('settings.signatures.namePlaceholder')"
            class="w-full"
          />
        </UFormField>
        <UFormField :label="$t('settings.signatures.content')">
          <ClientOnly>
            <UEditor
              v-model="sigForm.content_html"
              content-type="html"
              :extensions="emailEditorExtensions"
              :handlers="emailEditorHandlers"
              :ui="{ root: 'email-editor', content: 'flex-1 overflow-y-auto' }"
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
              <div class="email-editor email-editor--fallback" />
            </template>
          </ClientOnly>
        </UFormField>
        <UCheckbox v-model="sigForm.is_default" :label="$t('settings.signatures.setDefault')" />
        <div class="flex justify-end">
          <button class="ed-btn-primary" :disabled="savingSig" @click="saveSignature">
            {{ $t('common.save') }}
          </button>
        </div>
      </div>
    </UiCard>
    <iframe
      v-else
      :srcdoc="sigPreview"
      class="sig-preview"
      sandbox=""
      :title="$t('settings.signatures.preview')"
    />
  </div>
</template>
