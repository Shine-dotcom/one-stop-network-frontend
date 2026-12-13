/**
 * 平台工具：识别 Capacitor 原生环境（安卓 App）与浏览器环境。
 * - 原生环境下 API 不再走 vite 代理（/api），而是直连可配置的服务器地址；
 * - 服务器地址持久化在 localStorage，登录页提供修改入口。
 */

/** 是否运行在 Capacitor 原生容器（安卓 App）内 */
export function isNativePlatform() {
  try {
    return window.Capacitor?.isNativePlatform?.() === true
  } catch {
    return false
  }
}

const SERVER_KEY = 'osn-server-base'

/** 构建期注入的默认服务器地址（vite define：__DEFAULT_SERVER__），如 http://192.168.x.x:8080 */
const BUILD_DEFAULT_SERVER =
  typeof __DEFAULT_SERVER__ !== 'undefined' && __DEFAULT_SERVER__ ? __DEFAULT_SERVER__ : ''

/** 规范化服务器地址：补协议、去尾部斜杠 */
export function normalizeServerBase(input) {
  let v = String(input || '').trim().replace(/\/+$/, '')
  if (!v) return ''
  if (!/^https?:\/\//i.test(v)) v = 'http://' + v
  return v
}

/** 当前生效的服务器根地址（不含 /api），仅原生环境使用 */
export function getServerBase() {
  const saved = normalizeServerBase(localStorage.getItem(SERVER_KEY))
  if (saved) return saved
  // 安卓模拟器可用 10.0.2.2 访问宿主机；真机请在登录页填写电脑局域网 IP。
  return BUILD_DEFAULT_SERVER || 'http://10.0.2.2:8080'
}

export function setServerBase(value) {
  const v = normalizeServerBase(value)
  if (v) localStorage.setItem(SERVER_KEY, v)
  else localStorage.removeItem(SERVER_KEY)
  return v
}

/** 当前路由路径：hash 路由（原生）取 #/ 后部分，浏览器取 pathname+search */
export function currentRoutePath() {
  if (isHashRouting()) {
    const hash = window.location.hash || ''
    return hash.startsWith('#') ? hash.slice(1) || '/' : '/'
  }
  return window.location.pathname + window.location.search
}

/** 是否使用 hash 路由（原生容器内使用 hash 路由，避免 WebView 深链回退问题） */
export function isHashRouting() {
  return isNativePlatform()
}

/** 统一站内跳转：hash 路由改 hash，浏览器整页跳转 */
export function navigateFullPath(path) {
  if (isHashRouting()) {
    if (('#' + path) !== window.location.hash) window.location.hash = '#' + path
  } else {
    window.location.href = path
  }
}
