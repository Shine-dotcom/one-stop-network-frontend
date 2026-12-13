<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useUserStore } from '@/stores/user'
import LIcon from '@/components/LIcon.vue'

const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const userStore = useUserStore()

// 移动端（≤720px，含安卓 App）：侧栏变抽屉，始终展开显示文字，路由切换后自动收起
const mobileQuery = window.matchMedia('(max-width: 720px)')
const isMobile = ref(mobileQuery.matches)
const onMediaChange = (e) => {
  isMobile.value = e.matches
}
onMounted(() => {
  mobileQuery.addEventListener('change', onMediaChange)
  watch(() => route.fullPath, () => appStore.closeDrawer())
})
onBeforeUnmount(() => mobileQuery.removeEventListener('change', onMediaChange))

// 抽屉模式下忽略桌面端的"收起侧栏"状态
const collapsed = computed(() => (isMobile.value ? false : appStore.sidebarCollapsed))

const navGroups = computed(() => {
  const newsItems = [
    { to: '/news', title: '新闻公告', icon: 'Megaphone' },
    ...(userStore.isLoggedIn ? [{ to: '/news/my', title: '我的新闻', icon: 'FileText' }] : []),
    ...(userStore.canReview ? [{ to: '/news/review', title: '审核待办', icon: 'ListTodo' }] : []),
    ...(userStore.isAdmin ? [{ to: '/news/manage', title: '新闻管理', icon: 'ShieldCheck' }] : [])
  ]
  return [
    {
      label: '概览',
      items: [
        { to: '/home', title: '主页', icon: 'House' },
        { to: '/search', title: '全局搜索', icon: 'Search' }
      ]
    },
    {
      label: '新闻公告',
      items: newsItems
    },
    {
      label: '我的服务',
      items: [
        { to: '/profile', title: '个人空间', icon: 'UserRound' },
        { to: '/messages', title: '消息通知', icon: 'Bell', badge: 'unread' },
        { to: '/comprehensive', title: '综测成绩通知', icon: 'Trophy' },
        ...(userStore.isLoggedIn ? [{ to: '/evaluation/apply', title: '综测申报', icon: 'Send' }] : []),
        { to: '/survey', title: '问卷调查系统', icon: 'ClipboardList' }
      ]
    },
    {
      label: '组织治理',
      items: [
        { to: '/manage', title: '管理空间', icon: 'ShieldCheck' },
        ...(userStore.canManageEvaluation
          ? [{ to: '/evaluation/manage', title: '综测管理', icon: 'Trophy' }]
          : [])
      ]
    }
  ]
})

// 同一组内只高亮最具体的那一项：例如 /news/my 只亮「我的新闻」，
// 不再让父级「新闻公告」(/news) 因前缀匹配一起高亮。
const activeTo = computed(() => {
  const path = route.path
  let best = ''
  for (const group of navGroups.value) {
    for (const item of group.items) {
      const hit = path === item.to || path.startsWith(item.to + '/')
      if (hit && item.to.length > best.length) best = item.to
    }
  }
  return best
})

const isActive = (item) => activeTo.value === item.to

const onLogout = async () => {
  await userStore.logout()
  router.push('/login')
}
</script>

<template>
  <aside
    class="sidebar"
    :class="{ 'sidebar--collapsed': collapsed, 'sidebar--open': appStore.drawerOpen }"
  >
    <!-- Logo -->
    <router-link to="/home" class="sidebar__logo" title="一站式学生社区">
      <span class="sidebar__logo-mark">
        <svg viewBox="0 0 32 32" width="22" height="22">
          <path d="M6 23c4-12 16-12 20 0" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" />
          <circle cx="16" cy="10.5" r="3.2" fill="#fff" />
        </svg>
      </span>
      <span v-show="!collapsed" class="sidebar__logo-text">
        一站式学生社区
        <small>ONE-STOP CAMPUS</small>
      </span>
    </router-link>

    <!-- 导航 -->
    <nav class="sidebar__nav">
      <div v-for="group in navGroups" :key="group.label" class="sidebar__group">
        <p v-show="!collapsed" class="sidebar__group-label">{{ group.label }}</p>
        <router-link
          v-for="item in group.items"
          :key="item.to"
          :to="item.to"
          class="sidebar__item"
          :class="{ 'is-active': isActive(item) }"
          :title="item.title"
        >
          <span class="sidebar__icon">
            <LIcon :name="item.icon" :size="19" />
            <i
              v-if="item.badge === 'unread' && userStore.unreadCount > 0"
              class="sidebar__dot"
            ></i>
          </span>
          <span v-show="!collapsed" class="sidebar__title">{{ item.title }}</span>
          <span
            v-if="item.badge === 'unread' && userStore.unreadCount > 0 && !collapsed"
            class="sidebar__count"
          >{{ userStore.unreadCount }}</span>
        </router-link>
      </div>
    </nav>

    <!-- 底部 -->
    <div class="sidebar__footer">
      <div class="sidebar__user" :title="userStore.profile.name">
        <span class="sidebar__avatar">{{ userStore.profile.avatarText }}</span>
        <span v-show="!collapsed" class="sidebar__user-info">
          <b>{{ userStore.profile.name }}</b>
          <small>{{ userStore.user?.roleLabels?.[0] || '未登录' }}</small>
        </span>
      </div>
      <button class="sidebar__collapse" title="退出登录" @click="onLogout">
        <LIcon name="LogOut" :size="17" />
      </button>
      <button
        class="sidebar__collapse sidebar__collapse--desktop"
        :title="appStore.sidebarCollapsed ? '展开侧栏' : '收起侧栏'"
        @click="appStore.toggleSidebar()"
      >
        <LIcon name="PanelLeft" :size="17" />
      </button>
    </div>
  </aside>
