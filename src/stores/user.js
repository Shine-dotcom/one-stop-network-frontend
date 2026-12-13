import { defineStore } from 'pinia'
import { fetchMe, login as apiLogin, logout as apiLogout, changePassword as apiChangePassword } from '@/api/auth'
import {
  listInboxNotifications,
  unreadInboxCount,
  readInboxNotification,
  readAllInboxNotifications
} from '@/api/evaluation'

/**
 * 用户状态：登录信息来自后端 /api/auth/me；
 * 站内通知来自综测模块 /api/evaluation/notifications（截止提醒、成绩已生成等）。
 */
export const useUserStore = defineStore('user', {
  state: () => ({
    user: null,
    loaded: false,
    notifications: [],
    notificationUnread: 0,
    notificationsLoading: false
  }),
  getters: {
    isLoggedIn: (s) => !!s.user,
    authorities: (s) => s.user?.authorities ?? [],
    isAdmin() {
      return this.authorities.includes('ROLE_ADMIN') || this.authorities.includes('ROLE_SUPER_ADMIN')
    },
    /** 辅导员：管理员的部分权限（综测业务、本班导出、学生角色调整），不含名单导入与审计。 */
    isCounselor() {
      return this.authorities.includes('ROLE_COUNSELOR')
    },
    /** 班主任：只对绑定班级有成绩、周期、审核与导出权限。 */
    isHeadTeacher() {
      return this.authorities.includes('ROLE_HEAD_TEACHER')
    },
    /** 校领导：全校范围，申报只处理被推送的条目。 */
    isSchoolLeader() {
      return this.authorities.includes('ROLE_SCHOOL_LEADER')
    },
    /** 能进入综测管理：管理员 / 超管 / 辅导员 / 班主任 / 校领导。 */
    canManageEvaluation() {
      return this.isAdmin || this.isCounselor || this.isHeadTeacher || this.isSchoolLeader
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
    unreadCount: (s) => s.notificationUnread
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
      this.notifications = []
      this.notificationUnread = 0
    },
    /** 修改密码后刷新本地用户，mustChangePassword 会被清掉。 */
    async changePassword(data) {
      this.user = await apiChangePassword(data)
      return this.user
    },
    /** 拉取站内通知（综测截止提醒、成绩已生成等）。未登录直接跳过。 */
    async fetchNotifications() {
      if (!this.user) return
      this.notificationsLoading = true
      try {
        const [list, unread] = await Promise.all([
          listInboxNotifications(),
          unreadInboxCount()
        ])
        this.notifications = list || []
        this.notificationUnread = Number(unread?.count ?? 0)
      } catch {
        this.notifications = []
        this.notificationUnread = 0
      } finally {
        this.notificationsLoading = false
      }
    },
    async refreshNotificationUnread() {
      if (!this.user) return
      try {
        const unread = await unreadInboxCount()
        this.notificationUnread = Number(unread?.count ?? 0)
      } catch {
        this.notificationUnread = 0
      }
    },
    async markRead(id) {
      const item = this.notifications.find((n) => n.id === id)
      if (!item || item.readAt) return
      try {
        await readInboxNotification(id)
        item.readAt = new Date().toISOString()
        this.notificationUnread = Math.max(0, this.notificationUnread - 1)
      } catch {
        // 标记失败不打断阅读
      }
    },
    async markAllRead() {
      try {
        await readAllInboxNotifications()
        const now = new Date().toISOString()
        this.notifications.forEach((n) => {
          if (!n.readAt) n.readAt = now
        })
        this.notificationUnread = 0
      } catch {
        // 忽略
      }
    }
  }
})
