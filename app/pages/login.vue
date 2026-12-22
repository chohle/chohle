<script setup lang="ts">
definePageMeta({ layout: false })

const { t } = useI18n()
const { fetch: refreshSession } = useUserSession()
useTweaks()
const state = reactive({ username: '', password: '', code: '' })
// Set once the password was right and the account wants a second step.
const needsCode = ref(false)
const error = ref('')
const loading = ref(false)

function validate(s: typeof state) {
  const errors: { name: string; message: string }[] = []
  if (!s.username) errors.push({ name: 'username', message: t('validation.required') })
  if (!s.password) errors.push({ name: 'password', message: t('validation.required') })
  return errors
}

async function onSubmit() {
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
        <UFormField name="username" :label="$t('login.username')">
          <UInput v-model="state.username" autocomplete="username" class="w-full" />
        </UFormField>
        <UFormField name="password" :label="$t('common.password')">
          <UInput
            v-model="state.password"
            type="password"
            autocomplete="current-password"
            class="w-full"
          />
        </UFormField>
        <UFormField
          v-if="needsCode"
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
    </div>
  </div>
</template>
