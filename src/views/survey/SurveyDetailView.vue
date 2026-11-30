<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import LIcon from '@/components/LIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import SurveyReportPanel from '@/components/survey/SurveyReportPanel.vue'
import { useUserStore } from '@/stores/user'
import {
  closeSurvey,
  deleteSurvey,
  extendSurveyDeadline,
  fillInfo as fetchFillInfo,
  getSurvey,
  listResponses,
  listSurveyFiles,
  myResponse,
  publishSurvey,
  responseLogs as fetchResponseLogs,
  saveDraftResponse,
  submitResponse,
  surveyFileUrl,
  uploadSurveyFile,
  deleteSurveyFile,
  withdrawResponse
} from '@/api/survey'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const surveyId = Number(route.params.id)
const view = ref(null)
const myAnswers = ref(null)
const responses = ref([])
const loading = ref(true)
const error = ref('')
const notice = ref('')
const submitting = ref(false)
const savingDraft = ref(false)
const showResponses = ref(false)
const loadingResponses = ref(false)
const fillInfo = ref(null)
const withdrawingId = ref(null)
const showLogs = ref(false)
const loadingLogs = ref(false)
const logList = ref([])
const showReport = ref(false)
const now = ref(Date.now())
const deadlineFormOpen = ref(false)
const deadlineInput = ref('')
const deadlineReason = ref('')
const savingDeadline = ref(false)

const answers = reactive({})
let pollTimer = null
let clockTimer = null

const isOwner = computed(() => view.value && userStore.user?.id === view.value.creatorId)
const isManager = computed(() => isOwner.value || userStore.isAdmin)
// 答卷状态以服务端 fillInfo 为准；view.answered 只作为兜底（含草稿/已撤回，不能直接当已提交用）。
const answered = computed(() => {
  if (fillInfo.value) return fillInfo.value.status === 'SUBMITTED'
  if (myAnswers.value?.status) return myAnswers.value.status === 'SUBMITTED'
  return Boolean(view.value?.answered)
})
// 可写：服务端允许存草稿或提交（冻结、不在学生库、已提交、已截止都会置 false）。
const submittedLocked = computed(
  () => fillInfo.value?.status === 'SUBMITTED' || myAnswers.value?.status === 'SUBMITTED'
)
const fillMessage = computed(() => (submittedLocked.value ? '' : fillInfo.value?.message || ''))
const deadlinePassed = computed(() => {
  if (!view.value?.deadline) return false
  const deadline = new Date(view.value.deadline).getTime()
  return !Number.isNaN(deadline) && deadline <= now.value
})
// 服务端判定的接收状态优先；本地时钟用于页面停留时到点即时置灰。
const accepting = computed(
  () =>
    Boolean(view.value) &&
    view.value.status === 'PUBLISHED' &&
    view.value.acceptingResponses !== false &&
    !deadlinePassed.value
)
const canWrite = computed(() =>
  fillInfo.value ? Boolean(fillInfo.value.canDraft || fillInfo.value.canSubmit) : accepting.value
)
const canAnswer = computed(() => accepting.value && canWrite.value && !answered.value)
const closedHint = computed(() => {
  if (deadlinePassed.value) return '问卷已截止，答卷停止接收'
  if (view.value?.status === 'CLOSED') return '问卷已关闭，答卷停止接收'
  return '问卷当前未开放提交'
})
const questionTypes = {
  SINGLE_CHOICE: '单选题',
  MULTI_CHOICE: '多选题',
  TEXT: '填空题',
  SCORE: '打分题',
  FILE: '文件上传题'
}

function scoreRange(question) {
  const min = question.scoreMin ?? 1
  const max = question.scoreMax ?? 5
  const values = []
  for (let i = min; i <= max; i++) values.push(i)
  return values
}

