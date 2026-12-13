import axios from 'axios'
import {
  isNativePlatform,
  getServerBase,
  currentRoutePath,
  navigateFullPath
} from '@/utils/platform'

/**
 * HTTP 封装层
 * - 浏览器环境：baseURL = '/api'，由 vite dev proxy 转发到 8080；
 * - 安卓 App（Capacitor 原生容器）：直连「服务器地址 + /api」，
 *   服务器地址可在登录页配置（默认构建期注入的局域网地址）；
 * - 认证走 Cookie / Session（后端 Spring Security + Redis），withCredentials 已开启；
 *   原生容器内由 CapacitorHttp 在系统层收发请求并自动携带 Cookie，无跨域限制；
 * - 业务错误统一在此拦截，页面层只关心数据。
 */
const http = axios.create({
  baseURL: '/api',
  timeout: 15000,
  withCredentials: true
})

// 原生环境下每次请求动态读取服务器地址（用户可能在登录页改过）。
http.interceptors.request.use((config) => {
  if (isNativePlatform()) {
    config.baseURL = getServerBase() + '/api'
  }
  return config
})

http.interceptors.response.use(
  (res) => {
    const body = res.data
    if (body && typeof body === 'object' && 'code' in body) {
      if (body.code === 0 || body.code === 200) return body.data
      return Promise.reject(new Error(body.message || '请求失败'))
    }
    return body
  },
  (err) => {
    const url = err.config?.url || ''
    const here = currentRoutePath()
    // 首次登录未改密：服务端对除改密外的接口返回 403 + PASSWORD_CHANGE_REQUIRED，这里统一跳转改密页。
    if (
      err.response?.status === 403 &&
      (err.response?.data?.codes || []).includes('PASSWORD_CHANGE_REQUIRED') &&
      !url.includes('/auth/password')
    ) {
      const redirect = encodeURIComponent(here)
      navigateFullPath(`/change-password?redirect=${redirect}`)
      return Promise.reject(new Error(err.response?.data?.message || '请先修改初始密码'))
    }
    if (
      err.response?.status === 401 &&
      !url.includes('/auth/login') &&
      !url.includes('/auth/me') &&
      !here.startsWith('/login')
    ) {
      navigateFullPath(`/login?redirect=${encodeURIComponent(here.split('?')[0])}`)
    }
    let message = err.response?.data?.message || err.message || '请求失败'
    // 原生环境下网络不可达时给出更明确的排查提示
    if (isNativePlatform() && !err.response) {
      message = `无法连接服务器（${getServerBase()}），请确认后端已启动、手机与电脑在同一网络，并在登录页检查服务器地址`
    }
    return Promise.reject(new Error(message))
  }
)

export default http

/** 拼接查询串（跳过空值） */
function buildQueryString(params) {
  if (!params) return ''
  const sp = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') sp.append(k, v)
  })
  const s = sp.toString()
  return s ? '?' + s : ''
}

/** base64（可含换行 / DataURL 前缀）→ Blob */
export function base64ToBlob(base64, type = 'application/octet-stream') {
  const clean = String(base64)
    .replace(/^data:[^,]*,/, '')
    .replace(/\s+/g, '')
  const bin = atob(clean)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type })
}

/**
 * 文件流下载（Excel / CSV / 图片 / ZIP），统一返回 Blob：
 * - 浏览器：axios blob 响应；
 * - 安卓 App：原生 XHR 补丁不转发 responseType，二进制会被当文本解码损坏，
 *   因此改走 CapacitorHttp 原生请求（blob → base64），再重组为 Blob。
 */
export async function getBlob(url, config = {}) {
  if (!isNativePlatform()) {
    return http.get(url, { ...config, responseType: 'blob' })
  }
  const { CapacitorHttp } = await import('@capacitor/core')
  const res = await CapacitorHttp.request({
    url: getServerBase() + '/api' + url + buildQueryString(config.params),
    method: 'GET',
    headers: { Accept: 'application/octet-stream, application/json, */*' },
    responseType: 'blob',
    connectTimeout: 30000,
    readTimeout: config.timeout || 120000
  })
  if (res.status < 200 || res.status >= 300) {
    let message = `下载失败（HTTP ${res.status}）`
    try {
      const err = typeof res.data === 'object' && res.data ? res.data : JSON.parse(String(res.data))
      if (err?.message) message = err.message
    } catch {
      // 忽略解析失败，使用默认提示
    }
    throw new Error(message)
  }
  const headers = res.headers || {}
  const contentType =
    headers['Content-Type'] || headers['content-type'] || 'application/octet-stream'
  return base64ToBlob(res.data, contentType)
}
