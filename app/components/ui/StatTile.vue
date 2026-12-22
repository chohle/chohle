<script setup lang="ts">
// One figure with its name, and optionally how it moved.
defineProps<{
  label: string
  value: string | number
  currency?: string
  /** A line under the figure, such as the change since last month. */
  note?: string
  /** Puts an arrow in front of the note. */
  trend?: 'up' | 'down'
  /** The one figure of the page that matters most. */
  featured?: boolean
  /** On a phone, name and figure share a line instead of stacking. */
  row?: boolean
}>()
</script>

<template>
  <div class="stat-tile" :class="{ 'stat-tile--featured': featured, 'stat-tile--row': row }">
    <div class="stat-tile__text">
      <div class="stat-tile__label">{{ label }}</div>
      <div v-if="note" class="stat-tile__note">
        <UIcon
          v-if="trend"
          :name="trend === 'up' ? 'i-lucide-trending-up' : 'i-lucide-trending-down'"
          class="stat-tile__trend"
        />
        {{ note }}
      </div>
    </div>
    <div class="stat-tile__value tabular">
      <span v-if="currency" class="stat-tile__cur">{{ currency }}</span>{{ value }}
    </div>
  </div>
</template>
