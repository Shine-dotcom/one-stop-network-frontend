/**
 * 综测成绩 mock 数据（框架演示用，后续对接后端）
 */
export const mockSemesters = ['2024-2025 学年 第二学期', '2024-2025 学年 第一学期', '2023-2024 学年 第二学期']

export function mockComprehensive(semester) {
  // 按学期生成稳定的演示数据
  const seed = semester?.includes('第一') ? 1 : semester?.includes('2023') ? 2 : 0
  const base = [
    { name: '德育素质', score: 92.5 + seed, weight: '20%', trend: 1.2 - seed },
    { name: '智育素质', score: 88.3 - seed, weight: '60%', trend: 2.4 },
    { name: '体育素质', score: 90.0, weight: '10%', trend: 0.6 },
    { name: '劳美与实践', score: 95.2 - seed * 2, weight: '10%', trend: 3.1 - seed }
  ]
  return base
}

export function mockComprehensiveSummary(semester) {
  const items = mockComprehensive(semester)
  const total = items.reduce((s, i) => s + (i.score * parseFloat(i.weight)) / 100, 0)
  return {
    total: total.toFixed(2),
    rank: 12,
    classSize: 58,
    status: 'published',
    publishedAt: '2025-11-28 18:00'
  }
}

export const mockComprehensiveRecords = [
  { id: 1, item: '志愿服务 · 社区义诊引导', category: '德育素质', score: 3.0, semester: '2024-2025 学年 第二学期', audit: '已通过' },
  { id: 2, item: '蓝桥杯省赛三等奖', category: '智育素质', score: 8.0, semester: '2024-2025 学年 第二学期', audit: '已通过' },
  { id: 3, item: '院运动会 4×100 接力第二名', category: '体育素质', score: 4.0, semester: '2024-2025 学年 第二学期', audit: '已通过' },
  { id: 4, item: '宿舍卫生文明岗', category: '劳美与实践', score: 2.0, semester: '2024-2025 学年 第二学期', audit: '已通过' },
  { id: 5, item: '校园歌手大赛优秀组织者', category: '劳美与实践', score: 2.5, semester: '2024-2025 学年 第二学期', audit: '审核中' }
]
