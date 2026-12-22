<script setup lang="ts">
// Bars side by side per column. The line above the bars names the series and
// gives the figures of one column: the one pointed at, tapped or focused.
interface Series {
  label: string
  values: number[]
  /** The second series of a pair is drawn lighter. */
  muted?: boolean
}
const props = withDefaults(
  defineProps<{
    series: Series[]
    labels: string[]
    format?: (value: number) => string
    height?: number
    /** The column whose figures show first. Defaults to the last one. */
    initial?: number
  }>(),
  { height: 220, format: (value: number) => String(value), initial: undefined }
)

// The shortest series decides, so a missing bucket cannot produce a NaN bar.
const n = computed(() => Math.min(props.labels.length, ...props.series.map((s) => s.values.length)))
const max = computed(
  () => Math.max(0, ...props.series.flatMap((s) => s.values.slice(0, n.value))) || 1
)

const start = () => Math.min(props.initial ?? n.value - 1, n.value - 1)
const active = ref(start())
watch([n, () => props.initial], () => (active.value = start()))

const share = (value: number) => `${(Math.max(0, value) / max.value) * 100}%`
const describe = (i: number) =>
  `${props.labels[i]}: ${props.series.map((s) => `${s.label} ${props.format(s.values[i] ?? 0)}`).join(', ')}`
</script>

<template>
  <figure class="bar-chart" :style="{ '--n': n }">
    <figcaption class="bar-chart__readout">
      <span class="bar-chart__when mono">{{ labels[active] }}</span>
      <span v-for="s in series" :key="s.label" class="bar-chart__key">
        <span class="bar-chart__swatch" :class="{ 'bar-chart__swatch--muted': s.muted }" />
        {{ s.label }}
        <b class="tabular">{{ format(s.values[active] ?? 0) }}</b>
      </span>
    </figcaption>
    <div class="bar-chart__plot" :style="{ height: `${height}px` }">
      <button
        v-for="(_, i) in n"
        :key="i"
        type="button"
        class="bar-chart__col"
        :class="{ 'is-active': i === active }"
        :aria-label="describe(i)"
        :aria-pressed="i === active"
        @mouseenter="active = i"
        @focus="active = i"
        @click="active = i"
      >
        <span
          v-for="s in series"
          :key="s.label"
          class="bar-chart__bar"
          :class="{ 'bar-chart__bar--muted': s.muted, 'is-empty': !((s.values[i] ?? 0) > 0) }"
          :style="{ height: share(s.values[i] ?? 0) }"
        />
      </button>
    </div>
    <div class="bar-chart__labels" aria-hidden="true">
      <span
        v-for="(_, i) in n"
        :key="i"
        class="bar-chart__lbl mono"
        :class="{ 'is-active': i === active }"
      >
        {{ labels[i] }}
      </span>
    </div>
  </figure>
</template>
