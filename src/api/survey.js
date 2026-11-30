import http from './http'

/** 问卷列表：本人创建的（全部状态）+ 已发布问卷 */
export const listSurveys = () => http.get('/surveys')

/** 问卷详情（含题目，按顺序返回） */
export const getSurvey = (id) => http.get(`/surveys/${id}`)

/** 新建问卷（题目整体提交） */
export const createSurvey = (data) => http.post('/surveys', data)

/** 编辑草稿（题目按 id 原地更新） */
export const updateSurvey = (id, data) => http.put(`/surveys/${id}`, data)

/** 拖拽排序 / 批量上移下移：提交完整题目 ID 顺序，实时保存 */
export const reorderQuestions = (id, questionIds) =>
  http.put(`/surveys/${id}/questions/order`, { questionIds })

/** 发布前校验：逐题扫描并汇总返回（不抛异常，便于列表展示与逐题定位） */
export const validateSurvey = (id) => http.get(`/surveys/${id}/validation`)

/** 发布（服务端逐题自动校验，未通过项阻断发布） */
export const publishSurvey = (id) => http.post(`/surveys/${id}/publish`)

/** 删除问卷（答卷与附件同步清除） */
export const deleteSurvey = (id) => http.delete(`/surveys/${id}`)

/** 延长截止时间（已自动关闭的问卷会重新开启；操作记审计日志） */
export const extendSurveyDeadline = (id, deadline, reason) =>
  http.put(`/surveys/${id}/deadline`, { deadline, reason })

/** 提前关闭问卷（立即停止接收答卷；操作记审计日志） */
export const closeSurvey = (id, reason) => http.post(`/surveys/${id}/close`, { reason })

/** 填报资格与当前答卷状态：学号由登录态带出，页面据此决定能否填写、是否已提交 */
export const fillInfo = (id) => http.get(`/surveys/${id}/responses/fill-info`)

/** 保存草稿（可反复覆盖，不校验必填），返回答卷 id */
export const saveDraftResponse = (id, data) => http.put(`/surveys/${id}/responses/draft`, data)

/** 提交答卷（学号由服务端从登录态解析，前端不再传入） */
export const submitResponse = (id, data) => http.post(`/surveys/${id}/responses`, data)

/** 我的答卷；未填过时返回空字符串（204） */
export const myResponse = (id) => http.get(`/surveys/${id}/responses/my`)

/** 管理员 / 创建者撤回答卷（撤回后学生可重新填写） */
export const withdrawResponse = (id, responseId, reason) =>
  http.post(`/surveys/${id}/responses/${responseId}/withdraw`, { reason })

/** 答卷操作日志（保存草稿 / 提交 / 撤回） */
export const responseLogs = (id) => http.get(`/surveys/${id}/responses/logs`)

/** 全部答卷（创建者 / 管理员） */
export const listResponses = (id) => http.get(`/surveys/${id}/responses`)

/** 上传文件上传题的附件（图片 / PDF 异步生成水印） */
export const uploadSurveyFile = (surveyId, questionId, file) => {
  const data = new FormData()
  data.append('file', file)
  return http.post(`/surveys/${surveyId}/questions/${questionId}/files`, data, {
    timeout: 120000,
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}

/** 某题下我上传的附件（轮询水印状态） */
export const listSurveyFiles = (surveyId, questionId) =>
  http.get(`/surveys/${surveyId}/questions/${questionId}/files`)

/** 删除本人附件 */
export const deleteSurveyFile = (id) => http.delete(`/surveys/files/${id}`)

/** 附件预览 / 下载地址（需要登录态，由浏览器携带 Cookie） */
export const surveyFileUrl = (id) => `/api/surveys/files/${id}/content`

/* ---------------- 统计图表（5.x 结果可视化与权限） ---------------- */

/** 报表数据：按题聚合选项人数 / 均分 / 分值分布 / 填空原文（仅创建者与管理员） */
export const getSurveyReport = (id) => http.get(`/surveys/${id}/report`)

/**
 * 图表图片地址：预览不加水印、不记下载审计。
 * type 取 PIE / BAR / HISTOGRAM；rotate（饼图起始角度）、barWidth（柱宽%）、binSize（直方图组距）。
 */
export const surveyReportImageUrl = (id, params = {}) => {
  const query = new URLSearchParams({ watermark: 'false', download: 'false', ...params })
  return `/api/surveys/${id}/report/image?${query.toString()}`
}

/** 下载单张图表 PNG（服务端渲染，带问卷名称与生成时间水印）；fileName 为自定义主名 */
export const downloadSurveyReportImage = (id, params = {}, fileName) =>
  http.get(`/surveys/${id}/report/image`, {
    params: {
      ...params,
      watermark: true,
      download: true,
      ...(fileName ? { fileName } : {})
    },
    responseType: 'blob',
    timeout: 60000
  })

/** 导出统计报表 Excel；fileName 为自定义主名，留空回退服务端默认命名 */
export const downloadSurveyReportStatistics = (id, fileName) =>
  http.get(`/surveys/${id}/report/statistics`, {
    params: fileName ? { fileName } : {},
    responseType: 'blob',
    timeout: 60000
  })

/** 导出答卷清单 Excel；fileName 为自定义主名 */
export const downloadSurveyReportResponses = (id, fileName) =>
  http.get(`/surveys/${id}/report/responses`, {
    params: fileName ? { fileName } : {},
    responseType: 'blob',
    timeout: 60000
  })

/** 导出全部图表图片 ZIP；包内文件统一命名并自动编号 */
export const downloadSurveyReportCharts = (id, fileName) =>
  http.get(`/surveys/${id}/report/charts`, {
    params: fileName ? { fileName } : {},
    responseType: 'blob',
    timeout: 120000
  })

/** 批量打包导出：统计报表 + 答卷清单 + 图表图片；包内文件统一命名并自动编号 */
export const downloadSurveyReportPackage = (id, fileName) =>
  http.get(`/surveys/${id}/report/package`, {
    params: fileName ? { fileName } : {},
    responseType: 'blob',
    timeout: 120000
  })
