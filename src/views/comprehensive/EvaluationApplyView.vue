<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import LIcon from '@/components/LIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import {
  createSubmission,
  deleteMaterial,
  deleteSubmission,
  duplicateHint,
  listInboxNotifications,
  listMaterials,
  listPeriods,
  listStudents,
  listSubmissions,
  readInboxNotification,
  submissionTransitions,
  updateSubmission,
  uploadMaterial
} from '@/api/evaluation'

/**
 * 学生综测申报页。
 * 申报入口只在 OPEN 状态出现；关闭后仅保留历史记录，新增、修改、撤回、上传全部锁定。
 */
const router = useRouter()

const loading = ref(true)
const saving = ref(false)
const error = ref('')
const periods = ref([])
const periodId = ref(null)
const student = ref(null)
const records = ref([])
const materials = reactive({})
const transitions = reactive({})
const transitionOpen = reactive({})
const transitionLoading = reactive({})
const notifications = ref([])
const modal = ref(false)
const editingId = ref(null)
const selectedFile = ref(null)
const now = ref(Date.now())
const notice = ref('')
const duplicateDialog = ref(null)
let noticeTimer = null

const CATEGORY_LABELS = {
  MORAL: '德育素质',
  ACADEMIC: '智育素质',
  PHYSICAL_MENTAL: '身心素质',
  AESTHETIC: '美育素质',
  LABOR: '劳育素质'
}
const STATUS_META = {
  PENDING: { label: '待审核', cls: 'badge--warning' },
  IN_REVIEW: { label: '审核中', cls: 'badge--primary' },
  APPROVED: { label: '已通过', cls: 'badge--success' },
  REJECTED: { label: '已驳回', cls: 'badge--danger' },
  RETURNED: { label: '退回补充', cls: 'badge--warning' },
  DUPLICATE: { label: '重复申报', cls: 'badge--info' },
  INVALID: { label: '已标记无效', cls: 'badge--danger' }
}
const MATERIAL_STATUS = {
  PROCESSING: { label: '水印生成中', cls: 'badge--warning' },
  READY: { label: '已加水印', cls: 'badge--success' },
  FAILED: { label: '水印失败', cls: 'badge--danger' }
}

const form = reactive({ category: 'MORAL', title: '', description: '' })

const currentPeriod = computed(() => periods.value.find((p) => p.id === periodId.value) || null)
const status = computed(() => {
  const p = currentPeriod.value
  if (!p) return { key: 'EMPTY', label: '暂无周期', cls: 'badge--info' }
  if (p.archived) return { key: 'ARCHIVED', label: '已归档', cls: 'badge--info' }
  if (p.status === 'OPEN') {
    if (p.closeAt && now.value >= new Date(p.closeAt).getTime()) return { key: 'CLOSED', label: '已截止', cls: 'badge--warning' }
    return { key: 'OPEN', label: '开放中', cls: 'badge--success' }
  }
  if (p.status === 'NOT_OPENED') return { key: 'UPCOMING', label: '未开启', cls: 'badge--warning' }
  return { key: 'CLOSED', label: '已关闭', cls: 'badge--info' }
})
/** 账号冻结状态来自学生档案，登录响应与列表接口都会返回；冻结即时生效，历史记录仍可查看。 */
const frozen = computed(() => Boolean(student.value?.graduatedFrozen))
const frozenReason = computed(() => student.value?.frozenReason || '')
const frozenAt = computed(() => student.value?.frozenAt || null)
const writable = computed(() => status.value.key === 'OPEN' && !frozen.value)

