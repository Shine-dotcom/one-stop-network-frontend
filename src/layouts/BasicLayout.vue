<script setup>
import AppSidebar from './AppSidebar.vue'
import AppHeader from './AppHeader.vue'
import LIcon from '@/components/LIcon.vue'
import { useUserStore } from '@/stores/user'

const userStore = useUserStore()
</script>

<template>
  <div class="layout">
    <AppSidebar />
    <div class="layout__main">
      <AppHeader />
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

@media (max-width: 720px) {
  .frozen-banner {
    margin: 10px 14px 0;
  }

  .layout__content {
    padding: 16px 14px 32px;
  }
}
</style>
