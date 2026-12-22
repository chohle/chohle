<script setup lang="ts">
definePageMeta({ layout: false })

const { t } = useI18n()
const { fetch: refreshSession } = useUserSession()
const route = useRoute()
// Sign-in with Google or Microsoft, where the server is set up for it.
const {
  data: sso,
  error: ssoError,
  refresh: retrySso
} = await useFetch<{ providers: Array<'google' | 'microsoft'> }>('/api/auth/sso', {
  default: () => ({ providers: [] })
})
// The provider said yes and the account wants its two-factor code as well.
const ssoCode = ref(route.query.sso === 'code')
useTweaks()
const state = reactive({ username: '', password: '', code: '' })
// Set once the password was right and the account wants a second step.
const needsCode = ref(false)
const SSO_ERRORS = ['failed', 'noAccount', 'disabled']
const error = ref(
  SSO_ERRORS.includes(String(route.query.sso)) ? t(`login.sso.${route.query.sso}`) : ''
)
const loading = ref(false)

function validate(s: typeof state) {
  const errors: { name: string; message: string }[] = []
  if (ssoCode.value) {
    if (!s.code) errors.push({ name: 'code', message: t('validation.required') })
    return errors
  }
  if (!s.username) errors.push({ name: 'username', message: t('validation.required') })
  if (!s.password) errors.push({ name: 'password', message: t('validation.required') })
  return errors
}

async function submitSsoCode() {
  loading.value = true
  error.value = ''
  try {
    await $fetch('/api/auth/sso/code', { method: 'POST', body: { code: state.code } })
    await refreshSession()
    await navigateTo('/')
  } catch (e) {
    const err = e as { statusCode?: number; data?: { data?: { expired?: boolean } } }
    state.code = ''
    if (err.statusCode === 429) {
      error.value = t('login.tooMany')
    } else if (err.data?.data?.expired) {
      // Too slow, or the tab was left open: back to the first step.
      ssoCode.value = false
      error.value = t('login.sso.failed')
    } else {
      error.value = t('login.invalidCode')
    }
  } finally {
    loading.value = false
  }
}

async function onSubmit() {
  if (ssoCode.value) return submitSsoCode()
  loading.value = true
  error.value = ''
  try {
    await $fetch('/api/auth/login', {
      method: 'POST',
      body: {
        username: state.username,
        password: state.password,
        ...(needsCode.value ? { code: state.code } : {})
      }
    })
    await refreshSession()
    await navigateTo('/')
  } catch (e) {
    const err = e as {
      statusCode?: number
      data?: { data?: { needsCode?: boolean; noAccount?: boolean } }
    }
    if (err.statusCode === 429) {
      error.value = t('login.tooMany')
    } else if (err.data?.data?.noAccount) {
      // The command is passed in: angle brackets inside a message are refused
      // as HTML by the i18n compiler. A checkout has no `chohle` command, only
      // the production image does; there the same script runs through yarn.
      error.value = t('login.noAccount', {
        command: `${import.meta.dev ? 'yarn chohle' : 'chohle'} admin:create <username>`
      })
    } else if (err.data?.data?.needsCode) {
      // First time: just show the field. After that the code was wrong.
      error.value = needsCode.value ? t('login.invalidCode') : ''
      needsCode.value = true
      state.code = ''
    } else {
      needsCode.value = false
      error.value = t('login.invalid')
    }
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="page-login">
    <div class="page-login__card">
      <div class="page-login__brand">
        <span class="page-login__mark">c</span>
        <span class="page-login__name">chohle</span>
      </div>
      <p class="page-login__welcome">
        {{ $t('login.welcome') }}<span class="page-login__serif">.</span>
      </p>

      <UForm
        :state="state"
        :validate="validate"
        novalidate
        class="page-login__form"
        @submit="onSubmit"
      >
        <UFormField v-if="!ssoCode" name="username" :label="$t('login.username')">
          <UInput v-model="state.username" autocomplete="username" class="w-full" />
        </UFormField>
        <UFormField v-if="!ssoCode" name="password" :label="$t('common.password')">
          <UInput
            v-model="state.password"
            type="password"
            autocomplete="current-password"
            class="w-full"
          />
        </UFormField>
        <UFormField
          v-if="needsCode || ssoCode"
          name="code"
          :label="$t('login.code')"
          :help="$t('login.codeHelp')"
        >
          <UInput
            v-model="state.code"
            inputmode="text"
            autocapitalize="off"
            spellcheck="false"
            autocomplete="one-time-code"
            autofocus
            class="w-full"
          />
        </UFormField>
        <p v-if="error" class="page-login__err">{{ error }}</p>
        <button type="submit" class="ed-btn-primary page-login__submit" :disabled="loading">
          {{ $t('login.signIn') }}
        </button>
      </UForm>

      <div v-if="ssoError && !ssoCode" class="page-login__sso">
        <span class="page-login__or mono">{{ $t('login.sso.loadFailed') }}</span>
        <button class="ed-btn page-login__provider" type="button" @click="retrySso()">
          {{ $t('login.sso.retry') }}
        </button>
      </div>
      <div v-else-if="sso.providers.length && !ssoCode" class="page-login__sso">
        <span class="page-login__or mono">{{ $t('login.sso.or') }}</span>
        <a
          v-for="p in sso.providers"
          :key="p"
          class="ed-btn page-login__provider"
          :href="`/api/auth/sso/${p}/start`"
        >
          {{ $t(`login.sso.${p}`) }}
        </a>
      </div>
    </div>
  </div>
</template>
