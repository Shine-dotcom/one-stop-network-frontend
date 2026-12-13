import http, { getBlob } from './http'

/**
 * 综测（综合素质测评）接口封装。
 * 后端统一前缀 /api/evaluation，路径未尾斜杠不加，参数按后端 Controller 定义。
 */

// ---------------- 学生档案 ----------------
export const listStudents = () => http.get('/evaluation/students')
export const createStudent = (data) => http.post('/evaluation/students', data)
export const updateStudent = (id, data) => http.put(`/evaluation/students/${id}`, data)
/** 网页端手动新增学生：创建账号（账号=学号）+ 档案 + 默认普通学生角色，字段与 Excel 导入一致。 */
export const createStudentManually = (data) => http.post('/evaluation/students/manual', data)
/** 网页端编辑学生档案：学号与关联账号不可更换，已有申报的学生不允许改班级。 */
export const updateStudentManually = (id, data) => http.put(`/evaluation/students/${id}/manual`, data)

// ---------------- 师生档案 · 教师 ----------------
export const listTeachers = () => http.get('/evaluation/teachers')
export const getTeacher = (id) => http.get(`/evaluation/teachers/${id}`)
/** 手动新增教师：创建账号（账号=工号，角色普通老师）+ 教师档案。 */
export const createTeacherManually = (data) => http.post('/evaluation/teachers/manual', data)
export const updateTeacherManually = (id, data) => http.put(`/evaluation/teachers/${id}/manual`, data)
/** 停用 / 启用教师：只停用账号与在册标记，档案保留。 */
export const toggleTeacherActive = (id, active, reason) =>
  http.post(`/evaluation/teachers/${id}/active`, { active, reason })

/** 调整教师角色（可多选：辅导员/班主任/校领导）与班主任绑定班级，仅管理员与超管可用。 */
export const updateTeacherRoles = (id, roles, classNames, reason) =>
  http.put(`/evaluation/teachers/${id}/roles`, { roles, classNames, reason })