const deadlineText = computed(() => {
  const p = currentPeriod.value
  if (!p?.closeAt) return '—'
  return formatDateTime(p.closeAt)
})
const countdown = computed(() => {
  const p = currentPeriod.value
  if (!p?.closeAt) return ''
  const diff = new Date(p.closeAt).getTime() - now.value
  if (diff <= 0) return '已截止'
  const hours = Math.floor(diff / 3600000)
  const minutes = Math.max(1, Math.floor((diff % 3600000) / 60000))
  if (hours >= 24) return `剩余 ${Math.floor(hours / 24)} 天 ${hours % 24} 小时`
  if (hours >= 1) return `剩余 ${hours} 小时 ${minutes} 分钟`
  return `剩余 ${minutes} 分钟`
})
const upcomingText = computed(() => {
  const p = currentPeriod.value
  if (!p?.openAt) return '具体开放时间待管理员通知'
  return `${formatDateTime(p.openAt)} 开放`
})
const unreadNotifications = computed(() => notifications.value.filter((n) => !n.readAt))

const formatDateTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('zh-CN')
}
const periodLabel = (p) => `${p.academicYear} · ${p.className}`
const statusOf = (value) => STATUS_META[value] || { label: value || '—', cls: 'badge--info' }
const materialStatusOf = (material) => MATERIAL_STATUS[material.status] || MATERIAL_STATUS.READY
const materialActionHint = (material) => {
  if (material.status === 'PROCESSING') return '水印生成中，完成后才能预览'
  if (material.status === 'FAILED') return material.failureReason || '水印生成失败，请删除后重新上传'
  return '查看带水印材料'
}
const fileSize = (bytes) => {
  if (!bytes && bytes !== 0) return '—'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

let timer = null
onMounted(async () => {
  timer = window.setInterval(() => (now.value = Date.now()), 30000)
  await loadPage()
})
onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer)
  if (noticeTimer) window.clearTimeout(noticeTimer)
})

async function loadPage() {
  loading.value = true
  error.value = ''
  try {
    ;[periods.value, notifications.value] = await Promise.all([
      listPeriods(),
      listInboxNotifications().catch(() => [])
    ])
    const own = await listStudents().catch(() => [])
    student.value = own[0] || null
    if (!student.value) {
      error.value = '当前账号尚未关联综测学生档案，请联系辅导员。'
      return
    }
    if (!periods.value.length) return
    const preferred =
      periods.value.find((p) => p.status === 'OPEN') ||
      periods.value.find((p) => p.status === 'NOT_OPENED') ||
      periods.value[0]
    periodId.value = preferred.id
    await loadRecords()
  } catch (e) {
    error.value = e.message || '加载申报信息失败'
  } finally {
    loading.value = false
  }
}

async function loadRecords() {
  if (!periodId.value) return
  records.value = (await listSubmissions(periodId.value)) || []
  records.value.forEach((row) => {
    transitionOpen[row.id] = false
    delete transitions[row.id]
  })
  await Promise.all(
    records.value.map(async (row) => {
      try {
        materials[row.id] = (await listMaterials(row.id)) || []
      } catch {
        materials[row.id] = []
      }
    })
  )
  // 页面刷新时若仍有材料在生成水印，继续轮询直至完成或失败。
  records.value.forEach((row) => {
    if ((materials[row.id] || []).some((m) => m.status === 'PROCESSING')) watchWatermark(row.id)
  })
}

/** 按需加载单条申报的完整流转链，学生只可查看本人申报。 */
async function toggleTransitions(row) {
  if (transitionOpen[row.id]) {
    transitionOpen[row.id] = false
    return
  }
  transitionOpen[row.id] = true
  if (transitions[row.id]) return
  transitionLoading[row.id] = true
  try {
    transitions[row.id] = (await submissionTransitions(row.id)) || []
  } catch (e) {
    notice.value = e.message || '加载流转记录失败'
    transitionOpen[row.id] = false
  } finally {
    transitionLoading[row.id] = false
  }
}

const pollingIds = new Set()

