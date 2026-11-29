<script setup>
import LIcon from '@/components/LIcon.vue'

defineProps({
  label: { type: String, required: true },
  value: { type: [String, Number], required: true },
  delta: { type: String, default: '' },
  icon: { type: String, default: 'BarChart3' },
  color: { type: String, default: 'var(--primary)' }
})
</script>

<template>
  <div class="stat card">
    <span class="stat__icon" :style="{ color, background: `color-mix(in srgb, ${color} 12%, transparent)` }">
      <LIcon :name="icon" :size="19" />
    </span>
    <div class="stat__main">
      <p class="stat__value">{{ value }}</p>
      <p class="stat__label">{{ label }}</p>
    </div>
    <span v-if="delta" class="stat__delta">{{ delta }}</span>
  </div>
</template>

<style scoped>
.stat {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 18px;
}

.stat__icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  flex-shrink: 0;
}

.stat__main {
  min-width: 0;
}

.stat__value {
  font-size: 22px;
  font-weight: 700;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.stat__label {
  font-size: 12.5px;
  color: var(--text-3);
}

.stat__delta {
  margin-left: auto;
  align-self: flex-start;
  font-size: 11.5px;
  color: var(--text-3);
  white-space: nowrap;
}
</style>
