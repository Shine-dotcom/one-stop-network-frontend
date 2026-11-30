<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import LIcon from '@/components/LIcon.vue'
import SurveyFillPreview from '@/components/survey/SurveyFillPreview.vue'
import {
  createSurvey,
  getSurvey,
  publishSurvey,
  reorderQuestions,
  updateSurvey,
  validateSurvey
} from '@/api/survey'

const route = useRoute()
const router = useRouter()

const QUESTION_TYPES = [
  { value: 'SINGLE_CHOICE', label: '单选题', hint: '学生从选项中单选一个答案' },
  { value: 'MULTI_CHOICE', label: '多选题', hint: '学生可勾选多个选项' },
  { value: 'TEXT', label: '填空题', hint: '学生手填文本答案' },
  { value: 'SCORE', label: '打分题', hint: '按 1–N 分刻度打分，支持星级 / 滑块 / 数字输入' },
  { value: 'FILE', label: '文件上传题', hint: '上传图片、PDF、文档等证明材料，自动加水印' }
]

const SCORE_STYLES = [
  { value: 'STAR', label: '星级' },
  { value: 'SLIDER', label: '滑块' },
  { value: 'NUMBER', label: '数字输入' }
]

const FILE_TYPE_OPTIONS = [
  { value: 'png', label: 'PNG 图片' },
  { value: 'jpg', label: 'JPG 图片' },
  { value: 'jpeg', label: 'JPEG 图片' },
  { value: 'pdf', label: 'PDF' },
  { value: 'doc', label: 'Word 97-2003' },
  { value: 'docx', label: 'Word 文档' },
  { value: 'xls', label: 'Excel 97-2003' },
  { value: 'xlsx', label: 'Excel 表格' },
  { value: 'ppt', label: 'PPT 97-2003' },
  { value: 'pptx', label: 'PPT 演示' },
  { value: 'zip', label: '压缩包' }
]

const surveyId = ref(route.params.id ? Number(route.params.id) : null)
const status = ref('DRAFT')
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const lastSavedAt = ref(null)
const dirty = ref(false)
const suppressWatch = ref(false)

const readonly = computed(() => Boolean(surveyId.value) && status.value !== 'DRAFT')

const form = reactive({
  title: '',
  description: '',
  bindStudentId: false,
  deadlineLocal: '',
  questions: []
})

let keySeed = 0
function nextKey() {
  keySeed += 1
  return `q-${keySeed}`
}

function blankQuestion(type = 'SINGLE_CHOICE') {
  return {
    key: nextKey(),
    id: null,
    type,
    title: '',
    description: '',
    required: false,
    options: ['选项 1', '选项 2'],
    scoreMin: 1,
    scoreMax: 5,
    scoreStyle: 'STAR',
    allowedFileTypes: 'png,jpg,jpeg,pdf',
    maxFileSizeMb: 10,
    maxFiles: 1
  }
}

function isChoice(type) {
  return type === 'SINGLE_CHOICE' || type === 'MULTI_CHOICE'
}

function typeMeta(type) {
  return QUESTION_TYPES.find((t) => t.value === type) || QUESTION_TYPES[0]
}

function fileTypesArray(question) {
  return (question.allowedFileTypes || '')
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
}

function toggleFileType(question, value) {
  const current = new Set(fileTypesArray(question))
  if (current.has(value)) current.delete(value)
  else current.add(value)
  question.allowedFileTypes = [...current].join(',')
}

