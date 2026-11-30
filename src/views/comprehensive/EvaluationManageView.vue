<script setup>
/**
 * 综测管理页（管理员）
 * 四个分区：申报周期 / 学生档案 / 申报审核 / 计算任务。
 * 所有数据来自 @/api/evaluation 真实接口，无 mock。
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import LIcon from '@/components/LIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import GradeImportPanel from './GradeImportPanel.vue'
import {
  archivePeriod,
  batchReview,
  cancelScheduledOpen,
  closePeriod,
  createPeriod,
  createSchoolWidePeriods,
  createStudent,
  exportSubmissions,
  extendPeriod,
  getWatermarkStyle,
  listMaterials,
  listNotifications,
  listPeriodClasses,
  listPeriods,
  listStudents,
  listSubmissions,
  listTasks,
  materialPreviewUrl,
  openPeriod,
  periodAudit,
  previewRecalculate,
  recalculate,
  retryTask,
  reviewSubmission,
  submissionAudit,
  updatePeriod,
  updateStudent,
  updateWatermarkStyle
} from '@/api/evaluation'

/* ---------------- 常量映射 ---------------- */
const CATEGORY_LABELS = {
  MORAL: '德育',
  ACADEMIC: '智育',
  PHYSICAL_MENTAL: '身心',
  AESTHETIC: '美育',
  LABOR: '劳育'
}

const REVIEW_STATUS = {
  PENDING: { label: '待审核', cls: 'badge--warning' },
  APPROVED: { label: '已通过', cls: 'badge--success' },
  REJECTED: { label: '已驳回', cls: 'badge--danger' },
  DUPLICATE: { label: '重复申报', cls: 'badge--info' }
}

const TASK_STATUS = {
  QUEUED: { label: '待排队', cls: 'badge--info' },
  RUNNING: { label: '执行中', cls: 'badge--primary' },
  SUCCESS: { label: '成功', cls: 'badge--success' },
  FAILED: { label: '失败', cls: 'badge--danger' },
  BLOCKED: { label: '阻断', cls: 'badge--warning' }
}

const TASK_TYPE_LABELS = {
  FULL: '全量',
  INCREMENTAL_PREVIEW: '增量',
  RECONSIDERATION: '复议'
}

const REVIEW_KIND_TITLE = {
  APPROVED: '通过审核',
  REJECTED: '驳回申报',
  DUPLICATE: '标记为重复申报'
}

const AUDIT_ACTION_LABELS = {
  DUPLICATE_MARKED: '重复判定',
  DUPLICATE_RISK_ACKNOWLEDGED: '重复申报软提醒确认',
  DUPLICATE_IMAGE_EVIDENCE: '相似图片提示',
  MATERIAL_OVERWRITTEN: '近似图片覆盖',
  MATERIAL_UPLOAD: '材料上传',
  MATERIAL_DELETE: '材料删除',
  SAVED: '申报保存',
  REVIEWED: '审核',
  DELETED: '撤回删除'
}

const CATEGORY_FALLBACK = '—'
const SCORE_PATTERN = /^-?\d{1,8}(\.\d{1,4})?$/

const categoryLabel = (value) => CATEGORY_LABELS[value] || value || CATEGORY_FALLBACK
const reviewStatusOf = (value) => REVIEW_STATUS[value] || { label: value || '—', cls: '' }
const taskStatusOf = (value) => TASK_STATUS[value] || { label: value || '—', cls: '' }
const taskTypeLabel = (value) => TASK_TYPE_LABELS[value] || value || '—'

const notificationBadge = (kind) => {
  const key = String(kind || '').toUpperCase()
  if (key.includes('BLOCKED')) return 'badge--warning'
  if (key.includes('FAILED') || key.includes('ERROR') || key.includes('EXCEPTION')) return 'badge--danger'
  if (key.includes('SUCCESS') || key.includes('COMPLETED')) return 'badge--success'
  return 'badge--info'
}

/* ---------------- 通用工具 ---------------- */
const pad2 = (value) => String(value).padStart(2, '0')

const formatDateTime = (value) => {
  if (value === null || value === undefined || value === '') return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return date.toLocaleString('zh-CN')
}

