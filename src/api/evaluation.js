import http from './http'

/**
 * 综测（综合素质测评）接口封装。
 * 后端统一前缀 /api/evaluation，路径未尾斜杠不加，参数按后端 Controller 定义。
 */

// ---------------- 学生档案 ----------------
export const listStudents = () => http.get('/evaluation/students')
export const createStudent = (data) => http.post('/evaluation/students', data)
export const updateStudent = (id, data) => http.put(`/evaluation/students/${id}`, data)

// ---------------- 申报周期 ----------------
export const listPeriods = () => http.get('/evaluation/periods')
export const createPeriod = (data) => http.post('/evaluation/periods', data)
export const updatePeriod = (id, data) => http.put(`/evaluation/periods/${id}`, data)
export const archivePeriod = (id) => http.post(`/evaluation/periods/${id}/archive`)

// ---------------- 申报记录 ----------------
export const listSubmissions = (periodId) => http.get('/evaluation/submissions', { params: { periodId } })
export const getSubmission = (id) => http.get(`/evaluation/submissions/${id}`)
export const createSubmission = (data) => http.post('/evaluation/submissions', data)
export const updateSubmission = (id, data) => http.put(`/evaluation/submissions/${id}`, data)
export const deleteSubmission = (id) => http.delete(`/evaluation/submissions/${id}`)
export const reviewSubmission = (id, data) => http.put(`/evaluation/submissions/${id}/review`, data)
export const batchReview = (data) => http.post('/evaluation/submissions/batch-review', data)
export const submissionAudit = (id) => http.get(`/evaluation/submissions/${id}/audit`)
export const exportSubmissions = (periodId) =>
  http.get('/evaluation/submissions/export', { params: { periodId }, responseType: 'blob' })

// ---------------- 材料 ----------------
export const listMaterials = (submissionId) => http.get(`/evaluation/submissions/${submissionId}/materials`)
export const uploadMaterial = (submissionId, file) => {
  const form = new FormData()
  form.append('file', file)
  return http.post(`/evaluation/submissions/${submissionId}/materials`, form, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}
export const deleteMaterial = (id) => http.delete(`/evaluation/materials/${id}`)
export const materialPreviewUrl = (id) => `/api/evaluation/materials/${id}/preview`

// ---------------- 成绩与计算 ----------------
export const listScores = (academicYear, classCode) =>
  http.get('/evaluation/calculation/scores', { params: { academicYear, classCode } })
export const mySummary = (academicYear, classCode) =>
  http.get('/evaluation/calculation/my-summary', { params: { academicYear, classCode } })
export const calculationStatus = (academicYear, classCode) =>
  http.get('/evaluation/calculation/status', { params: { academicYear, classCode } })
export const previewRecalculate = (params) => http.get('/evaluation/calculation/recalculate/preview', { params })
export const recalculate = (params) => http.post('/evaluation/calculation/recalculate', null, { params })
export const listTasks = (params) => http.get('/evaluation/calculation/tasks', { params })
export const retryTask = (id) => http.post(`/evaluation/calculation/tasks/${id}/retry`)
export const listRevisions = (academicYear, classCode) =>
  http.get('/evaluation/calculation/revisions', { params: { academicYear, classCode } })
export const listNotifications = () => http.get('/evaluation/calculation/notifications')
export const exportScores = (academicYear, classCode) =>
  http.get('/evaluation/calculation/export', { params: { academicYear, classCode }, responseType: 'blob' })
