import axios from 'axios'

/**
 * HTTP 封装层
 * - baseURL = '/api'，由 vite dev proxy 转发到 8080；
 * - 认证走 Cookie / Session（后端 Spring Security + Redis），withCredentials 已开启；
 * - 业务错误统一在此拦截，页面层只关心数据。
 */
const http = axios.create({
  baseURL: '/api',
  timeout: 15000,
  withCredentials: true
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
    // 首次登录未改密：服务端对除改密外的接口返回 403 + PASSWORD_CHANGE_REQUIRED，这里统一跳转改密页。
    if (
      err.response?.status === 403 &&
      (err.response?.data?.codes || []).includes('PASSWORD_CHANGE_REQUIRED') &&
      !url.includes('/auth/password')
    ) {
      const redirect = encodeURIComponent(window.location.pathname + window.location.search)
      window.location.href = `/change-password?redirect=${redirect}`
      return Promise.reject(new Error(err.response?.data?.message || '请先修改初始密码'))
    }
    if (
      err.response?.status === 401 &&
      !url.includes('/auth/login') &&
      !url.includes('/auth/me') &&
      !window.location.pathname.startsWith('/login')
    ) {
      window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`
    }
    const message = err.response?.data?.message || err.message || '请求失败'
    return Promise.reject(new Error(message))
  }
)

export default http
