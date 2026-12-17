<script setup>
/**
 * 综测管理页（管理员）
 * 四个分区：申报周期 / 师生档案 / 申报审核 / 计算任务。
 * 所有数据来自 @/api/evaluation 真实接口，无 mock。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import LIcon from '@/components/LIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import { saveBlob } from '@/utils/download'
import { useUserStore } from '@/stores/user'
import GradeImportPanel from './GradeImportPanel.vue'
import StudentRosterPanel from './StudentRosterPanel.vue'
import TeacherProfilePanel from './TeacherProfilePanel.vue'
import {
  addStudentOrgUnit,
  archivePeriod,
  unarchivePeriod,
  auditArchives as fetchAuditArchives,
  auditMeta as fetchAuditMeta,
  batchReview,
  cancelScheduledOpen,
  closePeriod,
  createPeriod,
  createSchoolWidePeriods,
  createStudentManually,
  createSubmissionExport,
  downloadSubmissionExport,
  exportAuditLogs,
  exportSubmissionTransitions,
  extendPeriod,
  freezeStudent,
  getAuditLog,
  getStudentRole,
  getWatermarkStyle,
  listAuditAccessLogs,
  listAuditLogs,
  listMaterials,
  listNotifications,
  listPeriodClasses,
  listPeriods,
  listRejectionReasons,
  listStudentRoles,
  listStudents,
  listTeachers,
  listSubmissionExportLogs,
  listSubmissions,
  listTasks,
  materialPreviewUrl,
  openPeriod,
  periodAudit,
  previewRecalculate,
  recalculate,
  retryTask,
  resetStudentPassword,
  resetTeacherPassword,
  reviewSubmission,
  startSubmissionReview,
  studentRosterDictionary,
  submissionExportMeta,
  submissionTransitions,
  updatePeriod,
  updateStudentManually,
  updateStudentRole,
  updateTeacherManually,
  updateTeacherRoles,
  pushSubmission,
  updateWatermarkStyle,
  unfreezeStudent,
  withdrawSubmissionReview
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
  IN_REVIEW: { label: '审核中', cls: 'badge--primary' },
  APPROVED: { label: '已通过', cls: 'badge--success' },
  REJECTED: { label: '已驳回', cls: 'badge--danger' },
  RETURNED: { label: '退回补充', cls: 'badge--warning' },
  DUPLICATE: { label: '重复申报', cls: 'badge--info' },
  INVALID: { label: '已标记无效', cls: 'badge--danger' }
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
  RETURNED: '退回补充',
  DUPLICATE: '标记为重复申报',
  INVALID: '标记无效'
}

/** 预设驳回原因；接口不可用时退回本地兜底，保证审核仍可填写理由。 */
const FALLBACK_REJECTION_REASONS = [
  { code: 'MATERIAL_UNCLEAR', label: '材料不清晰', hint: '证明材料模糊、缺页、遮挡或无法辨认' },
  { code: 'AWARD_MISMATCH', label: '与获奖信息不符', hint: '申报内容与证书、获奖名单或赛事信息不一致' },
  { code: 'DUPLICATE_SUBMISSION', label: '重复申报', hint: '同一事项重复提交，或与已有申报重复' },
  { code: 'CATEGORY_LIMIT', label: '超类别限制', hint: '申报事项不属于该类别，或超出该类别的计分上限' },
  { code: 'OTHER', label: '其他', hint: '其他原因，请在补充说明中写明具体依据' }
]
const rejectionReasonOptions = ref([])
const reasonOptions = computed(() =>
  rejectionReasonOptions.value.length ? rejectionReasonOptions.value : FALLBACK_REJECTION_REASONS
)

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
const userStore = useUserStore()
/** 管理员/超管：看全部功能区。 */
const isAdmin = computed(() => userStore.isAdmin)
/** 辅导员：综测业务 + 学生角色调整。 */
const isCounselor = computed(() => userStore.isCounselor)
/** 班主任：只看绑定班级的成绩、周期与申报审核。 */
const isHeadTeacher = computed(() => userStore.isHeadTeacher)
/** 校领导：全校周期与申报，但申报只处理被推送的条目。 */
const isSchoolLeader = computed(() => userStore.isSchoolLeader)
/** 能看学生档案（含角色调整）：管理员与辅导员。 */
const canViewStudents = computed(() => isAdmin.value || isCounselor.value)

const tab = ref('grades')
const gradePanelKey = ref(0)
const ALL_TABS = [
  { key: 'grades', label: '成绩导入', icon: 'FileText' },
  { key: 'periods', label: '申报周期', icon: 'CalendarDays' },
  { key: 'students', label: '师生档案', icon: 'GraduationCap' },
  { key: 'submissions', label: '申报审核', icon: 'ClipboardList' },
  { key: 'calc', label: '计算任务', icon: 'BarChart3' },
  { key: 'watermark', label: '水印设置', icon: 'Stamp' },
  { key: 'audit', label: '审计日志', icon: 'History' }
]

/** 非管理员可见的分区：按角色取并集，与后端权限矩阵一致。 */
const allowedTabs = computed(() => {
  if (isAdmin.value) return ALL_TABS
  const keys = new Set()
  if (isCounselor.value) {
    ;['grades', 'periods', 'students', 'submissions'].forEach((key) => keys.add(key))
  }
  if (isHeadTeacher.value) {
    ;['grades', 'periods', 'submissions'].forEach((key) => keys.add(key))
  }
  if (isSchoolLeader.value) {
    ;['periods', 'submissions'].forEach((key) => keys.add(key))
  }
  return ALL_TABS.filter((item) => keys.has(item.key))
})
const tabs = computed(() => allowedTabs.value)

/* ---------------- 分区深链：/evaluation/manage?tab=submissions ---------------- */
const route = useRoute()
const router = useRouter()
const TAB_KEYS = new Set(ALL_TABS.map((item) => item.key))
const DEFAULT_TAB = 'grades'

const tabFromQuery = () => {
  const raw = route.query.tab
  const key = Array.isArray(raw) ? raw[0] : raw
  // 旧深链 ?tab=roster（原“学生导入”独立分区）已并入师生档案：落到学生档案并展开导入面板。
  if (key === 'roster') return 'students'
  return TAB_KEYS.has(key) ? key : ''
}

/** 旧书签 / 工作台卡片仍指向 ?tab=roster，进入后自动展开学生批量导入。 */
const isLegacyRosterLink = () => {
  const raw = route.query.tab
  return (Array.isArray(raw) ? raw[0] : raw) === 'roster'
}

/** 师生档案二级分区深链：?tab=students&kind=teachers。 */
const ARCHIVE_KINDS = ['students', 'teachers']
const archiveKindFromQuery = () => {
  const raw = route.query.kind
  const key = Array.isArray(raw) ? raw[0] : raw
  return ARCHIVE_KINDS.includes(key) ? key : 'students'
}

/** 把当前分区写回地址栏，刷新 / 分享后仍停在同一个分区。 */
const syncTabQuery = (key) => {
  const nextQuery = { ...route.query }
  if (key === DEFAULT_TAB) delete nextQuery.tab
  else nextQuery.tab = key
  // 二级分区参数只属于师生档案，切到其他分区时清掉，避免深链残留。
  if (key !== 'students') delete nextQuery.kind
  const currentTab = Array.isArray(route.query.tab) ? route.query.tab[0] : route.query.tab
  const sameTab = (currentTab || '') === (nextQuery.tab || '')
  const sameKind = (route.query.kind === undefined) === (nextQuery.kind === undefined)
  if (sameTab && sameKind) return
  router.replace({ query: nextQuery })
}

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

const periodClassesLoading = ref(false)
const periodClassOptions = ref([])

/** 班级下拉选项：学生档案中出现的班级，并保证当前选中值始终可选。 */
const periodClassSelectOptions = computed(() => {
  const list = periodClassOptions.value || []
  const current = String(periodForm.className || '').trim()
  if (current && !list.includes(current)) return [current, ...list]
  return list
})