function fileTypes(question) {
  return (question.allowedFileTypes || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
}

function acceptOf(question) {
  return fileTypes(question).map((t) => `.${t}`).join(',')
}

function fmtDate(value) {
  if (!value) return '未设置'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '未设置'
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function toLocalInput(value) {
  const date = value ? new Date(value) : new Date(Date.now() + 24 * 3600 * 1000)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function openDeadlineForm() {
  deadlineFormOpen.value = true
  deadlineReason.value = ''
  const current = view.value?.deadline ? new Date(view.value.deadline) : null
  deadlineInput.value = toLocalInput(current && current.getTime() > Date.now() ? current : null)
}

async function saveDeadline() {
  error.value = ''
  notice.value = ''
  if (!deadlineInput.value) {
    error.value = '请选择新的截止时间'
    return
  }
  const date = new Date(deadlineInput.value)
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
    error.value = '新的截止时间必须晚于当前时间'
    return
  }
  savingDeadline.value = true
  try {
    view.value = await extendSurveyDeadline(surveyId, date.toISOString(), deadlineReason.value.trim() || null)
    notice.value = view.value.status === 'PUBLISHED' ? '截止时间已延长' : '截止时间已更新'
    deadlineFormOpen.value = false
    now.value = Date.now()
  } catch (e) {
    error.value = e.message || '延长截止时间失败'
  } finally {
    savingDeadline.value = false
  }
}

async function closeEarly() {
  if (!window.confirm('提前关闭后学生将无法再提交答卷，已提交答卷会完整保留，确定关闭？')) return
  error.value = ''
  notice.value = ''
  try {
    view.value = await closeSurvey(surveyId, null)
    notice.value = '问卷已关闭，停止接收答卷'
    now.value = Date.now()
  } catch (e) {
    error.value = e.message || '关闭问卷失败'
  }
}

function resetAnswerState() {  Object.keys(answers).forEach((key) => delete answers[key])
  if (!view.value) return
  view.value.questions.forEach((q) => {
    answers[q.id] = {
      optionIndex: null,
      optionIndexes: [],
      textContent: '',
      scoreValue: null,
      files: [],
      uploading: false
    }
  })
}

async function loadFiles() {
  if (!view.value || !canAnswer.value) return
  for (const q of view.value.questions) {
    if (q.type !== 'FILE') continue
    try {
      answers[q.id].files = (await listSurveyFiles(surveyId, q.id)) || []
    } catch {
      answers[q.id].files = []
    }
  }
  ensurePoll()
}

/**
 * 草稿回填：单选优先用 optionIndex、多选优先用 optionIndexes（过滤 null）；
 * 仅当这些字段缺失（老数据 / undefined）时，才按选项文案反查下标兜底。
 * 文件题以“该题下我上传的附件列表”为底，按草稿里的 fileIds 过滤还原。
 */
function restoreDraftAnswers(response) {
  if (!view.value || !response || !Array.isArray(response.answers)) return
  for (const saved of response.answers) {
    const question = view.value.questions.find((q) => q.id === saved.questionId)
    const state = question && answers[question.id]
    if (!question || !state) continue
    const options = question.options || []
    if (question.type === 'SINGLE_CHOICE') {
      const optionIndex = saved.optionIndex
      const valid = Number.isInteger(optionIndex) && optionIndex >= 0 && optionIndex < options.length
      if (valid) {
        state.optionIndex = optionIndex
      } else if (optionIndex === undefined) {
        const index = options.indexOf(saved.optionText)
        if (index >= 0) state.optionIndex = index
      }
    } else if (question.type === 'MULTI_CHOICE') {
      const optionIndexes = saved.optionIndexes
      if (Array.isArray(optionIndexes)) {
        state.optionIndexes = optionIndexes.filter(
          (index) => Number.isInteger(index) && index >= 0 && index < options.length
        )
      } else if (optionIndexes === undefined) {
        state.optionIndexes = (saved.optionTexts || [])
          .map((text) => options.indexOf(text))
          .filter((index) => index >= 0)
      } else {
        state.optionIndexes = []
      }
    } else if (question.type === 'TEXT') {
      state.textContent = saved.textContent || ''
    } else if (question.type === 'SCORE') {
      state.scoreValue = saved.scoreValue ?? null
    } else if (question.type === 'FILE') {
      const savedFiles = saved.files || []
      const known = state.files || []
      const restored = savedFiles
        .map((file) => known.find((item) => item.id === file.id) || file)
        .filter((file) => file && file.id)
      state.files = restored
    }
  }
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    view.value = await getSurvey(surveyId)
    resetAnswerState()
    const [info, mine] = await Promise.all([fetchFillInfo(surveyId), myResponse(surveyId)])
    fillInfo.value = info || null
    myAnswers.value = mine && mine.id ? mine : null
    if (canAnswer.value) {
      await loadFiles()
      if (fillInfo.value?.status === 'DRAFT' && myAnswers.value) {
        restoreDraftAnswers(myAnswers.value)
      }
    }
  } catch (e) {
    error.value = e.message || '加载问卷失败'
  } finally {
    loading.value = false
  }
}

async function onFileChange(question, event) {
  const file = event.target.files && event.target.files[0]
  event.target.value = ''
  if (!file) return
  const state = answers[question.id]
  error.value = ''
  const maxMb = question.maxFileSizeMb ?? 10
  if (file.size > maxMb * 1024 * 1024) {
    error.value = `《${question.title}》单个附件不能超过 ${maxMb}MB`
    return
  }
  const used = state.files.filter((f) => f.status !== 'FAILED').length
  if (used >= (question.maxFiles ?? 1)) {
    error.value = `《${question.title}》最多上传 ${question.maxFiles ?? 1} 份附件`
    return
  }
  state.uploading = true
  try {
    const uploaded = await uploadSurveyFile(surveyId, question.id, file)
    state.files.push(uploaded)
    ensurePoll()
  } catch (e) {
    error.value = e.message || '上传附件失败'
  } finally {
    state.uploading = false
  }
}

async function refreshFiles(question) {
  const list = (await listSurveyFiles(surveyId, question.id)) || []
  answers[question.id].files = list
}

function ensurePoll() {
  if (pollTimer) return
  pollTimer = setInterval(async () => {
    if (!view.value) return
    const pending = view.value.questions.filter(
      (q) => q.type === 'FILE' && (answers[q.id]?.files || []).some((f) => f.status === 'PROCESSING')
    )
    if (!pending.length) {
      clearInterval(pollTimer)
      pollTimer = null
      return
    }
    for (const q of pending) {
      try {
        await refreshFiles(q)
      } catch {
        // 轮询失败下次再试
      }
    }
  }, 2000)
}

async function removeFile(question, file) {
  error.value = ''
  try {
    await deleteSurveyFile(file.id)
    answers[question.id].files = answers[question.id].files.filter((f) => f.id !== file.id)
  } catch (e) {
    error.value = e.message || '删除附件失败'
  }
}

function toggleMulti(question, index) {
  const state = answers[question.id]
  const position = state.optionIndexes.indexOf(index)
  if (position >= 0) state.optionIndexes.splice(position, 1)
  else state.optionIndexes.push(index)
}

function answerFilled(question) {
  const state = answers[question.id]
  if (!state) return false
  switch (question.type) {
    case 'SINGLE_CHOICE':
      return state.optionIndex !== null
    case 'MULTI_CHOICE':
      return state.optionIndexes.length > 0
    case 'TEXT':
      return Boolean(state.textContent && state.textContent.trim())
    case 'SCORE':
      return state.scoreValue !== null
    case 'FILE':
      return state.files.some((f) => f.status === 'READY')
    default:
      return false
  }
}

function buildPayload(enforceRequired = true) {
  const list = []
  for (const question of view.value.questions) {
    const state = answers[question.id]
    // 草稿不拦附件处理中/失败，只把已就绪（READY）的附件写进 fileIds。
    if (enforceRequired && question.type === 'FILE' && state.files.some((f) => f.status === 'PROCESSING')) {
      throw new Error(`《${question.title}》附件水印正在生成，请稍候再提交`)
    }
    if (enforceRequired && question.type === 'FILE' && state.files.some((f) => f.status === 'FAILED')) {
      throw new Error(`《${question.title}》有附件处理失败，请删除后重新上传`)
    }
    if (!answerFilled(question)) {
      if (enforceRequired && question.required) throw new Error(`《${question.title}》为必填项`)
      continue
    }
    const item = {
      questionId: question.id,
      optionIndex: null,
      optionIndexes: null,
      textContent: null,
      scoreValue: null,
      fileIds: null
    }
    if (question.type === 'SINGLE_CHOICE') item.optionIndex = state.optionIndex
    if (question.type === 'MULTI_CHOICE') item.optionIndexes = [...state.optionIndexes]
    if (question.type === 'TEXT') item.textContent = state.textContent.trim()
    if (question.type === 'SCORE') item.scoreValue = state.scoreValue
    if (question.type === 'FILE') {
      item.fileIds = state.files.filter((f) => f.status === 'READY').map((f) => f.id)
    }
    list.push(item)
  }
  return list
}

async function refreshMyState() {
  try {
    const [info, mine] = await Promise.all([fetchFillInfo(surveyId), myResponse(surveyId)])
    fillInfo.value = info || null
    myAnswers.value = mine && mine.id ? mine : null
  } catch {
    // 状态刷新失败不影响保存 / 提交结果，下次进入页面会重新拉取
  }
}

async function saveDraft() {
  error.value = ''
  notice.value = ''
  if (!fillInfo.value?.canDraft) {
    error.value = fillInfo.value?.message || '当前不可保存草稿'
    return
  }
  let payload
  try {
    payload = buildPayload(false)
  } catch (e) {
    error.value = e.message
    return
  }
  savingDraft.value = true
  try {
    await saveDraftResponse(surveyId, { answers: payload })
    notice.value = '草稿已保存'
    await refreshMyState()
  } catch (e) {
    error.value = e.message || '保存草稿失败'
  } finally {
    savingDraft.value = false
  }
}

async function submit() {
  error.value = ''
  notice.value = ''
  if (!accepting.value) {
    error.value = closedHint.value
    now.value = Date.now()
    return
  }
  if (fillInfo.value && !fillInfo.value.canSubmit) {
    error.value = fillInfo.value.message || '当前不可提交答卷'
    return
  }
  let payload
  try {
    payload = buildPayload(true)
  } catch (e) {
    error.value = e.message
    return
  }
  submitting.value = true
  try {
    await submitResponse(surveyId, { answers: payload })
    notice.value = '答卷已提交'
    view.value.answered = true
    view.value.responseCount = (view.value.responseCount || 0) + 1
    await refreshMyState()
  } catch (e) {
    error.value = e.message || '提交答卷失败'
    // 服务端判定已截止 / 已关闭时，刷新问卷状态并置灰提交入口，避免停留在旧页面。
    if (/截止|关闭/.test(error.value)) {
      now.value = Date.now()
      try {
        view.value = await getSurvey(surveyId)
        fillInfo.value = await fetchFillInfo(surveyId)
      } catch {
        // 刷新失败不影响错误提示
      }
    }
  } finally {
    submitting.value = false
  }
}

async function loadResponses() {
  loadingResponses.value = true
  try {
    responses.value = (await listResponses(surveyId)) || []
  } catch (e) {
    error.value = e.message || '加载答卷失败'
  } finally {
    loadingResponses.value = false
  }
}

async function toggleResponses() {
  showResponses.value = !showResponses.value
  if (showResponses.value) await loadResponses()
}

async function loadResponseLogs() {
  loadingLogs.value = true
  try {
    logList.value = (await fetchResponseLogs(surveyId)) || []
  } catch (e) {
    error.value = e.message || '加载操作日志失败'
  } finally {
    loadingLogs.value = false
  }
}

async function toggleLogs() {
  showLogs.value = !showLogs.value
  if (showLogs.value) await loadResponseLogs()
}

function responseStatusBadge(status) {
  if (status === 'SUBMITTED') return 'badge--success'
  if (status === 'WITHDRAWN') return 'badge--warning'
  return 'badge--info'
}

function logActionBadge(action) {
  if (action === 'SUBMIT') return 'badge--success'
  if (action === 'WITHDRAW') return 'badge--warning'
  return 'badge--info'
}

async function withdraw(response) {
  const reason = window.prompt('撤回原因', '')
  if (reason === null) return
  if (reason.length > 500) {
    error.value = '撤回原因不能超过 500 字'
    return
  }
  error.value = ''
  notice.value = ''
  withdrawingId.value = response.id
  try {
    await withdrawResponse(surveyId, response.id, reason.trim())
    notice.value = '已撤回答卷，学生可重新填写'
    await loadResponses()
    if (showLogs.value) await loadResponseLogs()
  } catch (e) {
    error.value = e.message || '撤回答卷失败'
  } finally {
    withdrawingId.value = null
  }
}

async function publish() {
  if (!window.confirm('发布后学生即可作答，确定发布？')) return
  try {
    await publishSurvey(surveyId)
    notice.value = '问卷已发布'
    await load()
  } catch (e) {
    error.value = e.message || '发布失败'
  }
}

async function removeSurvey() {
  if (!window.confirm('删除后问卷、答卷与附件都将清除，确定删除？')) return
  try {
    await deleteSurvey(surveyId)
    router.push('/survey')
  } catch (e) {
    error.value = e.message || '删除失败'
  }
}

function answerText(answer) {
  if (answer.optionText) return answer.optionText
  if (answer.optionTexts && answer.optionTexts.length) return answer.optionTexts.join('、')
  if (answer.textContent) return answer.textContent
  if (answer.scoreValue !== null && answer.scoreValue !== undefined) return `${answer.scoreValue} 分`
  if (answer.files && answer.files.length) return ''
  return '—'
}

onMounted(() => {
  clockTimer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
  load()
})
onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer)
  if (clockTimer) clearInterval(clockTimer)
})
</script>

