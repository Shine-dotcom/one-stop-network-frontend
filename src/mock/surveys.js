/**
 * 问卷调查 mock 数据（框架演示用，后续由后端接口替代）
 * status: ongoing 进行中 | draft 草稿箱 | done 已结束 | todo 待填写
 */
export function mockSurveys() {
  return [
    {
      id: 1,
      title: '校园食堂满意度调查',
      publisher: '后勤服务中心',
      desc: '覆盖 6 个食堂窗口，从口味、价格、卫生三维度评价，帮助我们改进餐饮服务。',
      status: 'ongoing',
      questions: 12,
      collected: 862,
      target: 1200,
      deadline: '2026-01-15'
    },
    {
      id: 2,
      title: '大学生心理健康需求摸底',
      publisher: '心理健康教育中心',
      desc: '匿名问卷，用于规划新学期心理讲座与团辅活动排期。',
      status: 'ongoing',
      questions: 18,
      collected: 1439,
      target: 2000,
      deadline: '2026-01-08'
    },
    {
      id: 3,
      title: '第二课堂课程偏好收集',
      publisher: '校团委',
      desc: '你想在选课后时段上什么课？由你定义下学期课程池。',
      status: 'todo',
      questions: 9,
      collected: 0,
      target: null,
      deadline: '2026-01-20'
    },
    {
      id: 4,
      title: '宿舍区自习空间改造意见征集',
      publisher: '学生社区管理委员会',
      desc: '关于在三、四号楼架空层增设自习位的方案投票与意见收集。',
      status: 'done',
      questions: 7,
      collected: 2158,
      target: null,
      deadline: '2025-12-20'
    },
    {
      id: 5,
      title: '校园网络质量反馈（草稿）',
      publisher: '信息化建设办公室',
      desc: '教学楼 / 宿舍区 WiFi 与有线网络体验反馈，尚在编辑中。',
      status: 'draft',
      questions: 0,
      collected: 0,
      target: null,
      deadline: null
    }
  ]
}

export const surveyStatusMeta = {
  ongoing: { label: '进行中', badge: 'badge--success' },
  todo: { label: '待填写', badge: 'badge--warning' },
  done: { label: '已结束', badge: '' },
  draft: { label: '草稿', badge: 'badge--info' }
}
