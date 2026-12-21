<script setup lang="ts">
// Settings > MCP: access tokens that let an MCP client (Claude, an IDE, any
// agent) work with this instance. A token is shown once, right after it is
// created; afterwards only its last characters are known.
interface Token {
  id: number
  name: string
  hint: string
  scope: 'read' | 'write'
  created_at: string
  last_used_at: string | null
}

const { t } = useI18n()
const toast = useToast()
const confirm = useConfirm()
const url = useRequestURL()

const { data, error, refresh } = await useFetch<{ tokens: Token[] }>('/api/mcp/tokens', {
  default: () => ({ tokens: [] })
})

const endpoint = computed(() => `${url.origin}/mcp`)
const form = reactive({ name: '', scope: 'read' as 'read' | 'write' })
const creating = ref(false)
const fresh = ref<{ id: number; name: string; token: string } | null>(null)

const scopes = computed(() => [
  { value: 'read', label: t('settings.mcp.scopeRead') },
  { value: 'write', label: t('settings.mcp.scopeWrite') }
])

// A ready-to-paste command for the client most people will try first.
const command = computed(() =>
  fresh.value
    ? `claude mcp add --transport http chohle ${endpoint.value} --header "Authorization: Bearer ${fresh.value.token}"`
    : ''
)

async function create() {
  if (!form.name.trim()) return
  creating.value = true
  try {
    const created = await $fetch<Token & { token: string }>('/api/mcp/tokens', {
      method: 'POST',
      body: { name: form.name, scope: form.scope }
    })
    fresh.value = { id: created.id, name: created.name, token: created.token }
    form.name = ''
    form.scope = 'read'
    await refresh()
  } catch (err) {
    const msg = (err as { statusMessage?: string }).statusMessage ?? t('settings.mcp.createFailed')
    toast.add({ title: msg, color: 'error' })
  } finally {
    creating.value = false
  }
}

async function revoke(token: Token) {
  if (!(await confirm())) return
  try {
    await $fetch(`/api/mcp/tokens/${token.id}`, { method: 'DELETE' })
  } catch {
    toast.add({ title: t('settings.mcp.revokeFailed'), color: 'error' })
    return
  }
  if (fresh.value?.id === token.id) fresh.value = null
  await refresh()
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.add({ title: t('settings.mcp.copied'), color: 'success' })
  } catch {
    toast.add({ title: t('settings.mcp.copyFailed'), color: 'error' })
  }
}
</script>

<template>
  <div class="settings-mcp">
    <p class="settings-mcp__note">{{ $t('settings.mcp.intro') }}</p>

    <UiSectionLabel>{{ $t('settings.mcp.endpoint') }}</UiSectionLabel>
    <UiCard>
      <div class="settings-mcp__line">
        <code class="mono settings-mcp__code">{{ endpoint }}</code>
        <button class="ed-btn" type="button" @click="copy(endpoint)">
          <UIcon name="i-lucide-copy" class="size-3.5" /> {{ $t('settings.mcp.copy') }}
        </button>
      </div>
      <p class="settings-mcp__hint">{{ $t('settings.mcp.endpointHint') }}</p>
    </UiCard>

    <template v-if="fresh">
      <UiSectionLabel>{{ $t('settings.mcp.newToken', { name: fresh.name }) }}</UiSectionLabel>
      <UiCard class="settings-mcp__fresh">
        <p class="settings-mcp__warn">{{ $t('settings.mcp.shownOnce') }}</p>
        <div class="settings-mcp__line">
          <code class="mono settings-mcp__code">{{ fresh.token }}</code>
          <button class="ed-btn" type="button" @click="copy(fresh.token)">
            <UIcon name="i-lucide-copy" class="size-3.5" /> {{ $t('settings.mcp.copy') }}
          </button>
        </div>
        <p class="settings-mcp__hint">{{ $t('settings.mcp.commandHint') }}</p>
        <div class="settings-mcp__line">
          <code class="mono settings-mcp__code">{{ command }}</code>
          <button class="ed-btn" type="button" @click="copy(command)">
            <UIcon name="i-lucide-copy" class="size-3.5" /> {{ $t('settings.mcp.copy') }}
          </button>
        </div>
        <button class="ed-btn-ghost" type="button" @click="fresh = null">
          {{ $t('settings.mcp.done') }}
        </button>
      </UiCard>
    </template>

    <UiSectionLabel>{{ $t('settings.mcp.tokens') }}</UiSectionLabel>
    <UiCard v-if="error">
      <p class="settings-mcp__warn">{{ $t('settings.mcp.loadFailed') }}</p>
      <button class="ed-btn" type="button" @click="refresh()">
        <UIcon name="i-lucide-refresh-cw" class="size-3.5" /> {{ $t('settings.mcp.retry') }}
      </button>
    </UiCard>
    <UiCard v-else-if="!data.tokens.length" :flush="true">
      <EmptyState
        :bordered="false"
        icon="i-lucide-key-round"
        :title="$t('settings.mcp.emptyTitle')"
        :description="$t('settings.mcp.emptyText')"
      />
    </UiCard>
    <UiCard v-else :flush="true">
      <ul class="settings-mcp__list">
        <li v-for="token in data.tokens" :key="token.id" class="settings-mcp__row">
          <div>
            <div class="settings-mcp__name">{{ token.name }}</div>
            <div class="settings-mcp__meta mono">
              <span>…{{ token.hint }}</span>
              <span
                >·
                {{
                  token.scope === 'write'
                    ? $t('settings.mcp.scopeWrite')
                    : $t('settings.mcp.scopeRead')
                }}</span
              >
              <span v-if="token.last_used_at"
                >· {{ $t('settings.mcp.lastUsed') }}
                {{ dateCh(token.last_used_at.slice(0, 10)) }}</span
              >
              <span v-else>· {{ $t('settings.mcp.neverUsed') }}</span>
            </div>
          </div>
          <button class="ed-btn" type="button" @click="revoke(token)">
            <UIcon name="i-lucide-trash-2" class="size-3.5" /> {{ $t('settings.mcp.revoke') }}
          </button>
        </li>
      </ul>
    </UiCard>

    <UiSectionLabel>{{ $t('settings.mcp.create') }}</UiSectionLabel>
    <UiCard>
      <form class="settings-mcp__form" @submit.prevent="create">
        <UFormField :label="$t('settings.mcp.name')">
          <UInput
            v-model="form.name"
            :placeholder="$t('settings.mcp.namePlaceholder')"
            maxlength="60"
            class="w-64"
          />
        </UFormField>
        <UFormField :label="$t('settings.mcp.access')">
          <USelect v-model="form.scope" :items="scopes" class="w-64" />
        </UFormField>
        <button class="ed-btn-primary" type="submit" :disabled="creating || !form.name.trim()">
          <UIcon name="i-lucide-plus" class="size-3.5" /> {{ $t('settings.mcp.createButton') }}
        </button>
      </form>
      <p class="settings-mcp__hint">{{ $t('settings.mcp.writeHint') }}</p>
    </UiCard>
  </div>
</template>
