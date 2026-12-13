<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { listPeriods, mySummary, listSubmissions } from '@/api/evaluation'
import { useUserStore } from '@/stores/user'
import LIcon from '@/components/LIcon.vue'
import EmptyState from '@/components/EmptyState.vue'

/**
 * 综测成绩通知（学生端）。
 * 数据来源：/api/evaluation/periods（本人班级周期）、/calculation/my-summary（五项分数与名次）、
 * /submissions?periodId=（本人申报明细）。
 */
const router = useRouter()
const userStore = useUserStore()

const loading = ref(true)
const detailLoading = ref(false)
const error = ref('')
const periods = ref([])
const periodId = ref(null)
const summary = ref(null)
const records = ref([])

const currentPeriod = computed(() => periods.value.find((p) => p.id === periodId.value) || null)

const DIM_META = [
  { key: 'moral', name: '德育素质', weight: '20%' },
  { key: 'academic', name: '智育素质', weight: '55%' },
  { key: 'physical', name: '身心素质', weight: '9%' },
  { key: 'aesthetic', name: '美育素质', weight: '8%' },
  { key: 'labor', name: '劳育素质', weight: '8%' }
]

const dims = computed(() =>
  DIM_META.map((m) => ({ ...m, score: Number(summary.value?.[m.key] ?? 0) }))
)

/** 智育 = 考试课程分（成绩导入折算）+ 奖励分（审核通过的申报）。 */
const academicBreakdown = computed(() => {
  const s = summary.value
  if (!s || !s.hasAcademicCourseScore) return null
  return {
    course: Number(s.academicCourseScore ?? 0),
    reward: Number(s.academicReward ?? 0)
  }
})

const CATEGORY_LABEL = {
  MORAL: '德育素质',
  ACADEMIC: '智育素质',
  PHYSICAL_MENTAL: '身心素质',
  AESTHETIC: '美育素质',
  LABOR: '劳育素质'
}
const STATUS_META = {
  PENDING: { label: '待审核', cls: 'badge--warning' },
  IN_REVIEW: { label: '审核中', cls: 'badge--primary' },
  APPROVED: { label: '已通过', cls: 'badge--success' },
  REJECTED: { label: '已驳回', cls: 'badge--danger' },
  RETURNED: { label: '退回补充', cls: 'badge--warning' },
  DUPLICATE: { label: '重复申报', cls: 'badge--info' },
  INVALID: { label: '已标记无效', cls: 'badge--danger' }
}

const periodLabel = (p) => `${p.academicYear} · ${p.className}`
const periodState = (p) => {
  if (p.archived) return { label: '已归档', cls: 'badge--info' }
  if (p.status === 'OPEN') {
    if (p.closeAt && Date.now() >= new Date(p.closeAt).getTime()) return { label: '已截止', cls: 'badge--warning' }
    return { label: '申报中', cls: 'badge--success' }
  }
  if (p.status === 'NOT_OPENED') return { label: '未开启', cls: 'badge--warning' }
  return { label: '已关闭', cls: 'badge--info' }
}
const fmt = (v) => (v == null ? '—' : new Date(v).toLocaleString('zh-CN'))
const percent = computed(() => {
  const s = summary.value
  if (!s || !s.classSize) return null
  return Math.round((s.classRank / s.classSize) * 100)
})

async function loadDetail() {
  const p = currentPeriod.value
  if (!p) {
    summary.value = null
    records.value = []
    return
  }
  detailLoading.value = true
  error.value = ''
  try {
    records.value = (await listSubmissions(p.id)) || []
  } catch (e) {
    records.value = []
    error.value = `加载申报明细失败：${e.message}`
  }
  try {
    summary.value = await mySummary(p.academicYear, p.className)
  } catch (e) {
    summary.value = null
    // 未绑定学生档案 / 尚未计算：给出可读提示，不覆盖上面已加载的申报明细
    error.value = e.message || '暂无综测成绩'
  } finally {
    detailLoading.value = false
  }
}

async function loadPeriods() {
  loading.value = true
  error.value = ''
  try {
    periods.value = (await listPeriods()) || []
    if (periods.value.length) {
      periodId.value = periods.value[0].id
      await loadDetail()
    }
  } catch (e) {
    error.value = `加载综测周期失败：${e.message}`
  } finally {
    loading.value = false
  }
}

