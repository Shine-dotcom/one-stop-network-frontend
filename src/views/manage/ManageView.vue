<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import ModuleCard from '@/components/ModuleCard.vue'
import LIcon from '@/components/LIcon.vue'
import { useUserStore } from '@/stores/user'

const router = useRouter()
const userStore = useUserStore()

const EVAL_BASE = '/evaluation/manage'
/** 综测管理的分区深链：/evaluation/manage?tab=xxx */
const evalTab = (key) => `${EVAL_BASE}?tab=${key}`

/**
 * 内容发布管理：直接接通新闻公告模块，入口按当前账号权限裁剪，
 * 没有管理权限的账号至少能看到已发布的新闻公告。
 */
const newsEntries = computed(() => {
  const list = [{ label: '新闻公告', to: '/news' }]
  if (userStore.isLoggedIn) list.push({ label: '我的新闻', to: '/news/my' })
  if (userStore.canReview) list.push({ label: '审核待办', to: '/news/review' })
  if (userStore.isAdmin) list.push({ label: '新闻管理', to: '/news/manage' })
  return list
})

/** 管理空间细分模块（框架占位）；已接通业务模块的卡片直接给出二级入口。 */
const modules = computed(() => [
  {
    title: '用户与组织管理',
    desc: '学生 / 教师 / 辅导员账号、学院与班级组织树维护；账号档案已可用，组织树配置仍在建设中。',
    icon: 'Users',
    status: 'dev',
    entries: [
      { label: '师生档案', to: evalTab('students') },
      { label: '学生导入', to: evalTab('roster') }
    ]
  },
  {
    title: '内容发布管理',
    desc: '公告与资讯的撰写、三级审核、发布与删除审计，已与「新闻公告」模块打通。',
    icon: 'FileText',
    status: 'ready',
    to: userStore.isAdmin ? '/news/manage' : '/news',
    entries: newsEntries.value
  },
  {
    title: '问卷管理',
    desc: '问卷审核发布、回收进度监控与数据导出。',
    icon: 'ClipboardList',
    status: 'ready',
    to: '/survey'
  },
  {
    title: '综测管理',
    desc: '测评批次配置、加分项审核、成绩公示与申诉处理，共 8 个分区。',
    icon: 'Trophy',
    status: 'ready',
    to: EVAL_BASE
  },
  {
    title: '消息推送',
    desc: '面向个人 / 班级 / 全校的多级消息触达策略。',
    icon: 'Send',
    status: 'plan'
  },
  {
    title: '数据看板',
    desc: '社区活跃度、问卷参与率、事务办结率等指标总览。',
    icon: 'BarChart3',
    status: 'plan'
  },
  {
    title: '权限与角色',
    desc: '基于 RBAC 的菜单与操作权限配置。',
    icon: 'KeyRound',
    status: 'plan'
  },
  {
    title: '系统设置',
    desc: '站点参数、字典表与集成服务（RabbitMQ / AI）配置。',
    icon: 'Settings',
    status: 'plan'
  }
])

/** 综测管理 8 个分区，与管理空间工作台一一对接。 */
const evalSections = [
  { key: 'grades', title: '成绩导入', desc: '学业成绩表导入校验，导入后可直接建周期。', icon: 'FileText' },
  { key: 'periods', title: '申报周期', desc: '按学年 / 学期 / 班级开启、延期或关闭申报。', icon: 'CalendarDays' },
  { key: 'roster', title: '学生导入', desc: '按班级批量导入学生名单与班级归属。', icon: 'Upload' },
  { key: 'students', title: '师生档案', desc: '学生与教师账号、角色、冻结状态维护。', icon: 'GraduationCap' },
  { key: 'submissions', title: '申报审核', desc: '加分材料逐条审核、批量通过、驳回与导出。', icon: 'ClipboardList' },
  { key: 'calc', title: '计算任务', desc: '综测总分计算、增量预览与复议重算。', icon: 'BarChart3' },
  { key: 'watermark', title: '水印设置', desc: '材料预览水印的样式与文案配置。', icon: 'Stamp' },
  { key: 'audit', title: '审计日志', desc: '操作留痕查询、访问记录与日志导出。', icon: 'History' }
]

