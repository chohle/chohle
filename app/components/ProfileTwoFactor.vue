<script setup lang="ts">
// Profile > Two-factor sign-in: set it up with an authenticator app, see the
// recovery codes once, switch it off again. Where the workspace makes it
// mandatory, this is the only thing an account without it can do.
interface State {
  enabled: boolean
  required: boolean
  recoveryCodesLeft: number
  available: boolean
}

const { t } = useI18n()
const toast = useToast()
const { user, fetch: refreshSession } = useUserSession()

const { data: state, refresh } = await useFetch<State>('/api/auth/2fa', {
  default: () => ({ enabled: false, required: false, recoveryCodesLeft: 0, available: true })
})

const setup = ref<{ secret: string; qr: string } | null>(null)
const code = ref('')
const recoveryCodes = ref<string[] | null>(null)
const password = ref('')
const busy = ref(false)

function failed(err: unknown) {
  toast.add({
    title: (err as { statusMessage?: string }).statusMessage ?? t('twoFactor.failed'),
    color: 'error'
  })
}

async function start() {
  busy.value = true
  try {
    setup.value = await $fetch<{ secret: string; qr: string }>('/api/auth/2fa/setup', {
      method: 'POST'
    })
    code.value = ''
  } catch (err) {
    failed(err)
  } finally {
    busy.value = false
  }
}

async function confirm() {
  busy.value = true
  try {
    const r = await $fetch<{ recoveryCodes: string[] }>('/api/auth/2fa/enable', {
      method: 'POST',
      body: { code: code.value }
    })
    recoveryCodes.value = r.recoveryCodes
    setup.value = null
    await refresh()
    // Lifts the "set it up first" lock where two-factor is mandatory.
    await refreshSession()
  } catch (err) {
    failed(err)
  } finally {
    busy.value = false
  }
}

async function disable() {
  busy.value = true
  try {
    await $fetch('/api/auth/2fa/disable', { method: 'POST', body: { password: password.value } })
    password.value = ''
    recoveryCodes.value = null
    await refresh()
    toast.add({ title: t('twoFactor.disabled'), color: 'success' })
  } catch (err) {
    failed(err)
  } finally {
    busy.value = false
  }
}

async function copyCodes() {
  try {
    await navigator.clipboard.writeText((recoveryCodes.value ?? []).join('\n'))
    toast.add({ title: t('twoFactor.copied'), color: 'success' })
  } catch {
    toast.add({ title: t('twoFactor.copyFailed'), color: 'error' })
  }
}
</script>

<template>
  <div class="tfa">
    <UiSectionLabel>{{ $t('twoFactor.title') }}</UiSectionLabel>

    <UiCard v-if="user?.needs2fa && !recoveryCodes" class="tfa__must">
      <p class="tfa__strong">{{ $t('twoFactor.mustTitle') }}</p>
      <p class="tfa__text">{{ $t('twoFactor.mustText') }}</p>
    </UiCard>

    <UiCard v-if="recoveryCodes">
      <p class="tfa__strong">{{ $t('twoFactor.codesTitle') }}</p>
      <p class="tfa__text">{{ $t('twoFactor.codesText') }}</p>
      <ul class="tfa__codes mono">
        <li v-for="c in recoveryCodes" :key="c">{{ c }}</li>
      </ul>
      <div class="tfa__row">
        <button class="ed-btn" type="button" @click="copyCodes">
          <UIcon name="i-lucide-copy" class="size-3.5" /> {{ $t('twoFactor.copy') }}
        </button>
        <button class="ed-btn-primary" type="button" @click="recoveryCodes = null">
          {{ $t('twoFactor.saved') }}
        </button>
      </div>
    </UiCard>

    <UiCard v-else-if="state.enabled">
      <p class="tfa__strong">
        <UIcon name="i-lucide-shield-check" class="size-4" /> {{ $t('twoFactor.on') }}
      </p>
      <p class="tfa__text">{{ $t('twoFactor.codesLeft', { count: state.recoveryCodesLeft }) }}</p>
      <p v-if="state.required" class="tfa__text">{{ $t('twoFactor.requiredHere') }}</p>
      <form v-else class="tfa__row" @submit.prevent="disable">
        <UFormField :label="$t('twoFactor.passwordToDisable')">
          <UInput v-model="password" type="password" autocomplete="current-password" class="w-64" />
        </UFormField>
        <button class="ed-btn" type="submit" :disabled="busy || !password">
          {{ $t('twoFactor.disable') }}
        </button>
      </form>
    </UiCard>

    <UiCard v-else-if="setup">
      <p class="tfa__text">{{ $t('twoFactor.scan') }}</p>
      <!-- The QR code is SVG markup the server rendered from the secret. -->
      <!-- eslint-disable-next-line vue/no-v-html -->
      <div class="tfa__qr" v-html="setup.qr" />
      <p class="tfa__text">{{ $t('twoFactor.orType') }}</p>
      <code class="mono tfa__secret">{{ setup.secret }}</code>
      <form class="tfa__row" @submit.prevent="confirm">
        <UFormField :label="$t('twoFactor.code')">
          <UInput
            v-model="code"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="7"
            class="w-40"
          />
        </UFormField>
        <button class="ed-btn-primary" type="submit" :disabled="busy || code.trim().length < 6">
          {{ $t('twoFactor.confirm') }}
        </button>
      </form>
    </UiCard>

    <UiCard v-else>
      <p class="tfa__text">{{ $t('twoFactor.intro') }}</p>
      <p v-if="!state.available" class="tfa__text">{{ $t('twoFactor.unavailable') }}</p>
      <button v-else class="ed-btn-primary" type="button" :disabled="busy" @click="start">
        <UIcon name="i-lucide-shield" class="size-3.5" /> {{ $t('twoFactor.start') }}
      </button>
    </UiCard>
  </div>
</template>

<style scoped>
.tfa__strong {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0 0 0.5rem;
  font-weight: 600;
}
.tfa__text {
  margin: 0 0 0.75rem;
  font-size: 0.85rem;
  line-height: 1.5;
  opacity: 0.85;
}
.tfa__must {
  margin-bottom: 0.75rem;
}
.tfa__qr {
  width: 11rem;
  margin: 0 0 0.75rem;
  background: #fff;
}
.tfa__secret {
  display: inline-block;
  margin-bottom: 1rem;
  padding: 0.4rem 0.6rem;
  border: 1px solid var(--line, rgba(128, 128, 128, 0.3));
  font-size: 0.8rem;
  letter-spacing: 0.08em;
  word-break: break-all;
  user-select: all;
}
.tfa__codes {
  display: grid;
  grid-template-columns: repeat(2, max-content);
  gap: 0.35rem 2rem;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
  font-size: 0.9rem;
}
.tfa__row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.75rem;
}
</style>
