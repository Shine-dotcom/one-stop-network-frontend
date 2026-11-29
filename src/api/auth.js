import http from './http'

/** 登录：成功后服务端写入会话 Cookie */
export const login = (data) => http.post('/auth/login', data)

/** 当前登录用户 */
export const fetchMe = () => http.get('/auth/me')

/** 退出登录 */
export const logout = () => http.post('/auth/logout')