watch(periodId, () => loadDetail())
onMounted(loadPeriods)
</script>

<template>
  <div class="cp">
    <div v-if="error" class="alert">
      <LIcon name="TriangleAlert" :size="16" />
      <span>{{ error }}</span>
      <button v-if="userStore.isAdmin" class="btn btn--outline btn--sm" @click="router.push('/evaluation/manage')">
        去综测管理
      </button>
    </div>

    <section v-if="!loading && !periods.length" class="card">
      <EmptyState
        icon="Trophy"
        title="暂无综测周期"
        hint="管理员尚未创建你所在班级的综测申报周期，请稍后再来查看。"
      />
    </section>

    <template v-if="periods.length">
      <!-- 状态横幅 -->
      <section class="notice card">
        <LIcon name="BellRing" :size="20" class="notice__icon" />
        <p>
          <b>{{ currentPeriod ? periodLabel(currentPeriod) : '' }}</b>
          <span class="text-3">
            综合测评
            <template v-if="summary"> · 成绩已生成于 {{ fmt(summary.calculatedAt) }}</template>
          </span>
        </p>
        <span class="badge" :class="summary ? 'badge--success' : 'badge--warning'">
          <LIcon :name="summary ? 'CircleCheck' : 'Clock'" :size="12" />
          {{ summary ? '成绩已生成' : '待计算' }}
        </span>
        <span v-if="currentPeriod" class="badge" :class="periodState(currentPeriod).cls">
          {{ periodState(currentPeriod).label }}
        </span>
        <button
          v-if="currentPeriod && !currentPeriod.archived && ['OPEN', 'NOT_OPENED'].includes(currentPeriod.status)"
          class="btn btn--outline btn--sm"
          @click="router.push('/evaluation/apply')"
        >
          {{ currentPeriod.status === 'OPEN' ? '去申报' : '申报预告' }}
        </button>
        <select v-model="periodId" class="select notice__select">
          <option v-for="p in periods" :key="p.id" :value="p.id">{{ periodLabel(p) }}</option>
        </select>
      </section>

      <div v-if="summary && summary.participating === false" class="alert alert--warn">
        <LIcon name="Info" :size="16" />
        <span>你当前为“已冻结 / 不参评”状态，分数不参与班级排名。</span>
      </div>

      <!-- 总分明细 -->
      <div class="cp__grid">
        <section class="card total">
          <p class="total__label">综合测评总分</p>
          <p class="total__value">
            {{ summary ? Number(summary.total).toFixed(2) : '—' }}<small>分</small>
          </p>
          <div class="total__rank">
            <span>
              班级排名
              <b v-if="summary">第 {{ summary.classRank }} / {{ summary.classSize }}</b>
              <b v-else>—</b>
            </span>
            <span v-if="percent != null" class="badge badge--primary">前 {{ percent }}%</span>
          </div>
          <p class="total__note">* 数据来自政策基本分、成绩导入折算与审核通过的申报记录，公示结果以学院最终审核为准</p>
        </section>

        <section class="card dims">
          <header class="card__header">
            <h3 class="card__title"><LIcon name="PieChart" :size="17" /> 五项素质构成</h3>
            <span class="text-xs text-3">权重 × 审核后得分</span>
          </header>
          <div class="dims__list">
            <div v-for="d in dims" :key="d.key" class="dim">
              <div class="dim__row">
                <span class="dim__name">
                  {{ d.name }} <em class="text-xs text-3">{{ d.weight }}</em>
                  <small v-if="d.key === 'academic' && academicBreakdown" class="dim__note text-xs text-3">
                    课程分 {{ academicBreakdown.course.toFixed(2) }} + 奖励分 {{ academicBreakdown.reward.toFixed(2) }}
                  </small>
                </span>
                <span class="dim__score fw-6">{{ d.score.toFixed(2) }}</span>
              </div>
              <div class="dim__bar">
                <i :style="{ width: Math.max(0, Math.min(100, d.score)) + '%' }"></i>
              </div>
            </div>
          </div>
          <p class="dims__note text-xs text-3">
            德育 12、身心 3、美育 2、劳育 2 为政策基本分；智育为考试课程分 + 奖励分。总分 = 各分项按满分（20 / 55 / 9 / 8 / 8）归一化后加权求和，满分 100。扣分以审核通过的负数记录冲减。
          </p>
        </section>
      </div>

      <!-- 申报明细 -->
      <section class="card">
        <header class="card__header">
          <h3 class="card__title"><LIcon name="ListTodo" :size="17" /> 申报明细</h3>
          <span v-if="detailLoading" class="text-xs text-3">加载中…</span>
        </header>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>申报项目</th><th>素质类别</th><th>审核得分</th><th>审核状态</th><th>更新时间</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in records" :key="r.id">
                <td>{{ r.title }}</td>
                <td>{{ CATEGORY_LABEL[r.category] || r.category }}</td>
                <td class="fw-6">{{ r.approvedScore == null ? '—' : Number(r.approvedScore).toFixed(2) }}</td>
                <td>
                  <span class="badge" :class="(STATUS_META[r.status] || {}).cls || 'badge--info'">
                    {{ (STATUS_META[r.status] || {}).label || r.status }}
                  </span>
                </td>
                <td class="text-3">{{ fmt(r.updatedAt) }}</td>
              </tr>
              <tr v-if="!records.length && !detailLoading">
                <td colspan="5" class="text-3" style="text-align:center">本学期暂无申报记录</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="cp__footnote text-3 text-xs">
          申报明细只列出经审核通过的申报记录；智育“考试课程分”由学院导入的课程成绩按学分加权折算，不重复列入明细。
        </p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.cp {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.alert {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 13px;
}

.alert--warn {
  background: var(--warning-soft);
  color: var(--warning);
}

.notice {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 18px;
  border-left: 3px solid var(--primary);
}

.notice__icon {
  color: var(--primary);
  flex-shrink: 0;
}

.notice p {
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
}

.notice__select {
  flex-shrink: 0;
  max-width: 260px;
}

.cp__grid {
  display: grid;
  grid-template-columns: 1fr 1.6fr;
  gap: 14px;
  align-items: stretch;
}

.total {
  padding: 22px 24px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.total__label {
  font-size: 13px;
  color: var(--text-3);
}

.total__value {
  font-size: 44px;
  font-weight: 800;
  line-height: 1.1;
  background: var(--grad);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.total__value small {
  font-size: 16px;
  margin-left: 4px;
  font-weight: 600;
}

.total__rank {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 10px;
  padding-top: 12px;
  border-top: 1px dashed var(--border);
  font-size: 13px;
}

.total__note {
  margin-top: 10px;
  font-size: 11.5px;
  color: var(--text-3);
}

.dims__list {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 20px;
}

.dims__note {
  padding: 0 20px 16px;
  line-height: 1.6;
}

.dim__row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 6px;
  font-size: 13.5px;
}

.dim__note {
  margin-left: 6px;
  font-weight: 400;
}

.dim__bar {
  height: 7px;
  border-radius: 99px;
  background: var(--border-soft);
  overflow: hidden;
}

.dim__bar i {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: var(--grad);
  transition: width 0.5s ease;
}

.table-wrap {
  padding: 6px 14px 14px;
  overflow-x: auto;
}

.cp__footnote {
  padding: 0 14px 12px;
  line-height: 1.6;
}

@media (max-width: 980px) {
  .cp__grid {
    grid-template-columns: 1fr;
  }
}

/* 手机端：状态横幅的徽标 / 按钮 / 周期选择改为换行排列，避免正文被挤成竖排 */
@media (max-width: 720px) {
  .notice {
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 8px 10px;
    padding: 12px 14px;
  }

  .notice__icon {
    margin-top: 1px;
  }

  .notice p {
    flex: 1 1 calc(100% - 34px);
  }

  .notice__select {
    width: 100%;
    max-width: none;
  }

  .alert {
    flex-wrap: wrap;
    align-items: flex-start;
  }

  .total {
    padding: 18px 16px;
  }

  .total__value {
    font-size: 38px;
  }

  .table-wrap {
    padding: 6px 10px 12px;
  }
}
</style>