function toLocalInput(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function fromLocalInput(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

function applyView(view) {
  suppressWatch.value = true
  status.value = view.status
  form.title = view.title || ''
  form.description = view.description || ''
  form.bindStudentId = Boolean(view.bindStudentId)
  form.deadlineLocal = toLocalInput(view.deadline)
  form.questions = (view.questions || []).map((q) => ({
    key: nextKey(),
    id: q.id,
    type: q.type,
    title: q.title || '',
    description: q.description || '',
    required: Boolean(q.required),
    options: q.options && q.options.length ? [...q.options] : ['选项 1', '选项 2'],
    scoreMin: q.scoreMin ?? 1,
    scoreMax: q.scoreMax ?? 5,
    scoreStyle: q.scoreStyle || 'STAR',
    allowedFileTypes: q.allowedFileTypes || 'png,jpg,jpeg,pdf',
    maxFileSizeMb: q.maxFileSizeMb ?? 10,
    maxFiles: q.maxFiles ?? 1
  }))
  dirty.value = false
  lastSavedAt.value = new Date()
  suppressWatch.value = false
}

async function load() {
  if (!surveyId.value) {
    suppressWatch.value = true
    form.questions.push(blankQuestion())
    suppressWatch.value = false
    dirty.value = false
    lastSavedAt.value = null
    return
  }
  loading.value = true
  error.value = ''
  try {
    const view = await getSurvey(surveyId.value)
    applyView(view)
  } catch (e) {
    error.value = e.message || '加载问卷失败'
  } finally {
    loading.value = false
  }
}

function payload() {
  return {
    title: form.title,
    description: form.description,
    bindStudentId: form.bindStudentId,
    deadline: fromLocalInput(form.deadlineLocal),
    questions: form.questions.map((q, index) => ({
      id: q.id,
      type: q.type,
      title: q.title,
      sortOrder: index + 1,
      required: q.required,
      description: q.description || null,
      options: isChoice(q.type) ? q.options : null,
      scoreMin: q.type === 'SCORE' ? Number(q.scoreMin) : null,
      scoreMax: q.type === 'SCORE' ? Number(q.scoreMax) : null,
      scoreStyle: q.type === 'SCORE' ? q.scoreStyle : null,
      allowedFileTypes: q.type === 'FILE' ? q.allowedFileTypes : null,
      maxFileSizeMb: q.type === 'FILE' ? Number(q.maxFileSizeMb) : null,
      maxFiles: q.type === 'FILE' ? Number(q.maxFiles) : null
    }))
  }
}

function syncIds(view) {
  suppressWatch.value = true
  ;(view.questions || []).forEach((q, index) => {
    if (form.questions[index] && !form.questions[index].id) form.questions[index].id = q.id
  })
  status.value = view.status
  suppressWatch.value = false
  dirty.value = false
}

async function save({ silent = false } = {}) {
  if (saving.value) return false
  if (readonly.value) return true
  if (!form.title.trim()) {
    if (!silent) error.value = '请先填写问卷标题'
    return false
  }
  if (!form.questions.length) {
    if (!silent) error.value = '至少保留一道题目'
    return false
  }
  saving.value = true
  error.value = ''
  try {
    let view
    if (!surveyId.value) {
      view = await createSurvey(payload())
      surveyId.value = view.id
      status.value = view.status
      dirty.value = false
      await router.replace(`/survey/${view.id}/edit`)
    } else {
      view = await updateSurvey(surveyId.value, payload())
      syncIds(view)
    }
    lastSavedAt.value = new Date()
    if (!silent) notice.value = '已保存'
  } catch (e) {
    error.value = e.message || '保存失败'
    return false
  } finally {
    saving.value = false
  }
  return true
}

/** 顺序变化后优先调用排序接口（已发布问卷也能实时落库）。 */
async function persistOrder() {
  if (!surveyId.value) return
  const ids = form.questions.map((q) => q.id)
  if (ids.some((id) => !id)) return
  try {
    await reorderQuestions(surveyId.value, ids)
    lastSavedAt.value = new Date()
  } catch (e) {
    error.value = e.message || '保存顺序失败'
  }
}

let orderTimer = null
function markOrderChanged() {
  dirty.value = true
  clearTimeout(orderTimer)
  orderTimer = setTimeout(persistOrder, 600)
}

const dragIndex = ref(-1)
const dragEnabled = ref(false)
const insertIndex = ref(-1)

function onHandleDown() {
  dragEnabled.value = true
}

function onDragStart(event, index) {
  if (!dragEnabled.value || readonly.value) {
    event.preventDefault()
    return
  }
  dragIndex.value = index
  insertIndex.value = index
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', String(index))
}

function onDragOver(event, index) {
  if (dragIndex.value < 0) return
  event.preventDefault()
  const rect = event.currentTarget.getBoundingClientRect()
  insertIndex.value = event.clientY < rect.top + rect.height / 2 ? index : index + 1
}

function resetDrag() {
  dragIndex.value = -1
  insertIndex.value = -1
  dragEnabled.value = false
}

function onDrop() {
  const from = dragIndex.value
  let to = insertIndex.value
  if (from < 0 || to < 0) {
    resetDrag()
    return
  }
  if (to > from) to -= 1
  if (to !== from) {
    const [moved] = form.questions.splice(from, 1)
    form.questions.splice(to, 0, moved)
    markOrderChanged()
  }
  resetDrag()
}

const batchMode = ref(false)
const selectedKeys = ref([])

function toggleBatch() {
  batchMode.value = !batchMode.value
  if (!batchMode.value) selectedKeys.value = []
}

function toggleSelect(key) {
  const index = selectedKeys.value.indexOf(key)
  if (index >= 0) selectedKeys.value.splice(index, 1)
  else selectedKeys.value.push(key)
}

function selectAll() {
  selectedKeys.value = form.questions.map((q) => q.key)
}

function isSelected(key) {
  return selectedKeys.value.includes(key)
}

function moveSelected(direction) {
  const indexes = selectedKeys.value
    .map((key) => form.questions.findIndex((q) => q.key === key))
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)
  if (!indexes.length) return
  if (direction < 0 && indexes[0] === 0) return
  if (direction > 0 && indexes[indexes.length - 1] === form.questions.length - 1) return
  const picked = indexes.map((index) => form.questions[index])
  const start = indexes[0]
  form.questions.splice(start, picked.length)
  form.questions.splice(direction < 0 ? start - 1 : start + 1, 0, ...picked)
  markOrderChanged()
}

function removeSelected() {
  if (readonly.value) return
  if (!selectedKeys.value.length) return
  if (!window.confirm(`确定删除选中的 ${selectedKeys.value.length} 道题吗？`)) return
  form.questions = form.questions.filter((q) => !selectedKeys.value.includes(q.key))
  selectedKeys.value = []
  dirty.value = true
}

function insertQuestion(index, type = 'SINGLE_CHOICE') {
  if (readonly.value) return
  const question = blankQuestion(type)
  form.questions.splice(index, 0, question)
  dirty.value = true
}

function removeQuestion(index) {
  if (readonly.value) return
  if (!window.confirm('确定删除这道题吗？')) return
  form.questions.splice(index, 1)
  dirty.value = true
}

function moveOne(index, direction) {
  const target = index + direction
  if (target < 0 || target >= form.questions.length) return
  const [moved] = form.questions.splice(index, 1)
  form.questions.splice(target, 0, moved)
  markOrderChanged()
}

async function publish() {
  if (!(await save())) return
  // 5.x.1：点击发布先逐题校验，汇总未通过项并阻断
  let result
  try {
    result = await validateSurvey(surveyId.value)
  } catch (e) {
    error.value = e.message || '发布校验失败'
    return
  }
  validation.value = result
  const blocking = result.issues.filter((i) => i.level === 'ERROR')
  if (blocking.length) {
    validationOpen.value = true
    error.value = `发布校验未通过：${blocking.length} 项需要修改，已在下表标出`
    focusIssue(blocking[0])
    return
  }
  if (!window.confirm('发布后学生即可作答，题目内容将不可再修改（仍可调整顺序）。确定发布？')) return
  try {
    await publishSurvey(surveyId.value)
    status.value = 'PUBLISHED'
    notice.value = '问卷已发布'
    dirty.value = false
  } catch (e) {
    error.value = e.message || '发布失败'
  }
}

/** 发布前校验结果（5.x.1）：ERROR 阻断，WARN 仅提醒 */
const validation = ref(null)
const validationOpen = ref(false)
const highlightKey = ref('')

const blockingCount = computed(
  () => (validation.value?.issues || []).filter((i) => i.level === 'ERROR').length
)
const warningCount = computed(
  () => (validation.value?.issues || []).filter((i) => i.level === 'WARN').length
)

function questionIndex(issue) {
  if (issue.questionId) {
    const index = form.questions.findIndex((q) => q.id === issue.questionId)
    if (index >= 0) return index
  }
  return Math.max(0, (issue.sortOrder || 1) - 1)
}

function issuesFor(index) {
  if (!validation.value) return []
  const question = form.questions[index]
  return validation.value.issues.filter(
    (issue) =>
      (question.id && issue.questionId === question.id) ||
      (!issue.questionId && issue.sortOrder === index + 1)
  )
}

function focusIssue(issue) {
  const index = questionIndex(issue)
  highlightKey.value = form.questions[index]?.key || ''
  const el = document.querySelector(`[data-qindex="${index}"]`)
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

function clearValidation() {
  validation.value = null
  validationOpen.value = false
  highlightKey.value = ''
}

const previewOpen = ref(false)

function openPreview() {
  if (!form.questions.length && !form.title.trim()) {
    window.alert('至少填写问卷标题与一道题目后再预览')
    return
  }
  previewOpen.value = true
}

const savedText = computed(() => {
  if (saving.value) return '保存中…'
  if (dirty.value) return '有未保存修改'
  if (!lastSavedAt.value) return '尚未保存'
  const date = lastSavedAt.value
  const pad = (n) => String(n).padStart(2, '0')
  return `已保存 ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
})

watch(
  () => form,
  () => {
    if (suppressWatch.value) return
    dirty.value = true
    // 题目一改动，上一轮校验结果即失效，发布时会重新扫描
    if (validation.value) clearValidation()
  },
  { deep: true, flush: 'sync' }
)

function beforeUnload(event) {
  if (dirty.value && !saving.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}

let autoTimer = null
function releaseDrag() {
  dragEnabled.value = false
}

onMounted(() => {
  load()
  window.addEventListener('beforeunload', beforeUnload)
  window.addEventListener('mouseup', releaseDrag)
  autoTimer = setInterval(() => {
    if (dirty.value && !saving.value && !loading.value && !readonly.value) save({ silent: true })
  }, 5000)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', beforeUnload)
  window.removeEventListener('mouseup', releaseDrag)
  clearInterval(autoTimer)
  clearTimeout(orderTimer)
})

onBeforeRouteLeave(() => {
  if (dirty.value && !saving.value) {
    return window.confirm('有未保存的修改，确定离开吗？')
  }
  return true
})
</script>

<template>
  <div class="editor">
    <div v-if="loading" class="card editor__loading">正在加载问卷…</div>

    <template v-else>
      <header class="card editor__head">
        <div class="editor__head-row">
          <button class="btn btn--ghost btn--sm" @click="router.push('/survey')">
            <LIcon name="ChevronRight" style="transform: rotate(180deg)" /> 返回列表
          </button>
          <span class="badge" :class="status === 'DRAFT' ? 'badge--info' : 'badge--success'">
            {{ status === 'DRAFT' ? '草稿' : status === 'PUBLISHED' ? '已发布' : '已关闭' }}
          </span>
        </div>
        <input
          v-model="form.title"
          class="input editor__title"
          placeholder="输入问卷标题"
          :disabled="readonly"
        />
        <textarea
          v-model="form.description"
          class="input editor__desc"
          rows="2"
          placeholder="问卷说明（选填）"
          :disabled="readonly"
        ></textarea>
        <div class="editor__meta">
          <label class="editor__meta-item">
            <span>截止时间</span>
            <input v-model="form.deadlineLocal" type="datetime-local" class="input" :disabled="readonly" />
          </label>
          <label class="editor__meta-item editor__meta-item--check">
            <input v-model="form.bindStudentId" type="checkbox" :disabled="readonly" />
            <span>绑定学号（一人一份，按学号判重）</span>
          </label>
        </div>
        <p v-if="readonly" class="editor__banner">
          <LIcon name="CircleAlert" :size="14" />
          问卷已发布：题目内容不可再修改，但可继续拖拽调整顺序；已提交答卷保持原始作答内容不变。
        </p>
      </header>

      <div class="editor__toolbar">
        <div class="editor__toolbar-left">
          <button class="btn btn--primary btn--sm" :disabled="saving || readonly" @click="save()">
            <LIcon name="Save" /> 保存
          </button>
          <button
            v-if="!readonly"
            class="btn btn--outline btn--sm"
            :disabled="saving"
            @click="publish"
          >
            <LIcon name="Send" /> 发布
          </button>
          <button class="btn btn--outline btn--sm" @click="openPreview">
            <LIcon name="Eye" /> 预览
          </button>
          <button
            class="btn btn--ghost btn--sm"
            :class="{ 'is-on': batchMode }"
            :disabled="readonly"
            @click="toggleBatch"
          >
            <LIcon name="Copy" /> {{ batchMode ? '退出批量' : '批量编辑' }}
          </button>
        </div>
        <div class="editor__toolbar-right">
          <span class="editor__saved" :class="{ 'is-dirty': dirty }">{{ savedText }}</span>
          <span class="editor__hint">每 5 秒自动保存 · 拖动左侧手柄调整顺序</span>
        </div>
      </div>

      <div v-if="batchMode" class="editor__batch">
        <button class="btn btn--outline btn--sm" @click="selectAll"><LIcon name="Check" /> 全选</button>
        <span class="text-3 text-xs">已选 {{ selectedKeys.length }} 题</span>
        <button class="btn btn--outline btn--sm" :disabled="!selectedKeys.length" @click="moveSelected(-1)">
          <LIcon name="ArrowUp" /> 上移
        </button>
        <button class="btn btn--outline btn--sm" :disabled="!selectedKeys.length" @click="moveSelected(1)">
          <LIcon name="ArrowDown" /> 下移
        </button>
        <button class="btn btn--outline btn--sm" :disabled="!selectedKeys.length || readonly" @click="removeSelected">
          <LIcon name="Trash2" /> 删除选中
        </button>
      </div>

      <div v-if="error" class="editor__msg editor__msg--error">
        <LIcon name="CircleAlert" :size="14" /> {{ error }}
        <button class="editor__msg-close" @click="error = ''"><LIcon name="X" :size="13" /></button>
      </div>
      <div v-if="notice" class="editor__msg editor__msg--ok">
        <LIcon name="Check" :size="14" /> {{ notice }}
        <button class="editor__msg-close" @click="notice = ''"><LIcon name="X" :size="13" /></button>
      </div>

      <!-- 发布前校验结果（5.x.1）：列表汇总 + 逐题定位 -->
      <section v-if="validation" class="card check">
        <header class="check__head">
          <button class="check__toggle" @click="validationOpen = !validationOpen">
            <LIcon :name="validationOpen ? 'ChevronDown' : 'ChevronRight'" :size="14" />
            <strong>发布前校验</strong>
            <span v-if="validation.valid" class="badge badge--success">全部通过</span>
            <span v-else class="badge badge--danger">{{ blockingCount }} 项未通过</span>
            <span v-if="warningCount" class="badge badge--warning">{{ warningCount }} 项提醒</span>
          </button>
          <div class="check__ops">
            <button class="btn btn--ghost btn--sm" @click="clearValidation">
              <LIcon name="X" :size="13" /> 收起
            </button>
          </div>
        </header>

        <ul v-if="validationOpen && validation.issues.length" class="check__list">
          <li
            v-for="(issue, i) in validation.issues"
            :key="i"
            class="check__item"
            :class="issue.level === 'ERROR' ? 'is-error' : 'is-warn'"
          >
            <button class="check__loc" @click="focusIssue(issue)">
              第 {{ issue.sortOrder }} 题
            </button>
            <span class="check__title">{{ issue.questionTitle || '（未命名题目）' }}</span>
            <span class="check__msg">{{ issue.message }}</span>
            <span class="check__level">{{ issue.level === 'ERROR' ? '阻断' : '提醒' }}</span>
            <button class="btn btn--ghost btn--sm" @click="focusIssue(issue)">
              <LIcon name="Crosshair" :size="13" /> 定位
            </button>
          </li>
        </ul>
        <p v-else-if="validationOpen" class="check__ok">
          <LIcon name="CircleCheck" :size="14" /> 所有题目均已通过校验，可以发布。
        </p>
      </section>

      <section class="editor__list" @dragover.prevent @drop.prevent="onDrop">
        <div class="editor__empty" v-if="!form.questions.length">
          还没有题目，从下方选择一种题型开始出题。
        </div>

        <template v-for="(question, index) in form.questions" :key="question.key">
          <div v-if="dragIndex >= 0 && insertIndex === index" class="insert-line">
            <span>拖到这里</span>
          </div>

          <article
            class="qcard"
            :data-qindex="index"
            :class="{
              'is-dragging': dragIndex === index,
              'is-batch': batchMode,
              'is-selected': isSelected(question.key),
              'is-invalid': issuesFor(index).some((i) => i.level === 'ERROR'),
              'is-warn': issuesFor(index).some((i) => i.level === 'WARN') && !issuesFor(index).some((i) => i.level === 'ERROR'),
              'is-highlight': highlightKey === question.key
            }"
            draggable="true"
            @dragstart="onDragStart($event, index)"
            @dragover="onDragOver($event, index)"
            @dragend="resetDrag"
          >
            <div class="qcard__side">
              <button
                class="qcard__handle"
                title="按住拖拽调整顺序"
                @mousedown="onHandleDown"
                @mouseup="dragEnabled = false"
              >
                <LIcon name="GripVertical" :size="16" />
              </button>
              <input
                v-if="batchMode"
                type="checkbox"
                :checked="isSelected(question.key)"
                @change="toggleSelect(question.key)"
              />
              <span class="qcard__no">{{ index + 1 }}</span>
            </div>

            <div class="qcard__body">
              <div class="qcard__top">
                <span class="badge badge--primary">{{ typeMeta(question.type).label }}</span>
                <span v-if="isChoice(question.type)" class="text-3 text-xs">
                  {{ question.options.length }} 个选项
                </span>
              </div>

              <input v-model="question.title" class="input qcard__title" placeholder="请输入题目" :disabled="readonly" />
              <input
                v-model="question.description"
                class="input qcard__desc"
                placeholder="题目说明（选填，会显示在题干下方）"
                :disabled="readonly"
              />

              <label class="qcard__field">
                <span>题型</span>
                <select
                  v-model="question.type"
                  class="select"
                  :disabled="readonly || question.id"
                  @change="dirty = true"
                >
                  <option v-for="t in QUESTION_TYPES" :key="t.value" :value="t.value">{{ t.label }}</option>
                </select>
                <small v-if="question.id" class="text-3">题型创建后不可更换</small>
                <small v-else class="text-3">{{ typeMeta(question.type).hint }}</small>
              </label>

              <!-- 单选 / 多选 -->
              <div v-if="isChoice(question.type)" class="qcard__block">
                <div v-for="(_, oi) in question.options" :key="oi" class="qcard__option">
                  <span class="qcard__option-mark">{{ oi + 1 }}</span>
                  <input
                    v-model="question.options[oi]"
                    class="input"
                    :placeholder="`选项 ${oi + 1}`"
                    :disabled="readonly"
                  />
                  <button
                    class="btn btn--ghost btn--sm"
                    :disabled="readonly || question.options.length <= 2"
                    title="删除选项"
                    @click="question.options.splice(oi, 1)"
                  >
                    <LIcon name="X" :size="14" />
                  </button>
                </div>
                <button class="btn btn--outline btn--sm" :disabled="readonly" @click="question.options.push('')">
                  <LIcon name="Plus" /> 添加选项
                </button>
              </div>

              <!-- 填空 -->
              <div v-if="question.type === 'TEXT'" class="qcard__block text-3 text-xs">
                学生将在答卷中填写文本，最多 2000 字。
              </div>

              <!-- 打分 -->
              <div v-if="question.type === 'SCORE'" class="qcard__block qcard__grid">
                <label class="qcard__field">
                  <span>最低分</span>
                  <input v-model.number="question.scoreMin" type="number" min="1" max="9" class="input" :disabled="readonly" />
                </label>
                <label class="qcard__field">
                  <span>最高分</span>
                  <input v-model.number="question.scoreMax" type="number" min="2" max="10" class="input" :disabled="readonly" />
                </label>
                <label class="qcard__field">
                  <span>呈现方式</span>
                  <select v-model="question.scoreStyle" class="select" :disabled="readonly">
                    <option v-for="s in SCORE_STYLES" :key="s.value" :value="s.value">{{ s.label }}</option>
                  </select>
                </label>
              </div>

              <!-- 文件上传 -->
              <div v-if="question.type === 'FILE'" class="qcard__block">
                <div class="qcard__field">
                  <span>允许类型</span>
                  <div class="qcard__types">
                    <label v-for="t in FILE_TYPE_OPTIONS" :key="t.value" class="qcard__type">
                      <input
                        type="checkbox"
                        :checked="fileTypesArray(question).includes(t.value)"
                        :disabled="readonly"
                        @change="toggleFileType(question, t.value)"
                      />
                      {{ t.label }}
                    </label>
                  </div>
                </div>
                <div class="qcard__grid">
                  <label class="qcard__field">
                    <span>单个文件上限（MB）</span>
                    <input
                      v-model.number="question.maxFileSizeMb"
                      type="number"
                      min="1"
                      max="15"
                      class="input"
                      :disabled="readonly"
                    />
                  </label>
                  <label class="qcard__field">
                    <span>最多份数</span>
                    <input
                      v-model.number="question.maxFiles"
                      type="number"
                      min="1"
                      max="20"
                      class="input"
                      :disabled="readonly"
                    />
                  </label>
                </div>
                <p class="text-3 text-xs">图片与 PDF 沿用系统自动水印规则，水印生成完成后才能提交答卷。</p>
              </div>
              <p v-if="issuesFor(index).length" class="qcard__issues">
                <span
                  v-for="(issue, ii) in issuesFor(index)"
                  :key="ii"
                  class="qcard__issue"
                  :class="issue.level === 'ERROR' ? 'is-error' : 'is-warn'"
                >
                  <LIcon name="CircleAlert" :size="12" /> {{ issue.message }}
                </span>
              </p>
            </div>

            <footer class="qcard__foot">
              <label class="qcard__required">
                <input v-model="question.required" type="checkbox" :disabled="readonly" /> 必填
              </label>
              <div class="qcard__ops">
                <button class="btn btn--ghost btn--sm" :disabled="index === 0" @click="moveOne(index, -1)">
                  <LIcon name="ArrowUp" :size="14" /> 上移
                </button>
                <button
                  class="btn btn--ghost btn--sm"
                  :disabled="index === form.questions.length - 1"
                  @click="moveOne(index, 1)"
                >
                  <LIcon name="ArrowDown" :size="14" /> 下移
                </button>
                <button class="btn btn--ghost btn--sm" :disabled="readonly" @click="removeQuestion(index)">
                  <LIcon name="Trash2" :size="14" /> 删除
                </button>
              </div>
            </footer>
          </article>

          <div v-if="dragIndex >= 0 && insertIndex === index + 1 && index === form.questions.length - 1" class="insert-line">
            <span>拖到这里</span>
          </div>

          <div v-if="!readonly" class="editor__insert">
            <button class="btn btn--ghost btn--sm" @click="insertQuestion(index + 1)">
              <LIcon name="Plus" :size="13" /> 在此插入题目
            </button>
          </div>
        </template>
      </section>

      <section v-if="!readonly" class="card editor__add">
        <h4 class="editor__add-title">添加题目</h4>
        <div class="editor__add-grid">
          <button
            v-for="t in QUESTION_TYPES"
            :key="t.value"
            class="editor__add-item"
            @click="insertQuestion(form.questions.length, t.value)"
          >
            <LIcon name="Plus" :size="14" />
            <span>{{ t.label }}</span>
            <small>{{ t.hint }}</small>
          </button>
        </div>
      </section>
    </template>

    <!-- 预览（5.x.2）：按学生端真实界面展示，可试填，数据不入库 -->
    <div v-if="previewOpen" class="preview-mask" @click.self="previewOpen = false">
      <div class="preview">
        <div class="preview__bar">
          <span class="preview__bar-title"><LIcon name="Eye" :size="14" /> 问卷预览</span>
          <span class="preview__bar-tip">
            模拟学生端交互，可试填不提交；关闭后继续编辑，内容不会丢失
          </span>
          <button class="btn btn--ghost btn--sm" @click="previewOpen = false">
            <LIcon name="X" :size="14" /> 返回编辑
          </button>
        </div>
        <div class="preview__body">
          <SurveyFillPreview
            :title="form.title"
            :description="form.description"
            :deadline="form.deadlineLocal ? form.deadlineLocal.replace('T', ' ') : ''"
            :questions="form.questions"
            :readonly="readonly"
            :source="readonly ? 'published' : 'editor'"
            @close="previewOpen = false"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.editor {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 1080px;
}

.editor__loading {
  padding: 40px;
}

.editor__head {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.editor__head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.editor__title {
  height: 40px;
  font-size: 18px;
  font-weight: 600;
}

.editor__desc {
  height: auto;
  padding: 7px 9px;
  resize: vertical;
  line-height: 1.55;
}

.editor__meta {
  display: flex;
  gap: 20px;
  flex-wrap: wrap;
  align-items: center;
}

.editor__meta-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--text-2);
}

.editor__meta-item--check input {
  accent-color: var(--primary);
}

.editor__banner {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  font-size: 12.5px;
  color: var(--warning);
  background: var(--warning-soft);
  border: 1px solid var(--warning);
}

.editor__toolbar {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 8px 10px;
  background: var(--panel);
  border: 1px solid var(--grid-line-strong);
}

.editor__toolbar-left {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.editor__toolbar-left .is-on {
  background: var(--primary-soft);
  color: var(--primary);
}

.editor__toolbar-right {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-end;
  font-size: 11.5px;
  color: var(--text-3);
}

.editor__saved.is-dirty {
  color: var(--warning);
}

.editor__batch {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  background: var(--primary-soft);
  border: 1px solid var(--primary);
  flex-wrap: wrap;
}

.editor__msg {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  font-size: 12.5px;
  border: 1px solid;
}

.editor__msg--error {
  color: var(--danger);
  background: var(--danger-soft);
  border-color: var(--danger);
}

.editor__msg--ok {
  color: var(--success);
  background: var(--success-soft);
  border-color: var(--success);
}

.editor__msg-close {
  margin-left: auto;
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  display: inline-flex;
}

.editor__list {
  display: flex;
  flex-direction: column;
}

.editor__empty {
  padding: 32px;
  text-align: center;
  color: var(--text-3);
  border: 1px dashed var(--grid-line-strong);
}

.qcard {
  display: flex;
  gap: 10px;
  padding: 12px;
  background: var(--panel);
  border: 1px solid var(--grid-line-strong);
  border-left: 3px solid var(--primary);
  margin-bottom: 6px;
  transition: border-color 0.14s ease, opacity 0.14s ease;
}

.qcard.is-batch {
  cursor: default;
}

.qcard.is-selected {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.qcard.is-dragging {
  opacity: 0.4;
}

.qcard__side {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding-top: 2px;
}

.qcard__handle {
  display: inline-flex;
  padding: 2px;
  border: none;
  background: transparent;
  color: var(--text-3);
  cursor: grab;
}

.qcard__handle:active {
  cursor: grabbing;
}

.qcard__no {
  min-width: 22px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 600;
  color: var(--primary);
  border: 1px solid var(--primary);
}

.qcard__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.qcard__top {
  display: flex;
  align-items: center;
  gap: 8px;
}

.qcard__title {
  font-weight: 600;
}

.qcard__desc {
  border-style: dashed;
}

.qcard__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--text-2);
}

.qcard__field > span {
  font-weight: 600;
}

.qcard__block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
  background: var(--panel-soft);
  border: 1px dashed var(--grid-line);
}

.qcard__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.qcard__option {
  display: flex;
  align-items: center;
  gap: 6px;
}

.qcard__option-mark {
  width: 18px;
  text-align: center;
  font-size: 12px;
  color: var(--text-3);
}

.qcard__option .input {
  flex: 1;
}

.qcard__types {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.qcard__type {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--text-2);
}

.qcard__foot {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: flex-end;
  gap: 8px;
  min-width: 72px;
}

.qcard__required {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--text-2);
  white-space: nowrap;
}

.qcard__ops {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.insert-line {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 2px 0 6px;
  font-size: 11.5px;
  color: var(--primary);
}

.insert-line::before,
.insert-line::after {
  content: '';
  flex: 1;
  border-top: 2px dashed var(--primary);
}

.editor__insert {
  display: flex;
  justify-content: center;
  margin: -2px 0 6px;
  opacity: 0.45;
  transition: opacity 0.14s ease;
}

.editor__insert:hover {
  opacity: 1;
}

.editor__add {
  padding: 12px;
}

.editor__add-title {
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 8px;
}

.editor__add-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}

.editor__add-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 8px;
  text-align: left;
  border: 1px solid var(--grid-line-strong);
  background: var(--panel);
  color: var(--text-1);
  font-family: inherit;
  font-size: 13px;
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.editor__add-item:hover {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.editor__add-item small {
  font-size: 11px;
  color: var(--text-3);
  line-height: 1.35;
}

.qcard.is-invalid {
  border-color: var(--danger);
  border-left-color: var(--danger);
  background: var(--danger-soft);
}

.qcard.is-warn {
  border-left-color: var(--warning);
}

.qcard.is-highlight {
  box-shadow: 0 0 0 2px var(--primary);
}

.qcard__issues {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.qcard__issue {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11.5px;
}

.qcard__issue.is-error {
  color: var(--danger);
}

.qcard__issue.is-warn {
  color: var(--warning);
}

/* 发布前校验结果 */
.check {
  padding: 0;
  overflow: hidden;
}

.check__head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
}

.check__toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: none;
  background: transparent;
  color: var(--text-1);
  font-family: inherit;
  font-size: 13px;
  cursor: pointer;
}

.check__ops {
  margin-left: auto;
}

.check__list {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--grid-line-strong);
}

.check__item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 12px;
  font-size: 12.5px;
  border-bottom: 1px dashed var(--grid-line);
}

.check__item.is-error {
  background: var(--danger-soft);
}

.check__item.is-warn {
  background: var(--warning-soft);
}

.check__loc {
  min-width: 58px;
  padding: 1px 6px;
  font-family: inherit;
  font-size: 11.5px;
  color: var(--text-2);
  border: 1px solid var(--grid-line-strong);
  background: var(--panel);
  cursor: pointer;
}

.check__title {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
}

.check__msg {
  flex: 1;
  min-width: 0;
}

.check__item.is-error .check__msg {
  color: var(--danger);
}

.check__item.is-warn .check__msg {
  color: var(--warning);
}

.check__level {
  font-size: 11px;
  color: var(--text-3);
}

.check__ok {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 12px;
  font-size: 12.5px;
  color: var(--success);
  border-top: 1px solid var(--grid-line-strong);
}

/* 预览弹层 */
.preview-mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 20px 16px;
  background: rgba(12, 20, 32, 0.55);
  overflow: auto;
}

.preview {
  width: min(880px, 100%);
  background: var(--bg);
  border: 1px solid var(--grid-line-strong);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.3);
}

.preview__bar {
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  background: var(--panel);
  border-bottom: 1px solid var(--grid-line-strong);
}

.preview__bar-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
}

.preview__bar-tip {
  flex: 1;
  min-width: 0;
  font-size: 11.5px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview__body {
  padding: 14px;
}

@media (max-width: 900px) {
  .editor__add-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .qcard__grid {
    grid-template-columns: 1fr;
  }
}
</style>