/** 上传后轮询材料状态：水印在服务端异步生成，只有 READY 才能预览。 */
async function watchWatermark(submissionId) {
  if (pollingIds.has(submissionId)) return
  pollingIds.add(submissionId)
  try {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const list = (await listMaterials(submissionId)) || []
      materials[submissionId] = list
      if (!list.some((m) => m.status === 'PROCESSING')) {
        const failed = list.find((m) => m.status === 'FAILED')
        if (failed) {
          error.value = `${failed.filename || '材料'} 水印生成失败：${
            failed.failureReason || '请删除后重新上传'
          }`
        }
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 1200))
    }
    error.value = '材料水印仍在生成中，请稍后刷新页面查看。'
  } catch {
    // 轮询失败不打断页面，下次进入页面会重新拉取状态。
  } finally {
    pollingIds.delete(submissionId)
  }
}

async function onPeriodChange() {
  error.value = ''
  try {
    await loadRecords()
  } catch (e) {
    error.value = e.message || '加载申报记录失败'
  }
}

function openCreate() {
  if (!writable.value || !student.value) return
  editingId.value = null
  form.category = 'MORAL'
  form.title = ''
  form.description = ''
  selectedFile.value = null
  modal.value = true
}

function openEdit(row) {
  if (!writable.value) return
  editingId.value = row.id
  form.category = row.category
  form.title = row.title || ''
  form.description = row.description || ''
  selectedFile.value = null
  modal.value = true
}

function onFileChange(event) {
  const file = event.target.files?.[0] || null
  if (!file) {
    selectedFile.value = null
    return
  }
  const allowed = ['image/png', 'image/jpeg', 'application/pdf']
  if (!allowed.includes(file.type)) {
    error.value = '证明材料仅支持 PNG、JPEG、PDF'
    event.target.value = ''
    selectedFile.value = null
    return
  }
  if (file.size > 10 * 1024 * 1024) {
    error.value = '单个材料不能超过 10MB'
    event.target.value = ''
    selectedFile.value = null
    return
  }
  error.value = ''
  selectedFile.value = file
}

function showNotice(text) {
  notice.value = text
  if (noticeTimer) window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => {
    notice.value = ''
    noticeTimer = null
  }, 6000)
}

/**
 * 提交前软提醒：命中同类别/同事项只弹确认框，不阻断提交。
 * 学生确认后继续保存；提醒失败也不影响正常提交。
 */
async function submit() {
  if (!writable.value || !student.value || saving.value) return
  if (!form.title.trim()) {
    error.value = '请填写申报项目名称'
    return
  }
  error.value = ''
  const payload = {
    studentId: student.value.id,
    periodId: periodId.value,
    category: form.category,
    title: form.title.trim(),
    description: form.description.trim() || null
  }
  let hint = null
  try {
    hint = await duplicateHint({
      studentId: payload.studentId,
      periodId: payload.periodId,
      category: payload.category,
      title: payload.title,
      excludeId: editingId.value || undefined
    })
  } catch {
    hint = null
  }
  if (hint?.duplicate) {
    duplicateDialog.value = { ...hint, payload }
    return
  }
  await persistSubmission(payload)
}

function confirmDuplicateSubmit() {
  if (saving.value) return
  const payload = duplicateDialog.value?.payload
  duplicateDialog.value = null
  if (payload) persistSubmission(payload)
}

async function persistSubmission(payload) {
  saving.value = true
  error.value = ''
  try {
    const row = editingId.value
      ? await updateSubmission(editingId.value, payload)
      : await createSubmission(payload)
    let uploaded = null
    if (selectedFile.value) uploaded = await uploadMaterial(row.id, selectedFile.value)
    if (uploaded?.overwritten) {
      showNotice(
        `检测到与本条已有图片相似度 ${(Number(uploaded.similarity) * 100).toFixed(1)}%，已直接覆盖旧图片。`
      )
    }
    modal.value = false
    duplicateDialog.value = null
    await loadRecords()
    if (selectedFile.value) {
      error.value = ''
      watchWatermark(row.id)
    }
  } catch (e) {
    error.value = e.message || '保存申报失败'
  } finally {
    saving.value = false
  }
}

