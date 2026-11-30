import { defineStore } from 'pinia'
import { fetchMe, login as apiLogin, logout as apiLogout, changePassword as apiChangePassword } from '@/api/auth'
import { mockMessages } from '@/mock/messages'

/**
 * 用户状态：登录信息来自后端 /api/auth/me，消息仍为本地演示数据。
 */
export const useUserStore = defineStore('user', {
  state: () => ({
    user: null,
    loaded: false,
    messages: mockMessages()
  }),
  getters: {
    isLoggedIn: (s) => !!s.user,
    authorities: (s) => s.user?.authorities ?? [],
    isAdmin() {
      return this.authorities.includes('ROLE_ADMIN') || this.authorities.includes('ROLE_SUPER_ADMIN')
    },
    isSuperAdmin() {
      return this.authorities.includes('ROLE_SUPER_ADMIN')
    },
    canReview() {
      // 超级管理员可审核任意级别、任意作者的新闻（含本人），因此始终可见审核待办
      return (
        this.isSuperAdmin ||
        ['ROLE_STUDENT', 'ROLE_TEACHER', 'ROLE_SCHOOL_LEADER'].some((r) =>
          this.authorities.includes(r)
        )
      )
    },
    /** 账号是否已冻结：登录响应与 /api/auth/me 都带该标识，页面据此隐藏/置灰申报入口。 */
    frozen: (s) => Boolean(s.user?.frozen),
    /** 首次登录 / 密码被重置：未改密前前端把用户锁在改密页。 */
    mustChangePassword: (s) => Boolean(s.user?.mustChangePassword),
    frozenMessage: (s) => s.user?.frozenMessage || '账号已冻结，无法申报',
    frozenReason: (s) => s.user?.frozenReason || '',
    profile: (s) => ({
      name: s.user?.name || '未登录',
      role: s.user ? `${s.user.roleLabels.join(' / ')} · 学生社区` : '未登录',
      college: '信息科学与工程学院',
      studentId: s.user?.username || '—',
      avatarText: s.user?.avatarText || '?'
    }),
    unreadCount: (s) => s.messages.filter((m) => !m.read).length
  },
  actions: {
    async fetchMe() {
      try {
        this.user = await fetchMe()
      } catch {
        this.user = null
      } finally {
        this.loaded = true
      }
    },
    async login(username, password) {
      this.user = await apiLogin({ username, password })
      this.loaded = true
      return this.user
    },
    async logout() {
      try {
        await apiLogout()
      } catch {
        // 忽略退出失败，前端仍清理本地状态
      }
      this.user = null
    },
    /** 修改密码后刷新本地用户，mustChangePassword 会被清掉。 */
    async changePassword(data) {
      this.user = await apiChangePassword(data)
      return this.user
    },
    markRead(id) {
      const msg = this.messages.find((m) => m.id === id)
      if (msg) msg.read = true
    },
    markAllRead() {
      this.messages.forEach((m) => (m.read = true))
    }
  }
})