const toLocalInput = (value) => {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

/* ---------------- 页面顶部提示条 ---------------- */
const notice = reactive({ type: '', text: '' })
let noticeTimer = null

const notify = (type, text) => {
  notice.type = type
  notice.text = text
  if (noticeTimer) {
    clearTimeout(noticeTimer)
    noticeTimer = null
  }
  if (type === 'success') {
    noticeTimer = setTimeout(() => {
      notice.text = ''
    }, 4000)
  }
}

const notifyError = (error) => notify('error', error?.message || '请求失败，请稍后重试')

onBeforeUnmount(() => {
  if (noticeTimer) clearTimeout(noticeTimer)
})

/* ---------------- Tab ---------------- */
const tab = ref('grades')
const gradePanelKey = ref(0)
const tabs = [
  { key: 'grades', label: '成绩导入', icon: 'FileText' },
  { key: 'periods', label: '申报周期', icon: 'CalendarDays' },
  { key: 'students', label: '学生档案', icon: 'GraduationCap' },
  { key: 'submissions', label: '申报审核', icon: 'ClipboardList' },
  { key: 'calc', label: '计算任务', icon: 'BarChart3' },
  { key: 'watermark', label: '水印设置', icon: 'Stamp' }
]

/* ========================================================
   一、申报周期
   ======================================================== */
const PERIOD_STATUS = {
  NOT_OPENED: { label: '未开启', cls: 'badge--warning' },
  OPEN: { label: '开放中', cls: 'badge--success' },
  CLOSED: { label: '已关闭', cls: 'badge--info' }
}
const PERIOD_ACTION_LABELS = {
  PERIOD_CREATED: '创建周期',
  PERIOD_UPDATED: '编辑周期',
  PERIOD_MANUALLY_OPENED: '手动开启',
  PERIOD_AUTO_OPENED: '预约自动开启',
  PERIOD_CLOSED: '手动关闭',
  PERIOD_AUTO_CLOSED: '预约自动关闭',
  PERIOD_EXTENDED: '延长截止',
  PERIOD_SCHEDULE_CANCELLED: '取消预约开启',
  PERIOD_ARCHIVED: '归档周期',
  PERIOD_REMINDER_SENT: '发送临期提醒'
}

const periods = ref([])
const periodsLoading = ref(false)
const periodModal = ref(false)
const editingPeriodId = ref(null)
const periodSubmitting = ref(false)
const periodForm = reactive({
  academicYear: '',
  className: '',
  term: '全学年',
  openAt: '',
  closeAt: '',
  reminderHours: '',
  openNow: true
})

const extendModal = ref(false)
const extendSubmitting = ref(false)
const extendPeriodRow = ref(null)
const extendForm = reactive({ closeAt: '' })

const periodAuditModal = ref(false)
const periodAuditLoading = ref(false)
const periodAuditRows = ref([])
const periodAuditTarget = ref(null)

const schoolWideModal = ref(false)
const schoolWideSubmitting = ref(false)
const classesLoading = ref(false)
const schoolClassOptions = ref([])
const schoolWideForm = reactive({
  academicYear: '',
  term: '全学年',
  classNames: [],
  openAt: '',
  closeAt: '',
  reminderHours: ''
})

const activePeriods = computed(() => periods.value.filter((period) => !period.archived))
const periodOptions = computed(() => activePeriods.value)
const editingPeriod = computed(() => periods.value.find((period) => period.id === editingPeriodId.value) || null)

const periodStatusOf = (period) => {
  if (period.archived) return { label: '已归档', cls: 'badge--info' }
  return PERIOD_STATUS[period.status] || { label: period.status || '未开启', cls: 'badge--warning' }
}

const reminderLabel = (hours) => {
  if (hours === null || hours === undefined || hours === '') return '不提醒'
  const value = Number(hours)
  if (value % 24 === 0) return `截止前 ${value / 24} 天`
  return `截止前 ${value} 小时`
}

const loadPeriods = async () => {
  periodsLoading.value = true
  try {
    periods.value = await listPeriods()
  } catch (error) {
    notifyError(error)
  } finally {
    periodsLoading.value = false
  }
}

const openPeriodModal = (period = null) => {
  editingPeriodId.value = period ? period.id : null
  periodForm.academicYear = period?.academicYear || ''
  periodForm.className = period?.className || ''
  periodForm.term = period?.term || '全学年'
  periodForm.openAt = toLocalInput(period?.openAt)
  periodForm.closeAt = toLocalInput(period?.closeAt)
  periodForm.reminderHours = period?.reminderHours ?? ''
  periodForm.openNow = period ? false : true
  periodModal.value = true
}

const submitPeriod = async () => {
  const academicYear = periodForm.academicYear.trim()
  const className = periodForm.className.trim()
  if (!academicYear) return notify('error', '学年不能为空')
  if (!className) return notify('error', '班级不能为空')
  if (!periodForm.closeAt) return notify('error', '关闭时间不能为空')

  const close = new Date(periodForm.closeAt)
  if (Number.isNaN(close.getTime())) return notify('error', '关闭时间格式不正确')
  if (close <= new Date()) return notify('error', '关闭时间必须晚于当前时间')

  let open = null
  if (periodForm.openAt) {
    open = new Date(periodForm.openAt)
    if (Number.isNaN(open.getTime())) return notify('error', '开放时间格式不正确')
    if (open >= close) return notify('error', '开放时间必须早于关闭时间')
  }

  periodSubmitting.value = true
  try {
    const payload = {
      academicYear,
      className,
      term: periodForm.term || '全学年',
      openAt: open ? open.toISOString() : null,
      closeAt: close.toISOString(),
      reminderHours: periodForm.reminderHours === '' ? null : Number(periodForm.reminderHours),
      openNow: Boolean(periodForm.openNow)
    }
    if (editingPeriodId.value) await updatePeriod(editingPeriodId.value, payload)
    else await createPeriod(payload)
    notify('success', editingPeriodId.value ? '申报周期已更新' : '申报周期已创建')
    periodModal.value = false
    await loadPeriods()
  } catch (error) {
    notifyError(error)
  } finally {
    periodSubmitting.value = false
  }
}

const openSchoolWideModal = async () => {
  schoolWideForm.academicYear = ''
  schoolWideForm.term = '全学年'
  schoolWideForm.classNames = []
  schoolWideForm.openAt = ''
  schoolWideForm.closeAt = ''
  schoolWideForm.reminderHours = ''
  schoolWideModal.value = true
  classesLoading.value = true
  try {
    schoolClassOptions.value = await listPeriodClasses()
    schoolWideForm.classNames = [...schoolClassOptions.value]
  } catch (error) {
    notifyError(error)
  } finally {
    classesLoading.value = false
  }
}

const toggleAllClasses = () => {
  schoolWideForm.classNames =
    schoolWideForm.classNames.length === schoolClassOptions.value.length ? [] : [...schoolClassOptions.value]
}

const submitSchoolWide = async () => {
  if (!schoolWideForm.academicYear.trim()) return notify('error', '学年不能为空')
  if (!schoolWideForm.classNames.length) return notify('error', '请至少选择一个班级')
  if (!schoolWideForm.closeAt) return notify('error', '关闭时间不能为空')
  const close = new Date(schoolWideForm.closeAt)
  if (Number.isNaN(close.getTime()) || close <= new Date()) return notify('error', '关闭时间必须晚于当前时间')
  let open = null
  if (schoolWideForm.openAt) {
    open = new Date(schoolWideForm.openAt)
    if (Number.isNaN(open.getTime()) || open >= close) return notify('error', '开放时间必须早于关闭时间')
  }
  schoolWideSubmitting.value = true
  try {
    await createSchoolWidePeriods({
      academicYear: schoolWideForm.academicYear.trim(),
      term: schoolWideForm.term || '全学年',
      classNames: schoolWideForm.classNames,
      openAt: open ? open.toISOString() : null,
      closeAt: close.toISOString(),
      reminderHours: schoolWideForm.reminderHours === '' ? null : Number(schoolWideForm.reminderHours),
      openNow: false
    })
    notify('success', `已为 ${schoolWideForm.classNames.length} 个班级创建统一申报周期`)
    schoolWideModal.value = false
    await loadPeriods()
  } catch (error) {
    notifyError(error)
  } finally {
    schoolWideSubmitting.value = false
  }
}

const manuallyOpenPeriod = async (period) => {  if (!window.confirm(`立即开启「${period.academicYear} · ${period.className}」？开启后学生端立刻出现申报入口。`)) return
  try {
    await openPeriod(period.id)
    notify('success', '申报通道已开启')
    await loadPeriods()
  } catch (error) {
    notifyError(error)
  }
}

const manuallyClosePeriod = async (period) => {
  if (
    !window.confirm(
      `确认关闭「${period.academicYear} · ${period.className}」？关闭后学生侧填报、材料上传、撤回全部锁定，未提交内容保留为草稿且不可修改。`
    )
  )
    return
  try {
    await closePeriod(period.id)
    notify('success', '申报通道已关闭，已进入审核环节')
    await loadPeriods()
  } catch (error) {
    notifyError(error)
  }
}

const cancelOpenSchedule = async (period) => {
  if (!window.confirm(`取消「${period.academicYear} · ${period.className}」的预约开启？取消后只能手动开启。`)) return
  try {
    await cancelScheduledOpen(period.id)
    notify('success', '已取消预约开启')
    await loadPeriods()
  } catch (error) {
    notifyError(error)
  }
}

const openExtendModal = (period) => {
  extendPeriodRow.value = period
  extendForm.closeAt = toLocalInput(period.closeAt)
  extendModal.value = true
}

const submitExtend = async () => {
  if (!extendForm.closeAt) return notify('error', '请选择新的关闭时间')
  const close = new Date(extendForm.closeAt)
  if (Number.isNaN(close.getTime())) return notify('error', '关闭时间格式不正确')
  if (close <= new Date()) return notify('error', '新的关闭时间必须晚于当前时间')
  extendSubmitting.value = true
  try {
    await extendPeriod(extendPeriodRow.value.id, close.toISOString())
    notify('success', '截止时间已延长')
    extendModal.value = false
    await loadPeriods()
  } catch (error) {
    notifyError(error)
  } finally {
    extendSubmitting.value = false
  }
}

const viewPeriodAudit = async (period) => {
  periodAuditTarget.value = period
  periodAuditModal.value = true
  periodAuditLoading.value = true
  periodAuditRows.value = []
  try {
    periodAuditRows.value = await periodAudit(period.id)
  } catch (error) {
    notifyError(error)
  } finally {
    periodAuditLoading.value = false
  }
}

const archiveCurrentPeriod = async (period) => {
  if (!window.confirm(`确认归档「${period.academicYear} · ${period.className}」？归档后周期不可再修改。`)) return
  try {
    await archivePeriod(period.id)
    notify('success', '申报周期已归档')
    await loadPeriods()
  } catch (error) {
    notifyError(error)
  }
}

/* ========================================================
   二、学生档案
   ======================================================== */
const students = ref([])
const studentsLoading = ref(false)
const studentModal = ref(false)
const editingStudentId = ref(null)
const studentSubmitting = ref(false)
const studentForm = reactive({ userId: '', studentNumber: '', className: '', graduatedFrozen: false })

const loadStudents = async () => {
  studentsLoading.value = true
  try {
    students.value = await listStudents()
  } catch (error) {
    notifyError(error)
  } finally {
    studentsLoading.value = false
  }
}

const openStudentModal = (student = null) => {
  editingStudentId.value = student ? student.id : null
  studentForm.userId = student ? student.userId : ''
  studentForm.studentNumber = student?.studentNumber || ''
  studentForm.className = student?.className || ''
  studentForm.graduatedFrozen = student ? Boolean(student.graduatedFrozen) : false
  studentModal.value = true
}

const submitStudent = async () => {
  const userId = Number(studentForm.userId)
  if (!Number.isInteger(userId) || userId <= 0) return notify('error', 'userId 必须是正整数（关联现有用户）')
  const studentNumber = studentForm.studentNumber.trim()
  const className = studentForm.className.trim()
  if (!studentNumber) return notify('error', '学号不能为空')
  if (!className) return notify('error', '班级不能为空')

  studentSubmitting.value = true
  try {
    const payload = {
      userId,
      studentNumber,
      className,
      graduatedFrozen: Boolean(studentForm.graduatedFrozen)
    }
    if (editingStudentId.value) await updateStudent(editingStudentId.value, payload)
    else await createStudent(payload)
    notify('success', editingStudentId.value ? '学生档案已更新' : '学生档案已创建')
    studentModal.value = false
    await loadStudents()
  } catch (error) {
    notifyError(error)
  } finally {
    studentSubmitting.value = false
  }
}

/* ========================================================
   三、申报审核
   ======================================================== */
const selectedPeriodId = ref('')
const submissions = ref([])
const submissionsLoading = ref(false)
const selectedIds = ref([])
const exporting = ref(false)

const selectedPendingIds = computed(() =>
  submissions.value.filter((item) => selectedIds.value.includes(item.id) && item.status === 'PENDING').map((item) => item.id)
)

const loadSubmissions = async () => {
  if (!selectedPeriodId.value) {
    submissions.value = []
    selectedIds.value = []
    return
  }
  submissionsLoading.value = true
  try {
    submissions.value = await listSubmissions(selectedPeriodId.value)
    selectedIds.value = []
  } catch (error) {
    notifyError(error)
  } finally {
    submissionsLoading.value = false
  }
}

const ensureSubmissionPeriod = () => {
  const exists = periodOptions.value.some((period) => period.id === selectedPeriodId.value)
  if (!exists) selectedPeriodId.value = periodOptions.value[0]?.id ?? ''
}

const onPeriodChange = () => {
  loadSubmissions()
}

const openSubmissionsTab = async () => {
  if (!periods.value.length) await loadPeriods()
  ensureSubmissionPeriod()
  await loadSubmissions()
}

const exportCurrent = async () => {
  if (!selectedPeriodId.value) return notify('error', '请先选择申报周期')
  exporting.value = true
  try {
    const blob = await exportSubmissions(selectedPeriodId.value)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `evaluation-submissions-${selectedPeriodId.value}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    notify('success', '申报数据导出已开始')
  } catch (error) {
    notifyError(error)
  } finally {
    exporting.value = false
  }
}

/* ----- 单条审核弹窗 ----- */
const DUPLICATE_REASON_PREFIX = '重复申报，不予计分：'
const reviewModal = ref(null)
const reviewSubmitting = ref(false)
const reviewForm = reactive({ score: '', reason: '', duplicateOfId: '' })
const reviewMaterials = ref([])
const reviewMaterialsLoading = ref(false)

const openReview = async (kind, item) => {
  reviewForm.score = ''
  reviewForm.reason = kind === 'DUPLICATE' ? DUPLICATE_REASON_PREFIX : ''
  reviewForm.duplicateOfId = ''
  reviewModal.value = { kind, item }
  reviewMaterials.value = []
  reviewMaterialsLoading.value = true
  try {
    reviewMaterials.value = (await listMaterials(item.id)) || []
  } catch {
    reviewMaterials.value = []
  } finally {
    reviewMaterialsLoading.value = false
  }
}

const closeReview = () => {
  if (reviewSubmitting.value) return
  reviewModal.value = null
}

/** 同学生、同周期、同类别下的其他申报，供人工比对与选择保留条目。 */
const sameCategoryRecords = (item) =>
  submissions.value.filter(
    (row) => row.id !== item.id && row.studentId === item.studentId && row.category === item.category
  )
const sameCategoryCount = (item) => sameCategoryRecords(item).length + 1
const duplicateSiblings = computed(() => {
  const current = reviewModal.value?.item
  if (!current) return []
  return sameCategoryRecords(current).filter((row) => row.status !== 'DUPLICATE')
})
const materialStatusLabel = (material) =>
  material.status === 'READY' ? '已加水印' : material.status === 'FAILED' ? '水印失败' : '水印生成中'
const openMaterialPreview = (material) => {
  if (material.status && material.status !== 'READY') return
  window.open(materialPreviewUrl(material.id), '_blank', 'noopener')
}

const parseScore = (raw) => {
  const text = String(raw ?? '').trim()
  if (!SCORE_PATTERN.test(text)) return null
  return Number(text)
}

const submitReview = async () => {
  const modal = reviewModal.value
  if (!modal) return
  let payload
  if (modal.kind === 'APPROVED') {
    const score = parseScore(reviewForm.score)
    if (score === null) return notify('error', '分数格式不正确：最多 8 位整数、最多 4 位小数，可正可负')
    payload = { status: 'APPROVED', approvedScore: score, rejectionReason: null, duplicateOfId: null }
  } else {
    const reason = reviewForm.reason.trim()
    if (!reason) return notify('error', '理由为必填项')
    if (modal.kind === 'DUPLICATE' && !reason.replace(DUPLICATE_REASON_PREFIX, '').trim()) {
      return notify('error', '重复申报必须说明判定依据，系统会统一标注“重复申报，不予计分”')
    }
    payload = {
      status: modal.kind,
      approvedScore: null,
      rejectionReason: reason,
      duplicateOfId:
        modal.kind === 'DUPLICATE' && reviewForm.duplicateOfId ? Number(reviewForm.duplicateOfId) : null
    }
  }

  reviewSubmitting.value = true
  try {
    await reviewSubmission(modal.item.id, payload)
    const resultText =
      modal.kind === 'APPROVED' ? '通过' : modal.kind === 'REJECTED' ? '驳回' : '标记为重复申报'
    notify('success', `申报 #${modal.item.id} 已${resultText}`)
    reviewModal.value = null
    await loadSubmissions()
  } catch (error) {
    notifyError(error)
  } finally {
    reviewSubmitting.value = false
  }
}

/* ----- 批量通过 ----- */
const batchModal = ref(false)
const batchScore = ref('')
const batchSubmitting = ref(false)

const openBatchModal = () => {
  if (!selectedPendingIds.value.length) return notify('error', '请先勾选至少一条待审核申报')
  batchScore.value = ''
  batchModal.value = true
}

const submitBatch = async () => {
  const ids = [...selectedPendingIds.value]
  if (!ids.length) return notify('error', '请先勾选至少一条待审核申报')
  if (ids.length > 200) return notify('error', '批量审核一次最多 200 条，请减少勾选数量')
  const score = parseScore(batchScore.value)
  if (score === null) return notify('error', '分数格式不正确：最多 8 位整数、最多 4 位小数，可正可负')

  batchSubmitting.value = true
  try {
    await batchReview({ ids, review: { status: 'APPROVED', approvedScore: score, rejectionReason: null } })
    notify('success', `已批量通过 ${ids.length} 条申报`)
    batchModal.value = false
    await loadSubmissions()
  } catch (error) {
    notifyError(error)
  } finally {
    batchSubmitting.value = false
  }
}

/* ----- 审计时间线 ----- */
const auditModal = ref(false)
const auditLoading = ref(false)
const auditItems = ref([])
const auditTitle = ref('')

const openAudit = async (item) => {
  auditTitle.value = `#${item.id} ${item.title || ''}`.trim()
  auditModal.value = true
  auditLoading.value = true
  auditItems.value = []
  try {
    auditItems.value = await submissionAudit(item.id)
  } catch (error) {
    notifyError(error)
  } finally {
    auditLoading.value = false
  }
}

/* ========================================================
   四、计算任务
   ======================================================== */
const calc = reactive({ academicYear: '', classCode: '', reason: '' })
const calcReady = computed(() => Boolean(calc.academicYear && calc.classCode))
const academicYears = computed(() => [...new Set(activePeriods.value.map((period) => period.academicYear))].sort())
const classOptions = computed(() => {
  const rows = activePeriods.value.filter((period) => !calc.academicYear || period.academicYear === calc.academicYear)
  return [...new Set(rows.map((period) => period.className))].sort()
})

const preview = ref(null)
const previewLoading = ref(false)
const previewPendingTotal = computed(() =>
  (preview.value?.scopes || []).reduce((sum, scope) => sum + (scope.pendingRecords || 0), 0)
)

const tasks = ref([])
const tasksLoading = ref(false)
const notifications = ref([])
const notificationsLoading = ref(false)
const recalcBusy = ref('')

const loadPreview = async () => {
  if (!calcReady.value) {
    preview.value = null
    return
  }
  previewLoading.value = true
  try {
    preview.value = await previewRecalculate({ academicYear: calc.academicYear, classCode: calc.classCode })
  } catch (error) {
    preview.value = null
    notifyError(error)
  } finally {
    previewLoading.value = false
  }
}

const loadTasks = async () => {
  tasksLoading.value = true
  try {
    const params = {}
    if (calc.academicYear) params.academicYear = calc.academicYear
    if (calc.classCode) params.classCode = calc.classCode
    tasks.value = await listTasks(params)
  } catch (error) {
    notifyError(error)
  } finally {
    tasksLoading.value = false
  }
}

const loadNotifications = async () => {
  notificationsLoading.value = true
  try {
    notifications.value = await listNotifications()
  } catch (error) {
    notifyError(error)
  } finally {
    notificationsLoading.value = false
  }
}

const onAcademicYearChange = () => {
  if (calc.classCode && !classOptions.value.includes(calc.classCode)) calc.classCode = ''
  onCalcScopeChange()
}

const onCalcScopeChange = () => {
  preview.value = null
  if (calcReady.value) {
    loadPreview()
    loadTasks()
  } else if (calc.academicYear) {
    tasks.value = []
    loadTasks()
  } else {
    tasks.value = []
  }
}

const initCalc = () => {
  if (!calc.academicYear && academicYears.value.length) calc.academicYear = academicYears.value[0]
  if (!calc.classCode && calc.academicYear) calc.classCode = classOptions.value[0] || ''
  if (calcReady.value) {
    loadPreview()
    loadTasks()
  }
}

const runRecalculate = async (type) => {
  if (!calcReady.value) return notify('error', '请先选择学年与班级')
  const label = type === 'FULL' ? '全量重算' : '增量重算'
  const affected = preview.value?.affectedStudents
  const risk = preview.value?.risk || '将覆盖当前结果并生成新快照版本，历史版本保留可追溯'
  const reason = calc.reason.trim()
  const confirmed = window.confirm(
    `${label}：${calc.academicYear} / ${calc.classCode}\n` +
      `预计影响人数：${affected ?? '未获取（建议先加载预估）'}\n` +
      `${risk}\n` +
      `${reason ? `\n原因：${reason}` : '\n未填写原因'}\n\n确认提交重算任务？`
  )
  if (!confirmed) return

  recalcBusy.value = type
  try {
    await recalculate({
      academicYear: calc.academicYear,
      classCode: calc.classCode,
      type,
      confirmed: true,
      reason: reason || undefined
    })
    notify('success', `${label}任务已入队，请关注下方任务状态`)
    await loadTasks()
    await loadPreview()
    await loadNotifications()
  } catch (error) {
    notifyError(error)
  } finally {
    recalcBusy.value = ''
  }
}

const retryCurrentTask = async (task) => {
  if (!window.confirm(`确认重试计算任务 #${task.id}？重试会重新入队并增加尝试次数。`)) return
  try {
    await retryTask(task.id)
    notify('success', `任务 #${task.id} 已重新入队`)
    await loadTasks()
  } catch (error) {
    notifyError(error)
  }
}

/* ========================================================
   五、水印设置
   ======================================================== */
const WATERMARK_POSITIONS = [
  { value: 'TILE', label: '整页斜向平铺' },
  { value: 'CENTER', label: '页面居中' },
  { value: 'TOP_LEFT', label: '左上角' },
  { value: 'TOP_RIGHT', label: '右上角' },
  { value: 'BOTTOM_LEFT', label: '左下角' },
  { value: 'BOTTOM_RIGHT', label: '右下角' }
]
const watermarkLoading = ref(false)
const watermarkSaving = ref(false)
const watermarkForm = reactive({
  position: 'TILE',
  opacity: 18,
  fontSize: 28,
  angle: -30,
  color: '#C81E1E',
  tileGap: 48,
  extraText: '仅供本学年综测审核使用'
})

const loadWatermark = async () => {
  watermarkLoading.value = true
  try {
    const style = (await getWatermarkStyle()) || {}
    watermarkForm.position = style.position || 'TILE'
    watermarkForm.opacity = style.opacity ?? 18
    watermarkForm.fontSize = style.fontSize ?? 28
    watermarkForm.angle = style.angle ?? -30
    watermarkForm.color = style.color || '#C81E1E'
    watermarkForm.tileGap = style.tileGap ?? 48
    watermarkForm.extraText = style.extraText || ''
  } catch (error) {
    notifyError(error)
  } finally {
    watermarkLoading.value = false
  }
}

const submitWatermark = async () => {
  watermarkSaving.value = true
  try {
    await updateWatermarkStyle({
      position: watermarkForm.position,
      opacity: Number(watermarkForm.opacity),
      fontSize: Number(watermarkForm.fontSize),
      angle: Number(watermarkForm.angle),
      color: watermarkForm.color,
      tileGap: Number(watermarkForm.tileGap),
      extraText: watermarkForm.extraText.trim()
    })
    notify('success', '水印样式已保存，新上传材料立即生效；已归档材料保持原水印。')
    await loadWatermark()
  } catch (error) {
    notifyError(error)
  } finally {
    watermarkSaving.value = false
  }
}

const watermarkPreviewStyle = computed(() => ({
  color: watermarkForm.color,
  opacity: Math.max(0.05, Math.min(0.6, Number(watermarkForm.opacity) / 100)),
  transform: `rotate(${Number(watermarkForm.angle) || 0}deg)`,
  fontSize: `${Math.max(10, Math.round(Number(watermarkForm.fontSize) * 0.55))}px`
}))

/* ========================================================
   生命周期
   ======================================================== */
const switchTab = (key) => {
  tab.value = key
  if (key === 'grades') return
  if (key === 'periods') loadPeriods()
  else if (key === 'students') loadStudents()
  else if (key === 'submissions') openSubmissionsTab()
  else if (key === 'watermark') loadWatermark()
  else {
    initCalc()
    loadNotifications()
  }
}

const refreshCurrent = () => {
  if (tab.value === 'grades') gradePanelKey.value += 1
  else if (tab.value === 'periods') loadPeriods()
  else if (tab.value === 'students') loadStudents()
  else if (tab.value === 'submissions') loadSubmissions()
  else if (tab.value === 'watermark') loadWatermark()
  else {
    initCalc()
    loadNotifications()
  }
}

/** 成绩确认后，带着学年/班级/学期直接进入建周期弹窗。 */
const onCreatePeriodFromGrade = (payload) => {
  tab.value = 'periods'
  openPeriodModal()
  periodForm.academicYear = payload?.academicYear || ''
  periodForm.className = payload?.className || ''
  periodForm.term = payload?.term || '全学年'
  loadPeriods()
}

onMounted(() => {
  loadPeriods()
  loadStudents()
  loadNotifications()
})
</script>

<template>
  <div class="eval">
    <div class="eval__head">
      <div>
        <h2>综测管理</h2>
        <p class="text-3 text-sm">成绩导入、申报周期、学生档案、申报审核与计算任务统一管理（管理员）</p>
      </div>
      <button class="btn btn--outline btn--sm" @click="refreshCurrent">刷新当前分区</button>
    </div>

    <p
      v-if="notice.text"
      class="eval__notice"
      :class="notice.type === 'error' ? 'eval__notice--error' : 'eval__notice--success'"
    >
      <LIcon :name="notice.type === 'error' ? 'CircleDashed' : 'CircleCheck'" :size="15" />
      <span class="eval__notice-text">{{ notice.text }}</span>
      <button class="btn btn--ghost btn--sm eval__notice-close" @click="notice.text = ''">×</button>
    </p>

    <div class="segmented eval__tabs">
      <button
        v-for="item in tabs"
        :key="item.key"
        class="segmented__item"
        :class="{ 'is-active': tab === item.key }"
        @click="switchTab(item.key)"
      >
        <LIcon :name="item.icon" :size="15" />
        {{ item.label }}
      </button>
    </div>

    <!-- ================= 0. 成绩导入（建周期前） ================= -->
    <GradeImportPanel
      v-if="tab === 'grades'"
      :key="gradePanelKey"
      @create-period="onCreatePeriodFromGrade"
    />

    <!-- ================= 1. 申报周期 ================= -->
    <section v-if="tab === 'periods'" class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="CalendarDays" :size="17" /> 申报周期</h3>
        <div class="eval__actions">
          <button class="btn btn--outline btn--sm" @click="loadPeriods">刷新</button>
          <button class="btn btn--outline btn--sm" @click="openSchoolWideModal">
            <LIcon name="Building2" :size="15" /> 全校统一
          </button>
          <button class="btn btn--primary btn--sm" @click="openPeriodModal()">
            <LIcon name="Plus" :size="15" /> 新建周期
          </button>
        </div>
      </header>

      <div v-if="periodsLoading" class="eval__state">加载中…</div>
      <div v-else-if="!periods.length" class="eval__empty">
        <EmptyState
          icon="CalendarDays"
          title="暂无申报周期"
          hint="点击右上角「新建周期」创建第一个学期申报窗口。"
        />
      </div>
      <div v-else class="eval__table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>学年</th>
              <th>学期</th>
              <th>班级</th>
              <th>状态</th>
              <th>预约开启</th>
              <th>截止时间</th>
              <th>临期提醒</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="period in periods" :key="period.id">
              <td class="fw-6">{{ period.academicYear }}</td>
              <td class="text-3 text-xs">{{ period.term || '全学年' }}</td>
              <td>{{ period.className }}</td>
              <td>
                <span class="badge" :class="periodStatusOf(period).cls">
                  {{ periodStatusOf(period).label }}
                </span>
              </td>
              <td class="text-3 text-xs">
                <template v-if="period.openAt">{{ formatDateTime(period.openAt) }}</template>
                <template v-else>仅手动开启</template>
                <span v-if="period.openedAt && period.status === 'OPEN'" class="text-3">
                  <br />实际 {{ formatDateTime(period.openedAt) }}
                </span>
              </td>
              <td class="text-3 text-xs">{{ formatDateTime(period.closeAt) }}</td>
              <td class="text-3 text-xs">
                {{ reminderLabel(period.reminderHours) }}
                <span v-if="period.reminderSentAt" class="badge badge--info">已提醒</span>
              </td>
              <td>
                <div class="eval__actions">
                  <button
                    v-if="period.status === 'NOT_OPENED' && !period.archived"
                    class="btn btn--primary btn--sm"
                    @click="manuallyOpenPeriod(period)"
                  >
                    <LIcon name="Play" :size="14" /> 开启
                  </button>
                  <button
                    v-if="period.status === 'OPEN' && !period.archived"
                    class="btn btn--outline btn--sm"
                    @click="manuallyClosePeriod(period)"
                  >
                    <LIcon name="Square" :size="14" /> 关闭
                  </button>
                  <button
                    v-if="period.status === 'OPEN' && !period.archived"
                    class="btn btn--outline btn--sm"
                    @click="openExtendModal(period)"
                  >
                    延期
                  </button>
                  <button
                    v-if="period.openAt && period.status === 'NOT_OPENED' && !period.archived"
                    class="btn btn--ghost btn--sm"
                    @click="cancelOpenSchedule(period)"
                  >
                    取消预约
                  </button>
                  <button
                    v-if="period.status !== 'CLOSED' && !period.archived"
                    class="btn btn--outline btn--sm"
                    @click="openPeriodModal(period)"
                  >
                    <LIcon name="SquarePen" :size="14" /> 编辑
                  </button>
                  <button class="btn btn--ghost btn--sm" @click="viewPeriodAudit(period)">
                    <LIcon name="History" :size="14" /> 审计
                  </button>
                  <button
                    v-if="!period.archived"
                    class="btn btn--ghost btn--sm eval__danger"
                    @click="archiveCurrentPeriod(period)"
                  >
                    <LIcon name="Lock" :size="14" /> 归档
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- ================= 2. 学生档案 ================= -->
    <section v-if="tab === 'students'" class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="GraduationCap" :size="17" /> 学生档案</h3>
        <div class="eval__actions">
          <button class="btn btn--outline btn--sm" @click="loadStudents">刷新</button>
          <button class="btn btn--primary btn--sm" @click="openStudentModal()">
            <LIcon name="Plus" :size="15" /> 新建学生
          </button>
        </div>
      </header>

      <div v-if="studentsLoading" class="eval__state">加载中…</div>
      <div v-else-if="!students.length" class="eval__empty">
        <EmptyState
          icon="GraduationCap"
          title="暂无学生档案"
          hint="综测学生需先关联现有用户（userId），再补充学号与班级。"
        />
      </div>
      <div v-else class="eval__table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>ID</th>
              <th>userId</th>
              <th>学号</th>
              <th>班级</th>
              <th>毕业冻结</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="student in students" :key="student.id">
              <td>{{ student.id }}</td>
              <td>{{ student.userId }}</td>
              <td class="fw-6">{{ student.studentNumber }}</td>
              <td>{{ student.className || '—' }}</td>
              <td>
                <span class="badge" :class="student.graduatedFrozen ? 'badge--danger' : 'badge--success'">
                  {{ student.graduatedFrozen ? '已冻结' : '正常' }}
                </span>
              </td>
              <td>
                <button
                  class="btn btn--outline btn--sm"
                  :disabled="student.graduatedFrozen"
                  :title="student.graduatedFrozen ? '毕业冻结学生不可修改' : '编辑学生档案'"
                  @click="openStudentModal(student)"
                >
                  <LIcon name="SquarePen" :size="14" /> 编辑
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- ================= 3. 申报审核 ================= -->
    <section v-if="tab === 'submissions'" class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="ClipboardList" :size="17" /> 申报审核</h3>
        <div class="eval__actions">
          <select v-model="selectedPeriodId" class="select" @change="onPeriodChange">
            <option value="">选择申报周期</option>
            <option v-for="period in periodOptions" :key="period.id" :value="period.id">
              {{ period.academicYear }} · {{ period.className }}
            </option>
          </select>
          <button class="btn btn--outline btn--sm" :disabled="!selectedPeriodId" @click="loadSubmissions">刷新</button>
          <button class="btn btn--outline btn--sm" :disabled="!selectedPeriodId || exporting" @click="exportCurrent">
            {{ exporting ? '导出中…' : '导出 CSV' }}
          </button>
          <button class="btn btn--primary btn--sm" :disabled="!selectedPendingIds.length" @click="openBatchModal">
            批量通过（{{ selectedPendingIds.length }}）
          </button>
        </div>
      </header>

      <div v-if="!selectedPeriodId" class="eval__empty">
        <EmptyState
          icon="ClipboardList"
          title="请选择申报周期"
          hint="选择上方的申报周期后，将展示该周期下的全部申报记录。"
        />
      </div>
      <div v-else-if="submissionsLoading" class="eval__state">加载中…</div>
      <div v-else-if="!submissions.length" class="eval__empty">
        <EmptyState icon="ClipboardList" title="该周期暂无申报" hint="学生提交申报后会出现在此列表。" />
      </div>
      <div v-else class="eval__table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th class="eval__check-col"></th>
              <th>ID</th>
              <th>学生ID</th>
              <th>类别</th>
              <th>标题</th>
              <th>状态</th>
              <th>审核分数</th>
              <th>更新时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in submissions" :key="item.id">
              <td>
                <input
                  v-if="item.status === 'PENDING'"
                  v-model="selectedIds"
                  type="checkbox"
                  :value="item.id"
                />
              </td>
              <td>{{ item.id }}</td>
              <td>{{ item.studentId }}</td>
              <td>{{ categoryLabel(item.category) }}</td>
              <td class="eval__title">
                {{ item.title }}
                <span
                  v-if="sameCategoryCount(item) > 1"
                  class="badge badge--warning"
                  title="同学生、同周期、同类别下存在多条申报，请逐条比对是否重复"
                >
                  同类别 {{ sameCategoryCount(item) }} 条
                </span>
              </td>
              <td>
                <span class="badge" :class="reviewStatusOf(item.status).cls">
                  {{ reviewStatusOf(item.status).label }}
                </span>
                <span v-if="item.status === 'DUPLICATE' && item.duplicateOfId" class="text-3 text-xs eval__retained">
                  保留 #{{ item.duplicateOfId }}
                </span>
              </td>
              <td class="fw-6">{{ item.approvedScore === null || item.approvedScore === undefined ? '—' : item.approvedScore }}</td>
              <td class="text-3 text-xs">{{ formatDateTime(item.updatedAt) }}</td>
              <td class="eval__actions">
                <button class="btn btn--primary btn--sm" @click="openReview('APPROVED', item)">通过</button>
                <button class="btn btn--outline btn--sm eval__danger" @click="openReview('REJECTED', item)">驳回</button>
                <button class="btn btn--ghost btn--sm" @click="openReview('DUPLICATE', item)">标记重复</button>
                <button class="btn btn--ghost btn--sm" @click="openAudit(item)">
                  <LIcon name="Eye" :size="14" /> 审计
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- ================= 4. 计算任务 ================= -->
    <section v-if="tab === 'calc'" class="eval__stack">
      <div class="card">
        <header class="card__header">
          <h3 class="card__title"><LIcon name="BarChart3" :size="17" /> 重算范围与预估</h3>
          <button class="btn btn--outline btn--sm" :disabled="!calcReady || previewLoading" @click="loadPreview">
            {{ previewLoading ? '加载中…' : '重新加载预估' }}
          </button>
        </header>

        <div class="card__body eval__calc-form">
          <label class="eval__field">
            <span class="text-3 text-xs">学年</span>
            <select v-model="calc.academicYear" class="select" @change="onAcademicYearChange">
              <option value="">选择学年</option>
              <option v-for="year in academicYears" :key="year" :value="year">{{ year }}</option>
            </select>
          </label>
          <label class="eval__field">
            <span class="text-3 text-xs">班级</span>
            <select v-model="calc.classCode" class="select" @change="onCalcScopeChange">
              <option value="">选择班级</option>
              <option v-for="className in classOptions" :key="className" :value="className">{{ className }}</option>
            </select>
          </label>
          <label class="eval__field eval__field--wide">
            <span class="text-3 text-xs">重算原因（可选，便于审计追溯）</span>
            <input v-model="calc.reason" class="input" maxlength="500" placeholder="如：公示前复核 / 期末统一重算" />
          </label>
        </div>

        <div class="eval__preview">
          <div v-if="previewLoading" class="eval__state">预估信息加载中…</div>
          <template v-else-if="preview">
            <div class="eval__stats">
              <div class="eval__stat">
                <span class="text-3 text-xs">预计影响人数</span>
                <b>{{ preview.affectedStudents ?? '—' }}</b>
              </div>
              <div class="eval__stat">
                <span class="text-3 text-xs">涉及范围</span>
                <b>{{ (preview.scopes || []).length }} 个班级</b>
              </div>
              <div class="eval__stat">
                <span class="text-3 text-xs">待审残留</span>
                <b>{{ previewPendingTotal }}</b>
              </div>
            </div>
            <p class="eval__risk">
              <LIcon name="CircleDashed" :size="14" />
              <span>{{ preview.risk || '—' }}</span>
            </p>
            <div class="eval__table-wrap">
              <table class="table">
                <thead>
                  <tr>
                    <th>学年</th>
                    <th>班级</th>
                    <th>学生数</th>
                    <th>参评人数</th>
                    <th>冻结人数</th>
                    <th>待审残留</th>
                    <th>当前版本</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="scope in preview.scopes || []" :key="`${scope.academicYear}-${scope.classCode}`">
                    <td>{{ scope.academicYear }}</td>
                    <td>{{ scope.classCode }}</td>
                    <td>{{ scope.students }}</td>
                    <td>{{ scope.participating }}</td>
                    <td>{{ scope.frozen }}</td>
                    <td>{{ scope.pendingRecords }}</td>
                    <td class="text-3 text-xs">{{ scope.currentGeneration || '—' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="eval__calc-actions">
              <button class="btn btn--primary" :disabled="!calcReady || !!recalcBusy" @click="runRecalculate('FULL')">
                <LIcon name="ListTodo" :size="15" />
                {{ recalcBusy === 'FULL' ? '提交中…' : '全量重算' }}
              </button>
              <button
                class="btn btn--outline"
                :disabled="!calcReady || !!recalcBusy"
                @click="runRecalculate('INCREMENTAL_PREVIEW')"
              >
                {{ recalcBusy === 'INCREMENTAL_PREVIEW' ? '提交中…' : '增量重算' }}
              </button>
            </div>
          </template>
          <div v-else class="eval__state">
            选择学年与班级后自动加载预估信息；全量重算会覆盖当前公示结果并生成新快照版本。
          </div>
        </div>
      </div>

      <div class="card">
        <header class="card__header">
          <h3 class="card__title"><LIcon name="ListTodo" :size="17" /> 计算任务</h3>
          <button class="btn btn--outline btn--sm" :disabled="!calc.academicYear" @click="loadTasks">刷新</button>
        </header>
        <div v-if="tasksLoading" class="eval__state">加载中…</div>
        <div v-else-if="!tasks.length" class="eval__empty">
          <EmptyState icon="ListTodo" title="暂无计算任务" hint="发起重算后，任务的排队与执行状态会在此显示。" />
        </div>
        <div v-else class="eval__table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>ID</th>
                <th>类型</th>
                <th>状态</th>
                <th>尝试次数</th>
                <th>计划时间</th>
                <th>原因</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="task in tasks" :key="task.id">
                <td>{{ task.id }}</td>
                <td>{{ taskTypeLabel(task.type) }}</td>
                <td>
                  <span class="badge" :class="taskStatusOf(task.status).cls">{{ taskStatusOf(task.status).label }}</span>
                </td>
                <td>{{ task.attempt ?? 0 }}</td>
                <td class="text-3 text-xs">{{ formatDateTime(task.scheduledAt) }}</td>
                <td class="text-3 text-xs">{{ task.reason || '—' }}</td>
                <td>
                  <button
                    v-if="task.status === 'FAILED' || task.status === 'BLOCKED'"
                    class="btn btn--outline btn--sm"
                    @click="retryCurrentTask(task)"
                  >
                    重试
                  </button>
                  <span v-else class="text-3 text-xs">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <header class="card__header">
          <h3 class="card__title"><LIcon name="Bell" :size="17" /> 异常通知</h3>
          <button class="btn btn--outline btn--sm" @click="loadNotifications">刷新</button>
        </header>
        <div v-if="notificationsLoading" class="eval__state">加载中…</div>
        <div v-else-if="!notifications.length" class="eval__empty">
          <EmptyState icon="Bell" title="暂无异常通知" hint="计算失败、阻断等管理员通知会在此汇总。" />
        </div>
        <ul v-else class="eval__notices">
          <li v-for="log in notifications" :key="log.id" class="eval__notice-item">
            <span class="badge" :class="notificationBadge(log.kind)">{{ log.kind }}</span>
            <div class="eval__notice-main">
              <p class="text-sm">{{ log.message || '—' }}</p>
              <p class="text-3 text-xs">
                范围：{{ log.scopeKey || '—' }} · 尝试 {{ log.attempt ?? 0 }} 次 · {{ formatDateTime(log.createdAt) }}
              </p>
            </div>
          </li>
        </ul>
      </div>
    </section>

    <!-- ================= 5. 水印设置 ================= -->
    <section v-if="tab === 'watermark'" class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="Stamp" :size="17" /> 材料水印</h3>
        <div class="eval__actions">
          <button class="btn btn--outline btn--sm" @click="loadWatermark">刷新</button>
          <button class="btn btn--primary btn--sm" :disabled="watermarkSaving" @click="submitWatermark">
            <LIcon name="Save" :size="15" /> {{ watermarkSaving ? '保存中…' : '保存样式' }}
          </button>
        </div>
      </header>

      <p class="text-3 text-sm eval__watermark-desc">
        学生上传图片/PDF 后由服务器自动叠加水印，不需要人工处理；水印内容固定包含姓名、学号、班级、学年学期与秒级提交时间。
        学生不可关闭或修改，审核、预览、下载一律使用带水印副本。
      </p>

      <div v-if="watermarkLoading" class="eval__state">加载中…</div>
      <div v-else class="eval__watermark">
        <div class="eval__watermark-form">
          <div class="eval__form-grid">
            <label class="eval__field">
              <span class="text-3 text-xs">水印位置</span>
              <select v-model="watermarkForm.position" class="select">
                <option v-for="item in WATERMARK_POSITIONS" :key="item.value" :value="item.value">
                  {{ item.label }}
                </option>
              </select>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">不透明度（5%–60%）</span>
              <div class="eval__range">
                <input v-model.number="watermarkForm.opacity" type="range" min="5" max="60" step="1" />
                <b>{{ watermarkForm.opacity }}%</b>
              </div>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">字号（8–72）</span>
              <input v-model.number="watermarkForm.fontSize" class="input" type="number" min="8" max="72" />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">平铺角度（-90°–90°）</span>
              <input v-model.number="watermarkForm.angle" class="input" type="number" min="-90" max="90" />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">平铺间距（0–400）</span>
              <input v-model.number="watermarkForm.tileGap" class="input" type="number" min="0" max="400" />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">水印颜色</span>
              <input v-model="watermarkForm.color" class="input eval__color" type="color" />
            </label>
          </div>
          <label class="eval__field">
            <span class="text-3 text-xs">附加说明（可留空，最多 128 字）</span>
            <input
              v-model="watermarkForm.extraText"
              class="input"
              maxlength="128"
              placeholder="如：仅供本学年综测审核使用"
            />
          </label>
          <p class="text-3 text-xs">
            字号与间距以 1000px 短边为基准，服务端会按实际图片尺寸/PDF 页面等比换算；修改只影响之后上传的材料。
          </p>
        </div>

        <div class="eval__watermark-preview">
          <div class="eval__watermark-sample">
            <div class="eval__watermark-mark" :style="watermarkPreviewStyle">
              <span>张伟 20260001</span>
              <span>软件工程2026级1班</span>
              <span>2026-2027 · 全学年 综测材料</span>
              <span>提交时间 2026-11-30 09:40:34</span>
              <span v-if="watermarkForm.extraText">{{ watermarkForm.extraText }}</span>
            </div>
          </div>
          <p class="text-3 text-xs">
            预览为近似效果，仅用于确认颜色、角度与透明度；实际水印在服务端 Python 水印模块生成并固化。
          </p>
        </div>
      </div>
    </section>

    <!-- ================= 周期弹窗 ================= -->
    <div v-if="periodModal" class="eval__mask" @click.self="periodModal = false">
      <div class="card eval__modal">
        <div class="eval__modal-head">
          <b>{{ editingPeriodId ? '编辑申报周期' : '新建申报周期' }}</b>
          <button class="btn btn--ghost btn--sm" @click="periodModal = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <div class="eval__form-grid">
            <label class="eval__field">
              <span class="text-3 text-xs">学年 *</span>
              <input
                v-model="periodForm.academicYear"
                class="input"
                :disabled="Boolean(editingPeriodId)"
                placeholder="如 2026-2027"
              />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">学期口径</span>
              <select v-model="periodForm.term" class="select">
                <option value="全学年">全学年</option>
                <option value="第一学期">第一学期</option>
                <option value="第二学期">第二学期</option>
              </select>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">班级 *</span>
              <input
                v-model="periodForm.className"
                class="input"
                :disabled="Boolean(editingPeriodId)"
                placeholder="如 计算机2301"
              />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">预约开放时间</span>
              <input
                v-model="periodForm.openAt"
                class="input"
                type="datetime-local"
                :disabled="editingPeriod?.status === 'OPEN'"
              />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">关闭时间 *</span>
              <input v-model="periodForm.closeAt" class="input" type="datetime-local" />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">临期提醒</span>
              <select v-model="periodForm.reminderHours" class="select">
                <option value="">不提醒</option>
                <option value="2">截止前 2 小时</option>
                <option value="24">截止前 24 小时</option>
                <option value="48">截止前 2 天</option>
                <option value="72">截止前 3 天</option>
              </select>
            </label>
          </div>
          <p v-if="editingPeriodId" class="text-3 text-xs">学年与班级创建后不可修改；开放中的周期只能调整截止时间与提醒。</p>
          <p class="text-3 text-xs">
            开放时间留空则仅支持手动开启；预约开启前可修改或取消预约。关闭时间到达后系统自动关闭并进入审核。
          </p>
          <label v-if="!editingPeriodId" class="eval__check">
            <input v-model="periodForm.openNow" type="checkbox" /> 创建后立即开启申报通道
          </label>
          <p class="text-3 text-xs">提交时会把本地时间转换为 ISO 字符串（后端 Instant）发送。</p>
          <div class="eval__modal-actions">
            <button class="btn btn--outline btn--sm" @click="periodModal = false">取消</button>
            <button class="btn btn--primary btn--sm" :disabled="periodSubmitting" @click="submitPeriod">
              {{ periodSubmitting ? '保存中…' : '保存' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ================= 全校统一创建弹窗 ================= -->
    <div v-if="schoolWideModal" class="eval__mask" @click.self="schoolWideModal = false">
      <div class="card eval__modal">
        <div class="eval__modal-head">
          <b>全校统一创建申报周期</b>
          <button class="btn btn--ghost btn--sm" @click="schoolWideModal = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <p class="text-3 text-xs">为在册学生涉及的每个班级生成同一套时间与提醒设置，后续仍可按班级单独开启、关闭或延期。</p>
          <label class="eval__field">
            <span class="text-3 text-xs">学年 *</span>
            <input v-model="schoolWideForm.academicYear" class="input" placeholder="如 2026-2027" />
          </label>
          <label class="eval__field">
            <span class="text-3 text-xs">学期口径</span>
            <select v-model="schoolWideForm.term" class="select">
              <option value="全学年">全学年</option>
              <option value="第一学期">第一学期</option>
              <option value="第二学期">第二学期</option>
            </select>
          </label>
          <div class="eval__field">
            <div class="eval__class-head">
              <span class="text-3 text-xs">班级 *（已选 {{ schoolWideForm.classNames.length }} / {{ schoolClassOptions.length }}）</span>
              <button class="btn btn--ghost btn--sm" type="button" :disabled="classesLoading" @click="toggleAllClasses">
                {{ schoolWideForm.classNames.length === schoolClassOptions.length ? '全不选' : '全选' }}
              </button>
            </div>
            <div v-if="classesLoading" class="eval__state">加载班级中…</div>
            <div v-else-if="!schoolClassOptions.length" class="text-3 text-xs">暂无学生档案，无法确定班级。</div>
            <div v-else class="eval__class-list">
              <label v-for="name in schoolClassOptions" :key="name" class="eval__check">
                <input v-model="schoolWideForm.classNames" type="checkbox" :value="name" /> {{ name }}
              </label>
            </div>
          </div>
          <div class="eval__form-grid">
            <label class="eval__field">
              <span class="text-3 text-xs">预约开放时间</span>
              <input v-model="schoolWideForm.openAt" class="input" type="datetime-local" />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">关闭时间 *</span>
              <input v-model="schoolWideForm.closeAt" class="input" type="datetime-local" />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">临期提醒</span>
              <select v-model="schoolWideForm.reminderHours" class="select">
                <option value="">不提醒</option>
                <option value="2">截止前 2 小时</option>
                <option value="24">截止前 24 小时</option>
                <option value="48">截止前 2 天</option>
                <option value="72">截止前 3 天</option>
              </select>
            </label>
          </div>
          <p class="text-3 text-xs">开放时间留空则各班周期均只能手动开启；创建后可在列表中逐班开启。</p>
          <div class="eval__modal-actions">
            <button class="btn btn--outline btn--sm" @click="schoolWideModal = false">取消</button>
            <button class="btn btn--primary btn--sm" :disabled="schoolWideSubmitting" @click="submitSchoolWide">
              {{ schoolWideSubmitting ? '创建中…' : '批量创建' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ================= 延期弹窗 ================= -->
    <div v-if="extendModal" class="eval__mask" @click.self="extendModal = false">
      <div class="card eval__modal">
        <div class="eval__modal-head">
          <b>延长截止时间</b>
          <button class="btn btn--ghost btn--sm" @click="extendModal = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <p class="text-3 text-sm">
            {{ extendPeriodRow?.academicYear }} · {{ extendPeriodRow?.className }}，当前截止
            {{ formatDateTime(extendPeriodRow?.closeAt) }}
          </p>
          <label class="eval__field">
            <span class="text-3 text-xs">新的关闭时间 *</span>
            <input v-model="extendForm.closeAt" class="input" type="datetime-local" />
          </label>
          <p class="text-3 text-xs">延期会记录操作人、操作时间与前后截止时间，学生端即时生效。</p>
          <div class="eval__modal-actions">
            <button class="btn btn--outline btn--sm" @click="extendModal = false">取消</button>
            <button class="btn btn--primary btn--sm" :disabled="extendSubmitting" @click="submitExtend">
              {{ extendSubmitting ? '保存中…' : '确认延期' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ================= 周期审计弹窗 ================= -->
    <div v-if="periodAuditModal" class="eval__mask" @click.self="periodAuditModal = false">
      <div class="card eval__modal eval__modal--wide">
        <div class="eval__modal-head">
          <b>申报周期审计 · {{ periodAuditTarget?.academicYear }} · {{ periodAuditTarget?.className }}</b>
          <button class="btn btn--ghost btn--sm" @click="periodAuditModal = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <div v-if="periodAuditLoading" class="eval__state">加载中…</div>
          <EmptyState
            v-else-if="!periodAuditRows.length"
            icon="History"
            title="暂无审计记录"
            hint="手动开启、关闭、延期等操作会自动记录。"
          />
          <div v-else class="eval__table-wrap">
            <table class="table">
              <thead>
                <tr><th>时间</th><th>操作人</th><th>动作</th><th>前后状态</th></tr>
              </thead>
              <tbody>
                <tr v-for="row in periodAuditRows" :key="row.id">
                  <td class="text-xs text-3">{{ formatDateTime(row.createdAt) }}</td>
                  <td>{{ row.actorName || row.actorAccount || '系统任务' }}</td>
                  <td><span class="badge badge--info">{{ PERIOD_ACTION_LABELS[row.action] || row.action }}</span></td>
                  <td class="text-xs text-3">{{ row.detail || '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- ================= 学生弹窗 ================= -->
    <div v-if="studentModal" class="eval__mask" @click.self="studentModal = false">
      <div class="card eval__modal">
        <div class="eval__modal-head">
          <b>{{ editingStudentId ? '编辑学生档案' : '新建学生档案' }}</b>
          <button class="btn btn--ghost btn--sm" @click="studentModal = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <div class="eval__form-grid">
            <label class="eval__field">
              <span class="text-3 text-xs">userId *（关联现有用户）</span>
              <input
                v-model="studentForm.userId"
                class="input"
                type="number"
                min="1"
                step="1"
                :disabled="Boolean(editingStudentId)"
                placeholder="如 12"
              />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">学号 *</span>
              <input v-model="studentForm.studentNumber" class="input" placeholder="如 2023010101" />
            </label>
            <label class="eval__field eval__field--wide">
              <span class="text-3 text-xs">班级 *</span>
              <input v-model="studentForm.className" class="input" placeholder="如 计算机2301" />
            </label>
          </div>
          <p v-if="editingStudentId" class="text-3 text-xs">学生关联用户不可更换。</p>
          <label class="eval__check">
            <input v-model="studentForm.graduatedFrozen" type="checkbox" /> 毕业冻结（冻结后排除后续计算，且不可修改）
          </label>
          <div class="eval__modal-actions">
            <button class="btn btn--outline btn--sm" @click="studentModal = false">取消</button>
            <button class="btn btn--primary btn--sm" :disabled="studentSubmitting" @click="submitStudent">
              {{ studentSubmitting ? '保存中…' : '保存' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ================= 审核弹窗 ================= -->
    <div v-if="reviewModal" class="eval__mask" @click.self="closeReview">
      <div class="card eval__modal">
        <div class="eval__modal-head">
          <b>{{ REVIEW_KIND_TITLE[reviewModal.kind] }} · 申报 #{{ reviewModal.item.id }}</b>
          <button class="btn btn--ghost btn--sm" @click="closeReview">关闭</button>
        </div>
        <div class="eval__modal-body">
          <div class="eval__review-summary">
            <p class="text-3 text-xs">
              {{ categoryLabel(reviewModal.item.category) }} · {{ reviewModal.item.title }} ·
              {{ reviewStatusOf(reviewModal.item.status).label }} · 更新于
              {{ formatDateTime(reviewModal.item.updatedAt) }}
            </p>
            <p v-if="reviewModal.item.description" class="text-sm eval__review-desc">
              {{ reviewModal.item.description }}
            </p>
          </div>

          <div v-if="sameCategoryCount(reviewModal.item) > 1" class="eval__duplicate-tip">
            <LIcon name="TriangleAlert" :size="15" />
            <span>
              同学生、同类别下还有 {{ sameCategoryCount(reviewModal.item) - 1 }}
              条申报，请先比对申报内容、证明材料与获奖信息；认定重复时标记“重复申报，不予计分”，并选择应保留的条目。
            </span>
          </div>

          <div class="eval__review-materials">
            <b class="text-xs">证明材料（点击预览带水印副本）</b>
            <div v-if="reviewMaterialsLoading" class="text-3 text-xs">加载中…</div>
            <p v-else-if="!reviewMaterials.length" class="text-3 text-xs">暂无证明材料</p>
            <ul v-else>
              <li v-for="material in reviewMaterials" :key="material.id">
                <button
                  type="button"
                  class="eval__material-link"
                  :disabled="material.status && material.status !== 'READY'"
                  :title="material.failureReason || materialStatusLabel(material)"
                  @click="openMaterialPreview(material)"
                >
                  <LIcon name="Paperclip" :size="13" />
                  {{ material.filename || `材料 #${material.id}` }}
                </button>
                <span
                  class="badge"
                  :class="
                    material.status === 'READY'
                      ? 'badge--success'
                      : material.status === 'FAILED'
                        ? 'badge--danger'
                        : 'badge--warning'
                  "
                >
                  {{ materialStatusLabel(material) }}
                </span>
                <span
                  v-if="material.duplicateSubmissionId"
                  class="badge badge--warning"
                  :title="`与申报 #${material.duplicateSubmissionId} 的材料 #${material.duplicateMaterialId} 图像相似`"
                >
                  跨申报相似 {{ ((material.duplicateSimilarity || 0) * 100).toFixed(0) }}% · 申报 #{{
                    material.duplicateSubmissionId
                  }}
                </span>
                <span v-if="material.failureReason" class="text-3 text-xs">{{ material.failureReason }}</span>
              </li>
            </ul>
          </div>

          <label v-if="reviewModal.kind === 'APPROVED'" class="eval__field">
            <span class="text-3 text-xs">审核分数 *（可正负，最多 8 位整数 + 4 位小数）</span>
            <input v-model="reviewForm.score" class="input" inputmode="decimal" placeholder="如 1.5 / -0.25" />
          </label>
          <template v-else>
            <label class="eval__field">
              <span class="text-3 text-xs">
                {{
                  reviewModal.kind === 'DUPLICATE'
                    ? '判定依据 *（保存后统一标注“重复申报，不予计分”）'
                    : '理由 *'
                }}
              </span>
              <textarea
                v-model="reviewForm.reason"
                class="input eval__textarea"
                rows="3"
                maxlength="1000"
                :placeholder="
                  reviewModal.kind === 'DUPLICATE'
                    ? '请说明与哪一条申报重复、比对依据（同一活动 / 同一证书 / 同一获奖等）'
                    : '请填写驳回理由'
                "
              ></textarea>
            </label>
            <label v-if="reviewModal.kind === 'DUPLICATE'" class="eval__field">
              <span class="text-3 text-xs">保留申报（可选，建议选择应计分的那一条）</span>
              <select v-model="reviewForm.duplicateOfId" class="select">
                <option value="">不指定</option>
                <option v-for="row in duplicateSiblings" :key="row.id" :value="row.id">
                  #{{ row.id }} {{ row.title }}（{{ reviewStatusOf(row.status).label }}）
                </option>
              </select>
              <span class="text-3 text-xs">
                本条记为“重复申报，不予计分”，保留条目不自动通过，仍需按正常流程审核。
              </span>
            </label>
          </template>
          <div class="eval__modal-actions">
            <button class="btn btn--outline btn--sm" @click="closeReview">取消</button>
            <button class="btn btn--primary btn--sm" :disabled="reviewSubmitting" @click="submitReview">
              {{ reviewSubmitting ? '提交中…' : '确认' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ================= 批量通过弹窗 ================= -->
    <div v-if="batchModal" class="eval__mask" @click.self="batchModal = false">
      <div class="card eval__modal">
        <div class="eval__modal-head">
          <b>批量通过 · {{ selectedPendingIds.length }} 条待审核申报</b>
          <button class="btn btn--ghost btn--sm" @click="batchModal = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <p class="text-3 text-xs">将所选待审核申报统一标记为「已通过」，并使用同一审核分数。</p>
          <label class="eval__field">
            <span class="text-3 text-xs">审核分数 *（可正负，最多 8 位整数 + 4 位小数）</span>
            <input v-model="batchScore" class="input" inputmode="decimal" placeholder="如 1.5 / -0.25" />
          </label>
          <div class="eval__modal-actions">
            <button class="btn btn--outline btn--sm" @click="batchModal = false">取消</button>
            <button class="btn btn--primary btn--sm" :disabled="batchSubmitting" @click="submitBatch">
              {{ batchSubmitting ? '提交中…' : '确认批量通过' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ================= 审计时间线弹窗 ================= -->
    <div v-if="auditModal" class="eval__mask" @click.self="auditModal = false">
      <div class="card eval__modal eval__modal--wide">
        <div class="eval__modal-head">
          <b>审计时间线 · {{ auditTitle }}</b>
          <button class="btn btn--ghost btn--sm" @click="auditModal = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <div v-if="auditLoading" class="eval__state">加载中…</div>
          <p v-else-if="!auditItems.length" class="text-3 text-sm">暂无审计记录</p>
          <ul v-else class="eval__timeline">
            <li v-for="log in auditItems" :key="log.id" class="eval__timeline-item">
              <span class="badge badge--primary">{{ AUDIT_ACTION_LABELS[log.action] || log.action }}</span>
              <p class="text-sm">{{ log.detail || '—' }}</p>
              <p class="text-3 text-xs">
                {{ formatDateTime(log.createdAt) }} · 操作人
                {{ log.actorName || (log.actorUserId ? `#${log.actorUserId}` : '—') }}
              </p>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.eval {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.eval__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
}

.eval__head h2 {
  font-size: 20px;
}

.eval__head p {
  margin-top: 2px;
}

.eval__notice {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border: 1px solid transparent;
  border-radius: 10px;
  font-size: 13px;
}

.eval__notice--error {
  background: var(--danger-soft);
  border-color: var(--danger);
  color: var(--danger);
}

.eval__notice--success {
  background: var(--success-soft);
  border-color: var(--success);
  color: var(--success);
}

.eval__notice-text {
  flex: 1;
  min-width: 0;
}

.eval__notice-close {
  height: 24px;
  padding: 0 8px;
  color: inherit;
  font-size: 16px;
  line-height: 1;
}

.eval__tabs {
  align-self: flex-start;
  flex-wrap: wrap;
}

.eval__tabs .segmented__item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.eval__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.eval__table-wrap {
  padding: 6px 10px 10px;
  overflow-x: auto;
}

.eval__state {
  padding: 40px 20px;
  text-align: center;
  font-size: 13px;
  color: var(--text-3);
}

.eval__empty {
  padding: 8px 0;
}

.eval__title {
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.eval__check-col {
  width: 36px;
}

.eval__danger {
  color: var(--danger);
}

.eval__check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--text-2);
}

.eval__class-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.eval__class-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 8px;
  max-height: 180px;
  overflow: auto;
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: 9px;
  background: var(--surface-2);
}

.eval__stack {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.eval__calc-form {
  display: grid;
  grid-template-columns: minmax(160px, 220px) minmax(160px, 220px) minmax(220px, 1fr);
  gap: 12px;
  align-items: end;
}

.eval__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.eval__field .input,
.eval__field .select {
  width: 100%;
}

.eval__preview {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 0 20px 18px;
}

.eval__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.eval__stat {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 140px;
  padding: 10px 14px;
  border: 1px solid var(--border-soft);
  border-radius: 10px;
  background: var(--panel-soft);
}

.eval__stat b {
  font-size: 18px;
}

.eval__risk {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 12.5px;
  color: var(--text-2);
}

.eval__risk .lucide {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--warning);
}

.eval__calc-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.eval__notices {
  display: flex;
  flex-direction: column;
  padding: 8px 20px 16px;
}

.eval__notice-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid var(--border-soft);
}

.eval__notice-item:last-child {
  border-bottom: none;
}

.eval__notice-main {
  flex: 1;
  min-width: 0;
}

.eval__mask {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.45);
}

.eval__modal {
  display: flex;
  flex-direction: column;
  width: min(560px, 100%);
  max-height: 82vh;
}

.eval__modal--wide {
  width: min(820px, 100%);
}

.eval__modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border-soft);
}

.eval__modal-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
  overflow-y: auto;
}

.eval__form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.eval__textarea {
  width: 100%;
  height: auto;
  min-height: 84px;
  padding: 8px 12px;
  font-family: inherit;
  line-height: 1.5;
  resize: vertical;
}

.eval__modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
}

.eval__timeline {
  display: flex;
  flex-direction: column;
}

.eval__timeline-item {
  padding: 0 0 14px 16px;
  border-left: 2px solid var(--border);
}

.eval__timeline-item:last-child {
  padding-bottom: 0;
  border-left-color: transparent;
}

.eval__timeline-item .badge {
  margin-bottom: 4px;
}

/* ---------------- 水印设置 ---------------- */
.eval__watermark-desc {
  margin: 0 0 14px;
}

.eval__watermark {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(220px, 0.85fr);
  gap: 18px;
  align-items: start;
}

.eval__watermark-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.eval__range {
  display: flex;
  align-items: center;
  gap: 10px;
}

.eval__range input {
  flex: 1;
}

.eval__range b {
  min-width: 44px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.eval__color {
  height: 38px;
  padding: 4px;
}

.eval__watermark-preview {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.eval__watermark-sample {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 220px;
  padding: 12px;
  border: 1px dashed var(--border);
  border-radius: 10px;
  background: var(--surface-2);
  overflow: hidden;
}

.eval__watermark-mark {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-weight: 700;
  text-align: center;
  white-space: nowrap;
  pointer-events: none;
}

.eval__retained {
  display: block;
  margin-top: 2px;
}

.eval__review-summary {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.eval__review-desc {
  max-height: 90px;
  overflow: auto;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--text-2);
  white-space: pre-wrap;
}

.eval__duplicate-tip {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 11px;
  border-radius: 8px;
  background: var(--warning-soft);
  color: var(--warning);
  font-size: 12.5px;
  line-height: 1.5;
}

.eval__review-materials {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 9px 11px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-2);
}

.eval__review-materials ul {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.eval__review-materials li {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.eval__material-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--primary);
  font-size: 12.5px;
  cursor: pointer;
}

.eval__material-link:disabled {
  color: var(--text-3);
  cursor: not-allowed;
}

@media (max-width: 720px) {
  .eval__head {
    flex-direction: column;
    align-items: flex-start;
  }

  .eval__actions {
    justify-content: flex-start;
  }

  .eval__calc-form,
  .eval__form-grid {
    grid-template-columns: 1fr;
  }

  .eval__watermark {
    grid-template-columns: 1fr;
  }
}
</style>