</template>

<style scoped>
.sidebar {
  width: var(--sidebar-w);
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--header-bg-2);
  border-right: 1px solid rgba(255, 255, 255, 0.06);
  transition: width 0.22s ease;
  overflow: hidden;
  color: var(--header-text);
}

.sidebar--collapsed {
  width: var(--sidebar-w-collapsed);
}

/* Logo */
.sidebar__logo {
  display: flex;
  align-items: center;
  gap: 10px;
  height: var(--header-h);
  padding: 0 16px;
  flex-shrink: 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}

.sidebar__logo-mark {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  overflow: hidden;
  background: #fff;
  flex-shrink: 0;
}

.sidebar__logo-mark svg {
  display: none;
}

.sidebar__logo-mark::before {
  content: '';
  width: 100%;
  height: 100%;
  background: url('/images/sru.jpg') center / cover no-repeat;
}

.sidebar__logo-text {
  display: flex;
  flex-direction: column;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.5px;
  line-height: 1.25;
  white-space: nowrap;
  color: var(--header-text);
}

.sidebar__logo-text small {
  font-size: 9.5px;
  font-weight: 500;
  letter-spacing: 1.6px;
  color: var(--header-text-soft);
}

/* 导航 */
.sidebar__nav {
  flex: 1;
  overflow-y: auto;
  padding: 4px 10px;
}

.sidebar__group + .sidebar__group {
  margin-top: 14px;
}

.sidebar__group-label {
  font-size: 11.5px;
  color: var(--header-text-soft);
  padding: 6px 10px;
  letter-spacing: 1px;
  white-space: nowrap;
}

.sidebar__item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 2px 0;
  padding: 9px 11px;
  border-radius: var(--radius-sm);
  color: var(--header-text-soft);
  font-size: 14px;
  white-space: nowrap;
  transition: background 0.16s ease, color 0.16s ease;
}

.sidebar__item:hover {
  background: rgba(255, 255, 255, 0.08);
  color: var(--header-text);
}

.sidebar__item.is-active {
  background: var(--primary);
  color: #fff;
  font-weight: 600;
}

.sidebar__icon {
  position: relative;
  display: flex;
  flex-shrink: 0;
}

.sidebar__dot {
  position: absolute;
  top: -1px;
  right: -3px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--danger);
  border: 2px solid var(--header-bg-2);
  box-sizing: content-box;
}

.sidebar__count {
  margin-left: auto;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--danger);
  color: #fff;
  font-size: 11.5px;
  font-weight: 600;
  display: grid;
  place-items: center;
}

/* 底部 */
.sidebar__footer {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

.sidebar__user {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.sidebar__avatar {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--warning);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  flex-shrink: 0;
}

.sidebar__user-info {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
}

.sidebar__user-info b {
  font-size: 13.5px;
  color: var(--header-text);
}

.sidebar__user-info small {
  font-size: 11.5px;
  color: var(--header-text-soft);
}

.sidebar__collapse {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--header-text-soft);
  cursor: pointer;
  flex-shrink: 0;
}

.sidebar__collapse:hover {
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
}

.sidebar--collapsed .sidebar__logo {
  justify-content: center;
  padding: 0;
}

.sidebar--collapsed .sidebar__item {
  justify-content: center;
  padding: 10px 0;
}

.sidebar--collapsed .sidebar__footer {
  flex-direction: column;
}

/* 移动端 / 安卓 App：侧栏变为抽屉，保持与网页端一致的深色风格 */
@media (max-width: 720px) {
  .sidebar {
    position: fixed;
    top: 0;
    bottom: 0;
    left: 0;
    z-index: 60;
    width: min(78vw, 300px);
    transform: translateX(-105%);
    transition: transform 0.24s ease;
  }

  .sidebar.sidebar--open {
    transform: translateX(0);
    box-shadow: 4px 0 24px rgba(15, 23, 42, 0.28);
  }

  .sidebar--collapsed {
    width: min(78vw, 300px);
  }

  .sidebar__collapse--desktop {
    display: none;
  }
}
</style>
