<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAppStore } from '@/stores/app'
import { useUserStore } from '@/stores/user'
import LIcon from '@/components/LIcon.vue'

const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const userStore = useUserStore()

const keyword = ref('')
const searchInput = ref(null)

/** 顶栏搜索：回车进入全局搜索页；已在搜索页时直接触发再次检索；Ctrl/Cmd + K 聚焦 */
const onSearch = () => {
  const kw = keyword.value.trim()
  if (route.name === 'search') {
    window.dispatchEvent(new CustomEvent('osn:global-search', { detail: { keyword: kw } }))
    return
  }
  router.push({ name: 'search', query: kw ? { keyword: kw } : {} })
}

const focusSearch = () => {
  searchInput.value?.focus()
  searchInput.value?.select()
}

const onKeydown = (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    focusSearch()
  }
}

watch(
  () => [route.name, route.query.keyword],
  () => {
    if (route.name === 'search') {
      keyword.value = route.query.keyword ? String(route.query.keyword) : ''
    }
  },
  { immediate: true }
)

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <header class="header">
    <div class="header__left">
      <button
        class="header__icon-btn header__menu"
        title="打开菜单"
        aria-label="打开菜单"
        @click="appStore.toggleDrawer()"
      >
        <LIcon name="Menu" :size="19" />
      </button>
      <img class="header__logo" src="/images/sru.jpg" alt="校徽" />
      <h1 class="header__title">{{ route.meta.title || '一站式学生社区' }}</h1>
      <span class="header__crumb">/ 社区工作台</span>
    </div>

    <div class="header__search" @click="focusSearch">
      <LIcon name="Search" :size="16" />
      <input
        ref="searchInput"
        v-model="keyword"
        type="search"
        placeholder="全局搜索公告、通知…"
        aria-label="全局搜索"
        @keyup.enter="onSearch"
      />
      <kbd>Ctrl K</kbd>
    </div>

    <div class="header__actions">
      <button
        class="header__icon-btn"
        :title="appStore.theme === 'light' ? '切换深色模式' : '切换浅色模式'"
        @click="appStore.toggleTheme()"
      >
        <LIcon :name="appStore.theme === 'light' ? 'Moon' : 'Sun'" :size="18" />
      </button>

      <button
        class="header__icon-btn"
        title="消息通知"
        @click="router.push('/messages')"
      >
        <LIcon name="Bell" :size="18" />
        <i v-if="userStore.unreadCount" class="header__badge">{{ userStore.unreadCount }}</i>
      </button>

      <router-link to="/profile" class="header__avatar" :title="userStore.profile.name">
        {{ userStore.profile.avatarText }}
      </router-link>
    </div>
  </header>
</template>

<style scoped>
.header {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 16px;
  height: var(--header-h);
  padding: 0 24px;
  background: var(--header-bg);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  color: var(--header-text);
}

.header__left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.header__logo {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  object-fit: cover;
  background: #fff;
  flex-shrink: 0;
}

.header__title {
  font-size: 17px;
  font-weight: 700;
  white-space: nowrap;
  color: var(--header-text);
}

.header__crumb {
  font-size: 12.5px;
  color: var(--header-text-soft);
  white-space: nowrap;
}

.header__search {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  width: min(340px, 34vw);
  height: 36px;
  padding: 0 12px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: var(--header-text-soft);
  cursor: pointer;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}

.header__search:focus-within {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(45, 140, 240, 0.25);
}

.header__search input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-size: 13.5px;
  font-family: inherit;
  color: var(--header-text);
  cursor: text;
}

.header__search input::placeholder {
  color: var(--header-text-soft);
}

.header__search input::-webkit-search-cancel-button {
  display: none;
}

.header__search kbd {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
  color: var(--header-text-soft);
  font-family: inherit;
}

.header__actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-left: 16px;
}

.header__icon-btn {
  position: relative;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.06);
  color: var(--header-text);
  cursor: pointer;
  transition: all 0.18s ease;
}

.header__icon-btn:hover {
  color: #fff;
  border-color: var(--primary);
  background: var(--primary);
}

.header__badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--danger);
  color: #fff;
  font-size: 10.5px;
  font-style: normal;
  font-weight: 600;
  display: grid;
  place-items: center;
  border: 2px solid var(--header-bg);
  box-sizing: content-box;
}

.header__avatar {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--warning);
  color: #fff;
  font-weight: 600;
  cursor: pointer;
}

.header__menu {
  display: none;
}

@media (max-width: 900px) {
  .header__search {
    display: none;
  }
}

@media (max-width: 720px) {
  .header {
    gap: 8px;
    padding: 0 12px;
  }

  .header__menu {
    display: grid;
  }

  .header__crumb {
    display: none;
  }

  .header__title {
    font-size: 15.5px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .header__actions {
    margin-left: auto;
    gap: 8px;
  }
}
</style>