export const teacherTemplateUrl = '/api/evaluation/teachers/import/template'
export const previewTeacherImport = (file, params) => {
  const form = new FormData()
  form.append('file', file)
  return http.post('/evaluation/teachers/import/preview', form, {
    params,
    timeout: 60000,
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}
export const listTeacherImportBatches = () => http.get('/evaluation/teachers/import/batches')
export const getTeacherImportBatch = (id) => http.get(`/evaluation/teachers/import/batches/${id}`)
export const confirmTeacherImport = (id, data) =>
  http.post(`/evaluation/teachers/import/batches/${id}/confirm`, data)
/** 撤销已入库的教师导入。 */
export const previewTeacherImportRollback = (id) =>
  http.get(`/evaluation/teachers/import/batches/${id}/rollback-preview`)
export const rollbackTeacherImport = (id, reason) =>
  http.post(`/evaluation/teachers/import/batches/${id}/rollback`, { reason })
/** 毕业冻结：立即生效，冻结后学生端申报入口禁用，服务端提交接口同步拦截。 */
export const freezeStudent = (id, reason) => http.post(`/evaluation/students/${id}/freeze`, { reason })
/** 管理员手动解冻（延期毕业、复学等），原因必填并写入审计日志。 */
export const unfreezeStudent = (id, reason) => http.post(`/evaluation/students/${id}/unfreeze`, { reason })

// ---------------- 学生名单导入（仅管理员） ----------------
/** 标准模板下载地址（固定 8 列表头，不允许自定义列名）。 */
export const studentRosterTemplateUrl = '/api/evaluation/roster/template'
/** 上传并逐行校验：只返回预览，不写库；失败行不入库。 */
export const previewStudentRoster = (file, params) => {
  const form = new FormData()
  form.append('file', file)
  return http.post('/evaluation/roster/preview', form, {
    params,
    timeout: 60000,
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}
export const listStudentImports = () => http.get('/evaluation/roster/imports')
export const getStudentImport = (id) => http.get(`/evaluation/roster/imports/${id}`)
/** 确认入库；全量覆盖需 confirmFullOverwrite=true（前端二次确认后提交）。 */
export const confirmStudentImport = (id, data) =>
  http.post(`/evaluation/roster/imports/${id}/confirm`, data)
export const cancelStudentImport = (id, reason) =>
  http.post(`/evaluation/roster/imports/${id}/cancel`, { reason })
/** 撤销已入库的学生导入：预检会删除/恢复多少条，以及是否被拒绝。 */
export const previewStudentImportRollback = (id) => http.get(`/evaluation/roster/imports/${id}/rollback-preview`)
export const rollbackStudentImport = (id, reason) =>
  http.post(`/evaluation/roster/imports/${id}/rollback`, { reason })
/** 学院-专业-班级字典：导入时必须是已有字典项。 */
export const studentRosterDictionary = () => http.get('/evaluation/roster/dictionary')
export const addStudentOrgUnit = (data) => http.post('/evaluation/roster/dictionary', data)
/** 学生角色权限等级：导入即创建默认角色，后续仅辅导员/超管可调整。 */
export const listStudentRoles = () => http.get('/evaluation/students/roles')
export const getStudentRole = (id) => http.get(`/evaluation/students/${id}/role`)
export const updateStudentRole = (id, data) => http.put(`/evaluation/students/${id}/role`, data)

/** 管理员把学生账号重置为初始密码（123456），下次登录强制修改。 */
export const resetStudentPassword = (id) => http.post(`/evaluation/roster/students/${id}/password/reset`)
/** 管理员把教师账号重置为初始密码（123456），下次登录强制修改。 */
export const resetTeacherPassword = (id) => http.post(`/evaluation/teachers/${id}/password/reset`)

// ---------------- 申报周期 ----------------
export const listPeriods = () => http.get('/evaluation/periods')
export const listPeriodClasses = () => http.get('/evaluation/periods/classes')
export const createPeriod = (data) => http.post('/evaluation/periods', data)
export const createSchoolWidePeriods = (data) => http.post('/evaluation/periods/school-wide', data)
export const updatePeriod = (id, data) => http.put(`/evaluation/periods/${id}`, data)
export const openPeriod = (id) => http.post(`/evaluation/periods/${id}/open`)
export const closePeriod = (id) => http.post(`/evaluation/periods/${id}/close`)
export const extendPeriod = (id, closeAt) => http.post(`/evaluation/periods/${id}/extend`, { closeAt })
export const cancelScheduledOpen = (id) => http.delete(`/evaluation/periods/${id}/schedule/open`)
export const archivePeriod = (id) => http.post(`/evaluation/periods/${id}/archive`)
/** 取消归档：归档只是封存，取消后恢复为已关闭状态，可重新进入计算范围。 */
export const unarchivePeriod = (id) => http.post(`/evaluation/periods/${id}/unarchive`)
export const periodAudit = (id) => http.get(`/evaluation/periods/${id}/audit`)

// ---------------- 站内通知 ----------------
export const listInboxNotifications = () => http.get('/evaluation/notifications')
export const unreadInboxCount = () => http.get('/evaluation/notifications/unread-count')
export const readInboxNotification = (id) => http.post(`/evaluation/notifications/${id}/read`)
export const readAllInboxNotifications = () => http.post('/evaluation/notifications/read-all')

// ---------------- 申报记录 ----------------
export const listSubmissions = (periodId) => http.get('/evaluation/submissions', { params: { periodId } })
export const getSubmission = (id) => http.get(`/evaluation/submissions/${id}`)
/** 提交前软提醒：返回同类别/同事项的已有申报，不阻断提交。 */
export const duplicateHint = (params) => http.get('/evaluation/submissions/duplicate-hint', { params })
export const createSubmission = (data) => http.post('/evaluation/submissions', data)
export const updateSubmission = (id, data) => http.put(`/evaluation/submissions/${id}`, data)
export const deleteSubmission = (id, reason = '学生主动撤回申报') =>
  http.delete(`/evaluation/submissions/${id}`, { params: { reason } })
export const startSubmissionReview = (id) => http.post(`/evaluation/submissions/${id}/review/start`)
export const withdrawSubmissionReview = (id, reason) =>
  http.post(`/evaluation/submissions/${id}/review/withdraw`, { reason })
export const reviewSubmission = (id, data) => http.put(`/evaluation/submissions/${id}/review`, data)
/** 把材料推送（转办）给辅导员或校领导：target=COUNSELOR|SCHOOL_LEADER。 */
export const pushSubmission = (id, target, reason) =>
  http.post(`/evaluation/submissions/${id}/push`, { target, reason })
export const batchReview = (data) => http.post('/evaluation/submissions/batch-review', data)
export const submissionAudit = (id) => http.get(`/evaluation/submissions/${id}/audit`)
/** 驳回/退回补充/标记无效可选的预设原因。 */
export const listRejectionReasons = () => http.get('/evaluation/submissions/rejection-reasons')
/** 单条申报的完整状态流转链。 */
export const submissionTransitions = (id) => http.get(`/evaluation/submissions/${id}/transitions`)
/** 服务端生成申报清单：返回文件标识与下载链接，不走浏览器拼装。 */
export const createSubmissionExport = (data) => http.post('/evaluation/submissions/exports', data)
export const submissionExportMeta = () => http.get('/evaluation/submissions/exports/meta')
export const downloadSubmissionExport = (fileId) =>
  getBlob(`/evaluation/submissions/exports/${fileId}/download`)
/** 管理员检索导出留痕；日志只追加，不提供删除接口。 */
export const listSubmissionExportLogs = (params) =>
  http.get('/evaluation/submissions/export-logs', { params })
export const exportSubmissions = (periodId) =>
  getBlob('/evaluation/submissions/export', { params: { periodId } })
export const exportSubmissionTransitions = (periodId) =>
  getBlob('/evaluation/submissions/transitions/export', { params: { periodId } })

// ---------------- 材料 ----------------
export const listMaterials = (submissionId) => http.get(`/evaluation/submissions/${submissionId}/materials`)
export const uploadMaterial = (submissionId, file) => {
  const form = new FormData()
  form.append('file', file)
  return http.post(`/evaluation/submissions/${submissionId}/materials`, form, {
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}
export const deleteMaterial = (id, reason) =>
  http.delete(`/evaluation/materials/${id}`, { params: { reason } })
export const materialPreviewUrl = (id) => `/api/evaluation/materials/${id}/preview`

// ---------------- 水印样式（管理员） ----------------
export const getWatermarkStyle = () => http.get('/evaluation/watermark-style')
export const updateWatermarkStyle = (data) => http.put('/evaluation/watermark-style', data)

// ---------------- 成绩导入与绩点（建周期前） ----------------
export const uploadGradeImport = (file, params) => {
  const form = new FormData()
  form.append('file', file)
  return http.post('/evaluation/grades/imports', form, {
    params,
    timeout: 60000,
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}
/** 网页端手动录入成绩：字段与模板 7 列一致，落库后同样先进入 PARSED，需再确认批次。 */
export const createGradeImportManually = (data) =>
  http.post('/evaluation/grades/imports/manual', data, { timeout: 60000 })
/** 只换算不落库：返回加权平均分、平均学分绩点与智育“考试课程分”。 */
export const previewGradeImport = (file, params) => {
  const form = new FormData()
  form.append('file', file)
  return http.post('/evaluation/grades/preview', form, {
    params,
    timeout: 60000,
    headers: { 'Content-Type': 'multipart/form-data' }
  })
}
export const listGradeImports = (params) => http.get('/evaluation/grades/imports', { params })
export const getGradeImport = (id) => http.get(`/evaluation/grades/imports/${id}`)
export const confirmGradeImport = (id) => http.post(`/evaluation/grades/imports/${id}/confirm`)
export const deleteGradeImport = (id, reason) =>
  http.delete(`/evaluation/grades/imports/${id}`, { params: { reason } })
export const gradePrecheck = (params) => http.get('/evaluation/grades/precheck', { params })
export const gradeTemplateUrl = '/api/evaluation/grades/template'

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
  getBlob('/evaluation/calculation/export', { params: { academicYear, classCode } })

// ---------------- 审计日志 ----------------
/** 管理员检索结构化审计日志；学生冻结/解冻按 objectType=STUDENT 查询。 */
export const listAuditLogs = (params) => http.get('/evaluation/audit/logs', { params })
export const getAuditLog = (id) => http.get(`/evaluation/audit/logs/${id}`)
export const auditMeta = () => http.get('/evaluation/audit/meta')
export const auditArchives = () => http.get('/evaluation/audit/archives')
export const listAuditAccessLogs = (params) => http.get('/evaluation/audit/access-logs', { params })
export const exportAuditLogs = (params) =>
  getBlob('/evaluation/audit/logs/export', { params })
