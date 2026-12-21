<script setup lang="ts">
// Where an invited person lands: they choose their own password and are
// signed in. The link works once and for seven days.
definePageMeta({ layout: false })

const { t } = useI18n()
const route = useRoute()
const { fetch: refreshSession } = useUserSession()
useTweaks()

const token = String(route.params.token)
const { data: invite, error: loadError } = await useFetch<{ name: string; username: string }>(
  `/api/invite/${token}`
)
// Only a 404 means the link is used up or expired; anything else (a rate
// limit, a server error) says nothing about the link.
const linkInvalid = computed(() => loadError.value?.statusCode === 404)

const MIN = 10
const state = reactive({ password: '', repeat: '' })
const error = ref('')
const loading = ref(false)

async function onSubmit() {
  error.value = ''
  if ([...state.password].length < MIN) {
    error.value = t('invite.tooShort', { min: MIN })
    return
  }
  if (state.password !== state.repeat) {
    error.value = t('invite.mismatch')
    return
  }
  loading.value = true
  try {
    await $fetch(`/api/invite/${token}`, { method: 'POST', body: { password: state.password } })
    await refreshSession()
    await navigateTo('/')
  } catch (e) {
    const status = (e as { statusCode?: number })?.statusCode
    error.value = status === 404 ? t('invite.invalid') : t('invite.failed')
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

      <template v-if="invite">
        <p class="page-login__welcome">
          {{ $t('invite.welcome', { name: invite.name }) }}<span class="page-login__serif">.</span>
        </p>
        <form class="page-login__form" @submit.prevent="onSubmit">
          <UFormField :label="$t('login.username')">
            <UInput
              :model-value="invite.username"
              autocomplete="username"
              readonly
              class="w-full"
            />
          </UFormField>
          <UFormField
            :label="$t('invite.password')"
            :help="$t('invite.passwordHelp', { min: MIN })"
          >
            <UInput
              v-model="state.password"
              type="password"
              autocomplete="new-password"
              class="w-full"
            />
          </UFormField>
          <UFormField :label="$t('invite.repeat')">
            <UInput
              v-model="state.repeat"
              type="password"
              autocomplete="new-password"
              class="w-full"
            />
          </UFormField>
          <p v-if="error" class="page-login__err">{{ error }}</p>
          <button type="submit" class="ed-btn-primary page-login__submit" :disabled="loading">
            {{ $t('invite.submit') }}
          </button>
        </form>
      </template>

      <template v-else-if="!linkInvalid">
        <p class="page-login__err">{{ $t('invite.loadFailed') }}</p>
        <button type="button" class="ed-btn page-login__submit" @click="reloadNuxtApp()">
          {{ $t('invite.retry') }}
        </button>
      </template>

      <template v-else>
        <p class="page-login__welcome">
          {{ $t('invite.invalidTitle') }}<span class="page-login__serif">.</span>
        </p>
        <p class="page-login__err">{{ $t('invite.invalid') }}</p>
        <NuxtLink to="/login" class="ed-btn page-login__submit">{{ $t('login.signIn') }}</NuxtLink>
      </template>
    </div>
  </div>
</template>