<template>
  <div class="detail">
    <div v-if="loading" class="card detail__state">正在加载问卷…</div>

    <div v-else-if="!view" class="card detail__state">
      <EmptyState icon="CircleAlert" title="问卷不可用" :hint="error || '问卷不存在或无权查看'" />
      <button class="btn btn--outline btn--sm" @click="router.push('/survey')">返回列表</button>
    </div>

    <template v-else>
      <header class="card detail__head">
        <div class="detail__head-row">
          <button class="btn btn--ghost btn--sm" @click="router.push('/survey')">
            <LIcon name="ChevronRight" style="transform: rotate(180deg)" /> 返回列表
          </button>
          <div class="detail__ops">
            <span class="badge" :class="view.status === 'DRAFT' ? 'badge--info' : view.status === 'PUBLISHED' ? 'badge--success' : ''">
              {{ view.status === 'DRAFT' ? '草稿' : view.status === 'PUBLISHED' ? '进行中' : '已结束' }}
            </span>
            <button v-if="isManager" class="btn btn--outline btn--sm" @click="router.push(`/survey/${surveyId}/edit`)">
              <LIcon name="PenLine" /> {{ view.status === 'DRAFT' ? '编辑' : '调整顺序' }}
            </button>
            <button v-if="isManager && view.status === 'DRAFT'" class="btn btn--primary btn--sm" @click="publish">
              <LIcon name="Send" /> 发布
            </button>
            <button
              v-if="isManager && view.status !== 'DRAFT'"
              class="btn btn--outline btn--sm"
              @click="openDeadlineForm"
            >
              <LIcon name="Clock" /> 延长截止
            </button>
            <button
              v-if="isManager && view.status === 'PUBLISHED'"
              class="btn btn--outline btn--sm"
              @click="closeEarly"
            >
              <LIcon name="Lock" /> 提前关闭
            </button>
            <button v-if="isManager" class="btn btn--outline btn--sm" @click="showReport = !showReport">
              <LIcon name="PieChart" /> {{ showReport ? '收起统计' : '统计图表' }}
            </button>
            <button v-if="isManager" class="btn btn--outline btn--sm" @click="toggleResponses">
              <LIcon name="BarChart3" /> 答卷 {{ view.responseCount }}
            </button>
            <button v-if="isManager" class="btn btn--ghost btn--sm" @click="removeSurvey">
              <LIcon name="Trash2" /> 删除
            </button>
          </div>
        </div>
        <h2 class="detail__title">{{ view.title }}</h2>
        <p v-if="view.description" class="detail__desc">{{ view.description }}</p>
        <div class="detail__meta">
          <span><LIcon name="Users" :size="13" /> {{ view.creatorName }}</span>
          <span><LIcon name="ClipboardList" :size="13" /> {{ view.questionCount }} 道题</span>
          <span><LIcon name="CalendarDays" :size="13" /> 截止 {{ fmtDate(view.deadline) }}</span>
          <span v-if="view.bindStudentId"><LIcon name="Lock" :size="13" /> 绑定学号</span>
        </div>
      </header>

      <div v-if="error" class="detail__msg detail__msg--error">
        <LIcon name="CircleAlert" :size="14" /> {{ error }}
        <button class="detail__msg-close" @click="error = ''"><LIcon name="X" :size="13" /></button>
      </div>
      <div v-if="notice" class="detail__msg detail__msg--ok">
        <LIcon name="Check" :size="14" /> {{ notice }}
        <button class="detail__msg-close" @click="notice = ''"><LIcon name="X" :size="13" /></button>
      </div>

      <p v-if="view.status === 'DRAFT'" class="detail__hint">
        草稿状态：以下为预览效果，学生暂不可作答。
      </p>
      <p v-else-if="!answered && (deadlinePassed || view.status === 'CLOSED')" class="detail__hint">
        {{ closedHint }}；截止前已提交的答卷完整保留。
      </p>

      <!-- 统计图表（5.x）：仅创建者与管理员有入口，接口同样按创建者维度隔离 -->
      <SurveyReportPanel
        v-if="isManager && showReport"
        :survey-id="surveyId"
        :survey-title="view.title"
      />

      <!-- 管理员延长截止时间：对全员统一生效，已提交答卷不受影响 -->
      <section v-if="isManager && deadlineFormOpen" class="card deadline-form">
        <div class="deadline-form__head">
          <strong><LIcon name="Clock" :size="15" /> 延长截止时间</strong>
          <button class="detail__msg-close" @click="deadlineFormOpen = false">
            <LIcon name="X" :size="14" />
          </button>
        </div>
        <div class="deadline-form__row">
          <label>
            <span>新截止时间</span>
            <input v-model="deadlineInput" class="input" type="datetime-local" />
          </label>
          <label class="deadline-form__reason">
            <span>原因（可选，写入审计日志）</span>
            <input v-model="deadlineReason" class="input" maxlength="200" placeholder="如：学生反映问卷打不开，延长一天" />
          </label>
          <button class="btn btn--primary btn--sm" :disabled="savingDeadline" @click="saveDeadline">
            <LIcon name="Check" /> {{ savingDeadline ? '保存中…' : '确认延长' }}
          </button>
        </div>
        <p class="text-3 text-xs">延长后截止时间对全部学生统一生效；已到截止时间自动关闭的问卷会重新开启。</p>
      </section>

      <!-- 填写区顶部提示：服务端给出的资格/状态提示 -->
      <div v-if="fillMessage" class="detail__fill-tip detail__fill-tip--warn">
        <LIcon name="CircleAlert" :size="14" /> {{ fillMessage }}
      </div>
      <div v-else-if="fillInfo?.status === 'DRAFT'" class="detail__fill-tip detail__fill-tip--info">
        <LIcon name="PenLine" :size="14" /> 已保存草稿，可继续修改
      </div>
      <div v-else-if="fillInfo?.status === 'WITHDRAWN'" class="detail__fill-tip detail__fill-tip--warn">
        <LIcon name="CircleAlert" :size="14" /> 管理员已撤回你的答卷，可重新填写
      </div>

      <!-- 已提交：只读回显原始作答内容 -->
      <section v-if="answered && myAnswers" class="card detail__done">
        <div class="detail__done-head">
          <LIcon name="CircleCheck" />
          <strong>您已提交答卷</strong>
          <span class="text-3 text-xs">{{ fmtDate(myAnswers.submittedAt) }}</span>
        </div>
        <p class="text-3 text-xs">以下为提交时的原始作答内容，问卷后续调整题目顺序或内容不会回改已提交记录。</p>
        <ul class="answer-list">
          <li v-for="(answer, index) in myAnswers.answers" :key="answer.questionId" class="answer-item">
            <span class="answer-item__no">{{ index + 1 }}</span>
            <div class="answer-item__body">
              <p class="answer-item__q">{{ answer.questionTitle }}</p>
              <p class="answer-item__a">
                {{ answerText(answer) }}
                <template v-if="answer.files && answer.files.length">
                  <a
                    v-for="file in answer.files"
                    :key="file.id"
                    class="answer-item__file"
                    :href="surveyFileUrl(file.id)"
                    target="_blank"
                    rel="noreferrer"
                  >
                    <LIcon name="Paperclip" :size="12" /> {{ file.filename }}
                  </a>
                </template>
              </p>
            </div>
          </li>
        </ul>
      </section>

      <!-- 已提交锁定态：不再展示可编辑表单 -->
      <section v-if="submittedLocked" class="card detail__locked">
        <LIcon name="CircleCheck" />
        <div>
          <strong>{{ fillInfo?.message || '你已提交，请勿重复填报' }}</strong>
          <p class="text-3 text-xs">如需更正，请联系问卷创建者或管理员撤回答卷后重新填写。</p>
        </div>
      </section>

      <!-- 作答 / 预览 -->
      <section v-if="!submittedLocked" class="questions">
        <article v-for="(question, index) in view.questions" :key="question.id" class="q">
          <div class="q__head">
            <span class="q__no">{{ index + 1 }}</span>
            <div>
              <h4 class="q__title">
                {{ question.title }}
                <span v-if="question.required" class="q__required">*</span>
              </h4>
              <p v-if="question.description" class="q__desc">{{ question.description }}</p>
            </div>
            <span class="badge">{{ questionTypes[question.type] }}</span>
          </div>

          <div class="q__body">
            <!-- 单选 -->
            <div v-if="question.type === 'SINGLE_CHOICE'" class="options">
              <label v-for="(option, oi) in question.options" :key="oi" class="option">
                <input
                  v-model="answers[question.id].optionIndex"
                  type="radio"
                  :name="`q-${question.id}`"
                  :value="oi"
                  :disabled="!canAnswer"
                />
                <span>{{ option }}</span>
              </label>
            </div>

            <!-- 多选 -->
            <div v-else-if="question.type === 'MULTI_CHOICE'" class="options">
              <label v-for="(option, oi) in question.options" :key="oi" class="option">
                <input
                  type="checkbox"
                  :checked="answers[question.id].optionIndexes.includes(oi)"
                  :disabled="!canAnswer"
                  @change="toggleMulti(question, oi)"
                />
                <span>{{ option }}</span>
              </label>
            </div>

            <!-- 填空 -->
            <textarea
              v-else-if="question.type === 'TEXT'"
              v-model="answers[question.id].textContent"
              class="input q__textarea"
              rows="3"
              maxlength="2000"
              placeholder="请输入您的答案"
              :disabled="!canAnswer"
            ></textarea>

            <!-- 打分 -->
            <div v-else-if="question.type === 'SCORE'" class="score">
              <template v-if="question.scoreStyle === 'STAR'">
                <div class="score__stars">
                  <button
                    v-for="value in scoreRange(question)"
                    :key="value"
                    class="score__star"
                    :class="{ 'is-on': (answers[question.id].scoreValue ?? 0) >= value }"
                    :disabled="!canAnswer"
                    @click="answers[question.id].scoreValue = value"
                  >
                    <LIcon name="Star" :size="24" />
                  </button>
                </div>
                <span class="score__value">
                  {{ answers[question.id].scoreValue ?? '未打分' }}
                  <template v-if="answers[question.id].scoreValue !== null"> 分</template>
                </span>
              </template>
              <template v-else-if="question.scoreStyle === 'SLIDER'">
                <input
                  v-model.number="answers[question.id].scoreValue"
                  class="score__slider"
                  type="range"
                  :min="question.scoreMin"
                  :max="question.scoreMax"
                  step="1"
                  :disabled="!canAnswer"
                />
                <span class="score__value">{{ answers[question.id].scoreValue ?? question.scoreMin }} 分</span>
              </template>
              <template v-else>
                <input
                  v-model.number="answers[question.id].scoreValue"
                  class="input score__number"
                  type="number"
                  :min="question.scoreMin"
                  :max="question.scoreMax"
                  :disabled="!canAnswer"
                />
                <span class="score__value">/ {{ question.scoreMax }} 分</span>
              </template>
            </div>

            <!-- 文件上传 -->
            <div v-else-if="question.type === 'FILE'" class="upload">
              <div v-if="answers[question.id].files.length" class="upload__list">
                <div v-for="file in answers[question.id].files" :key="file.id" class="upload__item">
                  <span class="upload__name">
                    <LIcon name="Paperclip" :size="13" /> {{ file.filename }}
                  </span>
                  <span
                    class="badge"
                    :class="file.status === 'READY' ? 'badge--success' : file.status === 'FAILED' ? 'badge--danger' : 'badge--warning'"
                  >
                    {{ file.status === 'READY' ? (file.watermarked ? '水印已生成' : '已上传') : file.status === 'FAILED' ? '处理失败' : '水印生成中' }}
                  </span>
                  <a v-if="file.status === 'READY'" class="upload__op" :href="surveyFileUrl(file.id)" target="_blank" rel="noreferrer">
                    <LIcon name="Eye" :size="13" /> 预览
                  </a>
                  <button v-if="canAnswer" class="upload__op" @click="removeFile(question, file)">
                    <LIcon name="Trash2" :size="13" /> 删除
                  </button>
                </div>
              </div>
              <p class="upload__hint text-3 text-xs">
                支持 {{ fileTypes(question).join('、') }}；单文件不超过 {{ question.maxFileSizeMb }}MB；最多
                {{ question.maxFiles }} 份。
              </p>
              <label v-if="canAnswer" class="btn btn--outline btn--sm upload__btn">
                <LIcon name="Upload" :size="14" />
                {{ answers[question.id].uploading ? '上传中…' : '选择文件' }}
                <input
                  type="file"
                  class="upload__input"
                  :accept="acceptOf(question)"
                  :disabled="answers[question.id].uploading"
                  @change="onFileChange(question, $event)"
                />
              </label>
            </div>
          </div>
        </article>
      </section>

      <footer v-if="canAnswer" class="card detail__submit">
        <span class="detail__student-no">
          <LIcon name="Users" :size="13" />
          <template v-if="fillInfo?.studentNo">学号 {{ fillInfo.studentNo }}</template>
          <template v-else>未从登录态获取到学号</template>
        </span>
        <div class="detail__submit-ops">
          <button
            class="btn btn--outline"
            :disabled="!fillInfo?.canDraft || savingDraft || submitting"
            @click="saveDraft"
          >
            <LIcon name="PenLine" /> {{ savingDraft ? '保存中…' : '保存草稿' }}
          </button>
          <button
            class="btn btn--primary"
            :disabled="!fillInfo?.canSubmit || submitting || savingDraft"
            @click="submit"
          >
            <LIcon name="Send" /> {{ submitting ? '提交中…' : '提交答卷' }}
          </button>
        </div>
      </footer>

      <!-- 已截止 / 已关闭：提交入口置灰，明确提示停止接收 -->
      <footer
        v-else-if="!isManager && !answered && view.status !== 'DRAFT'"
        class="card detail__submit detail__submit--closed"
      >
        <p class="detail__closed-hint">
          <LIcon name="CircleAlert" :size="14" /> {{ closedHint }}
        </p>
        <button class="btn btn--primary" disabled>提交答卷</button>
      </footer>

      <!-- 答卷列表（创建者 / 管理员） -->
      <section v-if="isManager && showResponses" class="card detail__responses">
        <div class="detail__done-head">
          <LIcon name="BarChart3" />
          <strong>已收集答卷（{{ view.responseCount }}）</strong>
        </div>
        <p v-if="loadingResponses" class="text-3 text-xs">正在加载答卷…</p>
        <p v-else-if="!responses.length" class="text-3 text-xs">还没有学生提交答卷。</p>
        <div v-else class="response-list">
          <article v-for="response in responses" :key="response.id" class="response">
            <header class="response__head">
              <strong>{{ response.respondentName }}</strong>
              <span class="badge" :class="responseStatusBadge(response.status)">
                {{ response.statusLabel || '已提交' }}
              </span>
              <span v-if="response.studentNo" class="text-3 text-xs">学号 {{ response.studentNo }}</span>
              <span v-if="response.submittedAt" class="text-3 text-xs">提交 {{ fmtDate(response.submittedAt) }}</span>
              <span v-else class="text-3 text-xs">更新 {{ fmtDate(response.updatedAt) }}</span>
              <button
                v-if="response.status === 'SUBMITTED'"
                class="btn btn--outline btn--sm response__withdraw-btn"
                :disabled="withdrawingId === response.id"
                @click="withdraw(response)"
              >
                <LIcon name="CircleAlert" :size="13" />
                {{ withdrawingId === response.id ? '撤回中…' : '撤回' }}
              </button>
            </header>
            <p v-if="response.status === 'WITHDRAWN'" class="response__withdraw text-3 text-xs">
              撤回人：{{ response.withdrawnBy || '—' }} · 原因：{{ response.withdrawReason || '—' }} · 时间：{{ fmtDate(response.withdrawnAt) }}
            </p>
            <ul v-if="response.answers && response.answers.length" class="answer-list">
              <li v-for="(answer, index) in response.answers" :key="answer.questionId" class="answer-item">
                <span class="answer-item__no">{{ index + 1 }}</span>
                <div class="answer-item__body">
                  <p class="answer-item__q">{{ answer.questionTitle }}</p>
                  <p class="answer-item__a">{{ answerText(answer) }}</p>
                </div>
              </li>
            </ul>
            <p v-else class="text-3 text-xs">暂无作答内容。</p>
          </article>
        </div>

        <!-- 操作日志：草稿 / 提交 / 撤回 -->
        <div class="detail__logs">
          <button class="btn btn--ghost btn--sm" @click="toggleLogs">
            <LIcon name="ClipboardList" :size="14" />
            {{ showLogs ? '收起操作日志' : '查看操作日志' }}
          </button>
          <div v-if="showLogs" class="log-list">
            <p v-if="loadingLogs" class="text-3 text-xs">正在加载操作日志…</p>
            <p v-else-if="!logList.length" class="text-3 text-xs">暂无操作日志。</p>
            <template v-else>
              <div v-for="log in logList" :key="log.id" class="log-item">
                <span class="text-3 text-xs log-item__time">{{ fmtDate(log.createdAt) }}</span>
                <span class="badge" :class="logActionBadge(log.action)">{{ log.actionLabel || log.action }}</span>
                <span class="text-xs">{{ log.actorName || '—' }}<template v-if="log.actorAccount">（{{ log.actorAccount }}）</template></span>
                <span v-if="log.studentNo" class="text-3 text-xs">学号 {{ log.studentNo }}</span>
                <span v-if="log.reason" class="text-3 text-xs log-item__reason">原因：{{ log.reason }}</span>
                <span class="text-3 text-xs">{{ log.answerCount ?? 0 }} 项作答</span>
              </div>
            </template>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.detail {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 960px;
}

