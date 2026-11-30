<script setup>
import { useRouter } from 'vue-router'
import LIcon from '@/components/LIcon.vue'

/**
 * 细分模块占位卡片：status = dev(开发中) | plan(规划中) | ready(已就绪)
 * entries：卡片内的二级入口，用于直达已就绪子模块（如综测管理的各个分区），
 * 形如 { label: '师生档案', to: '/evaluation/manage?tab=students' }。
 */
const props = defineProps({
  title: { type: String, required: true },
  desc: { type: String, default: '' },
  icon: { type: String, default: 'Layers' },
  status: { type: String, default: 'plan' },
  to: { type: String, default: '' },
  entries: { type: Array, default: () => [] }
})

const router = useRouter()

const statusMap = {
  ready: { label: '已就绪', badge: 'badge--success', icon: 'CircleCheck' },
  dev: { label: '开发中', badge: 'badge--warning', icon: 'FlaskConical' },
  plan: { label: '规划中', badge: '', icon: 'CircleDashed' }
}

const go = () => {
  if (props.status === 'ready' && props.to) router.push(props.to)
}

const goEntry = (entry) => {
  if (entry?.to) router.push(entry.to)
}
</script>

<template>
  <div class="module card card--hover" :class="{ 'is-clickable': status === 'ready' && to }" @click="go">
    <div class="module__head">
      <span class="module__icon"><LIcon :name="icon" :size="20" /></span>
      <span class="badge" :class="statusMap[status].badge">
        <LIcon :name="statusMap[status].icon" :size="12" />
        {{ statusMap[status].label }}
      </span>
    </div>
    <h4 class="module__title">{{ title }}</h4>
    <p class="module__desc">{{ desc }}</p>
    <div v-if="entries.length" class="module__entries">
      <button
        v-for="entry in entries"
        :key="entry.to"
        type="button"
        class="module__entry"
        @click.stop="goEntry(entry)"
      >
        {{ entry.label }}
        <LIcon name="ChevronRight" :size="12" />
      </button>
    </div>
    <span v-if="status === 'ready' && to" class="module__link">
      进入 <LIcon name="ArrowUpRight" :size="14" />
    </span>
  </div>
</template>

<style scoped>
.module {
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.module.is-clickable {
  cursor: pointer;
}

.module__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.module__icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--primary-soft);
  color: var(--primary);
}

.module__title {
  font-size: 14.5px;
  font-weight: 600;
}

.module__desc {
  font-size: 12.5px;
  color: var(--text-3);
  line-height: 1.55;
  flex: 1;
}

.module__entries {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.module__entry {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px 8px;
  border: 1px solid var(--border, rgba(0, 0, 0, 0.08));
  border-radius: 999px;
  background: transparent;
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.6;
  cursor: pointer;
  transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.module__entry:hover {
  background: var(--primary-soft);
  border-color: transparent;
  color: var(--primary);
}

.module__link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--primary);
}
</style>
