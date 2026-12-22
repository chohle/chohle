<script setup lang="ts" generic="T extends string | object">
// The rich-text editor used wherever an email, a signature or a quote document
// is written: one toolbar, one set of extensions, one look. It only exists in
// the browser, so the server renders an empty frame of the same size.
const model = defineModel<T>({ required: true })

const props = withDefaults(
  defineProps<{
    /** What the model holds: HTML for emails, the editor's JSON for documents. */
    contentType?: 'html' | 'json'
    /** The low variant, for short texts such as a signature. */
    compact?: boolean
    /** Keep the toolbar in place and scroll the text inside the frame. */
    scroll?: boolean
  }>(),
  { contentType: 'html' }
)

const frame = computed(() => (props.compact ? 'email-editor' : 'email-editor email-editor--tall'))
const ui = computed(() => ({
  root: frame.value,
  ...(props.scroll ? { content: 'flex-1 overflow-y-auto' } : {})
}))
</script>

<template>
  <ClientOnly>
    <UEditor
      v-model="model"
      :content-type="contentType"
      :extensions="emailEditorExtensions"
      :handlers="emailEditorHandlers"
      :ui="ui"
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
      <div :class="[frame, 'email-editor--fallback']" />
    </template>
  </ClientOnly>
</template>