.detail__state {
  min-height: 320px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--text-3);
}

.detail__head {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.detail__head-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.detail__ops {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  align-items: center;
}

.detail__title {
  font-size: 20px;
  font-weight: 600;
  line-height: 1.4;
}

.detail__desc {
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.6;
  white-space: pre-wrap;
}

.detail__meta {
  display: flex;
  gap: 18px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--text-3);
}

.detail__meta span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.detail__msg {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  font-size: 12.5px;
  border: 1px solid;
}

.detail__msg--error {
  color: var(--danger);
  background: var(--danger-soft);
  border-color: var(--danger);
}

.detail__msg--ok {
  color: var(--success);
  background: var(--success-soft);
  border-color: var(--success);
}

.detail__msg-close {
  margin-left: auto;
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  display: inline-flex;
}

.detail__hint {
  font-size: 12.5px;
  color: var(--text-3);
  padding: 6px 10px;
  border: 1px dashed var(--grid-line-strong);
  background: var(--panel-soft);
}

.questions {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.q {
  background: var(--panel);
  border: 1px solid var(--grid-line-strong);
  padding: 14px;
}

.q__head {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.q__no {
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
  color: var(--primary);
  border: 1px solid var(--primary);
}

.q__head > div {
  flex: 1;
  min-width: 0;
}

.q__title {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.5;
}

.q__required {
  color: var(--danger);
}

.q__desc {
  margin-top: 2px;
  font-size: 12px;
  color: var(--text-3);
  line-height: 1.5;
}

.q__body {
  margin-top: 10px;
  padding-left: 34px;
}

.options {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.option {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border: 1px solid var(--grid-line);
  background: var(--panel);
  font-size: 13px;
  cursor: pointer;
}

.option:hover {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.option input {
  accent-color: var(--primary);
}

.q__textarea {
  width: 100%;
  height: auto;
  padding: 8px 9px;
  resize: vertical;
  line-height: 1.6;
}

.score {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.score__stars {
  display: flex;
  gap: 2px;
}

.score__star {
  border: none;
  background: transparent;
  padding: 0;
  color: var(--grid-line-strong);
  cursor: pointer;
  display: inline-flex;
  transition: color 0.12s ease, transform 0.12s ease;
}

.score__star:hover {
  transform: scale(1.08);
}

.score__star.is-on {
  color: #f5a623;
}

.score__value {
  font-size: 13px;
  color: var(--text-2);
  min-width: 52px;
}

.score__slider {
  width: 260px;
  accent-color: var(--primary);
}

.score__number {
  width: 90px;
}

.upload {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.upload__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.upload__item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  border: 1px solid var(--grid-line);
  background: var(--panel-soft);
  font-size: 12.5px;
}

.upload__name {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.upload__op {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  border: none;
  background: transparent;
  color: var(--primary);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  padding: 0;
}

.upload__btn {
  position: relative;
  overflow: hidden;
  align-self: flex-start;
}

.upload__input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.detail__submit {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 16px;
  position: sticky;
  bottom: 0;
  background: var(--panel);
  border-color: var(--grid-line-strong);
}

.detail__student-no {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--text-2);
}

.detail__submit--closed {
  justify-content: space-between;
}

.detail__closed-hint {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--danger);
}

.deadline-form {
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.deadline-form__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13.5px;
}

.deadline-form__head strong {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.deadline-form__row {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  flex-wrap: wrap;
}

.deadline-form__row label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--text-3);
}

.deadline-form__reason {
  flex: 1;
  min-width: 220px;
}

.detail__done,
.detail__responses {
  padding: 14px 16px;
}

.detail__done-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  margin-bottom: 6px;
  color: var(--success);
}

.detail__responses .detail__done-head {
  color: var(--text-1);
}

.answer-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
}

.answer-item {
  display: flex;
  gap: 10px;
  padding: 8px 10px;
  border: 1px solid var(--grid-line);
  background: var(--panel-soft);
}

.answer-item__no {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11.5px;
  color: var(--text-3);
  border: 1px solid var(--grid-line-strong);
}

.answer-item__body {
  min-width: 0;
}

.answer-item__q {
  font-size: 12.5px;
  color: var(--text-3);
}

.answer-item__a {
  font-size: 13px;
  line-height: 1.55;
  overflow-wrap: break-word;
}

.answer-item__file {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 8px;
  color: var(--primary);
  font-size: 12px;
}

.response-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 520px;
  overflow: auto;
}

