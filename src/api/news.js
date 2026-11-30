import http from './http'

/** 栏目（检索维度，不使用标签） */
export const listColumns = () => http.get('/columns')

/** 按栏目分页查已发布新闻 */
export const listNews = (params) => http.get('/news', { params })

/** 新闻详情 */
export const getNews = (id) => http.get(`/news/${id}`)

/** 我的新闻（含草稿等内部状态） */
export const listMine = (params) => http.get('/news/my', { params })

/** 新建草稿 */
export const createNews = (data) => http.post('/news', data)

/** 编辑草稿/被打回 */
export const updateNews = (id, data) => http.put(`/news/${id}`, data)

/** 提交审核 */
export const submitNews = (id) => http.post(`/news/${id}/submit`)

/** 撤回审核 */
export const withdrawNews = (id) => http.post(`/news/${id}/withdraw`)

/** 我的审核待办 */
export const pendingReviews = () => http.get('/news/review/pending')

/** 认领审核 */
export const claimNews = (id) => http.post(`/news/${id}/claim`)

/** 审核（APPROVE / REJECT） */
export const reviewNews = (id, data) => http.post(`/news/${id}/review`, data)

/** 逐级审核轨迹 */
export const reviewRecords = (id) => http.get(`/news/${id}/reviews`)

/** 流转审计 */
export const newsHistory = (id) => http.get(`/news/${id}/history`)

/** 管理端筛选列表 */
export const adminList = (params) => http.get('/news/admin', { params })

/** 发布 */
export const publishNews = (id) => http.post(`/news/${id}/publish`)

/** 删除（原因必填） */
export const deleteNews = (id, reason) => http.delete(`/news/${id}`, { params: { reason } })

/** 删除日志 */
export const deleteLogs = () => http.get('/news/admin/delete-logs')

/** 上传新闻图片（kind=IMAGE）或附件（kind=ATTACHMENT） */
export const uploadNewsFile = (file, kind = 'ATTACHMENT') => {
  const data = new FormData()
  data.append('file', file)
  data.append('kind', kind)
  return http.post('/news/files', data, { timeout: 120000 })
}

/** 某条新闻的附件列表 */
export const listNewsFiles = (newsId) => http.get(`/news/files/by-news/${newsId}`)
