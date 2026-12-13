<script setup>
import { computed } from 'vue'
import { useUserStore } from '@/stores/user'
import { mockNotices, mockTodos, quickEntries, mockHomeStats } from '@/mock/home'
import LIcon from '@/components/LIcon.vue'
import StatCard from '@/components/StatCard.vue'

const userStore = useUserStore()

const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 14) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
})

const today = computed(() =>
  new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })
)
</script>

<template>
  <div class="home">
    <!-- 渐变欢迎横幅 -->
    <section class="hero">
      <div class="hero__text">
        <p class="hero__hello">{{ greeting }}，{{ userStore.profile.name }} 👋</p>
        <h2 class="hero__title">欢迎来到一站式学生社区</h2>
        <p class="hero__sub">{{ today }} · {{ userStore.profile.college }}</p>
        <div class="hero__entries">
          <router-link v-for="q in quickEntries" :key="q.key" :to="q.to" class="hero__chip">
            <LIcon :name="q.icon" :size="16" />
            {{ q.title }}
          </router-link>
        </div>
      </div>
      <div class="hero__deco" aria-hidden="true">
        <LIcon name="Sparkles" :size="64" />
      </div>
    </section>

    <!-- 数据概览 -->
    <section class="stats">
      <StatCard v-for="s in mockHomeStats" :key="s.key" v-bind="s" />
    </section>

    <div class="columns">
      <!-- 社区公告 -->
      <section class="card notices">
        <header class="card__header">
          <h3 class="card__title"><LIcon name="Megaphone" :size="17" /> 社区公告</h3>
          <router-link class="more" to="/messages">全部 <LIcon name="ChevronRight" :size="14" /></router-link>
        </header>
        <ul class="notices__list">
          <li v-for="n in mockNotices" :key="n.id" class="notices__item">
            <span class="badge" :class="n.tagClass">{{ n.tag }}</span>
            <a class="notices__title">{{ n.title }}</a>
            <time>{{ n.time }}</time>
          </li>
        </ul>
      </section>

      <!-- 我的待办 -->
      <section class="card todos">
        <header class="card__header">
          <h3 class="card__title"><LIcon name="ListTodo" :size="17" /> 我的待办</h3>
          <router-link class="more" to="/survey">去填写 <LIcon name="ChevronRight" :size="14" /></router-link>
        </header>
        <ul class="todos__list">
          <li v-for="t in mockTodos" :key="t.id" class="todos__item card--hover card">
            <span class="todos__flag" :class="{ 'is-urgent': t.urgent }"></span>
            <div>
              <p class="todos__title">{{ t.title }}</p>
              <p class="todos__due"><LIcon name="Clock" :size="12" /> {{ t.due }}</p>
            </div>
          </li>
        </ul>
        <p class="todos__tip">待办数据为演示 mock，后续由消息服务推送。</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.home {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

/* Hero */
.hero {
  position: relative;
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 30px 32px;
  border-radius: var(--radius-lg);
  background: var(--grad);
  color: #fff;
  overflow: hidden;
  box-shadow: 0 12px 32px rgba(45, 140, 240, 0.32);
}

.hero::after {
  content: '';
  position: absolute;
  right: -60px;
  top: -90px;
  width: 260px;
  height: 260px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.12);
}

.hero::before {
  content: '';
  position: absolute;
  right: 90px;
  bottom: -70px;
  width: 150px;
  height: 150px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.10);
}

.hero__text {
  position: relative;
  z-index: 1;
}

.hero__hello {
  font-size: 14px;
  opacity: 0.92;
}

.hero__title {
  margin: 6px 0 4px;
  font-size: 25px;
  font-weight: 700;
  letter-spacing: 0.5px;
}

.hero__sub {
  font-size: 13px;
  opacity: 0.85;
}

.hero__entries {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 18px;
}

.hero__chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.28);
  color: #fff;
  font-size: 13px;
  backdrop-filter: blur(6px);
  transition: background 0.18s ease, transform 0.18s ease;
}

.hero__chip:hover {
  background: rgba(255, 255, 255, 0.28);
  transform: translateY(-1px);
}

.hero__deco {
  position: relative;
  z-index: 1;
  margin-left: auto;
  opacity: 0.5;
}

/* 统计 */
.stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
}

/* 双栏 */
.columns {
  display: grid;
  grid-template-columns: 1.6fr 1fr;
  gap: 14px;
  align-items: start;
}

/* 网格子项允许收缩：避免长标题（nowrap）把整张卡片撑出屏幕 */
.columns > *,
.stats > * {
  min-width: 0;
}

.more {
  display: inline-flex;
  align-items: center;
  font-size: 12.5px;
  color: var(--text-3);
}

.more:hover {
  color: var(--primary);
}

/* 公告 */
.notices__list {
  padding: 6px 20px 14px;
}

.notices__item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 11px 0;
  border-bottom: 1px dashed var(--border-soft);
}

.notices__item:last-child {
  border-bottom: none;
}

.notices__title {
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.notices__title:hover {
  color: var(--primary);
}

.notices__item time {
  font-size: 12px;
  color: var(--text-3);
  flex-shrink: 0;
}

/* 待办 */
.todos__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
}

.todos__item {
  display: flex;
  gap: 10px;
  padding: 12px 14px !important;
  box-shadow: none;
  background: var(--panel-soft);
}

.todos__flag {
  width: 6px;
  height: 6px;
  margin-top: 8px;
  border-radius: 50%;
  background: var(--text-3);
  flex-shrink: 0;
}

.todos__flag.is-urgent {
  background: var(--danger);
}

.todos__title {
  font-size: 13.5px;
  font-weight: 500;
}

.todos__due {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 2px;
  font-size: 12px;
  color: var(--text-3);
}

.todos__tip {
  padding: 0 16px 14px;
  font-size: 11.5px;
  color: var(--text-3);
}

@media (max-width: 980px) {
  .stats { grid-template-columns: repeat(2, 1fr); }
  .columns { grid-template-columns: 1fr; }
  .hero__deco { display: none; }
}
</style>
