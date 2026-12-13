import { defineStore } from 'pinia'

const THEME_KEY = 'osn-theme'

/**
 * 应用级状态：侧边栏折叠、主题（浅色 / 深色）
 */
export const useAppStore = defineStore('app', {
  state: () => ({
    sidebarCollapsed: localStorage.getItem('osn-sidebar-collapsed') === '1',
    theme: localStorage.getItem(THEME_KEY) || 'light',
    // 移动端（≤720px / 安卓 App）：侧栏改为抽屉，drawerOpen 控制开合
    drawerOpen: false
  }),
  actions: {
    toggleSidebar() {
      this.sidebarCollapsed = !this.sidebarCollapsed
      localStorage.setItem('osn-sidebar-collapsed', this.sidebarCollapsed ? '1' : '0')
    },
    toggleDrawer() {
      this.drawerOpen = !this.drawerOpen
    },
    closeDrawer() {
      this.drawerOpen = false
    },
    toggleTheme() {
      this.theme = this.theme === 'light' ? 'dark' : 'light'
      this.applyTheme()
      localStorage.setItem(THEME_KEY, this.theme)
    },
    applyTheme() {
      document.documentElement.classList.toggle('dark', this.theme === 'dark')
    }
  }
})
