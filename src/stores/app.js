import { defineStore } from 'pinia'

const THEME_KEY = 'osn-…heme'

/**
 * 应用级状态：侧边栏折叠、主题（浅色 / 深色）
 */
export const useAppStore = defineStore('app', {
  state: () => ({
    sidebarCollapsed: localStorage.getItem('osn-sidebar-collapsed') === '1',
    theme: localStorage.getItem(THEME_KEY) || 'light'
  }),
  actions: {
    toggleSidebar() {
      this.sidebarCollapsed = !this.sidebarCollapsed
      localStorage.setItem('osn-sidebar-collapsed', this.sidebarCollapsed ? '1' : '0')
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