async function withdraw(row) {
  if (!writable.value) return
  if (
    !window.confirm(
      `确认撤回「${row.title}」？撤回后该申报标记为已撤回，材料与完整流转记录仍保留，可在审核端追溯。`
    )
  )
    return
  const reason = window.prompt('请填写撤回原因（将写入流转记录）', '学生主动撤回申报')
  if (reason === null) return
  if (!reason.trim()) {
    error.value = '撤回原因不能为空'
    return
  }
  try {
    await deleteSubmission(row.id, reason.trim())
    await loadRecords()
  } catch (e) {
    error.value = e.message || '撤回失败'
  }
}

async function removeMaterial(row, material) {
  if (!writable.value) return
  if (!window.confirm(`确认删除材料「${material.filename || '附件'}」？删除后仅隐藏，文件和审计记录仍保留。`)) return
  const reason = window.prompt('请填写删除材料原因（必填）', '材料上传错误，需重新上传')
  if (reason === null) return
  if (!reason.trim()) {
    error.value = '删除材料原因不能为空'
    return
  }
  try {
    await deleteMaterial(material.id, reason.trim())
    materials[row.id] = (await listMaterials(row.id)) || []
  } catch (e) {
    error.value = e.message || '删除材料失败'
  }
}

function previewMaterial(material) {
  if (material.status && material.status !== 'READY') {
    error.value = materialActionHint(material)
    return
  }
  window.open(`/api/evaluation/materials/${material.id}/preview`, '_blank', 'noopener')
}

async function dismissNotification(item) {
  try {
    await readInboxNotification(item.id)
    item.readAt = new Date().toISOString()
  } catch {
    item.readAt = new Date().toISOString()
  }
}
</script>

