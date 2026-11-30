<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import LIcon from '@/components/LIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useUserStore } from '@/stores/user'
import { deleteSurvey, listSurveys, publishSurvey } from '@/api/survey'

const router = useRouter()
const userStore = useUserStore()

const surveys = ref([])
const loading = ref(true)
const error = ref('')
const filter = ref('all')

const tabs = [
  { key: 'all', label: '全部' },
  { key: 'PUBLISHED', label: '进行中' },
  { key: 'DRAFT', label: '草稿' },
  { key: 'CLOSED', label: '已结束' }
]

const statusMeta = {
  DRAFT: { label: '草稿', badge: 'badge--info' },
  PUBLISHED: { label: '进行中', badge: 'badge--success' },
  CLOSED: { label: '已结束', badge: '' }
}

const list = computed(() =>
  filter.value === 'all' ? surveys.value : surveys.value.filter((s) => s.status === filter.value)
)

function isManager(survey) {
  return userStore.isAdmin || userStore.user?.id === survey.creatorId
}

function canFill(survey) {
  return (
    survey.status === 'PUBLISHED' &&
    survey.acceptingResponses !== false &&
    !survey.answered &&
    !isManager(survey)
  )
}

function fmtDate(value) {
  if (!value) return '未设置'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '未设置'
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    surveys.value = (await listSurveys()) || []
  } catch (e) {
    error.value = e.message || '加载问卷失败'
  } finally {
    loading.value = false
  }
}

async function publish(survey) {
  if (!window.confirm(`发布《${survey.title}》后学生即可作答，确定发布？`)) return
  try {
    await publishSurvey(survey.id)
    await load()
  } catch (e) {
    error.value = e.message || '发布失败'
  }
}

async function remove(survey) {
  if (!window.confirm(`删除《${survey.title}》后答卷与附件都会清除，确定删除？`)) return
  try {
    await deleteSurvey(survey.id)
    await load()
  } catch (e) {
    error.value = e.message || '删除失败'
  }
}

onMounted(load)
</script>

<template>
  <div class="survey">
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
      <button class="btn btn--grad" @click="router.push('/survey/new')">
        <LIcon name="Plus" /> 新建问卷
      </button>
    </div>

    <div v-if="error" class="survey__msg">
      <LIcon name="CircleAlert" :size="14" /> {{ error }}
      <button class="survey__msg-close" @click="error = ''"><LIcon name="X" :size="13" /></button>
    </div>

    <div v-if="loading" class="survey__state">正在加载问卷…</div>

    <section v-else-if="list.length" class="survey__grid">
      <article v-for="s in list" :key="s.id" class="card card--hover s-card">
        <div class="s-card__top">
          <span class="badge" :class="statusMeta[s.status]?.badge">
            {{ statusMeta[s.status]?.label || s.status }}
          </span>
          <time class="s-card__deadline">
            <LIcon name="CalendarDays" :size="12" />
            {{ s.deadline ? '截止 ' + fmtDate(s.deadline) : '未设截止' }}
          </time>
        </div>
        <h4 class="s-card__title">{{ s.title }}</h4>
        <p class="s-card__desc">{{ s.description || '暂无问卷说明' }}</p>

        <div class="s-card__stats">
          <span><LIcon name="ClipboardList" :size="12" /> {{ s.questionCount }} 道题</span>
          <span><LIcon name="BarChart3" :size="12" /> {{ s.responseCount }} 份答卷</span>
          <span v-if="s.bindStudentId"><LIcon name="Lock" :size="12" /> 绑定学号</span>
        </div>

        <footer class="s-card__foot">
          <span class="s-card__publisher">
            <LIcon name="Building2" :size="13" /> {{ s.creatorName }}
            <em v-if="isManager(s)" class="s-card__mine">我创建的</em>
          </span>
          <div class="s-card__ops">
            <button class="btn btn--ghost btn--sm" @click="router.push(`/survey/${s.id}`)">
              <LIcon name="Eye" /> {{ canFill(s) ? '作答' : '详情' }}
            </button>
            <button
              v-if="isManager(s) && (s.status === 'DRAFT' || s.status === 'PUBLISHED')"
              class="btn btn--outline btn--sm"
              @click="router.push(`/survey/${s.id}/edit`)"
            >
              <LIcon name="PenLine" /> {{ s.status === 'DRAFT' ? '编辑' : '排序' }}
            </button>
            <button
              v-if="isManager(s) && s.status === 'DRAFT'"
              class="btn btn--primary btn--sm"
              @click="publish(s)"
            >
              <LIcon name="Send" /> 发布
            </button>
            <button v-if="isManager(s)" class="btn btn--ghost btn--sm" @click="remove(s)">
              <LIcon name="Trash2" /> 删除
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

.survey__msg {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  font-size: 12.5px;
  color: var(--danger);
  background: var(--danger-soft);
  border: 1px solid var(--danger);
}

.survey__msg-close {
  margin-left: auto;
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  display: inline-flex;
}

.survey__state {
  padding: 40px;
  text-align: center;
  color: var(--text-3);
  border: 1px dashed var(--grid-line-strong);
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

.s-card__stats {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--text-3);
}

.s-card__stats span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.s-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
  padding-top: 12px;
  border-top: 1px dashed var(--border-soft);
  flex-wrap: wrap;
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

.s-card__mine {
  font-style: normal;
  color: var(--primary);
}

.s-card__ops {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

@media (max-width: 1100px) {
  .survey__grid { grid-template-columns: repeat(2, 1fr); }
}

@media (max-width: 720px) {
  .survey__grid { grid-template-columns: 1fr; }
}
</style>
