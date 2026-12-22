<script setup lang="ts">
// Profile > Signed-in devices: where this account is signed in, with a way to
// end any of those sessions or all the others at once.
interface Session {
  id: number
  device: string
  ip: string
  createdAt: string
  lastSeenAt: string
  current: boolean
}

const { t, locale } = useI18n()
const toast = useToast()
const confirm = useConfirm()

const {
  data: sessions,
  refresh,
  error
} = await useFetch<Session[]>('/api/auth/sessions', {
  default: () => []
})
const others = computed(() => sessions.value.filter((s) => !s.current))

// Stored as UTC without a zone marker.
function when(utc: string): string {
  return new Date(utc.replace(' ', 'T') + 'Z').toLocaleString(locale.value, {
    dateStyle: 'medium',
    timeStyle: 'short'
  })
}

function failed(err: unknown) {
  toast.add({
    title: (err as { statusMessage?: string }).statusMessage ?? t('sessions.failed'),
    color: 'error'
  })
}

async function end(session: Session) {
  if (!(await confirm())) return
  try {
    await $fetch(`/api/auth/sessions/${session.id}`, { method: 'DELETE' })
    await refresh()
  } catch (err) {
    failed(err)
  }
}

async function endOthers() {
  if (!(await confirm())) return
  try {
    await $fetch('/api/auth/sessions', { method: 'DELETE' })
    toast.add({ title: t('sessions.endedOthers'), color: 'success' })
    await refresh()
  } catch (err) {
    failed(err)
  }
}

// The profile page reloads the list after a password change, which ends the
// other sessions.
defineExpose({ refresh })
</script>

<template>
  <div class="profile-sessions">
    <UiSectionLabel>{{ $t('sessions.title') }}</UiSectionLabel>
    <UiCard v-if="error">
      <p class="profile-sessions__hint">{{ $t('sessions.loadFailed') }}</p>
      <button class="ed-btn" type="button" @click="refresh()">
        <UIcon name="i-lucide-refresh-cw" class="size-3.5" /> {{ $t('team.retry') }}
      </button>
    </UiCard>
    <UiCard v-else>
      <p class="profile-sessions__hint">{{ $t('sessions.text') }}</p>
      <ul class="profile-sessions__list">
        <li v-for="s in sessions" :key="s.id" class="profile-sessions__row">
          <div class="profile-sessions__who">
            <span class="profile-sessions__device">
              {{ s.device }}
              <span v-if="s.current" class="profile-sessions__current">{{
                $t('sessions.thisDevice')
              }}</span>
            </span>
            <!-- Times are shown in the viewer's time zone, which the server does not know. -->
            <span class="profile-sessions__meta">
              <ClientOnly>
                {{ s.ip }} · {{ $t('sessions.lastActive', { when: when(s.lastSeenAt) }) }} ·
                {{ $t('sessions.signedIn', { when: when(s.createdAt) }) }}
              </ClientOnly>
            </span>
          </div>
          <button v-if="!s.current" class="ed-btn" type="button" @click="end(s)">
            {{ $t('sessions.end') }}
          </button>
        </li>
      </ul>
      <button
        v-if="others.length"
        class="ed-btn profile-sessions__all"
        type="button"
        @click="endOthers"
      >
        <UIcon name="i-lucide-log-out" class="size-3.5" /> {{ $t('sessions.endOthers') }}
      </button>
    </UiCard>
  </div>
</template>
