<script setup lang="ts">
const { t } = useI18n()
const route = useRoute()
const { current, options, set } = useAppLocale()
const { tweaks, setTheme } = useTweaks()

// A member only has their own preferences here; the workspace's settings are
// the admin's, so nothing of them is loaded for a member.
const { user: sessionUser } = useUserSession()
const isAdmin = computed(() => sessionUser.value?.role === 'admin')

const selected = ref(current.value)
watch(current, (v) => {
  selected.value = v
})

const confirmOpen = ref(false)
const target = ref(current.value)
const saving = ref(false)
function onPick(code: typeof current.value) {
  if (code === current.value) return
  target.value = code
  confirmOpen.value = true
}
async function confirmChange() {
  saving.value = true
  try {
    await set(target.value)
    // Only close the modal on success so a failed locale switch keeps the
    // confirmation visible and the user can retry or cancel.
    confirmOpen.value = false
  } finally {
    saving.value = false
  }
}
function cancelChange() {
  selected.value = current.value
  confirmOpen.value = false
}

type Tab =
  | 'appearance'
  | 'general'
  | 'mail'
  | 'reminders'
  | 'email'
  | 'letters'
  | 'signatures'
  | 'mcp'
  | 'team'
// Hash-driven so the OAuth callback's `#mail-sync` redirect lands on the
// right tab without a separate state ping pong.
const tab = ref<Tab>(route.hash === '#mail-sync' ? 'mail' : 'appearance')
// A public demo has neither access tokens nor users.
const { demo: isDemo, team: teamMode } = useRuntimeConfig().public
const tabs = computed(() => [
  { value: 'appearance', label: t('settings.tabAppearance') },
  { value: 'general', label: t('settings.tabGeneral') },
  ...(isAdmin.value
    ? [
        { value: 'mail', label: t('settings.mailSync.tab') },
        { value: 'reminders', label: t('settings.reminderTemplates.tab') },
        { value: 'email', label: t('settings.emailTemplate') },
        { value: 'letters', label: t('letters.templates') },
        { value: 'signatures', label: t('settings.signatures.tab') },
        ...(isDemo ? [] : [{ value: 'mcp', label: t('settings.mcp.tab') }]),
        // Users exist in company mode only (CHOHLE_TEAM).
        ...(teamMode && !isDemo ? [{ value: 'team', label: t('team.tab') }] : [])
      ]
    : [])
])

// A tab that is not offered (a member following a #mail-sync link, a role
// changed while the page is open) must not stay selected.
watchEffect(() => {
  if (!tabs.value.some((entry) => entry.value === tab.value)) tab.value = 'appearance'
})

const themes = computed(
  () =>
    [
      { value: 'light', label: t('settings.themeLight') },
      { value: 'dark', label: t('settings.themeDark') }
    ] as const
)
</script>

<template>
  <div class="page-settings">
    <UiPageHead
      :crumb="`${$t('nav.system')} / ${$t('user.settings')}`"
      :title="$t('user.settings')"
      :subtitle="$t('settings.subtitle')"
    />

    <div class="settings-grid">
      <nav class="inner-nav">
        <button
          v-for="t in tabs"
          :key="t.value"
          class="nav-item"
          :class="{ active: tab === t.value }"
          @click="tab = t.value as typeof tab"
        >
          {{ t.label }}
        </button>
      </nav>

      <div class="pane">
        <template v-if="tab === 'appearance'">
          <UiSectionLabel>{{ $t('settings.theme') }}</UiSectionLabel>
          <div class="theme-grid">
            <button
              v-for="th in themes"
              :key="th.value"
              class="theme-card"
              :class="{ active: tweaks.theme === th.value }"
              @click="setTheme(th.value)"
            >
              <span class="swatch" :data-theme="th.value">
                <span class="sw-ink" />
                <span class="sw-bar" />
              </span>
              <span class="th-name mono">{{ th.label }}</span>
            </button>
          </div>
        </template>

        <template v-else-if="tab === 'general'">
          <UiCard>
            <UFormField :label="t('user.language')">
              <USelect
                :model-value="selected"
                :items="options"
                class="w-48"
                @update:model-value="onPick"
              />
            </UFormField>
          </UiCard>

          <UiSectionLabel>{{ $t('settings.yourData') }}</UiSectionLabel>
          <UiCard>
            <i18n-t keypath="settings.yourDataText" tag="p" class="note" scope="global">
              <template #folder><code class="mono">data/</code></template>
            </i18n-t>
          </UiCard>
        </template>

        <SettingsMailSync v-if="isAdmin" v-show="tab === 'mail'" />

        <SettingsReminders v-if="isAdmin" v-show="tab === 'reminders'" />

        <SettingsEmailTemplate v-if="isAdmin" v-show="tab === 'email'" />

        <SettingsLetterTemplates v-if="isAdmin" v-show="tab === 'letters'" />

        <SettingsMcp v-if="tab === 'mcp'" />

        <SettingsTeam v-if="tab === 'team'" />

        <SettingsSignatures v-if="isAdmin" v-show="tab === 'signatures'" />
      </div>
    </div>

    <UModal v-model:open="confirmOpen" :title="t('settings.languageConfirmTitle')">
      <template #body
        ><p class="note">{{ t('settings.languageConfirmText') }}</p></template
      >
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <button class="ed-btn-ghost" @click="cancelChange">{{ t('common.cancel') }}</button>
          <button class="ed-btn-primary" :disabled="saving" @click="confirmChange">
            {{ t('common.confirm') }}
          </button>
        </div>
      </template>
    </UModal>
  </div>
</template>
