# 一站式学生社区 · 前端框架（one_stop_network_frontend）

纯前端项目骨架：**Vue 3 + Vite + Vue Router + Pinia**，零重型 UI 库，
自建轻量设计系统，走「简约清新、大留白、单一主色」的大学生审美路线。

> 当前为框架阶段：六大栏目与整体导航、布局、状态、主题已就位；
> 各栏目下的**细分模块以占位卡片呈现**，后续逐个填充。

## 快速开始

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # 生产构建 → dist/
```

## 目录结构

```
src/
├── api/
│   └── http.js            # axios 封装（预留，对接 Spring Boot 后端）
├── components/            # 通用组件
│   ├── LIcon.vue          # lucide 图标统一出口（registry 保 tree-shaking）
│   ├── EmptyState.vue     # 空态 / 建设中
│   ├── ModuleCard.vue     # 细分模块占位卡（规划中 / 开发中 / 已就绪）
│   └── StatCard.vue       # 数据卡片
├── layouts/
│   ├── BasicLayout.vue    # 侧边栏 + 顶栏 + 内容区
│   ├── AppSidebar.vue     # 导航（分组、折叠、未读红点）
│   └── AppHeader.vue      # 面包屑 / 搜索 / 主题切换 / 消息铃铛 / 头像
├── mock/                  # 演示数据（后续整体替换为接口层）
│   ├── home.js            #   公告、待办、快捷入口、统计
│   ├── messages.js        #   消息通知
│   ├── surveys.js         #   问卷
│   └── comprehensive.js   #   综测成绩
├── router/index.js        # 路由骨架（懒加载 + 标题联动）
├── stores/
│   ├── app.js             # 侧栏折叠、浅/深主题（localStorage 持久化）
│   └── user.js            # mock 用户、消息已读状态
├── styles/
│   ├── tokens.css         # 设计令牌（色板 / 圆角 / 阴影 / 暗色模式变量）
│   └── base.css           # reset + 通用组件类（card / btn / badge / table…）
└── views/
    ├── home/HomeView.vue                # ① 主页：欢迎横幅、统计、公告、待办
    ├── profile/ProfileView.vue          # ② 个人空间：信息头卡 + 模块占位
    ├── manage/ManageView.vue            # ③ 管理空间：运营者工作台 + 模块占位
    ├── message/MessageView.vue          # ④ 消息通知：分类筛选、已读交互
    ├── comprehensive/ComprehensiveView.vue # ⑤ 综测成绩通知：总分、四维构成、加分明细
    ├── survey/SurveyListView.vue        # ⑥ 问卷调查系统：问卷卡片、进度、状态
    ├── survey/SurveyDetailView.vue      #    问卷答题页（空壳占位）
    ├── LoginView.vue                    #    登录页（预留统一认证入口）
    ├── PlaceholderView.vue              #    通用「模块建设中」占位页
    └── NotFoundView.vue                 #    404
```

## 设计要点

| 维度 | 方案 |
| --- | --- |
| 主色 | Indigo `#6366f1` + 渐变 `indigo→violet→purple` |
| 背景 | `#f5f6fa` 浅灰蓝，卡片纯白、14px 圆角、轻阴影 |
| 字体 | HarmonyOS Sans / MiSans / PingFang / 微软雅黑 回退栈 |
| 图标 | `lucide-vue-next` 线性图标 |
| 主题 | 浅/深双模式，全部走 CSS 变量，可一键切换 |
| 动效 | 路由淡入上移、卡片 hover 微浮起，克制不干扰 |

## 与后端的对接预留

- `vite.config.js` 已配置 `/api → http://127.0.0.1:8080` 开发代理
  （对应同仓库 `one_stop_network` Spring Boot 服务）；
- `src/api/http.js` 提供统一拦截（`{ code, message, data }` 协议、401 跳登录钩子）；
- 登录页、权限徽标、`meta.placeholder` 路由均已为认证与细分模块留位。

## 后续迭代建议（细分模块）

1. **个人空间**：档案编辑、证书上传与荣誉墙、第二课堂报名记录
2. **管理空间**：用户/组织树、内容审批流、RBAC 权限矩阵、数据看板（可引入 ECharts）
3. **消息通知**：对接 RabbitMQ 推送、WebSocket 实时提醒、消息详情与免打扰设置
4. **综测成绩**：测评批次、加分材料审核流、公示与申诉、成绩单 PDF 导出
5. **问卷调查**：题型渲染器（单选/多选/评分/文本）、逻辑跳转、统计图表、防重复提交