const goEvalSection = (key) => router.push(evalTab(key))
</script>

<template>
  <div class="manage">
    <section class="banner card">
      <LIcon name="ShieldCheck" :size="26" class="banner__icon" />
      <div class="banner__text">
        <h3>管理空间 · 社区运营者工作台</h3>
        <p>面向辅导员与委员会角色，集中管理内容、问卷、综测与用户。已就绪模块可直接进入，其余为框架占位。</p>
      </div>
      <span class="badge badge--info"><LIcon name="Lock" :size="12" /> 需管理员角色</span>
    </section>

    <section class="grid">
      <ModuleCard v-for="m in modules" :key="m.title" v-bind="m" />
    </section>

    <!-- 综测管理细分功能：与工作台卡片对接后的直达入口 -->
    <section class="sections card">
      <header class="sections__head">
        <div>
          <h3 class="sections__title"><LIcon name="Trophy" :size="17" /> 综测管理 · 细分功能</h3>
          <p class="sections__sub">综测管理内的 8 个分区，点进去即定位到对应标签页。</p>
        </div>
        <button class="btn btn--outline btn--sm" @click="router.push(EVAL_BASE)">
          打开综测管理 <LIcon name="ArrowUpRight" :size="14" />
        </button>
      </header>

      <div class="sections__grid">
        <button
          v-for="s in evalSections"
          :key="s.key"
          type="button"
          class="section-item"
          @click="goEvalSection(s.key)"
        >
          <span class="section-item__icon"><LIcon :name="s.icon" :size="18" /></span>
          <span class="section-item__body">
            <b>{{ s.title }}</b>
            <small>{{ s.desc }}</small>
          </span>
          <LIcon name="ChevronRight" :size="15" class="section-item__arrow" />
        </button>
      </div>

      <p v-if="!userStore.isAdmin" class="sections__hint">
        <LIcon name="Lock" :size="13" /> 当前账号不是管理员，进入分区会被后端权限校验拦回主页。
      </p>
    </section>
  </div>
</template>

<style scoped>
.manage {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.banner {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px 24px;
}

.banner__icon {
  color: var(--primary);
  flex-shrink: 0;
}

.banner__text {
  flex: 1;
  min-width: 0;
}

.banner__text h3 {
  font-size: 16px;
}

.banner__text p {
  margin-top: 3px;
  font-size: 13px;
  color: var(--text-2);
}

.grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
}

/* 综测细分入口 */
.sections {
  padding: 18px 20px 16px;
}

.sections__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 14px;
}

.sections__title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
}

.sections__sub {
  margin-top: 4px;
  font-size: 12.5px;
  color: var(--text-3);
}

.sections__grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}

.section-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  text-align: left;
  border: 1px solid var(--border, rgba(0, 0, 0, 0.08));
  border-radius: var(--radius-sm, 10px);
  background: transparent;
  color: inherit;
  cursor: pointer;
  transition: border-color 0.16s ease, background 0.16s ease, transform 0.16s ease;
}

.section-item:hover {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.section-item__icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  border-radius: 10px;
  background: var(--primary-soft);
  color: var(--primary);
}

.section-item__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.section-item__body b {
  font-size: 13px;
  font-weight: 600;
}

.section-item__body small {
  font-size: 11.5px;
  color: var(--text-3);
  line-height: 1.45;
}

.section-item__arrow {
  color: var(--text-3);
  flex-shrink: 0;
}

.sections__hint {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 12px;
  font-size: 12px;
  color: var(--text-3);
}

@media (max-width: 1100px) {
  .grid,
  .sections__grid { grid-template-columns: repeat(2, 1fr); }
}
</style>
