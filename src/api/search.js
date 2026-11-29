import http from './http'

/**
 * 全局搜索：跨栏目、跨历史公告的关键词检索。
 *
 * 参数（均为可选）：
 * - keyword：关键词，空格分隔多个词为「与」关系
 * - range：7d / 30d / custom
 * - from、to：yyyy-MM-dd（含当天）
 * - columnId：栏目
 * - publisher：发文部门 / 来源
 * - status：公告状态（仅后台管理端）
 * - sort：publish_desc（默认）/ publish_asc / relevance
 * - page：从 0 开始；size：每页条数
 */
export const globalSearch = (params) => http.get('/search', { params })

/** 筛选项：栏目、发文部门、状态、排序方式、每页条数 */
export const searchOptions = () => http.get('/search/options')

/** 最近检索历史（需登录） */
export const listSearchHistory = () => http.get('/search/history')

/** 删除单条检索历史 */
export const deleteSearchHistory = (id) => http.delete(`/search/history/${id}`)

/** 清空检索历史 */
export const clearSearchHistory = () => http.delete('/search/history')
