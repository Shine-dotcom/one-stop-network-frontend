<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { mockSurveys, surveyStatusMeta } from '@/mock/surveys'
import LIcon from '@/components/LIcon.vue'
import EmptyState from '@/components/EmptyState.vue'

const router = useRouter()
const all = mockSurveys()
const filter = ref('all')

const tabs = [
  { key: 'all', label: '全部' },
  { key: 'ongoing', label: '进行中' },
  { key: 'todo', label: '待填写' },
  { key: 'done', label: '已结束' },
  { key: 'draft', label: '草稿' }
]

const list = computed(() =>
  filter.value === 'all' ? all : all.filter((s) => s.status === filter.value)
)

function pct(s) {
  if (!s.target) return 100
  return Math.min(100, Math.round((s.collected / s.target) * 100))
}
</script>

<template>
  <div class="survey">
    <!-- 工具条 -->
    <div class="survey__bar">
      <div class="segmented">
        <button
          v-for="t in tabs"
          :key="t.key"
          class="segmented__item"
          :class="{ 'is-active': filter === t.key }"
          @click="filter = t.key"
        >
          {{ t.label }}
        </button>
      </div>
      <button class="btn btn--grad" @click="router.push('/placeholder?title=新建问卷')">
        <LIcon name="Plus" /> 新建问卷
      </button>
    </div>

    <!-- 问卷卡片列表 -->
    <section v-if="list.length" class="survey__grid">
      <article v-for="s in list" :key="s.id" class="card card--hover s-card">
        <div class="s-card__top">
          <span class="badge" :class="surveyStatusMeta[s.status].badge">
            {{ surveyStatusMeta[s.status].label }}
          </span>
          <time class="s-card__deadline">
            <LIcon name="CalendarDays" :size="12" />
            {{ s.deadline ? '截止 ' + s.deadline.slice(5) : '未设定' }}
          </time>
        </div>
        <h4 class="s-card__title">{{ s.title }}</h4>
        <p class="s-card__desc">{{ s.desc }}</p>

        <div v-if="s.target" class="s-card__progress">
          <div class="s-card__bar"><i :style="{ width: pct(s) + '%' }"></i></div>
          <span class="s-card__count">{{ s.collected }} / {{ s.target }} 份</span>
        </div>
        <p v-else-if="s.status === 'done'" class="s-card__count">共收集 {{ s.collected }} 份</p>
        <p v-else class="s-card__count">{{ s.questions || '—' }} 道题目 · 由 {{ s.publisher }} 发起</p>

        <footer class="s-card__foot">
          <span class="s-card__publisher"><LIcon name="Building2" :size="13" /> {{ s.publisher }}</span>
          <div class="s-card__ops">
            <button class="btn btn--ghost btn--sm" @click="router.push(`/survey/${s.id}`)">
              <LIcon name="Eye" /> 详情
            </button>
            <button
              v-if="s.status === 'ongoing' || s.status === 'todo'"
              class="btn btn--primary btn--sm"
              @click="router.push(`/survey/${s.id}`)"
            >
              <LIcon name="PenLine" /> 去填写
            </button>
          </div>
        </footer>
      </article>
    </section>

    <EmptyState v-else icon="FolderOpen" title="暂无问卷" hint="当前分类下还没有问卷数据。" />
  </div>
</template>

<style scoped>
.survey {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.survey__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.survey__grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
}

.s-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 18px;
}

.s-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.s-card__deadline {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
  color: var(--text-3);
}

.s-card__title {
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
}

.s-card__desc {
  font-size: 12.5px;
  color: var(--text-3);
  line-height: 1.55;
  flex: 1;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.s-card__progress {
  display: flex;
  align-items: center;
  gap: 10px;
}

.s-card__bar {
  flex: 1;
  height: 6px;
  border-radius: 99px;
  background: var(--border-soft);
  overflow: hidden;
}

.s-card__bar i {
  display: block;
  height: 100%;
  background: var(--grad);
  border-radius: 99px;
  transition: width 0.4s ease;
}

.s-card__count {
  font-size: 12px;
  color: var(--text-3);
}

.s-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
  padding-top: 12px;
  border-top: 1px dashed var(--border-soft);
}

.s-card__publisher {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--text-3);
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
}

.s-card__ops {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

@media (max-width: 1100px) {
  .survey__grid { grid-template-columns: repeat(2, 1fr); }
}

@media (max-width: 720px) {
  .survey__grid { grid-template-columns: 1fr; }
}
</style>
