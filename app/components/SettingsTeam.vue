<script setup lang="ts">
// Settings > Team: the switch between working alone and working as a company,
// and the people of the company. An invited user chooses their own password
// through a link; the admin never sees it.
interface TeamUser {
  id: number
  username: string
  name: string
  email: string
  role: 'admin' | 'member'
  status: 'invited' | 'active' | 'disabled'
  last_login_at: string | null
  totp_enabled: number
}
interface Invited {
  user: TeamUser
  link: string
  mailed: boolean
}

const { t } = useI18n()
const toast = useToast()
const confirm = useConfirm()
const { user: me } = useUserSession()

const { data, error, refresh } = await useFetch<{
  enabled: boolean
  require2fa: boolean
  users: TeamUser[]
  mailReady: boolean
}>('/api/team', {
  default: () => ({ enabled: false, require2fa: false, users: [], mailReady: false })
})

const form = reactive({ name: '', email: '', role: 'member' as 'admin' | 'member' })
const busy = ref(false)
const lastInvite = ref<Invited | null>(null)

const roles = computed(() => [
  { value: 'member', label: t('team.roleMember') },
  { value: 'admin', label: t('team.roleAdmin') }
])

function failed(err: unknown, fallback: string) {
  toast.add({
    title: (err as { statusMessage?: string }).statusMessage ?? fallback,
    color: 'error'
  })
}

async function setEnabled(enabled: boolean) {
  // Switching off locks every member out; make sure that is meant.
  if (!enabled && data.value.users.length > 1 && !(await confirm())) return
  try {
    await $fetch('/api/team', { method: 'PUT', body: { enabled } })
    await refresh()
  } catch (err) {
    failed(err, t('team.saveFailed'))
  }
}

function invited(result: Invited) {
  lastInvite.value = result
  toast.add({
    title: result.mailed
      ? t('team.inviteSent', { email: result.user.email })
      : t('team.inviteNotMailed'),
    color: result.mailed ? 'success' : 'warning'
  })
}

async function invite() {
  if (!form.name.trim() || !form.email.trim()) return
  busy.value = true
  try {
    invited(await $fetch<Invited>('/api/team/users', { method: 'POST', body: { ...form } }))
    form.name = ''
    form.email = ''
    form.role = 'member'
    await refresh()
  } catch (err) {
    failed(err, t('team.saveFailed'))
  } finally {
    busy.value = false
  }
}

async function resend(u: TeamUser) {
  try {
    invited(await $fetch<Invited>(`/api/team/users/${u.id}/invite`, { method: 'POST' }))
  } catch (err) {
    failed(err, t('team.saveFailed'))
  }
}

async function change(u: TeamUser, body: { role?: string; disabled?: boolean }) {
  try {
    await $fetch(`/api/team/users/${u.id}`, { method: 'PATCH', body })
    await refresh()
  } catch (err) {
    failed(err, t('team.saveFailed'))
  }
}

async function setRequire2fa(require2fa: boolean) {
  try {
    await $fetch('/api/team', { method: 'PUT', body: { require2fa } })
    await refresh()
  } catch (err) {
    failed(err, t('team.saveFailed'))
  }
}

// For a lost phone: the user can sign in with the password alone again.
async function reset2fa(u: TeamUser) {
  if (!(await confirm())) return
  try {
    await $fetch(`/api/team/users/${u.id}/2fa`, { method: 'DELETE' })
    await refresh()
  } catch (err) {
    failed(err, t('team.saveFailed'))
  }
}

async function remove(u: TeamUser) {
  if (!(await confirm())) return
  try {
    await $fetch(`/api/team/users/${u.id}`, { method: 'DELETE' })
    if (lastInvite.value?.user.id === u.id) lastInvite.value = null
    await refresh()
  } catch (err) {
    failed(err, t('team.saveFailed'))
  }
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.add({ title: t('team.copied'), color: 'success' })
  } catch {
    toast.add({ title: t('team.copyFailed'), color: 'error' })
  }
}
</script>