<template>
  <div class="apply">
    <section class="apply__intro card">
      <div>
        <h2>综合素质测评申报</h2>
        <p class="text-3 text-sm">在开放期内填报加分项目并上传证明材料；关闭后仅保留历史记录。</p>
      </div>
      <button class="btn btn--outline btn--sm" @click="router.push('/comprehensive')">
        <LIcon name="Trophy" :size="15" /> 查看综测成绩
      </button>
    </section>

    <div v-if="frozen" class="alert alert--frozen">
      <LIcon name="Lock" :size="16" />
      <div>
        <b>账号已冻结，无法申报</b>
        <p class="text-xs">
          冻结即时生效：新增、修改、撤回与材料上传均已停用。冻结前已提交、处于待审核或审核中的申报仍会按原流程审核，
          已通过的历史结果可继续查看。
        </p>
        <p v-if="frozenReason || frozenAt" class="text-xs">
          <template v-if="frozenReason">冻结原因：{{ frozenReason }}</template>
          <template v-if="frozenReason && frozenAt"> · </template>
          <template v-if="frozenAt">冻结时间：{{ formatDateTime(frozenAt) }}</template>
        </p>
      </div>
    </div>

    <div v-if="error" class="alert">
      <LIcon name="TriangleAlert" :size="16" />
      <span>{{ error }}</span>
      <button class="btn btn--ghost btn--sm" @click="error = ''">关闭</button>
    </div>

    <div v-if="notice" class="alert alert--ok">
      <LIcon name="CircleCheck" :size="16" />
      <span>{{ notice }}</span>
      <button class="btn btn--ghost btn--sm" @click="notice = ''">关闭</button>
    </div>

    <section v-if="loading" class="card apply__state">加载中…</section>
    <section v-else-if="!periods.length" class="card">
      <EmptyState
        icon="CalendarDays"
        title="暂无综测申报周期"
        hint="管理员尚未创建你所在班级的申报周期，请稍后再来查看。"
      />
    </section>

    <template v-else>
      <section class="apply__hero card" :class="`is-${status.key.toLowerCase()}`">
        <div class="apply__hero-main">
          <span class="badge" :class="status.cls">{{ status.label }}</span>
          <span v-if="frozen" class="badge badge--danger">账号已冻结</span>
          <h3>{{ currentPeriod ? periodLabel(currentPeriod) : '' }}</h3>
          <p v-if="status.key === 'OPEN'" class="text-sm">
            截止 {{ deadlineText }} <b class="apply__countdown">{{ countdown }}</b>
          </p>
          <p v-else-if="status.key === 'UPCOMING'" class="text-sm">
            申报即将开始，{{ upcomingText }}。开放前可提前准备加分佐证材料。
          </p>
          <p v-else-if="status.key === 'CLOSED'" class="text-sm">
            申报通道已关闭，填报、材料上传与撤回均已锁定，历史记录仅供查看。
          </p>
          <p v-else class="text-sm">该周期已归档，仅可查看历史记录。</p>
          <p v-if="frozen" class="text-sm">
            账号已冻结，无法申报；冻结前已提交的申报仍由审核环节按原流程处理，历史结果可继续查看。
          </p>
        </div>
        <div class="apply__hero-side">
          <select v-if="periods.length > 1" v-model="periodId" class="select" @change="onPeriodChange">
            <option v-for="p in periods" :key="p.id" :value="p.id">{{ periodLabel(p) }}</option>
          </select>
          <span v-if="currentPeriod?.reminderHours" class="text-xs text-3">
            <LIcon name="BellRing" :size="13" /> 截止前 {{ currentPeriod.reminderHours }} 小时提醒
          </span>
        </div>
      </section>

      <section v-if="unreadNotifications.length" class="apply__notices">
        <article v-for="item in unreadNotifications" :key="item.id" class="alert alert--warn">
          <LIcon name="BellRing" :size="16" />
          <div>
            <b>{{ item.title }}</b>
            <p class="text-xs">{{ item.content }}</p>
          </div>
          <button class="btn btn--ghost btn--sm" @click="dismissNotification(item)">知道了</button>
        </article>
      </section>

      <section class="card">
        <header class="card__header">
          <h3 class="card__title"><LIcon name="ListTodo" :size="17" /> 我的申报</h3>
          <div class="apply__actions">
            <span class="text-xs text-3">共 {{ records.length }} 条</span>
            <button v-if="!frozen" class="btn btn--primary btn--sm" :disabled="!writable" @click="openCreate">
              <LIcon name="Plus" :size="15" /> 新增申报
            </button>
            <span v-else class="badge badge--danger">申报入口已冻结</span>
          </div>
        </header>
        <p v-if="!writable" class="apply__lock">
          <LIcon name="Lock" :size="14" />
          <template v-if="frozen">账号已冻结，无法申报；仅可查看历史申报记录</template>
          <template v-else>{{ status.key === 'UPCOMING' ? '通道尚未开启，暂时无法填报' : '通道已关闭，仅可查看历史申报记录' }}</template>
        </p>

        <div v-if="!records.length" class="apply__empty">
          <EmptyState
            icon="ClipboardList"
            title="暂无申报记录"
            :hint="frozen ? '账号已冻结，无法发起新申报；历史申报与审核结果仍可查看。' : writable ? '点击右上角「新增申报」开始填报。' : '通道开放后可在此填报加分项目。'"
          />
        </div>
        <div v-else class="apply__list">
          <article v-for="row in records" :key="row.id" class="apply__item">
            <div class="apply__item-main">
              <div class="apply__item-head">
                <h4>{{ row.title }}</h4>
                <span class="badge" :class="statusOf(row.status).cls">{{ statusOf(row.status).label }}</span>
              </div>
              <p class="text-3 text-xs">
                {{ CATEGORY_LABELS[row.category] || row.category }} · 审核得分
                {{ row.approvedScore == null ? '—' : Number(row.approvedScore).toFixed(2) }} · 更新于
                {{ formatDateTime(row.updatedAt) }}
              </p>
              <p v-if="row.description" class="text-sm apply__desc">{{ row.description }}</p>
              <p v-if="row.rejectionReason" class="apply__reject">
                {{ row.status === 'PENDING' ? '上次审核意见' : '审核意见' }}：{{ row.rejectionReason }}
                <span v-if="row.reviewerName || row.reviewedAt" class="text-3">
                  （{{ row.reviewerName || '审核人' }} · {{ formatDateTime(row.reviewedAt) }}）
                </span>
              </p>
              <p v-if="row.status === 'REJECTED' || row.status === 'RETURNED'" class="text-3 text-xs apply__resubmit-hint">
                可依据上述理由修改材料后重新提交；重新提交会生成新的审核流转，原驳回记录不会被删除或覆盖。
              </p>

              <div v-if="materials[row.id]?.length" class="apply__files">
                <button
                  v-for="m in materials[row.id]"
                  :key="m.id"
                  class="apply__file"
                  :class="{ 'apply__file--pending': m.status && m.status !== 'READY' }"
                  type="button"
                  :disabled="m.status && m.status !== 'READY'"
                  :title="materialActionHint(m)"
                  @click="previewMaterial(m)"
                >
                  <LIcon name="Paperclip" :size="13" />
                  {{ m.filename || `材料 #${m.id}` }}
                  <span class="badge" :class="materialStatusOf(m).cls">{{ materialStatusOf(m).label }}</span>
                  <em class="text-3">{{ m.status === 'READY' || !m.status ? fileSize(m.size) : '—' }}</em>
                </button>
                <button
                  v-for="m in materials[row.id]"
                  v-show="writable"
                  :key="`del-${m.id}`"
                  class="btn btn--ghost btn--sm eval__danger"
                  type="button"
                  @click="removeMaterial(row, m)"
                >
                  {{ m.status === 'FAILED' ? '删除并重新上传' : '删除材料' }}
                </button>
                <p class="text-3 text-xs apply__watermark-hint">
                  材料上传后由服务器自动叠加本人姓名、学号、班级、学年学期与提交时间水印，无需手动处理，也不可关闭。
                </p>
              </div>
              <p v-else class="text-3 text-xs">暂无证明材料</p>
            </div>
            <div class="apply__item-actions">
              <button class="btn btn--ghost btn--sm" @click="toggleTransitions(row)">
                <LIcon name="History" :size="14" />
                {{ transitionOpen[row.id] ? '收起流转' : '流转记录' }}
              </button>
              <button class="btn btn--outline btn--sm" :disabled="!writable" :title="frozen ? '账号已冻结，无法申报' : ''" @click="openEdit(row)">
                <LIcon name="SquarePen" :size="14" /> 修改
              </button>
              <button class="btn btn--ghost btn--sm eval__danger" :disabled="!writable" :title="frozen ? '账号已冻结，无法申报' : ''" @click="withdraw(row)">
                <LIcon name="Trash2" :size="14" /> 撤回
              </button>
            </div>
            <div v-if="transitionOpen[row.id]" class="apply__transitions">
              <div v-if="transitionLoading[row.id]" class="text-3 text-xs">加载中…</div>
              <p v-else-if="!transitions[row.id]?.length" class="text-3 text-xs">暂无流转记录</p>
              <ul v-else>
                <li v-for="log in transitions[row.id]" :key="log.id" class="apply__transition-item">
                  <span class="badge badge--primary">{{ log.actionLabel || log.action }}</span>
                  <span class="text-xs">
                    {{ log.fromStatusLabel || '—' }} → {{ log.toStatusLabel || '已撤回/删除' }}
                  </span>
                  <p v-if="log.reason" class="text-xs apply__transition-reason">{{ log.reason }}</p>
                  <p v-if="log.remark" class="text-3 text-xs">备注：{{ log.remark }}</p>
                  <p class="text-3 text-xs">
                    {{ log.actorName || '本人' }} · {{ formatDateTime(log.createdAt) }}
                  </p>
                </li>
              </ul>
            </div>
          </article>
        </div>
      </section>
    </template>

    <div v-if="modal" class="apply__mask" @click.self="modal = false">
      <div class="card apply__modal">
        <div class="apply__modal-head">
          <b>{{ editingId ? '修改申报' : '新增申报' }}</b>
          <button class="btn btn--ghost btn--sm" @click="modal = false">关闭</button>
        </div>
        <div class="apply__modal-body">
          <label class="apply__field">
            <span class="text-3 text-xs">素质类别 *</span>
            <select v-model="form.category" class="select">
              <option v-for="(label, key) in CATEGORY_LABELS" :key="key" :value="key">{{ label }}</option>
            </select>
          </label>
          <label class="apply__field">
            <span class="text-3 text-xs">申报项目 *</span>
            <input v-model="form.title" class="input" maxlength="255" placeholder="如：校级志愿服务 20 小时" />
          </label>
          <label class="apply__field">
            <span class="text-3 text-xs">情况说明</span>
            <textarea v-model="form.description" class="input apply__textarea" maxlength="4000" placeholder="说明时间、地点、事由及加分依据" />
          </label>
          <label class="apply__field">
            <span class="text-3 text-xs">证明材料（PNG / JPEG / PDF，≤10MB，可选）</span>
            <input class="input" type="file" accept="image/png,image/jpeg,application/pdf" @change="onFileChange" />
          </label>
          <p class="text-3 text-xs">
            上传成功后服务器自动叠加姓名、学号、班级、学年学期与提交时间水印；生成失败会提示重新上传。
          </p>
          <p class="text-3 text-xs">保存后审核状态会重置为待审核；可在通道关闭前反复修改或撤回。</p>
          <div class="apply__modal-actions">
            <button class="btn btn--outline btn--sm" @click="modal = false">取消</button>
            <button class="btn btn--primary btn--sm" :disabled="saving" @click="submit">
              {{ saving ? '保存中…' : '保存申报' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 重复申报软提醒：只确认、不拦截，最终由审核老师人工判定 -->
    <div v-if="duplicateDialog" class="apply__mask" @click.self="duplicateDialog = null">
      <div class="card apply__modal">
        <div class="apply__modal-head">
          <b>重复申报提醒</b>
          <button class="btn btn--ghost btn--sm" @click="duplicateDialog = null">关闭</button>
        </div>
        <div class="apply__modal-body">
          <p class="text-sm">{{ duplicateDialog.message }}</p>
          <ul class="apply__dup-list">
            <li v-for="candidate in duplicateDialog.candidates" :key="candidate.id">
              <div class="apply__dup-main">
                <b>#{{ candidate.id }} {{ candidate.title || '未命名申报' }}</b>
                <span class="text-3 text-xs">
                  {{ CATEGORY_LABELS[candidate.category] || candidate.category }} ·
                  {{ statusOf(candidate.status).label }} · 更新于 {{ formatDateTime(candidate.updatedAt) }}
                </span>
              </div>
              <span v-if="candidate.matchedOn === 'TITLE'" class="badge badge--info">标题相同</span>
              <span v-else class="badge badge--warning">同类别</span>
            </li>
          </ul>
          <p class="text-3 text-xs">
            系统不会自动拦截重复提交；是否构成重复申报由审核老师逐条比对申报内容、证明材料和获奖信息后判定。
            确认继续提交后，本条仍会进入待审核。
          </p>
          <div class="apply__modal-actions">
            <button class="btn btn--outline btn--sm" @click="duplicateDialog = null">返回修改</button>
            <button class="btn btn--primary btn--sm" :disabled="saving" @click="confirmDuplicateSubmit">
              {{ saving ? '提交中…' : '确认继续提交' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.apply {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.apply__intro {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 20px;
  flex-wrap: wrap;
}
.apply__intro h2 {
  font-size: 18px;
  font-weight: 700;
}
.apply__intro p {
  margin-top: 4px;
}
.apply__state {
  padding: 40px;
  text-align: center;
  color: var(--text-3);
}
.alert {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--danger-soft);
  color: var(--danger);
  font-size: 13px;
}
.alert--warn {
  background: var(--warning-soft);
  color: var(--warning);
}
.alert--frozen {
  align-items: flex-start;
  border: 1px solid var(--danger);
  background: var(--danger-soft);
  color: var(--danger);
}
.alert--frozen b {
  font-size: 13.5px;
}
.alert--frozen p {
  margin-top: 2px;
}
.alert--ok {
  background: var(--success-soft);
  color: var(--success);
}
.alert p {
  margin-top: 2px;
}
.apply__dup-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 220px;
  overflow: auto;
}
.apply__dup-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-2);
}
.apply__dup-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.apply__hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 20px;
  border-left: 4px solid var(--border);
  flex-wrap: wrap;
}
.apply__hero.is-open {
  border-left-color: var(--success);
}
.apply__hero.is-upcoming {
  border-left-color: var(--warning);
}
.apply__hero.is-closed,
.apply__hero.is-archived {
  border-left-color: var(--text-3);
}
.apply__hero-main {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.apply__hero-main h3 {
  font-size: 16px;
}
.apply__hero-main p {
  flex-basis: 100%;
}
.apply__countdown {
  color: var(--danger);
  margin-left: 8px;
}
.apply__hero-side {
  display: flex;
  align-items: center;
  gap: 10px;
}
.apply__notices {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.apply__notices > article {
  justify-content: space-between;
}
.apply__notices b {
  font-size: 13px;
}
.apply__actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.apply__lock {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 16px 10px;
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--warning-soft);
  color: var(--warning);
  font-size: 12.5px;
}
.apply__empty {
  padding: 10px 0;
}
.apply__list {
  display: flex;
  flex-direction: column;
}
.apply__item {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 16px;
  padding: 16px;
  border-top: 1px solid var(--border);
}
.apply__item-main {
  flex: 1;
  min-width: 0;
}
.apply__item-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.apply__item-head h4 {
  font-size: 14px;
  font-weight: 600;
}
.apply__item-main > p {
  margin-top: 4px;
}
.apply__desc {
  color: var(--text-2);
}
.apply__reject {
  color: var(--danger);
  font-size: 12.5px;
}
.apply__resubmit-hint {
  color: var(--warning);
}
.apply__transitions {
  flex-basis: 100%;
  margin-top: 4px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-2);
}
.apply__transitions ul {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-left: 14px;
  list-style: disc;
}
.apply__transition-item {
  font-size: 12.5px;
}
.apply__transition-item .badge {
  margin-right: 6px;
}
.apply__transition-reason {
  margin-top: 2px;
  color: var(--text-2);
  overflow-wrap: anywhere;
}
.apply__files {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  flex-wrap: wrap;
}
.apply__file {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--surface-2);
  font-size: 12px;
  cursor: pointer;
}
.apply__file em {
  font-style: normal;
}
.apply__file--pending {
  opacity: 0.7;
  cursor: not-allowed;
}
.apply__file--pending:disabled {
  cursor: not-allowed;
}
.apply__watermark-hint {
  flex-basis: 100%;
  margin-top: 2px;
}
.apply__item-actions {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  flex-shrink: 0;
}
.apply__mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.45);
}
.apply__modal {
  width: min(560px, 100%);
  max-height: 90vh;
  overflow: auto;
}
.apply__modal-head,
.apply__modal-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
}
.apply__modal-actions {
  justify-content: flex-end;
  border-bottom: 0;
  border-top: 1px solid var(--border);
}
.apply__modal-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px;
}
.apply__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.apply__textarea {
  min-height: 96px;
  resize: vertical;
  font: inherit;
  padding: 9px 11px;
}
.eval__danger {
  color: var(--danger);
}
@media (max-width: 720px) {
  .apply__item {
    flex-direction: column;
  }
  .apply__item-actions {
    justify-content: flex-end;
  }
}
</style>
