import { createRouter, createWebHistory, createWebHashHistory } from 'vue-router'
import BasicLayout from '@/layouts/BasicLayout.vue'
import { useUserStore } from '@/stores/user'
import { isNativePlatform } from '@/utils/platform'

/**
 * 路由：六大栏目 + 新闻公告模块（已对接后端）+ 登录页
 */
const routes = [
  {
    path: '/',
    component: BasicLayout,
    redirect: '/home',
    children: [
      {
        path: 'home',
        name: 'home',
        component: () => import('@/views/home/HomeView.vue'),
        meta: { title: '主页', icon: 'House' }
      },
      {
        path: 'news',
        name: 'news',
        component: () => import('@/views/news/NewsListView.vue'),
        meta: { title: '新闻公告', icon: 'Megaphone' }
      },
      {
        path: 'search',
        name: 'search',
        component: () => import('@/views/search/SearchView.vue'),
        meta: { title: '全局搜索', icon: 'Search' }
      },
      {
        path: 'news/my',
        name: 'news-my',
        component: () => import('@/views/news/MyNewsView.vue'),
        meta: { title: '我的新闻', icon: 'FileText', requiresAuth: true }
      },
      {
        path: 'news/review',
        name: 'news-review',
        component: () => import('@/views/news/ReviewView.vue'),
        meta: {
          title: '审核待办',
          icon: 'ListTodo',
          requiresAuth: true,
          roles: ['ROLE_STUDENT', 'ROLE_TEACHER', 'ROLE_SCHOOL_LEADER', 'ROLE_SUPER_ADMIN']
        }
      },
      {
        path: 'news/manage',
        name: 'news-manage',
        component: () => import('@/views/news/NewsManageView.vue'),
        meta: {
          title: '新闻管理',
          icon: 'ShieldCheck',
          requiresAuth: true,
          roles: ['ROLE_ADMIN', 'ROLE_SUPER_ADMIN']
        }
      },
      {
        path: 'news/:id',
        name: 'news-detail',
        component: () => import('@/views/news/NewsDetailView.vue'),
        meta: { title: '新闻详情', hidden: true }
      },
      {
        path: 'profile',
        name: 'profile',
        component: () => import('@/views/profile/ProfileView.vue'),
        meta: { title: '个人空间', icon: 'UserRound' }
      },
      {
        path: 'manage',
        name: 'manage',
        component: () => import('@/views/manage/ManageView.vue'),
        meta: { title: '管理空间', icon: 'ShieldCheck' }
      },
      {
        path: 'evaluation/manage',
        name: 'evaluation-manage',
        component: () => import('@/views/comprehensive/EvaluationManageView.vue'),
        meta: {
          title: '综测管理',
          icon: 'Trophy',
          requiresAuth: true,
          roles: ['ROLE_ADMIN', 'ROLE_SUPER_ADMIN', 'ROLE_COUNSELOR', 'ROLE_HEAD_TEACHER', 'ROLE_SCHOOL_LEADER']
        }
      },
      {
        path: 'messages',
        name: 'messages',
        component: () => import('@/views/message/MessageView.vue'),
        meta: { title: '消息通知', icon: 'Bell' }
      },
      {
        path: 'comprehensive',
        name: 'comprehensive',
        component: () => import('@/views/comprehensive/ComprehensiveView.vue'),
        meta: { title: '综测成绩通知', icon: 'Trophy' }
      },
      {
        path: 'evaluation/apply',
        name: 'evaluation-apply',
        component: () => import('@/views/comprehensive/EvaluationApplyView.vue'),
        meta: { title: '综测申报', icon: 'Send', requiresAuth: true }
      },
      {
        path: 'survey',
        name: 'survey',
        component: () => import('@/views/survey/SurveyListView.vue'),
        meta: { title: '问卷调查系统', icon: 'ClipboardList' }
      },
      {
        path: 'survey/new',
        name: 'survey-new',
        component: () => import('@/views/survey/SurveyEditorView.vue'),
        meta: { title: '新建问卷', hidden: true, requiresAuth: true }
      },
      {
        path: 'survey/:id/edit',
        name: 'survey-edit',
        component: () => import('@/views/survey/SurveyEditorView.vue'),
        meta: { title: '编辑问卷', hidden: true, requiresAuth: true }
      },
      {
        path: 'survey/:id',
        name: 'survey-detail',
        component: () => import('@/views/survey/SurveyDetailView.vue'),
        meta: { title: '问卷详情', hidden: true }
      },
      {
        path: 'placeholder',
        name: 'placeholder',
        component: () => import('@/views/PlaceholderView.vue'),
        meta: { title: '模块建设中', hidden: true }
      }
    ]
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: '登录', hidden: true }
  },
  {
    path: '/change-password',
    name: 'change-password',
    component: () => import('@/views/ChangePasswordView.vue'),
    meta: { title: '修改密码', requiresAuth: true, hidden: true }
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { title: '页面不存在', hidden: true }
  }
]

const router = createRouter({
  // 安卓 App（Capacitor）内使用 hash 路由：WebView 本地资源无 SPA 回退，hash 最稳。
  history: isNativePlatform() ? createWebHashHistory() : createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 })
})

router.beforeEach(async (to) => {
  const userStore = useUserStore()
  if (!userStore.loaded) {
    await userStore.fetchMe()
  }
  if (to.meta.requiresAuth && !userStore.isLoggedIn) {
    return { name: 'login', query: { redirect: to.fullPath } }
  }
  // 首次登录未改密：除改密页外一律锁在改密页（服务端同样会拦截其它接口）。
  if (userStore.isLoggedIn && userStore.mustChangePassword && to.name !== 'change-password') {
    return { name: 'change-password', query: { redirect: to.fullPath } }
  }
  if (to.meta.roles?.length && !to.meta.roles.some((r) => userStore.authorities.includes(r))) {
    return { name: 'home' }
  }
  if (to.name === 'login' && userStore.isLoggedIn) {
    return { name: 'home' }
  }
})

router.afterEach((to) => {
  const base = '一站式学生社区'
  document.title = to.meta.title ? `${to.meta.title} · ${base}` : base
})

export default router