<template>
  <div class="team">
    <UiCard v-if="error">
      <p class="team__strong">{{ $t('team.loadFailed') }}</p>
      <button class="ed-btn" type="button" @click="refresh()">
        <UIcon name="i-lucide-refresh-cw" class="size-3.5" /> {{ $t('team.retry') }}
      </button>
    </UiCard>

    <template v-else>
      <UiSectionLabel>{{ $t('team.mode') }}</UiSectionLabel>
      <div class="team__modes">
        <button
          class="team__mode"
          :class="{ active: !data.enabled }"
          type="button"
          @click="setEnabled(false)"
        >
          <UIcon name="i-lucide-user" class="size-5" />
          <span class="team__mode-name">{{ $t('team.solo') }}</span>
          <span class="team__mode-text">{{ $t('team.soloText') }}</span>
        </button>
        <button
          class="team__mode"
          :class="{ active: data.enabled }"
          type="button"
          @click="setEnabled(true)"
        >
          <UIcon name="i-lucide-users" class="size-5" />
          <span class="team__mode-name">{{ $t('team.company') }}</span>
          <span class="team__mode-text">{{ $t('team.companyText') }}</span>
        </button>
      </div>

      <template v-if="data.enabled">
        <template v-if="lastInvite">
          <UiSectionLabel>{{ $t('team.linkFor', { name: lastInvite.user.name }) }}</UiSectionLabel>
          <UiCard>
            <p class="team__hint">
              {{ lastInvite.mailed ? $t('team.linkMailed') : $t('team.linkNotMailed') }}
            </p>
            <div class="team__line">
              <code class="mono team__code">{{ lastInvite.link }}</code>
              <button class="ed-btn" type="button" @click="copy(lastInvite.link)">
                <UIcon name="i-lucide-copy" class="size-3.5" /> {{ $t('team.copy') }}
              </button>
            </div>
          </UiCard>
        </template>

        <UiSectionLabel>{{ $t('team.users') }}</UiSectionLabel>
        <UiCard :flush="true">
          <ul class="team__list">
            <li v-for="u in data.users" :key="u.id" class="team__row">
              <div class="team__who">
                <div class="team__name">
                  {{ u.name || u.username }}
                  <span v-if="u.id === me?.id" class="team__you mono">{{ $t('team.you') }}</span>
                </div>
                <div class="team__meta mono">
                  <span>{{ u.username }}</span>
                  <span
                    >· {{ u.role === 'admin' ? $t('team.roleAdmin') : $t('team.roleMember') }}</span
                  >
                  <span v-if="u.totp_enabled">· {{ $t('team.has2fa') }}</span>
                  <span v-if="u.status === 'invited'">· {{ $t('team.statusInvited') }}</span>
                  <span v-else-if="u.status === 'disabled'">· {{ $t('team.statusDisabled') }}</span>
                  <span v-else-if="u.last_login_at"
                    >· {{ $t('team.lastLogin') }} {{ dateCh(u.last_login_at.slice(0, 10)) }}</span
                  >
                </div>
              </div>
              <div v-if="u.id !== me?.id" class="team__actions">
                <button
                  class="ed-btn"
                  type="button"
                  @click="change(u, { role: u.role === 'admin' ? 'member' : 'admin' })"
                >
                  {{ u.role === 'admin' ? $t('team.makeMember') : $t('team.makeAdmin') }}
                </button>
                <button
                  v-if="u.status !== 'disabled'"
                  class="ed-btn"
                  type="button"
                  @click="resend(u)"
                >
                  {{ u.status === 'invited' ? $t('team.resend') : $t('team.resetLink') }}
                </button>
                <button v-if="u.totp_enabled" class="ed-btn" type="button" @click="reset2fa(u)">
                  {{ $t('team.reset2fa') }}
                </button>
                <button
                  class="ed-btn"
                  type="button"
                  @click="change(u, { disabled: u.status !== 'disabled' })"
                >
                  {{ u.status === 'disabled' ? $t('team.enable') : $t('team.disable') }}
                </button>
                <button class="ed-btn" type="button" @click="remove(u)">
                  <UIcon name="i-lucide-trash-2" class="size-3.5" /> {{ $t('team.remove') }}
                </button>
              </div>
            </li>
          </ul>
        </UiCard>

        <UiSectionLabel>{{ $t('team.invite') }}</UiSectionLabel>
        <UiCard>
          <form class="team__form" @submit.prevent="invite">
            <UFormField :label="$t('team.name')">
              <UInput v-model="form.name" maxlength="80" class="w-56" />
            </UFormField>
            <UFormField :label="$t('team.email')">
              <UInput v-model="form.email" type="email" maxlength="200" class="w-64" />
            </UFormField>
            <UFormField :label="$t('team.role')">
              <USelect v-model="form.role" :items="roles" class="w-40" />
            </UFormField>
            <button
              class="ed-btn-primary"
              type="submit"
              :disabled="busy || !form.name.trim() || !form.email.trim()"
            >
              <UIcon name="i-lucide-send" class="size-3.5" /> {{ $t('team.inviteButton') }}
            </button>
          </form>
          <p class="team__hint">{{ $t('team.inviteHint') }}</p>
          <p v-if="!data.mailReady" class="team__hint">{{ $t('team.noMail') }}</p>
        </UiCard>

        <UiSectionLabel>{{ $t('team.securityTitle') }}</UiSectionLabel>
        <UiCard>
          <label class="team__switch">
            <USwitch :model-value="data.require2fa" @update:model-value="setRequire2fa" />
            <span>{{ $t('team.require2fa') }}</span>
          </label>
          <p class="team__hint">{{ $t('team.require2faText') }}</p>
        </UiCard>

        <UiSectionLabel>{{ $t('team.rolesTitle') }}</UiSectionLabel>
        <UiCard>
          <p class="team__hint team__hint--first">
            <strong>{{ $t('team.roleAdmin') }}:</strong> {{ $t('team.adminText') }}
          </p>
          <p class="team__hint">
            <strong>{{ $t('team.roleMember') }}:</strong> {{ $t('team.memberText') }}
          </p>
        </UiCard>
      </template>
    </template>
  </div>
