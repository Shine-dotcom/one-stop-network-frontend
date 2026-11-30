import http from './http'

/** 登录：成功后服务端写入会话 Cookie */
export const login = (data) => http.post('/auth/login', data)

/** 当前登录用户 */
export const fetchMe = () => http.get('/auth/me')

/** 退出登录 */
export const logout = () => http.post('/auth/logout')

/** 修改密码：首次登录强制改密与日常修改共用，成功后 mustChangePassword 变 false */
export const changePassword = (data) => http.post('/auth/password', data)
