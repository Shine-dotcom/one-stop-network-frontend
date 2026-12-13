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

/* 手机端：数值/标签占满剩余宽度，增量信息移到右上角，避免标签逐字换行 */
@media (max-width: 720px) {
  .stat {
    position: relative;
    gap: 10px;
    padding: 12px 12px;
    align-items: flex-start;
  }

  .stat__icon {
    width: 32px;
    height: 32px;
    border-radius: 9px;
  }

  .stat__main {
    flex: 1;
    padding-top: 2px;
  }

  .stat__value {
    font-size: 19px;
  }

  .stat__label {
    font-size: 12px;
    white-space: nowrap;
  }

  .stat__delta {
    position: absolute;
    top: 10px;
    right: 10px;
    margin-left: 0;
    align-self: auto;
    font-size: 10.5px;
  }
}
</style>