.response {
  border: 1px solid var(--grid-line-strong);
  padding: 10px;
}

.response__head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.response__withdraw-btn {
  margin-left: auto;
}

.response__withdraw {
  margin-top: 6px;
  padding: 5px 8px;
  border: 1px dashed var(--grid-line-strong);
  background: var(--panel-soft);
}

.detail__fill-tip {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  font-size: 12.5px;
  border: 1px solid;
}

.detail__fill-tip--info {
  color: var(--info);
  background: var(--info-soft);
  border-color: var(--info);
}

.detail__fill-tip--warn {
  color: var(--warning);
  background: var(--warning-soft);
  border-color: var(--warning);
}

.detail__locked {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 14px 16px;
  color: var(--success);
}

.detail__locked strong {
  font-size: 14px;
}

.detail__locked p {
  margin-top: 4px;
}

.detail__submit-ops {
  display: flex;
  align-items: center;
  gap: 8px;
}

.detail__logs {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed var(--grid-line-strong);
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-start;
}

.log-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  max-height: 260px;
  overflow: auto;
}

.log-item {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 6px 9px;
  border: 1px solid var(--grid-line);
  background: var(--panel-soft);
  font-size: 12.5px;
}

.log-item__time {
  min-width: 130px;
}

.log-item__reason {
  flex: 1;
  min-width: 160px;
}

@media (max-width: 720px) {
  .q__body {
    padding-left: 0;
  }
}
</style>
