<script setup>
import LIcon from '@/components/LIcon.vue'

defineProps({
  icon: { type: String, default: 'Hammer' },
  title: { type: String, default: '模块建设中' },
  hint: { type: String, default: '该细分模块尚未开放，将在后续迭代中上线。' }
})
</script>

<template>
  <div class="empty">
    <span class="empty__icon"><LIcon :name="icon" :size="26" /></span>
    <p class="empty__title">{{ title }}</p>
    <p class="empty__hint">{{ hint }}</p>
    <slot />
  </div>
</template>

<style scoped>
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 48px 24px;
  text-align: center;
}

.empty__icon {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  margin-bottom: 8px;
  border-radius: 18px;
  background: var(--primary-soft);
  color: var(--primary);
}

.empty__title {
  font-size: 15px;
  font-weight: 600;
}

.empty__hint {
  font-size: 13px;
  color: var(--text-3);
  max-width: 360px;
}
</style>
