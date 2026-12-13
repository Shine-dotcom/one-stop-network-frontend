<script setup>
import { onMounted, watch } from 'vue'
import AppSidebar from './AppSidebar.vue'
import AppHeader from './AppHeader.vue'
import LIcon from '@/components/LIcon.vue'
import { useUserStore } from '@/stores/user'
import { useAppStore } from '@/stores/app'

const userStore = useUserStore()
const appStore = useAppStore()

// 站内通知挂在综测模块下：进入后台后拉一次，登录状态变化时同步刷新未读角标。
const syncNotifications = () => {
  if (userStore.isLoggedIn) userStore.fetchNotifications()
}
onMounted(syncNotifications)
watch(() => userStore.isLoggedIn, syncNotifications)
</script>

<template>
  <div class="layout">
    <!-- 移动端抽屉遮罩：点击收起侧栏 -->
    <div
      v-if="appStore.drawerOpen"
      class="layout__mask"
      @click="appStore.closeDrawer()"
    ></div>
    <AppSidebar />
    <div class="layout__main">
      <AppHeader />
      <div v-if="userStore.mustChangePassword" class="pwd-banner">
        <LIcon name="KeyRound" :size="17" />
        <div class="pwd-banner__main">
          <b>首次登录请先修改初始密码</b>
          <span>系统生成的初始密码（123456）仅供首次登录使用，修改后其它功能才会开放。</span>
        </div>
        <router-link class="btn btn--outline btn--sm" :to="{ name: 'change-password' }">去修改</router-link>
      </div>
      <!-- 登录后立即展示冻结提示：账号仍可查看历史结果，但所有申报入口禁用。 -->
      <div v-if="userStore.frozen" class="frozen-banner">
        <LIcon name="Lock" :size="17" />
        <div class="frozen-banner__main">
          <b>{{ userStore.frozenMessage }}</b>
          <span>
            冻结前已提交的申报仍由审核环节按原流程处理，历史结果可继续查看；如需恢复申报资格，请向管理员申请解冻。
          </span>
          <span v-if="userStore.frozenReason" class="frozen-banner__reason">
            冻结原因：{{ userStore.frozenReason }}
          </span>
        </div>
      </div>
      <main class="layout__content">
        <router-view v-slot="{ Component }">
          <transition name="fade-slide" mode="out-in">
            <component :is="Component" />
          </transition>
        </router-view>
      </main>
    </div>
  </div>
</template>

<style scoped>
.layout {
  display: flex;
  height: 100%;
  background: var(--bg);
}

.layout__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.frozen-banner {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 12px 24px 0;
  padding: 10px 14px;
  border: 1px solid var(--danger);
  border-radius: 10px;
  background: var(--danger-soft);
  color: var(--danger);
}

.pwd-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 12px 24px 0;
  padding: 10px 14px;
  border: 1px solid var(--primary-soft-2);
  border-radius: 10px;
  background: var(--primary-soft);
  color: var(--primary);
}

.pwd-banner__main {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12.5px;
  line-height: 1.55;
}

.frozen-banner__main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12.5px;
  line-height: 1.55;
}

.frozen-banner__main b {
  font-size: 13.5px;
}

.frozen-banner__reason {
  opacity: 0.86;
}

.layout__content {
  flex: 1;
  overflow-y: auto;
  padding: 20px 24px 40px;
}

.layout__content > * {
  max-width: var(--content-max);
  margin: 0 auto;
}

.layout__mask {
  display: none;
}

@media (max-width: 720px) {
  .layout__mask {
    display: block;
    position: fixed;
    inset: 0;
    z-index: 55;
    background: rgba(15, 23, 42, 0.45);
    animation: mask-in 0.18s ease;
  }

  .frozen-banner {
    margin: 10px 14px 0;
  }

  .layout__content {
    padding: 16px 14px 32px;
  }
}

@keyframes mask-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
</style>