</template>

<style scoped>
.team__modes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.75rem;
}
.team__mode {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.35rem;
  padding: 1rem;
  border: 1px solid var(--line, rgba(128, 128, 128, 0.3));
  text-align: left;
  opacity: 0.7;
}
.team__mode.active {
  border-color: currentColor;
  opacity: 1;
}
.team__mode-name,
.team__name,
.team__strong {
  font-weight: 600;
}
.team__mode-text,
.team__hint {
  font-size: 0.8rem;
  line-height: 1.5;
  opacity: 0.8;
}
.team__hint {
  margin: 0.75rem 0 0;
}
.team__hint--first {
  margin-top: 0;
}
.team__line {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-top: 0.5rem;
}
.team__code {
  flex: 1;
  min-width: 0;
  padding: 0.5rem 0.65rem;
  border: 1px solid var(--line, rgba(128, 128, 128, 0.3));
  font-size: 0.75rem;
  word-break: break-all;
  user-select: all;
}
.team__list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.team__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  padding: 0.85rem 1rem;
}
.team__row + .team__row {
  border-top: 1px solid var(--line, rgba(128, 128, 128, 0.3));
}
.team__you {
  margin-left: 0.4rem;
  font-size: 0.65rem;
  font-weight: 400;
  opacity: 0.6;
}
.team__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.2rem;
  font-size: 0.7rem;
  opacity: 0.7;
}
.team__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.team__switch {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  font-weight: 600;
}
.team__form {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 1rem;
}
</style>
