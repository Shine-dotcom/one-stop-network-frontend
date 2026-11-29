/**
 * 消息通知 mock 数据
 * type: system 系统通知 | biz 业务消息 | survey 问卷邀请 | award 公示奖励
 */
export function mockMessages() {
  return [
    {
      id: 1,
      type: 'survey',
      title: '《校园食堂满意度调查》邀请你来填写啦',
      summary: '后勤服务中心发起，预计用时 3 分钟，1 月 15 日截止。',
      time: '10 分钟前',
      read: false
    },
    {
      id: 2,
      type: 'biz',
      title: '你的宿舍报修工单已受理',
      summary: '工单号 #WX-20241203，维修中心预计 24 小时内上门。',
      time: '1 小时前',
      read: false
    },
    {
      id: 3,
      type: 'system',
      title: '本学期综合素质测评即将开始',
      summary: '综测材料提交通道将于本周五开放，请提前准备加分佐证。',
      time: '3 小时前',
      read: false
    },
    {
      id: 4,
      type: 'award',
      title: '校级志愿服务之星公示',
      summary: '恭喜你入选 2024 年度校级「志愿服务之星」公示名单。',
      time: '昨天 16:20',
      read: true
    },
    {
      id: 5,
      type: 'system',
      title: '平台版本更新公告 v0.1',
      summary: '一站式学生社区框架上线：个人空间、管理空间、问卷系统就位。',
      time: '2 天前',
      read: true
    }
  ]
}

export const messageTypeMeta = {
  system: { label: '系统通知', badge: 'badge--info', icon: 'BellRing' },
  biz: { label: '业务消息', badge: 'badge--primary', icon: 'Wrench' },
  survey: { label: '问卷邀请', badge: 'badge--warning', icon: 'ClipboardList' },
  award: { label: '公示奖励', badge: 'badge--success', icon: 'Medal' }
}
