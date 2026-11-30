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

/** 提交答卷 */
export const submitResponse = (id, data) => http.post(`/surveys/${id}/responses`, data)

/** 我的答卷；未提交时返回空字符串（204） */
export const myResponse = (id) => http.get(`/surveys/${id}/responses/my`)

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