const loadPeriodClassOptions = async () => {
  if (periodClassesLoading.value) return
  periodClassesLoading.value = true
  try {
    periodClassOptions.value = (await listPeriodClasses()) || []
  } catch (error) {
    notifyError(error)
  } finally {
    periodClassesLoading.value = false
  }
}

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
  loadPeriodClassOptions()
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
      `确认关闭「${period.academicYear} · ${period.className}」？关闭后学生侧填报、材料上传、撤回全部锁定，未提交内容保留为草稿且不可修改；系统会立即开始该班级的全量综测计算。`
    )
  )
    return
  try {
    await closePeriod(period.id)
    notify('success', '申报通道已关闭，全量综测计算已自动开始，可在「计算任务」查看进度')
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

/** 取消归档：把封存的周期放回“已关闭”，重新出现在计算任务的可选范围里。 */
const unarchiveCurrentPeriod = async (period) => {
  if (!window.confirm(`确认取消归档「${period.academicYear} · ${period.className}」？取消后恢复为已关闭状态，可重新重算。`)) return
  try {
    await unarchivePeriod(period.id)
    notify('success', '已取消归档，周期恢复为已关闭')
    await loadPeriods()
  } catch (error) {
    notifyError(error)
  }
}

/* ========================================================
   二、师生档案（学生档案 + 教师档案）
   ======================================================== */
/** 师生档案二级分区：学生 / 教师。 */
const archiveKind = ref('students')
const teacherReloadKey = ref(0)
const teachers = ref([])
const teachersLoading = ref(false)
const teacherPanelRef = ref(null)
const studentImportRef = ref(null)

const students = ref([])
const studentsLoading = ref(false)
const studentModal = ref(false)
const editingStudentId = ref(null)
const studentSubmitting = ref(false)
const studentForm = reactive({
  studentNumber: '',
  studentName: '',
  gender: '男',
  college: '',
  major: '',
  className: '',
  enrollmentYear: new Date().getFullYear(),
  phone: '',
  remark: ''
})

/** 学院-专业-班级字典：手动新增学生与 Excel 导入共用同一套字典项。 */
const studentDict = ref({ colleges: [] })
const dictColleges = computed(() => studentDict.value.colleges || [])
const dictMajors = computed(
  () => dictColleges.value.find((item) => item.name === studentForm.college)?.majors || []
)
const dictClasses = computed(
  () => dictMajors.value.find((item) => item.name === studentForm.major)?.classes || []
)

const loadStudentDictionary = async () => {
  try {
    studentDict.value = (await studentRosterDictionary()) || { colleges: [] }
  } catch {
    studentDict.value = { colleges: [] }
  }
}

/* ---------------- 新增班级（学院-专业-班级字典） ---------------- */
const classModal = ref(false)
const classSubmitting = ref(false)
const classForm = reactive({ college: '', major: '', className: '' })
/** 输入时的候选：优先复用已有字典，避免同一学院/专业被写成多个别名。 */
const classCollegeOptions = computed(() => dictColleges.value.map((item) => item.name))
const classMajorOptions = computed(
  () => dictColleges.value.find((item) => item.name === classForm.college)?.majors?.map((item) => item.name) || []
)
const classClassOptions = computed(
  () =>
    dictColleges.value
      .find((item) => item.name === classForm.college)
      ?.majors?.find((item) => item.name === classForm.major)?.classes || []
)

const openClassModal = async () => {
  classForm.college = studentForm.college || ''
  classForm.major = studentForm.major || ''
  classForm.className = ''
  classModal.value = true
  await loadStudentDictionary()
}

const submitClass = async () => {
  if (classSubmitting.value) return
  const college = classForm.college.trim()
  const major = classForm.major.trim()
  const className = classForm.className.trim()
  if (!college || !major || !className) return notify('error', '学院、专业、班级都不能为空')
  classSubmitting.value = true
  try {
    await addStudentOrgUnit({ college, major, className })
    await loadStudentDictionary()
    classModal.value = false
    notify('success', `班级已新增：${college} · ${major} · ${className}`)
  } catch (error) {
    notifyError(error)
  } finally {
    classSubmitting.value = false
  }
}

const onCollegeChange = () => {
  studentForm.major = ''
  studentForm.className = ''
}

const onMajorChange = () => {
  studentForm.className = ''
}

/**
 * 学生角色权限等级：名单导入即创建默认“普通学生”，进入班委 / 院学生会 / 校学生会后
 * 由辅导员（管理员）或超管在档案中调整；学生本人与普通老师无权修改。
 */
const studentRoles = ref({})
const roleModal = ref(null)

const loadStudents = async () => {
  studentsLoading.value = true
  try {
    students.value = await listStudents()
    await loadStudentRoles()
  } catch (error) {
    notifyError(error)
  } finally {
    studentsLoading.value = false
  }
}

const loadTeachers = async () => {
  teachersLoading.value = true
  try {
    teachers.value = (await listTeachers()) || []
  } catch (error) {
    notifyError(error)
  } finally {
    teachersLoading.value = false
  }
}

const switchArchiveKind = (kind) => {
  // 教师档案与名单导入仅管理员可看，辅导员固定停在学生档案（只调整学生角色）。
  if (!isAdmin.value && kind !== 'students') return
  archiveKind.value = kind
  if (kind === 'teachers') loadTeachers()
  else loadStudents()
  syncKindQuery(kind)
}

/** 二级分区写回地址栏：教师档案可直接分享 ?tab=students&kind=teachers。 */
const syncKindQuery = (kind) => {
  const nextQuery = { ...route.query }
  if (kind === 'teachers') nextQuery.kind = 'teachers'
  else delete nextQuery.kind
  const current = Array.isArray(route.query.kind) ? route.query.kind[0] : route.query.kind
  if ((current || '') === (nextQuery.kind || '')) return
  router.replace({ query: nextQuery })
}
const openTeacherForm = (teacher = null) => teacherPanelRef.value?.openForm(teacher)
const toggleTeacher = (teacher) => teacherPanelRef.value?.toggleActive(teacher)

/** 批量导入入口：学生 / 教师面板都内嵌在师生档案里，按钮只负责展开并定位。 */
const openStudentImport = () => {
  archiveKind.value = 'students'
  syncKindQuery('students')
  nextTick(() => studentImportRef.value?.expand())
}
const openTeacherImport = () => {
  archiveKind.value = 'teachers'
  syncKindQuery('teachers')
  loadTeachers()
  nextTick(() => teacherPanelRef.value?.openImport())
}
const onStudentImportChanged = async () => {
  await loadStudents()
}

/** 教师角色（可叠加）：普通老师是基础身份，不需要单独勾选；班主任必须绑定班级。 */
const TEACHER_ROLE_OPTIONS = [
  { code: 'COUNSELOR', label: '辅导员', hint: '综测业务全流程（不含名单导入、审计日志）' },
  { code: 'HEAD_TEACHER', label: '班主任', hint: '仅限所绑定班级的成绩、周期、审核与导出' },
  { code: 'SCHOOL_LEADER', label: '校领导', hint: '全校周期与导出；申报只处理被推送的条目' }
]
const teacherRoleModal = ref(null)

/** 班主任可选班级：来自学生名单字典（学院 → 专业 → 班级）。 */
const allClassOptions = computed(() => {
  const out = []
  for (const college of studentDict.value.colleges || []) {
    for (const major of college.majors || []) {
      for (const className of major.classes || []) out.push(className)
    }
  }
  return [...new Set(out)]
})

async function openTeacherRoleModal(teacher) {
  if (!studentDict.value.colleges?.length) await loadStudentDictionary()
  const roles = (teacher.roles || []).filter((code) => code !== 'TEACHER')
  teacherRoleModal.value = {
    teacher,
    roles,
    classNames: [...(teacher.classNames || [])],
    reason: '',
    saving: false
  }
}

async function submitTeacherRoles() {
  const modal = teacherRoleModal.value
  if (!modal || modal.saving) return
  if (modal.roles.includes('HEAD_TEACHER') && !modal.classNames.length) {
    return notify('error', '勾选「班主任」时必须至少选择一个所带班级')
  }
  modal.saving = true
  try {
    const updated = await updateTeacherRoles(
      modal.teacher.id,
      ['TEACHER', ...modal.roles],
      modal.roles.includes('HEAD_TEACHER') ? modal.classNames : [],
      modal.reason.trim()
    )
    Object.assign(modal.teacher, updated)
    teacherRoleModal.value = null
    notify('success', `已更新「${updated.name}」的角色`)
  } catch (error) {
    notifyError(error)
  } finally {
    if (teacherRoleModal.value) teacherRoleModal.value.saving = false
  }
}

/** 把账号重置为初始密码 123456，下次登录强制修改。 */
const resetPassword = async (kind, item) => {
  const label = kind === 'teacher' ? item.employeeNo : item.studentNumber
  const name = kind === 'teacher' ? item.name : studentRoles.value[item.id]?.studentName
  if (!window.confirm(`确认把「${label} ${name || ''}」的密码重置为初始密码 123456？该账号下次登录必须先修改密码。`)) return
  try {
    if (kind === 'teacher') await resetTeacherPassword(item.id)
    else await resetStudentPassword(item.id)
    notify('success', '已将账号密码重置为 123456，该账号下次登录须修改密码')
  } catch (error) {
    notifyError(error)
  }
}
const onTeacherChanged = async () => {
  teacherReloadKey.value += 1
  await loadTeachers()
}

const loadStudentRoles = async () => {  try {
    const rows = await listStudentRoles()
    const map = {}
    for (const row of rows || []) map[row.studentId] = row
    studentRoles.value = map
  } catch {
    // 角色接口不可用时不阻断档案列表，仅折叠角色列。
    studentRoles.value = {}
  }
}

const roleLabelOf = (studentId) => studentRoles.value[studentId]?.roleLabel || '普通学生'
const roleLevelOf = (studentId) => studentRoles.value[studentId]?.level || 1

const openRoleModal = async (student) => {
  try {
    const role = await getStudentRole(student.id)
    roleModal.value = {
      student,
      role,
      roleCode: role.roleCode,
      remark: '',
      saving: false
    }
  } catch (error) {
    notifyError(error)
  }
}

const submitRole = async () => {
  const state = roleModal.value
  if (!state || state.saving) return
  state.saving = true
  try {
    const updated = await updateStudentRole(state.student.id, {
      roleCode: state.roleCode,
      remark: state.remark.trim()
    })
    studentRoles.value = { ...studentRoles.value, [updated.studentId]: updated }
    notify('success', `角色权限等级已调整为「${updated.roleLabel}」，变更已写入审计日志`)
    roleModal.value = null
  } catch (error) {
    notifyError(error)
  } finally {
    if (roleModal.value) roleModal.value.saving = false
  }
}

/* 冻结/解冻必须由管理员手动操作并填写原因，变更写入结构化审计日志。 */
const freezeModal = ref(null)
const freezeLogsModal = ref(null)

const openFreezeModal = (student, mode) => {
  freezeModal.value = { student, mode, reason: '', submitting: false }
}

const submitFreeze = async () => {
  const state = freezeModal.value
  if (!state || state.submitting) return
  const reason = state.reason.trim()
  if (state.mode === 'unfreeze' && !reason) return notify('error', '解冻必须填写原因（延期毕业、复学等）')
  state.submitting = true
  try {
    const updated =
      state.mode === 'freeze'
        ? await freezeStudent(state.student.id, reason || '毕业冻结')
        : await unfreezeStudent(state.student.id, reason)
    const index = students.value.findIndex((item) => item.id === updated.id)
    if (index >= 0) students.value[index] = updated
    notify(
      'success',
      state.mode === 'freeze' ? '账号已冻结，申报入口立即停用' : '账号已解冻，申报资格已恢复'
    )
    freezeModal.value = null
    await loadStudents()
  } catch (error) {
    notifyError(error)
  } finally {
    if (freezeModal.value) freezeModal.value.submitting = false
  }
}

const openFreezeLogs = async (student) => {
  freezeLogsModal.value = { student, loading: true, rows: [] }
  try {
    const result = await listAuditLogs({ objectType: 'STUDENT', objectId: student.id, size: 100 })
    freezeLogsModal.value.rows = (result?.content || []).filter((row) =>
      ['STUDENT_FROZEN', 'STUDENT_UNFROZEN'].includes(row.operationType)
    )
  } catch (error) {
    notifyError(error)
    freezeLogsModal.value = null
  } finally {
    if (freezeLogsModal.value) freezeLogsModal.value.loading = false
  }
}

const openStudentModal = async (student = null) => {
  editingStudentId.value = student ? student.id : null
  studentForm.studentNumber = student?.studentNumber || ''
  studentForm.studentName = student ? studentRoles.value[student.id]?.studentName || '' : ''
  studentForm.gender = student?.gender || '男'
  studentForm.college = student?.college || ''
  studentForm.major = student?.major || ''
  studentForm.className = student?.className || ''
  studentForm.enrollmentYear = student?.enrollmentYear || new Date().getFullYear()
  studentForm.phone = student?.phone || ''
  studentForm.remark = ''
  studentModal.value = true
  if (!studentDict.value.colleges.length) await loadStudentDictionary()
}

const submitStudent = async () => {
  if (studentSubmitting.value) return
  if (!studentForm.studentNumber.trim()) return notify('error', '学号不能为空')
  if (!studentForm.studentName.trim()) return notify('error', '姓名不能为空')
  if (!studentForm.college) return notify('error', '请选择学院')
  if (!studentForm.major) return notify('error', '请选择专业')
  if (!studentForm.className) return notify('error', '请选择班级')
  const year = Number(studentForm.enrollmentYear)
  if (!Number.isInteger(year) || year < 1900 || year > 2100)
    return notify('error', '入学年份请填写 1900~2100 之间的 4 位年份')

  studentSubmitting.value = true
  try {
    const payload = {
      studentNumber: studentForm.studentNumber.trim(),
      studentName: studentForm.studentName.trim(),
      gender: studentForm.gender,
      college: studentForm.college,
      major: studentForm.major,
      className: studentForm.className,
      enrollmentYear: year,
      phone: studentForm.phone.trim(),
      remark: studentForm.remark.trim()
    }
    if (editingStudentId.value) await updateStudentManually(editingStudentId.value, payload)
    else await createStudentManually(payload)
    notify(
      'success',
      editingStudentId.value
        ? '学生档案已更新，变更已写入审计日志'
        : '学生已新增：登录账号为学号，默认角色为普通学生'
    )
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

const selectedPendingIds = computed(() =>
  submissions.value.filter((item) => selectedIds.value.includes(item.id) && item.status === 'PENDING').map((item) => item.id)
)
const pendingIds = computed(() => submissions.value.filter((item) => item.status === 'PENDING').map((item) => item.id))
const allPendingSelected = computed(
  () => pendingIds.value.length > 0 && pendingIds.value.every((id) => selectedIds.value.includes(id))
)
const toggleSelectAll = () => {
  selectedIds.value = allPendingSelected.value ? [] : [...pendingIds.value]
}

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

/* ----- 批量导出申报清单 ----- */
const exportModal = ref(false)
const exportMeta = ref(null)
const exportCreating = ref(false)
const exporting = ref(false)
const exportResult = ref(null)
const exportForm = reactive({ academicYear: '', className: '', status: '', category: '' })

const exportYears = computed(() =>
  [...new Set(periods.value.map((period) => period.academicYear))].sort().reverse()
)
const exportClassOptions = computed(() =>
  [...new Set(
    periods.value
      .filter((period) => !exportForm.academicYear || period.academicYear === exportForm.academicYear)
      .map((period) => period.className)
  )].sort()
)
const wholeYearExportAllowed = computed(() => Boolean(exportMeta.value?.wholeYearAllowed))

const openExportModal = async () => {
  const current = activePeriods.value.find((period) => period.id === selectedPeriodId.value)
  exportForm.academicYear = current?.academicYear || exportYears.value[0] || ''
  exportForm.className = current?.className || ''
  exportForm.status = ''
  exportForm.category = ''
  exportResult.value = null
  exportModal.value = true
  if (!exportMeta.value) {
    try {
      exportMeta.value = await submissionExportMeta()
    } catch (error) {
      exportMeta.value = null
      notifyError(error)
    }
  }
}

const downloadResult = async () => {
  if (!exportResult.value) return
  exporting.value = true
  try {
    const blob = await downloadSubmissionExport(exportResult.value.fileId)
    saveBlob(blob, exportResult.value.filename)
    notify('success', `已开始下载 ${exportResult.value.rowCount} 条申报清单`)
  } catch (error) {
    notifyError(error)
  } finally {
    exporting.value = false
  }
}

const submitExport = async () => {
  if (!exportForm.academicYear) return notify('error', '请选择导出学年')
  if (exportMeta.value && !wholeYearExportAllowed.value && !exportForm.className) {
    return notify('error', '辅导员仅可导出单个班级，请选择班级')
  }
  exportCreating.value = true
  try {
    exportResult.value = await createSubmissionExport({
      academicYear: exportForm.academicYear,
      className: exportForm.className || null,
      status: exportForm.status || null,
      category: exportForm.category || null
    })
    notify('success', `申报清单已生成，共 ${exportResult.value.rowCount} 条`)
    await downloadResult()
    await loadExportLogs()
  } catch (error) {
    notifyError(error)
  } finally {
    exportCreating.value = false
  }
}

/* ----- 导出留痕检索（管理员） ----- */
const exportLogsModal = ref(false)
const exportLogsLoading = ref(false)
const exportLogs = ref([])
const exportLogQuery = reactive({ account: '', exportType: '' })
const EXPORT_TYPE_LABELS = {
  SUBMISSION_LIST: '申报清单 Excel',
  SUBMISSION_LIST_CSV: '申报清单 CSV',
  TRANSITION_LIST_CSV: '流转记录 CSV',
  SCORE_LIST_CSV: '成绩清单 CSV'
}
const exportTypeLabel = (value) => EXPORT_TYPE_LABELS[value] || value || '—'

const loadExportLogs = async () => {
  exportLogsLoading.value = true
  try {
    const params = {}
    if (exportLogQuery.account.trim()) params.account = exportLogQuery.account.trim()
    if (exportLogQuery.exportType) params.exportType = exportLogQuery.exportType
    exportLogs.value = (await listSubmissionExportLogs(params)) || []
  } catch (error) {
    notifyError(error)
  } finally {
    exportLogsLoading.value = false
  }
}

const openExportLogs = async () => {
  exportLogsModal.value = true
  await loadExportLogs()
}

/* ----- 单条审核弹窗 ----- */
const DUPLICATE_REASON_PREFIX = '重复申报，不予计分：'
const reviewModal = ref(null)
const reviewSubmitting = ref(false)
const reviewForm = reactive({ score: '', reason: '', duplicateOfId: '', codes: [], remark: '' })
const reviewMaterials = ref([])
const reviewMaterialsLoading = ref(false)
const toggleReasonCode = (code) => {
  const index = reviewForm.codes.indexOf(code)
  if (index >= 0) reviewForm.codes.splice(index, 1)
  else reviewForm.codes.push(code)
}

/* ---------------- 推送审核 ---------------- */
/**
 * 任课老师可以自己审核，也可以把材料推送（转办）给辅导员或校领导。
 * 校领导的申报列表只显示推送给校领导的条目，避免全校待办压垮校领导。
 */
const pushModal = ref(null)

const openPushModal = (item) => {
  pushModal.value = {
    item,
    target: item.pushedTo === 'SCHOOL_LEADER' ? 'SCHOOL_LEADER' : 'COUNSELOR',
    reason: item.pushReason || '',
    saving: false
  }
}

const submitPush = async () => {
  const modal = pushModal.value
  if (!modal || modal.saving) return
  modal.saving = true
  try {
    const updated = await pushSubmission(modal.item.id, modal.target, modal.reason.trim())
    Object.assign(modal.item, updated)
    pushModal.value = null
    notify('success', `已推送给${modal.target === 'SCHOOL_LEADER' ? '校领导' : '辅导员'}，对方可在申报审核里处理`)
  } catch (error) {
    notifyError(error)
  } finally {
    if (pushModal.value) pushModal.value.saving = false
  }
}

const openReview = async (kind, item) => {
  reviewForm.score = ''
  reviewForm.reason = kind === 'DUPLICATE' ? DUPLICATE_REASON_PREFIX : ''
  reviewForm.duplicateOfId = ''
  reviewForm.codes = []
  reviewForm.remark = ''
  reviewModal.value = { kind, item }
  reviewMaterials.value = []
  reviewMaterialsLoading.value = true
  // 审核人打开弹窗即进入“审核中”，该状态变更同样写入流转日志。
  if (item.status === 'PENDING') {
    try {
      const updated = await startSubmissionReview(item.id)
      if (updated) Object.assign(item, updated)
    } catch {
      // 状态已被其他审核人推进时不阻断本次查看与审核。
    }
  }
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
const materialBadgeClass = (material) =>
  material.status === 'READY'
    ? 'badge--success'
    : material.status === 'FAILED'
      ? 'badge--danger'
      : 'badge--warning'
const isImageMaterial = (material) =>
  typeof material.contentType === 'string' && material.contentType.startsWith('image/')
const openMaterialPreview = (material) => {
  if (material.status && material.status !== 'READY') return
  window.open(materialPreviewUrl(material.id), '_blank', 'noopener')
}

/* ----- 申报列表「查看图片」入口 ----- */
const materialViewer = ref(null)
const materialViewerItems = ref([])
const materialViewerLoading = ref(false)
const openMaterialViewer = async (item) => {
  materialViewer.value = { item }
  materialViewerItems.value = []
  materialViewerLoading.value = true
  try {
    materialViewerItems.value = (await listMaterials(item.id)) || []
  } catch (error) {
    materialViewerItems.value = []
    notifyError(error)
  } finally {
    materialViewerLoading.value = false
  }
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
    payload = {
      status: 'APPROVED',
      approvedScore: score,
      rejectionReason: null,
      duplicateOfId: null,
      rejectionReasonCodes: [],
      remark: reviewForm.remark.trim() || null
    }
  } else {
    const reason = reviewForm.reason.trim()
    const codes = modal.kind === 'DUPLICATE' ? [] : [...reviewForm.codes]
    if (!codes.length && !reason) return notify('error', '理由为必填项，请选择预设原因或填写补充说明')
    if (modal.kind === 'DUPLICATE' && !reason.replace(DUPLICATE_REASON_PREFIX, '').trim()) {
      return notify('error', '重复申报必须说明判定依据，系统会统一标注“重复申报，不予计分”')
    }
    payload = {
      status: modal.kind,
      approvedScore: null,
      rejectionReason: reason || null,
      duplicateOfId:
        modal.kind === 'DUPLICATE' && reviewForm.duplicateOfId ? Number(reviewForm.duplicateOfId) : null,
      rejectionReasonCodes: codes,
      remark: reviewForm.remark.trim() || null
    }
  }

  const resultText = {
    APPROVED: '通过',
    REJECTED: '驳回',
    RETURNED: '退回补充',
    DUPLICATE: '标记为重复申报',
    INVALID: '标记为无效'
  }[modal.kind]
  reviewSubmitting.value = true
  try {
    await reviewSubmission(modal.item.id, payload)
    notify('success', `申报 #${modal.item.id} 已${resultText}`)
    reviewModal.value = null
    await loadSubmissions()
  } catch (error) {
    notifyError(error)
  } finally {
    reviewSubmitting.value = false
  }
}

/* ----- 批量通过 / 批量驳回 ----- */
const batchModal = ref(false)
const batchScore = ref('')
const batchSubmitting = ref(false)
const batchRejectModal = ref(false)
const batchRejectForm = reactive({ codes: [], reason: '' })
const batchResultModal = ref(false)
const batchResult = ref(null)
const batchResultKind = ref('APPROVED')

const toggleBatchReasonCode = (code) => {
  const index = batchRejectForm.codes.indexOf(code)
  if (index >= 0) batchRejectForm.codes.splice(index, 1)
  else batchRejectForm.codes.push(code)
}

const openBatchModal = () => {
  if (!selectedPendingIds.value.length) return notify('error', '请先勾选至少一条待审核申报')
  batchScore.value = ''
  batchModal.value = true
}

const openBatchRejectModal = () => {
  if (!selectedPendingIds.value.length) return notify('error', '请先勾选至少一条待审核申报')
  batchRejectForm.codes = []
  batchRejectForm.reason = ''
  batchRejectModal.value = true
}

const applyBatchResult = async (result) => {
  batchResult.value = result
  batchResultModal.value = true
  batchModal.value = false
  batchRejectModal.value = false
  selectedIds.value = []
  await loadSubmissions()
  const success = result?.successCount || 0
  const failed = result?.failureCount || 0
  if (failed) notify('error', `批量处理完成：成功 ${success} 条，失败 ${failed} 条，失败条目保留原状`)
  else notify('success', `批量处理完成：成功 ${success} 条`)
}

const submitBatch = async () => {
  const ids = [...selectedPendingIds.value]
  if (!ids.length) return notify('error', '请先勾选至少一条待审核申报')
  if (ids.length > 200) return notify('error', '批量审核一次最多 200 条，请减少勾选数量')
  const score = parseScore(batchScore.value)
  if (score === null) return notify('error', '分数格式不正确：最多 8 位整数、最多 4 位小数，可正可负')

  batchSubmitting.value = true
  try {
    const result = await batchReview({
      ids,
      review: { status: 'APPROVED', approvedScore: score, rejectionReason: null }
    })
    batchResultKind.value = 'APPROVED'
    await applyBatchResult(result)
  } catch (error) {
    notifyError(error)
  } finally {
    batchSubmitting.value = false
  }
}

const submitBatchReject = async () => {
  const ids = [...selectedPendingIds.value]
  if (!ids.length) return notify('error', '请先勾选至少一条待审核申报')
  if (ids.length > 200) return notify('error', '批量审核一次最多 200 条，请减少勾选数量')
  const reason = batchRejectForm.reason.trim()
  if (!batchRejectForm.codes.length && !reason) return notify('error', '批量驳回必须统一填写驳回理由')
  batchSubmitting.value = true
  try {
    const result = await batchReview({
      ids,
      review: {
        status: 'REJECTED',
        approvedScore: null,
        rejectionReason: reason || null,
        rejectionReasonCodes: [...batchRejectForm.codes]
      }
    })
    batchResultKind.value = 'REJECTED'
    await applyBatchResult(result)
  } catch (error) {
    notifyError(error)
  } finally {
    batchSubmitting.value = false
  }
}

const retryBatchFailure = (failure) => {
  const item = submissions.value.find((row) => row.id === failure.id)
  if (!item) return notify('error', '该条目已不在当前列表，请刷新后重试')
  batchResultModal.value = false
  openReview(batchResultKind.value === 'REJECTED' ? 'REJECTED' : 'APPROVED', item)
}

/* ----- 状态流转时间线 ----- */
const transitionModal = ref(false)
const transitionLoading = ref(false)
const transitionItems = ref([])
const transitionTitle = ref('')

const openTransitions = async (item) => {
  transitionTitle.value = `#${item.id} ${item.title || ''}`.trim()
  transitionModal.value = true
  transitionLoading.value = true
  transitionItems.value = []
  try {
    transitionItems.value = (await submissionTransitions(item.id)) || []
  } catch (error) {
    notifyError(error)
  } finally {
    transitionLoading.value = false
  }
}

const exportTransitions = async () => {
  if (!selectedPeriodId.value) return notify('error', '请先选择申报周期')
  try {
    const blob = await exportSubmissionTransitions(selectedPeriodId.value)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `submission-transitions-${selectedPeriodId.value}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    notify('success', '流转记录导出已开始')
  } catch (error) {
    notifyError(error)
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
   六、审计日志（审核 / 删除 / 修改留痕，只读）
   ======================================================== */
const auditFilters = reactive({
  actor: '',
  operationType: '',
  category: '',
  objectType: '',
  objectId: '',
  academicYear: '',
  from: '',
  to: '',
  keyword: ''
})
const auditRows = ref([])
const auditTotal = ref(0)
const auditPage = ref(0)
const auditSize = ref(20)
const auditLoading = ref(false)
const auditExporting = ref(false)
const auditMeta = reactive({ operations: [], categories: [], objectTypes: [], retentionYears: 5 })
const auditMetaLoaded = ref(false)
const auditArchives = ref([])
const auditArchiveNote = ref('')
const auditDetailOpen = ref(false)
const auditDetailLoading = ref(false)
const auditDetail = ref(null)
const auditAccessOpen = ref(false)
const auditAccessLoading = ref(false)
const auditAccessRows = ref([])
const auditAccessTotal = ref(0)
const auditAccessPage = ref(0)

const auditOperationMap = computed(() => {
  const map = {}
  for (const item of auditMeta.operations) map[item.code] = item
  return map
})
const auditCategoryMap = computed(() => {
  const map = {}
  for (const item of auditMeta.categories) map[item.code] = item
  return map
})
const auditObjectMap = computed(() => {
  const map = {}
  for (const item of auditMeta.objectTypes) map[item.code] = item
  return map
})
const auditOperationLabel = (code) => auditOperationMap.value[code]?.label || code || '—'
const auditCategoryLabel = (code) => auditCategoryMap.value[code]?.label || code || '—'
const auditObjectLabel = (code) => auditObjectMap.value[code]?.label || code || '—'
const auditPageCount = computed(() => Math.max(1, Math.ceil(auditTotal.value / auditSize.value)))
const auditAccessPageCount = computed(() => Math.max(1, Math.ceil(auditAccessTotal.value / 20)))

const auditObjectText = (row) => {
  if (!row) return '—'
  const type = row.objectTypeLabel || auditObjectLabel(row.objectType)
  const id = row.objectId ?? row.submissionId ?? row.periodId
  return id === null || id === undefined ? type || '—' : `${type} #${id}`
}

const auditChangeFields = (changes) => {
  if (!changes) return '—'
  try {
    const parsed = JSON.parse(changes)
    const fields = Object.keys(parsed).filter((key) => key !== '_truncated')
    return fields.length ? fields.join('、') : '无字段变化'
  } catch {
    return changes
  }
}

/** 角色串很长，插入零宽空格让折行只发生在逗号处，而不是把单词劈开。 */
const auditRoleText = (role) => (role ? String(role).split(',').join(',\u200b') : '')

const prettyAuditSnapshot = (value) => {
  if (!value) return '—'
  try {
    return JSON.stringify(JSON.parse(value), null, 2)
  } catch {
    return value
  }
}

const auditQueryParams = () => {
  const params = {}
  for (const [key, value] of Object.entries(auditFilters)) {
    if (value === null || value === undefined) continue
    const text = String(value).trim()
    if (text) params[key] = text
  }
  if (params.from) {
    const date = new Date(params.from)
    if (!Number.isNaN(date.getTime())) params.from = date.toISOString()
    else delete params.from
  }
  if (params.to) {
    const date = new Date(params.to)
    if (!Number.isNaN(date.getTime())) params.to = date.toISOString()
    else delete params.to
  }
  return params
}

const loadAuditMeta = async () => {
  if (auditMetaLoaded.value) return
  try {
    const meta = (await fetchAuditMeta()) || {}
    auditMeta.operations = meta.operations || []
    auditMeta.categories = meta.categories || []
    auditMeta.objectTypes = meta.objectTypes || []
    auditMeta.retentionYears = meta.retentionYears || 5
    auditMetaLoaded.value = true
  } catch (error) {
    notifyError(error)
  }
}

const loadAuditArchives = async () => {
  try {
    const data = (await fetchAuditArchives()) || {}
    auditArchives.value = data.years || []
    auditArchiveNote.value = data.note || ''
  } catch (error) {
    notifyError(error)
  }
}

const loadAuditLogs = async (page = auditPage.value) => {
  auditLoading.value = true
  try {
    const data =
      (await listAuditLogs({ ...auditQueryParams(), page, size: auditSize.value })) || {}
    auditRows.value = data.content || []
    auditTotal.value = data.total || 0
    auditPage.value = data.page ?? page
  } catch (error) {
    notifyError(error)
  } finally {
    auditLoading.value = false
  }
}

const resetAuditFilters = () => {
  Object.assign(auditFilters, {
    actor: '',
    operationType: '',
    category: '',
    objectType: '',
    objectId: '',
    academicYear: '',
    from: '',
    to: '',
    keyword: ''
  })
  loadAuditLogs(0)
}

const openAudit = async () => {
  await loadAuditMeta()
  await Promise.all([loadAuditLogs(0), loadAuditArchives()])
}

const changeAuditPage = (delta) => {
  const next = auditPage.value + delta
  if (next < 0 || next >= auditPageCount.value) return
  loadAuditLogs(next)
}

const exportAudit = async () => {
  if (auditExporting.value) return
  auditExporting.value = true
  try {
    const blob = await exportAuditLogs(auditQueryParams())
    saveBlob(blob, `审计日志_${new Date().toISOString().slice(0, 10)}.csv`)
    notify('success', '审计日志导出已开始；本次导出已写入访问留痕。')
    await loadAuditLogs(auditPage.value)
  } catch (error) {
    notifyError(error)
  } finally {
    auditExporting.value = false
  }
}

const openAuditDetail = async (row) => {
  auditDetailOpen.value = true
  auditDetailLoading.value = true
  auditDetail.value = null
  try {
    auditDetail.value = await getAuditLog(row.id)
  } catch (error) {
    notifyError(error)
  } finally {
    auditDetailLoading.value = false
  }
}

const loadAuditAccess = async (page = auditAccessPage.value) => {
  auditAccessLoading.value = true
  try {
    const data = (await listAuditAccessLogs({ page, size: 20 })) || {}
    auditAccessRows.value = data.content || []
    auditAccessTotal.value = data.total || 0
    auditAccessPage.value = data.page ?? page
  } catch (error) {
    notifyError(error)
  } finally {
    auditAccessLoading.value = false
  }
}

const openAuditAccess = async () => {
  auditAccessOpen.value = true
  await loadAuditAccess(0)
}

const withdrawReview = async (item) => {
  const reason = window.prompt('请填写撤回审核原因（写入审计日志）', '审核信息需重新核对，撤回审核')
  if (reason === null) return
  if (!reason.trim()) return notify('error', '撤回审核原因不能为空')
  try {
    await withdrawSubmissionReview(item.id, reason.trim())
    notify('success', `申报 #${item.id} 已撤回审核，回到待审核`)
    await loadSubmissions()
  } catch (error) {
    notifyError(error)
  }
}

/* ========================================================
   生命周期
   ======================================================== */
const loadTab = (key) => {
  if (key === 'grades') return
  if (key === 'periods') loadPeriods()
  else if (key === 'students') {
    if (archiveKind.value === 'teachers') loadTeachers()
    else loadStudents()
  } else if (key === 'submissions') openSubmissionsTab()
  else if (key === 'watermark') loadWatermark()
  else if (key === 'audit') openAudit()
  else {
    initCalc()
    loadNotifications()
  }
}

const switchTab = (key) => {
  // 深链可能带管理员专属分区（audit 等）：当前角色不可见时退回默认分区。
  const allowed = tabs.value.some((item) => item.key === key) ? key : DEFAULT_TAB
  tab.value = allowed
  syncTabQuery(allowed)
  loadTab(allowed)
}

const refreshCurrent = () => {
  if (tab.value === 'grades') gradePanelKey.value += 1
  else if (tab.value === 'periods') loadPeriods()
  else if (tab.value === 'students') {
    if (archiveKind.value === 'teachers') loadTeachers()
    else loadStudents()
  } else if (tab.value === 'submissions') loadSubmissions()
  else if (tab.value === 'watermark') loadWatermark()
  else if (tab.value === 'audit') openAudit()
  else {
    initCalc()
    loadNotifications()
  }
}

/** 成绩确认后，带着学年/班级/学期直接进入建周期弹窗。 */
const onCreatePeriodFromGrade = (payload) => {
  tab.value = 'periods'
  syncTabQuery('periods')
  openPeriodModal()
  periodForm.academicYear = payload?.academicYear || ''
  periodForm.className = payload?.className || ''
  periodForm.term = payload?.term || '全学年'
  loadPeriods()
}

const loadRejectionReasons = async () => {
  try {
    rejectionReasonOptions.value = (await listRejectionReasons()) || []
  } catch {
    rejectionReasonOptions.value = []
  }
}

/**
 * 旧 ?tab=roster 深链（原“学生导入”独立分区）：落到师生档案 · 学生档案并展开导入面板，
 * 同时把地址栏归一到 ?tab=students，避免刷新后反复走兼容逻辑。
 */
const consumeLegacyRosterLink = () => {
  if (!isLegacyRosterLink() || !isAdmin.value) return
  const nextQuery = { ...route.query, tab: 'students' }
  delete nextQuery.kind
  router.replace({ query: nextQuery })
  nextTick(openStudentImport)
}

onMounted(() => {
  const initial = tabFromQuery()
  if (initial) tab.value = tabs.value.some((item) => item.key === initial) ? initial : DEFAULT_TAB
  const initialKind = archiveKindFromQuery()
  if (isAdmin.value && initialKind === 'teachers') archiveKind.value = 'teachers'
  loadPeriods()
  if (archiveKind.value === 'teachers') loadTeachers()
  loadStudents()
  loadNotifications()
  loadRejectionReasons()
  if (tab.value === 'submissions') openSubmissionsTab()
  else if (tab.value === 'watermark') loadWatermark()
  else if (tab.value === 'audit') openAudit()
  else if (tab.value === 'calc') initCalc()
  consumeLegacyRosterLink()
})

/** 管理空间等工作台深链跳进来时，跟随 ?tab= 切换分区。 */
watch(
  () => route.query.tab,
  () => {
    if (route.name !== 'evaluation-manage') return
    const key = tabFromQuery() || DEFAULT_TAB
    if (key !== tab.value) switchTab(key)
    consumeLegacyRosterLink()
  }
)

/** 二级分区深链：?kind=teachers 直接落到教师档案。 */
watch(
  () => route.query.kind,
  () => {
    if (route.name !== 'evaluation-manage') return
    const kind = archiveKindFromQuery()
    if (isAdmin.value && kind !== archiveKind.value) switchArchiveKind(kind)
  }
)
</script>

<template>
  <div class="eval">
    <div class="eval__head">
      <div>
        <h2>综测管理</h2>
        <p class="text-3 text-sm">
          {{ isAdmin
            ? '成绩导入、申报周期、师生档案（学生 / 教师名单批量导入）、申报审核与计算任务统一管理（管理员）'
            : isCounselor
              ? '成绩导入、申报周期、学生角色与申报审核（辅导员）'
              : isHeadTeacher
                ? '仅限本人所带班级：成绩导入、申报周期与申报审核（班主任）'
                : '全校申报周期与推送审核（校领导）' }}
        </p>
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
                  <button
                    v-else
                    class="btn btn--ghost btn--sm"
                    @click="unarchiveCurrentPeriod(period)"
                  >
                    <LIcon name="Unlock" :size="14" /> 取消归档
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- ================= 2. 师生档案（学生 + 教师，含名单批量导入） ================= -->
    <section v-if="tab === 'students'" class="eval__archive-bar">
      <div v-if="isAdmin" class="segmented eval__sub-tabs">
        <button
          v-for="item in [{ key: 'students', label: '学生档案' }, { key: 'teachers', label: '教师档案' }]"
          :key="item.key"
          class="segmented__item"
          :class="{ 'is-active': archiveKind === item.key }"
          @click="switchArchiveKind(item.key)"
        >
          <LIcon :name="item.key === 'students' ? 'Users' : 'Contact'" :size="15" />
          {{ item.label }}
        </button>
      </div>
      <span class="text-3 text-xs">
        {{ !isAdmin
          ? `学生 ${students.length} 人 · ${isCounselor ? '可在这里调整学生角色权限等级' : '仅可查看'}`
          : archiveKind === 'students'
            ? `在册学生 ${students.length} 人 · 导入或手动新增后自动创建账号与默认角色`
            : `教师 ${teachers.length} 人 · 角色可叠加：辅导员 / 班主任（绑定班级）/ 校领导` }}
      </span>
    </section>

    <TeacherProfilePanel
      v-if="isAdmin && tab === 'students' && archiveKind === 'teachers'"
      ref="teacherPanelRef"
      :reload-key="teacherReloadKey"
      @changed="onTeacherChanged"
    />

    <section v-if="isAdmin && tab === 'students' && archiveKind === 'teachers'" class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="Contact" :size="17" /> 教师列表</h3>
        <div class="eval__actions">
          <button class="btn btn--outline btn--sm" @click="loadTeachers">刷新</button>
          <button class="btn btn--outline btn--sm" @click="openTeacherImport()">
            <LIcon name="Upload" :size="15" /> 批量导入
          </button>
          <button class="btn btn--primary btn--sm" @click="openTeacherForm()">
            <LIcon name="Plus" :size="15" /> 手动新增教师
          </button>
        </div>
      </header>
      <div v-if="teachersLoading" class="eval__state">加载中…</div>
      <div v-else-if="!teachers.length" class="eval__empty">
        <EmptyState icon="Contact" title="暂无教师档案" hint="可手动新增或使用教师模板批量导入。" />
      </div>
      <div v-else class="eval__table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>工号</th><th>姓名</th><th>性别</th><th>学院</th><th>职称</th>
              <th>角色权限</th><th>联系电话</th><th>邮箱</th><th>状态</th><th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="teacher in teachers" :key="teacher.id">
              <td class="fw-6">{{ teacher.employeeNo }}</td>
              <td>{{ teacher.name || '—' }}</td>
              <td>{{ teacher.gender || '—' }}</td>
              <td class="text-xs">{{ teacher.college || '—' }}</td>
              <td>{{ teacher.title || '—' }}</td>
              <td>
                <div class="eval__role-tags">
                  <span
                    v-for="label in (teacher.roleLabels || ['普通老师'])"
                    :key="label"
                    class="badge"
                    :class="label === '普通老师' ? 'badge--info' : 'badge--primary'"
                  >{{ label }}</span>
                </div>
                <div v-if="teacher.classNames && teacher.classNames.length" class="text-3 text-xs">
                  班级：{{ teacher.classNames.join('、') }}
                </div>
              </td>
              <td class="text-xs">{{ teacher.phone || '—' }}</td>
              <td class="text-xs">{{ teacher.email || '—' }}</td>
              <td>
                <span class="badge" :class="teacher.rosterActive ? 'badge--success' : 'badge--warning'">
                  {{ teacher.rosterActive ? '在册' : '已停用' }}
                </span>
              </td>
              <td>
                <div class="eval__actions">
                  <button class="btn btn--outline btn--sm" :disabled="!teacher.canEdit" @click="openTeacherForm(teacher)">
                    <LIcon name="SquarePen" :size="14" /> 编辑
                  </button>
                  <button class="btn btn--ghost btn--sm" title="调整辅导员/班主任/校领导角色并绑定班级" @click="openTeacherRoleModal(teacher)">
                    <LIcon name="ShieldCheck" :size="14" /> 角色
                  </button>
                  <button
                    class="btn btn--ghost btn--sm"
                    :class="{ eval__danger: teacher.rosterActive }"
                    @click="toggleTeacher(teacher)"
                  >
                    {{ teacher.rosterActive ? '停用' : '恢复' }}
                  </button>
                  <button class="btn btn--ghost btn--sm" title="重置为初始密码 123456" @click="resetPassword('teacher', teacher)">
                    <LIcon name="KeyRound" :size="14" /> 重置密码
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 学生名单批量导入：直接内嵌在师生档案 · 学生档案里，不再单独占一个顶层分区 -->
    <StudentRosterPanel
      v-if="isAdmin && tab === 'students' && archiveKind === 'students'"
      ref="studentImportRef"
      @changed="onStudentImportChanged"
    />

    <section v-if="tab === 'students' && archiveKind === 'students' && canViewStudents" class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="GraduationCap" :size="17" /> 学生档案</h3>
        <div class="eval__actions">
          <button class="btn btn--outline btn--sm" @click="loadStudents">刷新</button>
          <button v-if="isAdmin" class="btn btn--outline btn--sm" title="学院-专业-班级字典：新增后手动录入与名单导入即可选用" @click="openClassModal()">
            <LIcon name="School" :size="15" /> 新增班级
          </button>
          <button v-if="isAdmin" class="btn btn--primary btn--sm" @click="openStudentModal()">
            <LIcon name="Plus" :size="15" /> 手动新增学生
          </button>
          <button v-if="isAdmin" class="btn btn--outline btn--sm" @click="openStudentImport()">
            <LIcon name="Upload" :size="15" /> 批量导入
          </button>
        </div>
      </header>

      <div v-if="studentsLoading" class="eval__state">加载中…</div>
      <div v-else-if="!students.length" class="eval__empty">
        <EmptyState
          icon="GraduationCap"
          title="暂无学生档案"
          hint="可通过「批量导入」上传名单，或点击「手动新增学生」录入。"
        />
      </div>
      <div v-else class="eval__table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>ID</th>
              <th>userId</th>
              <th>姓名</th>
              <th>学号</th>
              <th>学院</th>
              <th>专业</th>
              <th>班级</th>
              <th>角色权限等级</th>
              <th>账号状态</th>
              <th>冻结原因 / 时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="student in students" :key="student.id">
              <td>{{ student.id }}</td>
              <td>{{ student.userId }}</td>
              <td>{{ studentRoles[student.id]?.studentName || '—' }}</td>
              <td class="fw-6">{{ student.studentNumber }}</td>
              <td class="text-xs">{{ student.college || '—' }}</td>
              <td class="text-xs">{{ student.major || '—' }}</td>
              <td>{{ student.className || '—' }}</td>
              <td>
                <span class="badge" :class="roleLevelOf(student.id) > 1 ? 'badge--primary' : 'badge--info'">
                  L{{ roleLevelOf(student.id) }} · {{ roleLabelOf(student.id) }}
                </span>
                <span v-if="student.rosterActive === false" class="badge badge--warning">已移出在册</span>
              </td>
              <td>
                <span class="badge" :class="student.graduatedFrozen ? 'badge--danger' : 'badge--success'">
                  {{ student.graduatedFrozen ? '已冻结' : '正常' }}
                </span>
              </td>
              <td class="text-xs">
                <template v-if="student.graduatedFrozen">
                  <div>{{ student.frozenReason || '毕业冻结' }}</div>
                  <div class="text-3">冻结于 {{ formatDateTime(student.frozenAt) }}</div>
                </template>
                <span v-else class="text-3">—</span>
              </td>
              <td>
                <div class="eval__actions">
                  <template v-if="isAdmin">
                    <button
                      class="btn btn--outline btn--sm"
                      :disabled="student.graduatedFrozen"
                      :title="student.graduatedFrozen ? '冻结学生档案不可编辑，请先解冻' : '编辑学生档案'"
                      @click="openStudentModal(student)"
                    >
                      <LIcon name="SquarePen" :size="14" /> 编辑
                    </button>
                    <button
                      v-if="!student.graduatedFrozen"
                      class="btn btn--outline btn--sm eval__danger"
                      title="毕业冻结：立即停用申报入口"
                      @click="openFreezeModal(student, 'freeze')"
                    >
                      <LIcon name="Lock" :size="14" /> 冻结
                    </button>
                    <button
                      v-else
                      class="btn btn--primary btn--sm"
                      title="手动解冻：延期毕业、复学等，需填写原因"
                      @click="openFreezeModal(student, 'unfreeze')"
                    >
                      <LIcon name="KeyRound" :size="14" /> 解冻
                    </button>
                    <button class="btn btn--ghost btn--sm" title="查看冻结/解冻审计记录" @click="openFreezeLogs(student)">
                      <LIcon name="History" :size="14" /> 冻结记录
                    </button>
                  </template>
                  <button
                    v-if="studentRoles[student.id]?.canEdit !== false"
                    class="btn btn--ghost btn--sm"
                    title="调整角色权限等级（仅辅导员与超管）"
                    @click="openRoleModal(student)"
                  >
                    <LIcon name="ShieldCheck" :size="14" /> 角色
                  </button>
                  <button v-if="isAdmin" class="btn btn--ghost btn--sm" title="重置为初始密码 123456" @click="resetPassword('student', student)">
                    <LIcon name="KeyRound" :size="14" /> 重置密码
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- ================= 3. 申报审核 ================= -->
    <section v-if="tab === 'submissions'" class="card">
      <p v-if="isSchoolLeader && !isAdmin && !isCounselor" class="text-3 text-xs" style="margin-bottom: 8px">
        校领导只看到被老师/辅导员/班主任推送的申报；需要全量数据请让对应老师推送或使用申报清单导出。
      </p>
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
          <button class="btn btn--outline btn--sm" :disabled="!periods.length" @click="openExportModal">
            导出申报清单
          </button>
          <button class="btn btn--outline btn--sm" @click="openExportLogs">导出记录</button>
          <button class="btn btn--outline btn--sm" :disabled="!selectedPeriodId" @click="exportTransitions">
            导出流转记录
          </button>
          <button class="btn btn--outline btn--sm eval__danger" :disabled="!selectedPendingIds.length" @click="openBatchRejectModal">
            批量驳回（{{ selectedPendingIds.length }}）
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
              <th class="eval__check-col">
                <input
                  v-if="pendingIds.length"
                  type="checkbox"
                  :checked="allPendingSelected"
                  title="全选本页待审核申报"
                  @change="toggleSelectAll"
                />
              </th>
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
                <span v-if="item.pushedTo" class="badge badge--warning" :title="`推送人：${item.pushedByName || '—'}`">
                  已推送{{ item.pushedTo === 'SCHOOL_LEADER' ? '校领导' : '辅导员' }}
                </span>
                <span v-if="item.status === 'DUPLICATE' && item.duplicateOfId" class="text-3 text-xs eval__retained">
                  保留 #{{ item.duplicateOfId }}
                </span>
              </td>
              <td class="fw-6">{{ item.approvedScore === null || item.approvedScore === undefined ? '—' : item.approvedScore }}</td>
              <td class="text-3 text-xs">{{ formatDateTime(item.updatedAt) }}</td>
              <td class="eval__actions">
                <button
                  class="btn btn--outline btn--sm"
                  title="查看该申报上传的证明材料图片"
                  @click="openMaterialViewer(item)"
                >
                  <LIcon name="Image" :size="14" /> 查看图片
                </button>
                <button class="btn btn--primary btn--sm" @click="openReview('APPROVED', item)">通过</button>
                <button class="btn btn--outline btn--sm eval__danger" @click="openReview('REJECTED', item)">驳回</button>
                <button class="btn btn--outline btn--sm" @click="openReview('RETURNED', item)">退回补充</button>
                <button class="btn btn--ghost btn--sm" @click="openReview('DUPLICATE', item)">标记重复</button>
                <button
                  v-if="item.status === 'APPROVED'"
                  class="btn btn--ghost btn--sm eval__danger"
                  @click="openReview('INVALID', item)"
                >
                  标记无效
                </button>
                <button
                  v-if="item.status === 'IN_REVIEW'"
                  class="btn btn--ghost btn--sm"
                  @click="withdrawReview(item)"
                >
                  撤回审核
                </button>
                <button class="btn btn--ghost btn--sm" @click="openTransitions(item)">
                  <LIcon name="History" :size="14" /> 流转
                </button>
                <button class="btn btn--ghost btn--sm" title="把材料推送给辅导员或校领导处理" @click="openPushModal(item)">
                  <LIcon name="Send" :size="14" /> 推送
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- ================= 申报图片查看弹窗 ================= -->
    <div v-if="materialViewer" class="eval__mask" @click.self="materialViewer = null">
      <div class="card eval__modal eval__modal--wide">
        <header class="eval__modal-head">
          <b>申报图片 · #{{ materialViewer.item.id }} {{ materialViewer.item.title }}</b>
          <button class="btn btn--ghost btn--sm" @click="materialViewer = null">关闭</button>
        </header>
        <div class="eval__modal-body">
          <p class="text-3 text-xs">点击图片可在新窗口查看带水印原件；仅展示该申报上传的证明材料。</p>
          <div v-if="materialViewerLoading" class="text-3 text-xs">加载中…</div>
          <p v-else-if="!materialViewerItems.length" class="text-3 text-xs">该申报暂无上传材料</p>
          <div v-else class="eval__material-grid">
            <div v-for="material in materialViewerItems" :key="material.id" class="eval__material-card">
              <button
                type="button"
                class="eval__material-thumb"
                :disabled="Boolean(material.status && material.status !== 'READY')"
                :title="material.failureReason || materialStatusLabel(material)"
                @click="openMaterialPreview(material)"
              >
                <img
                  v-if="isImageMaterial(material) && (!material.status || material.status === 'READY')"
                  :src="materialPreviewUrl(material.id)"
                  :alt="material.filename || `材料 #${material.id}`"
                />
                <span v-else class="eval__material-placeholder">
                  <LIcon name="FileText" :size="28" />
                  {{ material.status && material.status !== 'READY' ? materialStatusLabel(material) : '点击查看文件' }}
                </span>
              </button>
              <div class="eval__material-meta">
                <span class="text-xs" :title="material.filename">{{ material.filename || `材料 #${material.id}` }}</span>
                <span class="badge" :class="materialBadgeClass(material)">{{ materialStatusLabel(material) }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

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
        <p class="text-3 text-xs eval__calc-hint">
          学年与班级只列出未归档的申报周期；已归档的周期需先在「申报周期」里点「取消归档」，恢复为已关闭后才能重算。
        </p>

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

    <!-- ================= 6. 审计日志 ================= -->
    <section v-if="tab === 'audit'" class="eval__stack">
      <div class="card">
        <header class="card__header">
          <h3 class="card__title"><LIcon name="History" :size="17" /> 审计日志</h3>
          <div class="eval__actions">
            <button class="btn btn--outline btn--sm" @click="openAudit">刷新</button>
            <button class="btn btn--outline btn--sm" @click="openAuditAccess">
              <LIcon name="Eye" :size="14" /> 访问留痕
            </button>
            <button class="btn btn--primary btn--sm" :disabled="auditExporting" @click="exportAudit">
              <LIcon name="Download" :size="14" /> {{ auditExporting ? '导出中…' : '导出 CSV' }}
            </button>
          </div>
        </header>

        <div class="card__body">
          <p class="text-3 text-sm">
            审核、删除、修改、周期设置等操作统一写入独立日志表，只追加不更新不删除；普通审核教师与学生无查看权限。
            保留期不少于学年结束后 {{ auditMeta.retentionYears }} 年，系统不提供清理入口。
          </p>

          <div class="eval__form-grid eval__audit-filters">
            <label class="eval__field">
              <span class="text-3 text-xs">操作人账号 / 姓名</span>
              <input v-model="auditFilters.actor" class="input" placeholder="如 admin / 张老师" @keyup.enter="loadAuditLogs(0)" />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">操作类型</span>
              <select v-model="auditFilters.operationType" class="select">
                <option value="">全部类型</option>
                <option v-for="item in auditMeta.operations" :key="item.code" :value="item.code">
                  {{ item.label }}
                </option>
              </select>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">操作分类</span>
              <select v-model="auditFilters.category" class="select">
                <option value="">全部分类</option>
                <option v-for="item in auditMeta.categories" :key="item.code" :value="item.code">
                  {{ item.label }}
                </option>
              </select>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">对象类型</span>
              <select v-model="auditFilters.objectType" class="select">
                <option value="">全部对象</option>
                <option v-for="item in auditMeta.objectTypes" :key="item.code" :value="item.code">
                  {{ item.label }}
                </option>
              </select>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">对象 ID / 申报 ID</span>
              <input v-model="auditFilters.objectId" class="input" inputmode="numeric" placeholder="如 12" @keyup.enter="loadAuditLogs(0)" />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">学年</span>
              <select v-model="auditFilters.academicYear" class="select">
                <option value="">全部学年</option>
                <option v-for="year in auditArchives" :key="year.academicYear" :value="year.academicYear">
                  {{ year.academicYear }}（{{ year.total }} 条）
                </option>
              </select>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">开始时间</span>
              <input v-model="auditFilters.from" class="input" type="datetime-local" />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">结束时间</span>
              <input v-model="auditFilters.to" class="input" type="datetime-local" />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">关键词</span>
              <input v-model="auditFilters.keyword" class="input" placeholder="原因、备注、前后快照" @keyup.enter="loadAuditLogs(0)" />
            </label>
          </div>

          <div class="eval__actions eval__audit-actions">
            <button class="btn btn--primary btn--sm" @click="loadAuditLogs(0)">查询</button>
            <button class="btn btn--outline btn--sm" @click="resetAuditFilters">重置</button>
            <span class="text-3 text-xs">共 {{ auditTotal }} 条</span>
          </div>

          <div v-if="auditArchives.length" class="eval__archive-row">
            <span class="text-3 text-xs">学年归档：</span>
            <button
              v-for="year in auditArchives"
              :key="year.academicYear"
              class="badge badge--info eval__archive-chip"
              :class="{ 'is-active': auditFilters.academicYear === year.academicYear }"
              @click="auditFilters.academicYear = year.academicYear; loadAuditLogs(0)"
            >
              {{ year.academicYear }} · {{ year.total }} 条 · 保留至 {{ formatDateTime(year.retainUntil) }}
            </button>
          </div>
          <p v-if="auditArchiveNote" class="text-3 text-xs">{{ auditArchiveNote }}</p>

          <div v-if="auditLoading" class="eval__state">加载中…</div>
          <div v-else-if="!auditRows.length" class="eval__empty">
            <EmptyState icon="History" title="暂无审计日志" hint="调整筛选条件，或等待审核、删除、修改操作产生日志。" />
          </div>
          <div v-else class="eval__table-wrap">
            <table class="table eval__audit-table">
              <thead>
                <tr>
                  <th>日志ID</th>
                  <th>操作时间</th>
                  <th>操作类型</th>
                  <th>对象</th>
                  <th>操作人</th>
                  <th>变更字段</th>
                  <th>原因 / 备注</th>
                  <th>IP / 终端</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in auditRows" :key="row.id">
                  <td>{{ row.id }}</td>
                  <td class="text-3 text-xs">{{ formatDateTime(row.occurredAt) }}</td>
                  <td>
                    <span class="badge badge--primary">{{ row.operationLabel || auditOperationLabel(row.operationType) }}</span>
                    <span class="text-3 text-xs">{{ row.categoryLabel || auditCategoryLabel(row.category) }}</span>
                  </td>
                  <td class="text-xs">
                    {{ row.objectTypeLabel || auditObjectLabel(row.objectType) }}
                    <span v-if="row.objectId !== null && row.objectId !== undefined">#{{ row.objectId }}</span>
                    <span v-if="row.academicYear" class="text-3"><br />{{ row.academicYear }}</span>
                  </td>
                  <td class="text-xs">
                    {{ row.actorName || row.actorAccount || '—' }}
                    <span v-if="row.actorAccount" class="text-3"><br />{{ row.actorAccount }}</span>
                    <span v-if="row.actorRole" class="text-3"><br />{{ auditRoleText(row.actorRole) }}</span>
                  </td>
                  <td class="text-3 text-xs eval__audit-changes">{{ auditChangeFields(row.changes) }}</td>
                  <td class="text-3 text-xs eval__audit-reason">
                    {{ row.reason || '—' }}
                    <span v-if="row.remark"><br />备注：{{ row.remark }}</span>
                  </td>
                  <td class="text-3 text-xs">
                    {{ row.ipAddress || '—' }}
                    <span v-if="row.terminal"><br />{{ row.terminal }}</span>
                  </td>
                  <td>
                    <button class="btn btn--ghost btn--sm" @click="openAuditDetail(row)">详情</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="eval__pager">
            <button class="btn btn--outline btn--sm" :disabled="auditPage <= 0 || auditLoading" @click="changeAuditPage(-1)">上一页</button>
            <span class="text-3 text-xs">第 {{ auditPage + 1 }} / {{ auditPageCount }} 页</span>
            <button class="btn btn--outline btn--sm" :disabled="auditPage + 1 >= auditPageCount || auditLoading" @click="changeAuditPage(1)">下一页</button>
          </div>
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
              <select
                v-model="periodForm.className"
                class="select"
                :disabled="Boolean(editingPeriodId) || periodClassesLoading"
              >
                <option value="">{{ periodClassesLoading ? '加载班级中…' : '请选择班级' }}</option>
                <option v-for="name in periodClassSelectOptions" :key="name" :value="name">{{ name }}</option>
              </select>
              <span v-if="!periodClassesLoading && !periodClassSelectOptions.length" class="text-3 text-xs">
                暂无学生档案，无法确定班级
              </span>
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

    <!-- ================= 教师角色弹窗（辅导员 / 班主任 / 校领导 可叠加） ================= -->
    <div v-if="teacherRoleModal" class="eval__mask" @click.self="teacherRoleModal = null">
      <div class="card eval__modal">
        <header class="eval__modal-head">
          <b>教师角色 · {{ teacherRoleModal.teacher.employeeNo }} {{ teacherRoleModal.teacher.name }}</b>
          <button class="btn btn--ghost btn--sm" @click="teacherRoleModal = null">关闭</button>
        </header>
        <div class="eval__modal-body">
          <p class="text-3 text-xs">
            「普通老师」是基础身份，始终保留；下面的角色可以叠加勾选，权限取并集。
            班主任必须绑定所带班级，且只能操作绑定班级的数据。
          </p>
          <div class="eval__role-options">
            <label v-for="item in TEACHER_ROLE_OPTIONS" :key="item.code" class="eval__role-option">
              <input v-model="teacherRoleModal.roles" type="checkbox" :value="item.code" />
              <span>
                <b>{{ item.label }}</b>
                <small>{{ item.hint }}</small>
              </span>
            </label>
          </div>
          <label v-if="teacherRoleModal.roles.includes('HEAD_TEACHER')" class="eval__field">
            <span class="text-3 text-xs">所带班级（可多选，Ctrl/⌘ 点选）*</span>
            <select v-model="teacherRoleModal.classNames" class="select" multiple size="6">
              <option v-for="className in allClassOptions" :key="className" :value="className">
                {{ className }}
              </option>
            </select>
          </label>
          <label class="eval__field">
            <span class="text-3 text-xs">调整原因（写入审计日志）</span>
            <textarea
              v-model="teacherRoleModal.reason"
              class="textarea"
              rows="2"
              maxlength="500"
              placeholder="如：2026 年 9 月起担任计科 2026 级 1 班班主任"
            />
          </label>
        </div>
        <footer class="eval__modal-actions">
          <button class="btn btn--outline btn--sm" @click="teacherRoleModal = null">取消</button>
          <button class="btn btn--primary btn--sm" :disabled="teacherRoleModal.saving" @click="submitTeacherRoles">
            {{ teacherRoleModal.saving ? '保存中…' : '保存角色' }}
          </button>
        </footer>
      </div>
    </div>

    <!-- ================= 推送审核弹窗 ================= -->
    <div v-if="pushModal" class="eval__mask" @click.self="pushModal = null">
      <div class="card eval__modal">
        <header class="eval__modal-head">
          <b>推送审核材料 · 申报 #{{ pushModal.item.id }}</b>
          <button class="btn btn--ghost btn--sm" @click="pushModal = null">关闭</button>
        </header>
        <div class="eval__modal-body">
          <p class="text-3 text-xs">
            把材料转给辅导员或校领导处理，申报状态与分数不变；推送记录会写入审计日志。
            校领导的申报列表只显示推送给校领导的条目。
          </p>
          <div class="eval__form-grid">
            <label class="eval__field">
              <span class="text-3 text-xs">推送给 *</span>
              <select v-model="pushModal.target" class="select">
                <option value="COUNSELOR">辅导员</option>
                <option value="SCHOOL_LEADER">校领导</option>
              </select>
            </label>
            <label class="eval__field" style="grid-column: 1 / -1">
              <span class="text-3 text-xs">推送说明（写入审计日志）</span>
              <textarea v-model="pushModal.reason" class="textarea" rows="2" maxlength="500" placeholder="如：奖项等级需校领导确认" />
            </label>
          </div>
        </div>
        <footer class="eval__modal-actions">
          <button class="btn btn--outline btn--sm" @click="pushModal = null">取消</button>
          <button class="btn btn--primary btn--sm" :disabled="pushModal.saving" @click="submitPush">
            {{ pushModal.saving ? '推送中…' : '确认推送' }}
          </button>
        </footer>
      </div>
    </div>

    <!-- ================= 角色权限等级弹窗 ================= -->
    <div v-if="roleModal" class="eval__mask" @click.self="roleModal = null">
      <div class="card eval__modal">
        <header class="eval__modal-head">
          <b>角色权限等级 · {{ roleModal.student.studentNumber }}</b>
          <button class="btn btn--ghost btn--sm" @click="roleModal = null">关闭</button>
        </header>
        <div class="eval__modal-body">
          <p class="text-3 text-xs">
            学生名单导入时已自动创建角色（默认普通学生）。进入班委、院学生会或校学生会后在这里调整等级，
            等级会同步账号权限并写入审计日志；成绩与历史申报数据不受影响。
          </p>
          <div class="eval__form-grid">
            <label class="eval__field">
              <span class="text-3 text-xs">当前等级</span>
              <input class="input" :value="`L${roleModal.role.level} · ${roleModal.role.roleLabel}`" disabled />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">调整为</span>
              <select v-model="roleModal.roleCode" class="select">
                <option v-for="item in roleModal.role.options" :key="item.code" :value="item.code">
                  L{{ item.level }} · {{ item.label }}
                </option>
              </select>
            </label>
            <label class="eval__field" style="grid-column: 1 / -1">
              <span class="text-3 text-xs">调整原因（写入审计日志）</span>
              <textarea
                v-model="roleModal.remark"
                class="textarea"
                rows="2"
                maxlength="500"
                placeholder="如：2026 年 9 月当选院学生会宣传部干事"
              />
            </label>
          </div>
          <p v-if="roleModal.role.updatedAt" class="text-3 text-xs">
            最近调整：{{ formatDateTime(roleModal.role.updatedAt) }}
            <template v-if="roleModal.role.updatedByName"> · {{ roleModal.role.updatedByName }}</template>
          </p>
        </div>
        <footer class="eval__modal-actions">
          <button class="btn btn--outline btn--sm" @click="roleModal = null">取消</button>
          <button class="btn btn--primary btn--sm" :disabled="roleModal.saving" @click="submitRole">
            {{ roleModal.saving ? '保存中…' : '保存等级' }}
          </button>
        </footer>
      </div>
    </div>

    <!-- ================= 新增班级弹窗 ================= -->
    <div v-if="classModal" class="eval__mask eval__mask--top" @click.self="classModal = false">
      <div class="card eval__modal">
        <div class="eval__modal-head">
          <b>新增班级</b>
          <button class="btn btn--ghost btn--sm" @click="classModal = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <div class="eval__form-grid">
            <label class="eval__field">
              <span class="text-3 text-xs">学院 *</span>
              <input
                v-model.trim="classForm.college"
                class="input"
                list="class-college-options"
                maxlength="128"
                placeholder="如 数字技术应用产业学院"
              />
              <datalist id="class-college-options">
                <option v-for="item in classCollegeOptions" :key="item" :value="item" />
              </datalist>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">专业 *</span>
              <input
                v-model.trim="classForm.major"
                class="input"
                list="class-major-options"
                maxlength="128"
                placeholder="如 数据科学与大数据技术"
              />
              <datalist id="class-major-options">
                <option v-for="item in classMajorOptions" :key="item" :value="item" />
              </datalist>
            </label>
            <label class="eval__field eval__field--wide">
              <span class="text-3 text-xs">班级 *</span>
              <input
                v-model.trim="classForm.className"
                class="input"
                list="class-class-options"
                maxlength="128"
                placeholder="如 数据科学2026级1班"
              />
              <datalist id="class-class-options">
                <option v-for="item in classClassOptions" :key="item" :value="item" />
              </datalist>
            </label>
          </div>
          <p class="text-3 text-xs">
            新增后立即生效：手动新增学生、编辑学生档案与名单批量导入都可选用该班级。
            学院 / 专业如已存在，请沿用字典中的原名，避免产生重复项。
          </p>
          <div class="eval__modal-actions">
            <button class="btn btn--outline btn--sm" @click="classModal = false">取消</button>
            <button class="btn btn--primary btn--sm" :disabled="classSubmitting" @click="submitClass">
              {{ classSubmitting ? '保存中…' : '保存' }}
            </button>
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
              <span class="text-3 text-xs">学号 *</span>
              <input
                v-model="studentForm.studentNumber"
                class="input"
                maxlength="20"
                :disabled="Boolean(editingStudentId)"
                placeholder="如 2023010101"
              />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">姓名 *</span>
              <input v-model="studentForm.studentName" class="input" maxlength="64" placeholder="如 张三" />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">性别 *</span>
              <select v-model="studentForm.gender" class="select">
                <option value="男">男</option>
                <option value="女">女</option>
              </select>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">学院 *</span>
              <select v-model="studentForm.college" class="select" @change="onCollegeChange">
                <option value="">选择学院</option>
                <option v-for="item in dictColleges" :key="item.name" :value="item.name">{{ item.name }}</option>
              </select>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">专业 *</span>
              <select v-model="studentForm.major" class="select" :disabled="!studentForm.college" @change="onMajorChange">
                <option value="">选择专业</option>
                <option v-for="item in dictMajors" :key="item.name" :value="item.name">{{ item.name }}</option>
              </select>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">班级 *</span>
              <select v-model="studentForm.className" class="select" :disabled="!studentForm.major">
                <option value="">选择班级</option>
                <option v-for="item in dictClasses" :key="item" :value="item">{{ item }}</option>
              </select>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">入学年份 *</span>
              <input v-model.number="studentForm.enrollmentYear" class="input" type="number" min="1900" max="2100" step="1" />
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">联系电话（选填）</span>
              <input v-model="studentForm.phone" class="input" maxlength="11" placeholder="11 位手机号" />
            </label>
            <label class="eval__field eval__field--wide">
              <span class="text-3 text-xs">备注（写入审计日志）</span>
              <textarea v-model="studentForm.remark" class="textarea" rows="2" maxlength="500" placeholder="如：2026 级新生补录 / 转专业调整" />
            </label>
          </div>
          <p v-if="!dictClasses.length" class="text-3 text-xs">
            当前学院 / 专业下没有可选班级，请先
            <button class="btn btn--ghost btn--sm" type="button" @click="openClassModal()">新增班级</button>
            后再回来录入。
          </p>
          <p class="text-3 text-xs">
            保存后同时创建登录账号（账号=学号，初始密码由系统配置）与默认“普通学生”角色；
            角色等级（班委 / 院学生会 / 校学生会）可在列表「角色」中调整。
            <template v-if="editingStudentId">学号与关联账号不可更换，已有申报的学生不能更换班级。</template>
          </p>
          <div class="eval__modal-actions">
            <button class="btn btn--outline btn--sm" @click="studentModal = false">取消</button>
            <button class="btn btn--primary btn--sm" :disabled="studentSubmitting" @click="submitStudent">
              {{ studentSubmitting ? '保存中…' : '保存' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ================= 冻结/解冻弹窗 ================= -->
    <div v-if="freezeModal" class="eval__mask" @click.self="freezeModal = null">
      <div class="card eval__modal">
        <div class="eval__modal-head">
          <b>
            {{ freezeModal.mode === 'freeze' ? '冻结学生账号' : '解冻学生账号' }} ·
            {{ freezeModal.student.studentNumber }}
          </b>
          <button class="btn btn--ghost btn--sm" @click="freezeModal = null">关闭</button>
        </div>
        <div class="eval__modal-body">
          <p class="text-sm eval__review-desc">
            <template v-if="freezeModal.mode === 'freeze'">
              冻结即时生效：该账号将无法新增申报、修改、撤回或上传材料；冻结前已提交、处于待审核或审核中的申报不会被作废，
              仍由审核环节按既有流程处理，已通过的历史结果继续可查。
            </template>
            <template v-else>
              解冻后该账号立即恢复申报资格。延期毕业、复学等情形请填写具体原因，解冻操作与原因会写入审计日志。
            </template>
          </p>
          <label class="eval__field">
            <span class="text-3 text-xs">
              {{ freezeModal.mode === 'freeze' ? '冻结原因（选填，默认“毕业冻结”）' : '解冻原因（必填）' }}
            </span>
            <textarea
              v-model="freezeModal.reason"
              class="input eval__textarea"
              maxlength="500"
              :placeholder="
                freezeModal.mode === 'freeze'
                  ? '如：2026 届毕业，学籍状态转为已毕业'
                  : '如：延期毕业 / 复学，经学院批准恢复申报资格'
              "
            />
          </label>
          <div class="eval__modal-actions">
            <button class="btn btn--outline btn--sm" @click="freezeModal = null">取消</button>
            <button
              class="btn btn--primary btn--sm"
              :disabled="freezeModal.submitting"
              @click="submitFreeze"
            >
              {{ freezeModal.submitting ? '提交中…' : freezeModal.mode === 'freeze' ? '确认冻结' : '确认解冻' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ================= 冻结记录弹窗 ================= -->
    <div v-if="freezeLogsModal" class="eval__mask" @click.self="freezeLogsModal = null">
      <div class="card eval__modal">
        <div class="eval__modal-head">
          <b>冻结变更记录 · {{ freezeLogsModal.student.studentNumber }}</b>
          <button class="btn btn--ghost btn--sm" @click="freezeLogsModal = null">关闭</button>
        </div>
        <div class="eval__modal-body">
          <div v-if="freezeLogsModal.loading" class="eval__state">加载中…</div>
          <EmptyState
            v-else-if="!freezeLogsModal.rows.length"
            icon="History"
            title="暂无冻结变更记录"
            hint="毕业冻结与解冻操作都会在此留存操作人、时间与原因。"
          />
          <ul v-else class="eval__freeze-logs">
            <li v-for="row in freezeLogsModal.rows" :key="row.id">
              <span class="badge" :class="row.operationType === 'STUDENT_FROZEN' ? 'badge--danger' : 'badge--success'">
                {{ row.operationLabel || row.operationType }}
              </span>
              <div>
                <p class="text-sm">原因：{{ row.reason || '—' }}</p>
                <p v-if="row.remark" class="text-3 text-xs">{{ row.remark }}</p>
                <p class="text-3 text-xs">
                  {{ row.actorName || row.actorAccount || '系统' }} · {{ formatDateTime(row.occurredAt) }}
                </p>
              </div>
            </li>
          </ul>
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
            <p v-if="reviewModal.item.reviewerName || reviewModal.item.reviewedAt" class="text-3 text-xs">
              上次审核：{{ reviewModal.item.reviewerName || `#${reviewModal.item.reviewerId}` }} ·
              {{ formatDateTime(reviewModal.item.reviewedAt) }}
              <template v-if="reviewModal.item.rejectionReason">
                · 意见：{{ reviewModal.item.rejectionReason }}
              </template>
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
            <div v-if="reviewModal.kind !== 'DUPLICATE'" class="eval__field">
              <span class="text-3 text-xs">预设常见原因（可多选，理由不能为空）</span>
              <div class="eval__reason-options">
                <button
                  v-for="option in reasonOptions"
                  :key="option.code"
                  type="button"
                  class="eval__reason-chip"
                  :class="{ 'is-active': reviewForm.codes.includes(option.code) }"
                  :title="option.hint"
                  @click="toggleReasonCode(option.code)"
                >
                  {{ option.label }}
                </button>
              </div>
            </div>
            <label class="eval__field">
              <span class="text-3 text-xs">
                {{
                  reviewModal.kind === 'DUPLICATE'
                    ? '判定依据 *（保存后统一标注“重复申报，不予计分”）'
                    : '补充说明（未选择预设原因时必填）'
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
                    : '请补充具体原因、需修改的材料或依据'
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
            <label class="eval__field">
              <span class="text-3 text-xs">审核备注（可选，写入流转记录）</span>
              <input
                v-model="reviewForm.remark"
                class="input"
                maxlength="1000"
                placeholder="如：已电话告知学生补齐材料"
              />
            </label>
            <p class="text-3 text-xs">
              预设原因与补充说明将合并为学生可见的完整理由；本次操作、理由与备注会追加到流转记录，历史记录不删除、不覆盖。
            </p>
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
          <p class="text-3 text-xs">
            将所选待审核申报统一标记为「已通过」，并使用同一审核分数。存在同类别/同事项重复申报、材料未就绪或近似图片线索的条目不会被批量放行，会在结果中逐条列出原因。
          </p>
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

    <!-- ================= 批量驳回弹窗 ================= -->
    <div v-if="batchRejectModal" class="eval__mask" @click.self="batchRejectModal = false">
      <div class="card eval__modal">
        <div class="eval__modal-head">
          <b>批量驳回 · {{ selectedPendingIds.length }} 条待审核申报</b>
          <button class="btn btn--ghost btn--sm" @click="batchRejectModal = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <p class="text-3 text-xs">
            驳回理由将统一应用到本次选中的全部条目，并逐条写入流转记录。系统逐条处理，单条失败不影响其他条目，失败条目保留原状，可在结果中单独重试。
          </p>
          <div class="eval__field">
            <span class="text-3 text-xs">预设常见原因（可多选，理由不能为空）</span>
            <div class="eval__reason-options">
              <button
                v-for="option in reasonOptions"
                :key="option.code"
                type="button"
                class="eval__reason-chip"
                :class="{ 'is-active': batchRejectForm.codes.includes(option.code) }"
                :title="option.hint"
                @click="toggleBatchReasonCode(option.code)"
              >
                {{ option.label }}
              </button>
            </div>
          </div>
          <label class="eval__field">
            <span class="text-3 text-xs">统一驳回理由（未选择预设原因时必填）</span>
            <textarea
              v-model="batchRejectForm.reason"
              class="input eval__textarea"
              rows="3"
              maxlength="1000"
              placeholder="请填写适用于本次全部选中条目的驳回说明"
            ></textarea>
          </label>
          <div class="eval__modal-actions">
            <button class="btn btn--outline btn--sm" @click="batchRejectModal = false">取消</button>
            <button class="btn btn--primary btn--sm" :disabled="batchSubmitting" @click="submitBatchReject">
              {{ batchSubmitting ? '提交中…' : '确认批量驳回' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ================= 批量结果弹窗 ================= -->
    <div v-if="batchResultModal" class="eval__mask" @click.self="batchResultModal = false">
      <div class="card eval__modal eval__modal--wide">
        <div class="eval__modal-head">
          <b>批量{{ batchResultKind === 'REJECTED' ? '驳回' : '通过' }}结果</b>
          <button class="btn btn--ghost btn--sm" @click="batchResultModal = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <div class="eval__stats">
            <div class="eval__stat"><span>总条数</span><b>{{ batchResult?.total || 0 }}</b></div>
            <div class="eval__stat"><span>成功</span><b>{{ batchResult?.successCount || 0 }}</b></div>
            <div class="eval__stat"><span>失败</span><b>{{ batchResult?.failureCount || 0 }}</b></div>
          </div>
          <p v-if="!batchResult?.failures?.length" class="text-3 text-sm">
            全部条目均已处理成功，结果已逐条回写。
          </p>
          <div v-else class="eval__table-wrap">
            <p class="text-3 text-xs">
              失败条目保持原状，不影响已成功条目；可点击「单独处理」重新审核，或修正材料后再次操作。
            </p>
            <table class="table">
              <thead>
                <tr>
                  <th>申报ID</th>
                  <th>标题</th>
                  <th>失败原因</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="failure in batchResult.failures" :key="failure.id">
                  <td>#{{ failure.id }}</td>
                  <td>{{ failure.title || '—' }}</td>
                  <td class="text-sm">{{ failure.reason }}</td>
                  <td>
                    <button class="btn btn--outline btn--sm" @click="retryBatchFailure(failure)">单独处理</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- ================= 导出申报清单弹窗 ================= -->
    <div v-if="exportModal" class="eval__mask" @click.self="exportModal = false">
      <div class="card eval__modal">
        <div class="eval__modal-head">
          <b>导出申报清单</b>
          <button class="btn btn--ghost btn--sm" @click="exportModal = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <p class="text-3 text-xs">
            清单由服务端生成 Excel，文件带导出人、导出时间、筛选条件与文件标识水印/元数据，并自动写入导出审计日志。
          </p>
          <p v-if="exportMeta" class="text-3 text-xs">
            当前角色：{{ exportMeta.roleLabel }} · 可见字段：{{ exportMeta.fields.join('、') }}。
            {{ exportMeta.scopeHint }}
          </p>
          <div class="eval__form-grid">
            <label class="eval__field">
              <span class="text-3 text-xs">学年 *</span>
              <select v-model="exportForm.academicYear" class="select" @change="exportForm.className = ''">
                <option value="">选择学年</option>
                <option v-for="year in exportYears" :key="year" :value="year">{{ year }}</option>
              </select>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">
                班级{{ wholeYearExportAllowed ? '（留空导出全部班级）' : ' *（辅导员仅可导出单个班级）' }}
              </span>
              <select v-model="exportForm.className" class="select">
                <option value="">全部班级</option>
                <option v-for="name in exportClassOptions" :key="name" :value="name">{{ name }}</option>
              </select>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">审核状态</span>
              <select v-model="exportForm.status" class="select">
                <option value="">全部状态</option>
                <option v-for="(meta, key) in REVIEW_STATUS" :key="key" :value="key">{{ meta.label }}</option>
              </select>
            </label>
            <label class="eval__field">
              <span class="text-3 text-xs">申报类别</span>
              <select v-model="exportForm.category" class="select">
                <option value="">全部类别</option>
                <option v-for="(label, key) in CATEGORY_LABELS" :key="key" :value="key">{{ label }}</option>
              </select>
            </label>
          </div>
          <div v-if="exportResult" class="eval__preview">
            <p class="text-sm"><b>文件已生成：</b>{{ exportResult.filename }}</p>
            <p class="text-3 text-xs">{{ exportResult.filters }}</p>
            <p class="text-3 text-xs">
              条数：{{ exportResult.rowCount }} · 文件标识：{{ exportResult.fileId }} · 过期时间：{{ formatDateTime(exportResult.expiresAt) }}
            </p>
            <button class="btn btn--outline btn--sm" :disabled="exporting" @click="downloadResult">
              {{ exporting ? '下载中…' : '重新下载' }}
            </button>
          </div>
          <div class="eval__modal-actions">
            <button class="btn btn--outline btn--sm" @click="exportModal = false">取消</button>
            <button class="btn btn--primary btn--sm" :disabled="exportCreating" @click="submitExport">
              {{ exportCreating ? '生成中…' : '生成并下载' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ================= 导出记录弹窗 ================= -->
    <div v-if="exportLogsModal" class="eval__mask" @click.self="exportLogsModal = false">
      <div class="card eval__modal eval__modal--wide">
        <div class="eval__modal-head">
          <b>导出留痕</b>
          <button class="btn btn--ghost btn--sm" @click="exportLogsModal = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <div class="eval__actions">
            <input
              v-model="exportLogQuery.account"
              class="input"
              placeholder="导出人账号 / 姓名"
              style="max-width: 200px"
              @keyup.enter="loadExportLogs"
            />
            <select v-model="exportLogQuery.exportType" class="select" @change="loadExportLogs">
              <option value="">全部类型</option>
              <option value="SUBMISSION_LIST">申报清单 Excel</option>
              <option value="SUBMISSION_LIST_CSV">申报清单 CSV</option>
              <option value="TRANSITION_LIST_CSV">流转记录 CSV</option>
              <option value="SCORE_LIST_CSV">成绩清单 CSV</option>
            </select>
            <button class="btn btn--outline btn--sm" @click="loadExportLogs">检索</button>
          </div>
          <div v-if="exportLogsLoading" class="eval__state">加载中…</div>
          <p v-else-if="!exportLogs.length" class="text-3 text-sm">暂无导出记录</p>
          <div v-else class="eval__table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>导出时间</th>
                  <th>导出人</th>
                  <th>角色</th>
                  <th>类型</th>
                  <th>筛选条件</th>
                  <th>字段范围</th>
                  <th>条数</th>
                  <th>文件标识</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="log in exportLogs" :key="log.id">
                  <td class="text-xs">{{ formatDateTime(log.createdAt) }}</td>
                  <td class="text-xs">{{ log.exporterName || '—' }}<br />{{ log.exporterAccount }}</td>
                  <td class="text-xs">{{ log.exporterRole || '—' }}</td>
                  <td class="text-xs">{{ exportTypeLabel(log.exportType) }}</td>
                  <td class="text-xs">{{ log.filters || '—' }}</td>
                  <td class="text-xs">{{ log.fieldScope || '—' }}</td>
                  <td>{{ log.rowCount }}</td>
                  <td class="text-xs">{{ log.fileId }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="text-3 text-xs">
            日志只追加，不提供删除或修改入口；如导出失败或越权调用，接口会直接报错且不生成文件。
          </p>
        </div>
      </div>
    </div>

    <!-- ================= 状态流转记录弹窗 ================= -->
    <div v-if="transitionModal" class="eval__mask" @click.self="transitionModal = false">
      <div class="card eval__modal eval__modal--wide">
        <div class="eval__modal-head">
          <b>状态流转记录 · {{ transitionTitle }}</b>
          <button class="btn btn--ghost btn--sm" @click="transitionModal = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <div v-if="transitionLoading" class="eval__state">加载中…</div>
          <p v-else-if="!transitionItems.length" class="text-3 text-sm">暂无流转记录</p>
          <ul v-else class="eval__timeline">
            <li v-for="log in transitionItems" :key="log.id" class="eval__timeline-item">
              <span class="badge badge--primary">{{ log.actionLabel || log.action }}</span>
              <p class="text-sm">
                <b>{{ log.fromStatusLabel || '—' }}</b>
                <span class="eval__timeline-arrow">→</span>
                <b>{{ log.toStatusLabel || '已撤回/删除' }}</b>
                <span v-if="log.reason" class="eval__timeline-reason"> · {{ log.reason }}</span>
              </p>
              <p v-if="log.remark" class="text-xs">备注：{{ log.remark }}</p>
              <p class="text-3 text-xs">
                {{ formatDateTime(log.createdAt) }} · 操作人
                {{ log.actorName || (log.actorUserId ? `#${log.actorUserId}` : '—') }}
                <template v-if="log.actorAccount">（{{ log.actorAccount }}）</template>
                <template v-if="log.actorRole"> · {{ log.actorRole }}</template>
              </p>
            </li>
          </ul>
          <p class="text-3 text-xs">
            流转记录按时间顺序长期留存，作为公示期复议、事后核查与审计追溯依据；系统不提供删除入口，管理员可在申报审核页按周期导出。
          </p>
        </div>
      </div>
    </div>

    <!-- ================= 审计日志详情 ================= -->
    <div v-if="auditDetailOpen" class="eval__mask" @click.self="auditDetailOpen = false">
      <div class="card eval__modal eval__modal--wide">
        <div class="eval__modal-head">
          <b>审计日志详情 · #{{ auditDetail?.id || '—' }}</b>
          <button class="btn btn--ghost btn--sm" @click="auditDetailOpen = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <div v-if="auditDetailLoading" class="eval__state">加载中…</div>
          <template v-else-if="auditDetail">
            <div class="eval__audit-meta">
              <p><span class="text-3">操作类型：</span><b>{{ auditDetail.operationLabel }}</b>（{{ auditDetail.operationType }}）</p>
              <p><span class="text-3">分类：</span>{{ auditDetail.categoryLabel }}（{{ auditDetail.category }}）</p>
              <p><span class="text-3">对象：</span>{{ auditObjectText(auditDetail) }}</p>
              <p><span class="text-3">学年：</span>{{ auditDetail.academicYear || '—' }}</p>
              <p><span class="text-3">申报 / 学生 / 周期：</span>{{ auditDetail.submissionId || '—' }} / {{ auditDetail.studentId || '—' }} / {{ auditDetail.periodId || '—' }}</p>
              <p><span class="text-3">操作人：</span>{{ auditDetail.actorName || '—' }}（{{ auditDetail.actorAccount || '—' }}）{{ auditDetail.actorRole || '' }}</p>
              <p><span class="text-3">操作时间：</span>{{ formatDateTime(auditDetail.occurredAt) }}</p>
              <p><span class="text-3">IP / 终端：</span>{{ auditDetail.ipAddress || '—' }} · {{ auditDetail.terminal || '—' }}</p>
              <p><span class="text-3">原因：</span>{{ auditDetail.reason || '—' }}</p>
              <p><span class="text-3">备注：</span>{{ auditDetail.remark || '—' }}</p>
              <p><span class="text-3">保留至：</span>{{ formatDateTime(auditDetail.retainUntil) }}</p>
            </div>
            <h4 class="eval__audit-subtitle">字段级变更</h4>
            <pre class="eval__snapshot">{{ prettyAuditSnapshot(auditDetail.changes) }}</pre>
            <h4 class="eval__audit-subtitle">变更前快照</h4>
            <pre class="eval__snapshot">{{ prettyAuditSnapshot(auditDetail.beforeSnapshot) }}</pre>
            <h4 class="eval__audit-subtitle">变更后快照</h4>
            <pre class="eval__snapshot">{{ prettyAuditSnapshot(auditDetail.afterSnapshot) }}</pre>
          </template>
        </div>
      </div>
    </div>

    <!-- ================= 日志访问留痕 ================= -->
    <div v-if="auditAccessOpen" class="eval__mask" @click.self="auditAccessOpen = false">
      <div class="card eval__modal eval__modal--wide">
        <div class="eval__modal-head">
          <b>日志访问留痕</b>
          <button class="btn btn--ghost btn--sm" @click="auditAccessOpen = false">关闭</button>
        </div>
        <div class="eval__modal-body">
          <p class="text-3 text-xs">
            每次检索、查看详情、导出审计日志都会单独追加一条访问日志，形成双重留痕；访问日志自身同样不提供编辑或删除入口。
          </p>
          <div v-if="auditAccessLoading" class="eval__state">加载中…</div>
          <p v-else-if="!auditAccessRows.length" class="text-3 text-sm">暂无访问记录</p>
          <div v-else class="eval__table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>访问时间</th>
                  <th>访问类型</th>
                  <th>操作人</th>
                  <th>筛选条件</th>
                  <th>结果数</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in auditAccessRows" :key="row.id">
                  <td>{{ row.id }}</td>
                  <td class="text-3 text-xs">{{ formatDateTime(row.occurredAt) }}</td>
                  <td><span class="badge badge--info">{{ row.accessTypeLabel || row.accessType }}</span></td>
                  <td class="text-xs">{{ row.actorName || row.actorAccount || '—' }}<span v-if="row.actorAccount" class="text-3"><br />{{ row.actorAccount }}</span></td>
                  <td class="text-3 text-xs">{{ row.filters || '—' }}</td>
                  <td>{{ row.resultCount ?? '—' }}</td>
                  <td class="text-3 text-xs">{{ row.ipAddress || '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="eval__pager">
            <button class="btn btn--outline btn--sm" :disabled="auditAccessPage <= 0 || auditAccessLoading" @click="loadAuditAccess(auditAccessPage - 1)">上一页</button>
            <span class="text-3 text-xs">第 {{ auditAccessPage + 1 }} / {{ auditAccessPageCount }} 页</span>
            <button class="btn btn--outline btn--sm" :disabled="auditAccessPage + 1 >= auditAccessPageCount || auditAccessLoading" @click="loadAuditAccess(auditAccessPage + 1)">下一页</button>
          </div>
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

/* 师生档案二级分区（学生 / 教师） */
.eval__archive-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.eval__sub-tabs {
  flex-wrap: wrap;
}

.eval__sub-tabs .segmented__item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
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

.eval__calc-hint {
  padding: 8px 20px 0;
  line-height: 1.6;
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

.eval__mask--top {
  z-index: 45;
}

.eval__modal {
  display: flex;
  flex-direction: column;
  width: min(560px, 100%);
  max-height: 82vh;
  background: var(--panel);
  border: 1px solid var(--border);
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.28);
  overflow: hidden;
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

.eval__modal > .eval__modal-actions {
  padding: 12px 18px 16px;
  border-top: 1px solid var(--border-soft);
}

.eval__freeze-logs {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 380px;
  overflow: auto;
}

.eval__freeze-logs li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-2);
}

.eval__freeze-logs li .badge {
  flex-shrink: 0;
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

.eval__timeline-arrow {
  margin: 0 4px;
  color: var(--text-3);
}

.eval__timeline-reason {
  color: var(--text-2);
  overflow-wrap: anywhere;
}

.eval__reason-options {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.eval__reason-chip {
  padding: 4px 10px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text-2);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.eval__reason-chip:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.eval__reason-chip.is-active {
  border-color: var(--primary);
  background: var(--primary-soft, rgba(59, 130, 246, 0.12));
  color: var(--primary);
  font-weight: 600;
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

.eval__material-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 12px;
}

.eval__material-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--border);
  background: var(--panel-soft);
}

.eval__material-thumb {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 180px;
  padding: 0;
  border: 0;
  background: var(--bg);
  cursor: pointer;
  overflow: hidden;
}

.eval__material-thumb:disabled {
  cursor: not-allowed;
  opacity: 0.65;
}

.eval__material-thumb img {
  display: block;
  width: 100%;
  height: 220px;
  object-fit: contain;
  background: #fff;
}

.eval__material-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 16px;
  color: var(--text-3);
  font-size: 12px;
}

.eval__material-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-top: 1px solid var(--border-soft);
}

.eval__material-meta > span:first-child {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.eval__audit-filters {
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  margin-top: 12px;
}

.eval__audit-actions {
  margin: 12px 0 6px;
}

.eval__archive-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 8px 0;
}

.eval__archive-chip {
  border: 0;
  cursor: pointer;
}

.eval__archive-chip.is-active {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}

.eval__pager {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 12px;
}

.eval__audit-meta {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 4px 16px;
}

.eval__audit-meta p {
  margin: 0;
  font-size: 13px;
}

.eval__audit-subtitle {
  margin: 14px 0 6px;
  font-size: 13px;
}

.eval__snapshot {
  max-height: 260px;
  overflow: auto;
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-2);
  font-size: 12px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-all;
}

.eval__audit-changes {
  max-width: 170px;
  word-break: break-all;
}

.eval__audit-reason {
  max-width: 260px;
}

/* 审计日志列多：固定列宽，避免某一列把整张表撑宽、其它列被挤成竖排 */
.eval__audit-table {
  table-layout: fixed;
  width: 100%;
}

.eval__audit-table th:nth-child(1) { width: 62px; }
.eval__audit-table th:nth-child(2) { width: 96px; }
.eval__audit-table th:nth-child(3) { width: 108px; }
.eval__audit-table th:nth-child(4) { width: 88px; }
.eval__audit-table th:nth-child(5) { width: 176px; }
.eval__audit-table th:nth-child(6) { width: 84px; }
/* 7 原因 / 备注：吃掉剩余宽度 */
.eval__audit-table th:nth-child(8) { width: 132px; }
.eval__audit-table th:nth-child(9) { width: 68px; }

.eval__audit-table .eval__audit-reason,
.eval__audit-table .eval__audit-changes {
  max-width: none;
}

/* 角色串只在逗号处折行，不要从单词中间断开 */
.eval__audit-table td:nth-child(5) {
  overflow-wrap: break-word;
  word-break: normal;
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

/* 教师角色：列表标签与角色弹窗选项 */
.eval__role-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.eval__role-options {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}

.eval__role-option {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.eval__role-option input {
  margin-top: 3px;
}

.eval__role-option span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.eval__role-option small {
  color: var(--text-3);
  font-size: 12px;
}
</style>
