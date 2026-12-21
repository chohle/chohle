<script setup lang="ts">
// An email body. A message someone else wrote is shown without the images it
// would fetch from the sender's servers until the reader asks for them.
const props = defineProps<{ html: string; inbound: boolean }>()

const loadRemote = ref(false)
const rendered = computed(() =>
  props.inbound
    ? sanitizeInboundHtml(props.html, loadRemote.value)
    : { html: sanitizeHtml(props.html), blocked: 0 }
)
</script>

<template>
  <div>
    <p v-if="rendered.blocked" class="inbound-blocked mono">
      <span>{{ $t('conversations.imagesBlocked') }}</span>
      <button type="button" class="inbound-blocked__load" @click="loadRemote = true">
        {{ $t('conversations.loadImages') }}
      </button>
    </p>
    <div class="inbound-html" v-html="rendered.html" />
  </div>
</template>

<style scoped>
.inbound-blocked {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin: 0 0 0.5rem;
  font-size: 0.7rem;
  opacity: 0.75;
}
.inbound-blocked__load {
  text-decoration: underline;
  cursor: pointer;
}
</style>
