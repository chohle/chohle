<script setup lang="ts">
// Bars side by side per column, each with its figure above it where there is
// room. Pointing at, tapping or focusing a column shows its figures in a
// tooltip beside it.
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
    /** Longer names for the tooltip, such as "July 2026" for "Jul". */
    titles?: string[]
    format?: (value: number) => string
    /** A short form of a value (no currency) to print above its bar. */
    figure?: (value: number) => string
    height?: number
  }>(),
  {
    height: 220,
    format: (value: number) => String(value),
    titles: undefined,
    figure: undefined
  }
)

// The shortest series decides, so a missing bucket cannot produce a NaN bar.
const n = computed(() => Math.min(props.labels.length, ...props.series.map((s) => s.values.length)))
const max = computed(
  () => Math.max(0, ...props.series.flatMap((s) => s.values.slice(0, n.value))) || 1
)

const figures = computed(() => !!props.figure)
// More than six columns: the figures are set smaller, and only on a wide screen.
const dense = computed(() => n.value > 6)

const active = ref<number | null>(null)
watch(n, () => (active.value = null))
const title = (i: number) => props.titles?.[i] ?? props.labels[i]
// Only a mouse hovers. A tap sends the same enter and leave events right
// after its click, which would close the tooltip the tap just opened.
function onEnter(e: PointerEvent, i: number) {
  if (e.pointerType === 'mouse') active.value = i
}
function onLeave(e: PointerEvent) {
  if (e.pointerType === 'mouse') active.value = null
}
// The tooltip stands beside its column, on the side with more room.
const side = (i: number) => (i < n.value / 2 ? 'after' : 'before')

const share = (value: number) => `${(Math.max(0, value) / max.value) * 100}%`
const describe = (i: number) =>
  `${title(i)}: ${props.series.map((s) => `${s.label} ${props.format(s.values[i] ?? 0)}`).join(', ')}`
</script>

<template>
  <figure class="bar-chart" :style="{ '--n': n }">
    <div
      class="bar-chart__plot"
      :class="{ 'bar-chart__plot--figures': figures, 'bar-chart__plot--dense': dense }"
      :style="{ height: `${height}px` }"
      @pointerleave="onLeave"
    >
      <button
        v-for="(_, i) in n"
        :key="i"
        type="button"
        class="bar-chart__col"
        :class="{ 'is-active': i === active }"
        :aria-label="describe(i)"
        @pointerenter="onEnter($event, i)"
        @focus="active = i"
        @blur="active = null"
        @click="active = i"
      >
        <span
          v-for="s in series"
          :key="s.label"
          class="bar-chart__bar"
          :class="{ 'bar-chart__bar--muted': s.muted, 'is-empty': !((s.values[i] ?? 0) > 0) }"
          :style="{ height: share(s.values[i] ?? 0) }"
        >
          <span v-if="figures && (s.values[i] ?? 0) > 0" class="bar-chart__figure mono">
            {{ figure!(s.values[i] ?? 0) }}
          </span>
        </span>
      </button>
      <div
        v-if="active != null"
        class="bar-chart__tip"
        :class="`bar-chart__tip--${side(active)}`"
        :style="{ '--col': active }"
        aria-hidden="true"
      >
        <div class="bar-chart__tip-title">{{ title(active) }}</div>
        <div v-for="s in series" :key="s.label" class="bar-chart__tip-row">
          <span class="bar-chart__dot" :class="{ 'bar-chart__dot--muted': s.muted }" />
          <span>{{ s.label }}</span>
          <b class="tabular">{{ format(s.values[active] ?? 0) }}</b>
        </div>
      </div>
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
