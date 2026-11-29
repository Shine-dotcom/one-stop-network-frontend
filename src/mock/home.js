/**
 * 主页动态 mock 数据（框架演示用，后续对接后端）
 */
export const mockNotices = [
  { id: 1, tag: '置顶', tagClass: 'badge--danger', title: '关于开展 2024-2025 学年第二学期综合素质测评的通知', time: '11-25' },
  { id: 2, tag: '公示', tagClass: 'badge--warning', title: '校级「志愿服务之星」拟表扬名单公示', time: '11-24' },
  { id: 3, tag: '活动', tagClass: 'badge--success', title: '社区开放日 · 学长学姐面对面（第 12 期）报名开启', time: '11-22' },
  { id: 4, tag: '通知', tagClass: 'badge--info', title: '第二课堂成绩单系统选课时间调整说明', time: '11-20' },
  { id: 5, tag: '通知', tagClass: 'badge', title: '校园网寒假检修安排', time: '11-18' }
]

export const mockTodos = [
  { id: 1, title: '填写《校园食堂满意度调查》', due: '截止 01-15', urgent: true },
  { id: 2, title: '完善综测加分材料', due: '截止 12-06', urgent: true },
  { id: 3, title: '宿舍安全自查回执', due: '截止 12-10', urgent: false }
]

export const quickEntries = [
  {
    key: 'survey',
    to: '/survey',
    title: '发起问卷',
    desc: '创建并发布你的第一份调研',
    icon: 'SquarePen',
    color: 'var(--primary)'
  },
  {
    key: 'comprehensive',
    to: '/comprehensive',
    title: '综测查询',
    desc: '本学期素质测评一键直达',
    icon: 'Trophy',
    color: 'var(--warning)'
  },
  {
    key: 'messages',
    to: '/messages',
    title: '消息中心',
    desc: '查看未读通知与待办',
    icon: 'Inbox',
    color: 'var(--info)'
  },
  {
    key: 'profile',
    to: '/profile',
    title: '个人主页',
    desc: '维护档案与成长记录',
    icon: 'Contact',
    color: 'var(--success)'
  }
]

export const mockHomeStats = [
  { key: 'surveys', label: '进行中问卷', value: 12, delta: '+3 本周', icon: 'ClipboardList', color: 'var(--primary)' },
  { key: 'messages', label: '未读消息', value: 3, delta: '待处理', icon: 'MailOpen', color: 'var(--info)' },
  { key: 'todos', label: '我的待办', value: 2, delta: '2 项紧急', icon: 'ListTodo', color: 'var(--danger)' },
  { key: 'awards', label: '荣誉认证', value: 8, delta: '+1 本月', icon: 'Medal', color: 'var(--success)' }
]
