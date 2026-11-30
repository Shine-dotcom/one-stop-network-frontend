<script setup>
import { useUserStore } from '@/stores/user'
import ModuleCard from '@/components/ModuleCard.vue'
import LIcon from '@/components/LIcon.vue'

const userStore = useUserStore()

/** 个人空间细分模块（框架占位） */
const modules = [
  { title: '基础档案', desc: '学籍、联系方式、个人形象等基础信息维护。', icon: 'Contact', status: 'plan' },
  { title: '荣誉与奖项', desc: '证书上传、审核状态跟踪与荣誉墙展示。', icon: 'Medal', status: 'plan' },
  { title: '第二课堂', desc: '活动报名、参与记录与学分认定进度。', icon: 'CalendarDays', status: 'plan' },
  { title: '我的事务', desc: '报修、请假、场地申请等个人工单聚合。', icon: 'Wrench', status: 'plan' },
  { title: '我参与的问卷', desc: '已填写问卷记录与结果反馈查阅。', icon: 'ClipboardList', status: 'ready', to: '/survey' },
  { title: '综测档案', desc: '历年综合素质测评成绩与加分明细。', icon: 'Trophy', status: 'ready', to: '/comprehensive' }
]
</script>

<template>
  <div class="profile">
    <!-- 个人信息头卡 -->
    <section class="me card">
      <div class="me__avatar">{{ userStore.profile.avatarText }}</div>
      <div class="me__info">
        <h2 class="me__name">
          {{ userStore.profile.name }}
          <span class="badge badge--primary"><LIcon name="GraduationCap" :size="12" /> 本科生</span>
        </h2>
        <p class="me__meta">{{ userStore.profile.college }} · {{ userStore.profile.role.split(' · ')[1] }}</p>
        <p class="me__id">学号 {{ userStore.profile.studentId }}（示例数据）</p>
      </div>
      <div class="me__tags">
        <router-link class="btn btn--outline btn--sm" :to="{ name: 'change-password' }">
          <LIcon name="KeyRound" :size="14" /> 修改密码
        </router-link>
        <span class="badge"><LIcon name="Layers" :size="12" /> 社区成员</span>
        <span class="badge badge--success"><LIcon name="CircleCheck" :size="12" /> 实名已认证</span>
      </div>
    </section>

    <!-- 细分模块入口 -->
    <p class="section-label">功能模块</p>
    <section class="grid">
      <ModuleCard v-for="m in modules" :key="m.title" v-bind="m" />
    </section>

    <p class="tip">个人空间各细分模块暂以占位呈现，接口对接 Spring Boot 后端后逐个点亮。</p>
  </div>
</template>

<style scoped>
.profile {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.me {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 22px 24px;
}

.me__avatar {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  border-radius: 20px;
  background: var(--grad);
  color: #fff;
  font-size: 26px;
  font-weight: 700;
  box-shadow: 0 6px 18px rgba(45, 140, 240, 0.35);
  flex-shrink: 0;
}

.me__info {
  min-width: 0;
  flex: 1;
}

.me__name {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 19px;
}

.me__meta {
  margin-top: 2px;
  font-size: 13px;
  color: var(--text-2);
}

.me__id {
  font-size: 12px;
  color: var(--text-3);
}

.me__tags {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.section-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-3);
  letter-spacing: 1px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
}

.tip {
  font-size: 12.5px;
  color: var(--text-3);
  text-align: center;
}

@media (max-width: 980px) {
  .grid { grid-template-columns: repeat(2, 1fr); }
  .me { flex-wrap: wrap; }
}
</style>
