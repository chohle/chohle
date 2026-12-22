<script setup lang="ts">
const model = defineModel<string>({ required: true })
// A stepper over months. `step` and `label` let a page move by a longer
// period (a year, say) and name that period itself.
const props = withDefaults(
  defineProps<{ step?: number; label?: string; prevLabel?: string; nextLabel?: string }>(),
  { step: 1, label: undefined, prevLabel: undefined, nextLabel: undefined }
)
const { locale } = useI18n()

function shift(delta: number) {
  const [y, m] = model.value.split('-').map(Number) as [number, number]
  const d = new Date(y, m - 1 + delta * props.step, 1)
  model.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const monthName = computed(() => {
  const [y, m] = model.value.split('-').map(Number) as [number, number]
  return new Date(y, m - 1, 1).toLocaleDateString(locale.value, { month: 'long', year: 'numeric' })
})
</script>

<template>
  <div class="month-select">
    <button class="icon-btn" :aria-label="prevLabel ?? $t('common.prevMonth')" @click="shift(-1)">
      <UIcon name="i-lucide-chevron-left" />
    </button>
    <span class="month-select__label mono">{{ label ?? monthName }}</span>
    <button class="icon-btn" :aria-label="nextLabel ?? $t('common.nextMonth')" @click="shift(1)">
      <UIcon name="i-lucide-chevron-right" />
    </button>
  </div>
</template>
