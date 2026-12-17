<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import LIcon from '@/components/LIcon.vue'
import {
  confirmGradeImport,
  createGradeImportManually,
  deleteGradeImport,
  getGradeImport,
  gradePrecheck,
  gradeTemplateUrl,
  listGradeImports,
  listPeriodClasses,
  previewGradeImport,
  uploadGradeImport
} from '@/api/evaluation'

/**
 * 成绩导入与绩点计算（建申报周期前）。
 * 上传 .xlsx 后先解析为 PARSED，确认后才作为正式基础数据；确认后引导进入申报周期。
 */
const emit = defineEmits(['create-period'])
const TERMS = ['全学年', '第一学期', '第二学期']
const STATUS = {
  PARSED: { label: '待确认', cls: 'badge--warning' },
  CONFIRMED: { label: '已确认', cls: 'badge--success' },
  FAILED: { label: '解析失败', cls: 'badge--danger' }
}

const defaultAcademicYear = () => {
  const now = new Date()
  const year = now.getFullYear()
  return now.getMonth() + 1 >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`
}

const form = reactive({ academicYear: defaultAcademicYear(), className: '', term: '全学年' })
const classes = ref([])
const imports = ref([])
const detail = ref(null)
const preview = ref(null)
const selectedFile = ref(null)
const fileInput = ref(null)
const precheck = ref(null)
const loading = ref(false)
const uploading = ref(false)
const previewing = ref(false)
const confirming = ref(false)
const deleting = ref(false)
const error = ref('')
const notice = ref('')

/** 手动录入：列顺序与下载模板完全一致（学号/姓名/课程代码/课程/学分/成绩/备注）。 */
const MANUAL_COLUMNS = [
  { key: 'studentNumber', label: '学号', placeholder: '如 2026001', required: true },
  { key: 'studentName', label: '姓名', placeholder: '选填' },
  { key: 'courseCode', label: '课程代码', placeholder: '选填' },
  { key: 'courseName', label: '课程', placeholder: '如 高等数学', required: true },
  { key: 'credit', label: '学分', placeholder: '如 4', required: true },
  { key: 'score', label: '成绩', placeholder: '如 90 / 优秀', required: true },
  { key: 'note', label: '备注', placeholder: '免修 / 缓考' }
]
const manualOpen = ref(false)
const manualRows = ref([blankRow()])
const manualPaste = ref('')
const submittingManual = ref(false)

function blankRow() {
  return { studentNumber: '', studentName: '', courseCode: '', courseName: '', credit: '', score: '', note: '' }
}

const statusMeta = (status) => STATUS[status] || { label: status || '—', cls: 'badge--info' }
/** 学号校验失败的问题行数量（后端在错误原因里明确标注）。 */
const invalidStudentRows = computed(
  () =>
    (detail.value?.errors || []).filter((row) => (row.error || '').includes('学号不在该班级学生档案中')).length
)
const formatDateTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('zh-CN')
}
const fileSize = (bytes) => (!bytes ? '—' : bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`)

onMounted(async () => {
  await loadClasses()
  await loadImports()
  if (form.className) await loadPrecheck()
})

async function loadClasses() {
  try {
    classes.value = (await listPeriodClasses()) || []
    if (!form.className && classes.value.length === 1) form.className = classes.value[0]
  } catch {
    classes.value = []
  }
}

async function loadImports() {
  loading.value = true
  error.value = ''
  try {
    const params = {}
    if (form.academicYear.trim()) params.academicYear = form.academicYear.trim()
    if (form.className) params.className = form.className
    imports.value = (await listGradeImports(params)) || []
  } catch (e) {
    error.value = e.message || '加载成绩导入记录失败'
  } finally {
    loading.value = false
  }
}

async function loadPrecheck() {
  if (!form.academicYear.trim() || !form.className) {
    precheck.value = null
    return
  }
  try {
    precheck.value = await gradePrecheck({
      academicYear: form.academicYear.trim(),
      className: form.className,
      term: form.term
    })
  } catch {
    precheck.value = null
  }
}

async function onFilterChange() {
  detail.value = null
  preview.value = null
  selectedFile.value = null
  if (fileInput.value) fileInput.value.value = ''
  await Promise.all([loadImports(), loadPrecheck()])
}

function onFileChange(event) {
  const file = event.target.files?.[0] || null
  if (!file) {
    selectedFile.value = null
    return
  }
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    error.value = '仅支持 .xlsx 成绩文件'
    event.target.value = ''
    selectedFile.value = null
    return
  }
  if (file.size > 10 * 1024 * 1024) {
    error.value = '成绩文件不能超过 10MB'
    event.target.value = ''
    selectedFile.value = null
    return
  }
  error.value = ''
  selectedFile.value = file
  preview.value = null
}

async function previewConvert() {
  if (!selectedFile.value || previewing.value) return
  previewing.value = true
  error.value = ''
  notice.value = ''
  try {
    const params = {}
    if (form.className) params.className = form.className
    preview.value = await previewGradeImport(selectedFile.value, params)
    notice.value = '换算完成（未生成成绩批次，可核对后再上传解析）'
  } catch (e) {
    error.value = e.message || '成绩换算失败'
  } finally {
    previewing.value = false
  }
}

async function upload() {
  if (uploading.value) return
  const academicYear = form.academicYear.trim()
  if (!academicYear) return (error.value = '请填写学年')
  if (!form.className) return (error.value = '请选择班级')
  if (!selectedFile.value) return (error.value = '请选择 .xlsx 成绩文件')
  uploading.value = true
  error.value = ''
  notice.value = ''
  try {
    detail.value = await uploadGradeImport(selectedFile.value, {
      academicYear,
      className: form.className,
      term: form.term
    })
    const view = detail.value?.importView
    notice.value = view?.errorRows
      ? `有效 ${view.validRows} 行已解析（待确认）；${view.errorRows} 行存在问题已跳过，详见下方问题行明细`
      : '成绩已解析，请核对明细后确认导入'
    preview.value = null
    selectedFile.value = null
    if (fileInput.value) fileInput.value.value = ''
    await Promise.all([loadImports(), loadPrecheck()])
  } catch (e) {
    error.value = e.message || '成绩上传失败'
  } finally {
    uploading.value = false
  }
}

function addManualRow() {
  manualRows.value.push(blankRow())
}

function removeManualRow(index) {
  manualRows.value.splice(index, 1)
  if (!manualRows.value.length) manualRows.value.push(blankRow())
}

function clearManualRows() {
  manualRows.value = [blankRow()]
  manualPaste.value = ''
}

/** 把从 Excel 复制的内容按制表符/逗号拆成行；首行若像表头则自动跳过。 */
function fillManualFromPaste() {
  const text = (manualPaste.value || '').trim()
  if (!text) return (error.value = '请先粘贴要导入的成绩数据')
  const lines = text.split(/\r?\n/).filter((line) => line.trim())
  const rows = []
  for (const line of lines) {
    const cells = (line.includes('\t') ? line.split('\t') : line.split(/[,，]/)).map((cell) => cell.trim())
    if (!cells.some(Boolean)) continue
    if (cells[0].includes('学号') && cells.some((cell) => cell.includes('课程') || cell.includes('成绩'))) continue
    const row = blankRow()
    MANUAL_COLUMNS.forEach((column, index) => {
      row[column.key] = cells[index] ?? ''
    })
    rows.push(row)
  }
  if (!rows.length) return (error.value = '没有识别到可导入的数据行，请确认复制范围包含数据行')
  manualRows.value = rows
  manualPaste.value = ''
  error.value = ''
  notice.value = `已从粘贴内容填入 ${rows.length} 行，请核对后提交解析`
}

async function submitManual() {
  if (submittingManual.value) return
  const academicYear = form.academicYear.trim()
  if (!academicYear) return (error.value = '请填写学年')
  if (!form.className) return (error.value = '请选择班级')
  const rows = manualRows.value
    .map((row) =>
      Object.fromEntries(MANUAL_COLUMNS.map((column) => [column.key, (row[column.key] || '').trim()]))
    )
    .filter((row) => Object.values(row).some(Boolean))
  if (!rows.length) return (error.value = '请至少填写一条成绩')
  submittingManual.value = true
  error.value = ''
  notice.value = ''
  try {
    detail.value = await createGradeImportManually({
      academicYear,
      className: form.className,
      term: form.term,
      rows
    })
    const view = detail.value?.importView
    notice.value = view?.errorRows
      ? `有效 ${view.validRows} 行已解析（待确认）；${view.errorRows} 行存在问题已跳过，详见下方问题行明细`
      : '手动录入的成绩已解析，请核对明细后确认导入'
    manualRows.value = [blankRow()]
    await Promise.all([loadImports(), loadPrecheck()])
  } catch (e) {
    error.value = e.message || '手动录入成绩失败'
  } finally {
    submittingManual.value = false
  }
}

async function openDetail(item) {
  error.value = ''
  try {
    detail.value = await getGradeImport(item.id)
  } catch (e) {
    error.value = e.message || '加载成绩详情失败'
  }
}

async function confirmCurrent() {
  if (!detail.value || confirming.value) return
  confirming.value = true
  error.value = ''
  try {
    detail.value = await confirmGradeImport(detail.value.importView.id)
    notice.value = '成绩批次已确认，可以继续创建申报周期'
    await Promise.all([loadImports(), loadPrecheck()])
  } catch (e) {
    error.value = e.message || '确认成绩失败'
  } finally {
    confirming.value = false
  }
}

async function remove(item) {
  if (deleting.value) return
  if (
    !window.confirm(
      `确认删除成绩批次「${item.originalFilename || item.id}」？删除后仅隐藏，课程行与审计记录仍保留。`
    )
  )
    return
  const reason = window.prompt('请填写删除成绩批次原因（必填）', '导入文件有误，需重新导入')
  if (reason === null) return
  if (!reason.trim()) {
    error.value = '删除原因不能为空'
    return
  }
  deleting.value = true
  error.value = ''
  try {
    await deleteGradeImport(item.id, reason.trim())
    if (detail.value?.importView?.id === item.id) detail.value = null
    notice.value = '成绩批次已删除（软删除，数据保留）'
    await Promise.all([loadImports(), loadPrecheck()])
  } catch (e) {
    error.value = e.message || '删除成绩批次失败'
  } finally {
    deleting.value = false
  }
}

function createPeriod() {
  emit('create-period', {
    academicYear: form.academicYear.trim(),
    className: form.className,
    term: form.term
  })
}
</script>

<template>
  <div class="grade">
    <section class="card grade__intro">
      <div>
        <h3><LIcon name="FileText" :size="18" /> 成绩导入与绩点计算</h3>
        <p class="text-3 text-sm">
          建议先于申报周期完成：上传班级成绩 Excel（支持教务系统导出的班级成绩单，或标准模板），
          或在下方「手动录入成绩」逐行填写 / 整块粘贴；系统按学分加权计算平均分、平均绩点与综测智育折算分；确认后再创建申报周期。
          成绩只作为基础数据，不直接替代人工审核。
        </p>
      </div>
      <a class="btn btn--outline btn--sm" :href="gradeTemplateUrl">
        <LIcon name="Download" :size="15" /> 下载模板
      </a>
    </section>

    <p v-if="error" class="grade__alert grade__alert--error">
      <LIcon name="TriangleAlert" :size="15" /><span>{{ error }}</span>
      <button class="btn btn--ghost btn--sm" @click="error = ''">关闭</button>
    </p>
    <p v-if="notice" class="grade__alert grade__alert--ok">
      <LIcon name="CircleCheck" :size="15" /><span>{{ notice }}</span>
      <button class="btn btn--ghost btn--sm" @click="notice = ''">关闭</button>
    </p>

    <section class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="Upload" :size="17" /> 上传成绩文件</h3>
        <span class="text-3 text-xs">.xlsx · ≤10MB · 最多 5000 行</span>
      </header>
      <div class="card__body grade__form">
        <label class="grade__field">
          <span class="text-3 text-xs">学年 *</span>
          <input v-model="form.academicYear" class="input" maxlength="32" placeholder="如 2026-2027" @change="onFilterChange" />
        </label>
        <label class="grade__field">
          <span class="text-3 text-xs">班级 *</span>
          <select v-model="form.className" class="select" @change="onFilterChange">
            <option value="">选择班级</option>
            <option v-for="item in classes" :key="item" :value="item">{{ item }}</option>
          </select>
        </label>
        <label class="grade__field">
          <span class="text-3 text-xs">学期</span>
          <select v-model="form.term" class="select" @change="onFilterChange">
            <option v-for="item in TERMS" :key="item" :value="item">{{ item }}</option>
          </select>
        </label>
        <label class="grade__field grade__field--file">
          <span class="text-3 text-xs">成绩文件 *</span>
          <input ref="fileInput" class="input" type="file" accept=".xlsx" @change="onFileChange" />
        </label>
        <div class="grade__form-actions">
          <span v-if="selectedFile" class="text-3 text-xs">{{ selectedFile.name }} · {{ fileSize(selectedFile.size) }}</span>
          <button class="btn btn--outline btn--sm" :disabled="!selectedFile || previewing" @click="previewConvert">
            {{ previewing ? '换算中…' : '仅换算预览' }}
          </button>
          <button class="btn btn--primary btn--sm" :disabled="uploading" @click="upload">
            {{ uploading ? '解析中…' : '上传并解析' }}
          </button>
        </div>
        <p class="text-3 text-xs grade__hint">
          支持两种格式：① 教务系统导出的班级成绩单（课程横向排列，下一行为 [类别][学分]，自动跳过总分/绩点汇总列）；
          ② 标准模板（必填列：学号、课程、学分、成绩）。五级制按 优秀95 / 良好85 / 中等75 / 及格65 / 不及格50
          换算，绩点为 (成绩-50)/10（优秀 4.5、良好 3.5、中等 2.5、及格 1.5），低于 60 分记 0；
          综测智育“考试课程分” = 学分加权平均分 × 45%。
          学号按所选班级的学生档案校验：无效学号的行会标出行号并跳过，其余有效行照常入库；
          已导入过成绩的学号在确认后覆盖更新该生成绩，其他学生成绩保留。
        </p>
      </div>
      <p v-if="precheck?.hasConfirmedImport" class="grade__precheck grade__precheck--ok">
        <LIcon name="CircleCheck" :size="14" />
        该学年班级已有确认成绩（批次 #{{ precheck.latestImportId }}，{{ precheck.studentCount }} 人，平均绩点
        {{ precheck.averageGpa ?? '—' }}），可以创建申报周期。
      </p>
      <p v-else-if="form.className" class="grade__precheck grade__precheck--warn">
        <LIcon name="TriangleAlert" :size="14" />
        该学年班级还没有确认过的成绩批次；建议先导入并确认，再创建申报周期。
      </p>
    </section>

    <section class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="Pencil" :size="17" /> 手动录入成绩</h3>
        <div class="grade__actions">
          <span class="text-3 text-xs">列顺序与模板一致 · 最多 5000 行</span>
          <button class="btn btn--outline btn--sm" @click="manualOpen = !manualOpen">
            {{ manualOpen ? '收起' : '展开录入' }}
          </button>
        </div>
      </header>
      <div v-if="manualOpen" class="card__body">
        <div class="grade__manual-tools">
          <textarea
            v-model="manualPaste"
            class="input grade__paste"
            rows="3"
            placeholder="可从 Excel 复制整块数据后粘贴到这里（列顺序：学号 / 姓名 / 课程代码 / 课程 / 学分 / 成绩 / 备注，制表符或逗号分隔）"
          ></textarea>
          <div class="grade__manual-btns">
            <button class="btn btn--outline btn--sm" @click="fillManualFromPaste">填入表格</button>
            <button class="btn btn--ghost btn--sm" @click="clearManualRows">清空</button>
            <button class="btn btn--ghost btn--sm" @click="addManualRow">＋ 添加一行</button>
          </div>
        </div>
        <div class="grade__table-wrap grade__manual-wrap">
          <table class="table grade__manual-table">
            <thead>
              <tr>
                <th v-for="column in MANUAL_COLUMNS" :key="column.key">
                  {{ column.label }}<em v-if="column.required">*</em>
                </th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in manualRows" :key="index">
                <td v-for="column in MANUAL_COLUMNS" :key="column.key">
                  <input v-model="row[column.key]" class="input grade__cell" :placeholder="column.placeholder" />
                </td>
                <td>
                  <button class="btn btn--ghost btn--sm grade__danger" @click="removeManualRow(index)">删除</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="grade__form-actions grade__manual-actions">
          <span class="text-3 text-xs">
            {{ manualRows.length }} 行 · 空行自动忽略；五级制与免修/缓考按政策换算
          </span>
          <button class="btn btn--primary btn--sm" :disabled="submittingManual" @click="submitManual">
            {{ submittingManual ? '提交中…' : '提交并解析' }}
          </button>
        </div>
      </div>
    </section>

    <section v-if="preview" class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="FileText" :size="17" /> 综测换算预览（未落库）</h3>
        <span class="text-3 text-xs">仅试算，不生成成绩批次</span>
      </header>
      <div class="card__body">
        <div class="grade__metrics">
          <div><b>{{ preview.totalRows }}</b><span>成绩条目</span></div>
          <div><b>{{ preview.validRows }}</b><span>有效条目</span></div>
          <div><b class="grade__danger">{{ preview.errorRows }}</b><span>错误条目</span></div>
          <div><b>{{ preview.studentCount }}</b><span>学生数</span></div>
        </div>
        <div class="grade__table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>学号</th>
                <th>姓名</th>
                <th>课程数</th>
                <th>总学分</th>
                <th>加权平均分</th>
                <th>平均学分绩点</th>
                <th>智育考试课程分</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in preview.students" :key="row.studentNumber">
                <td class="fw-6">{{ row.studentNumber }}</td>
                <td>{{ row.studentName || '—' }}</td>
                <td>{{ row.courseCount }}</td>
                <td>{{ row.totalCredits }}</td>
                <td>{{ row.weightedAverage }}</td>
                <td>{{ row.weightedGpa }}</td>
                <td>{{ row.academicScore }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="preview.errors.length" class="text-3 text-xs grade__danger grade__preview-errors">
          有 {{ preview.errors.length }} 条成绩无法换算或学号无效，已跳过；修正后重新预览即可。
        </p>
      </div>
    </section>

    <section v-if="detail" class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="Table" :size="17" /> 解析结果 · 批次 #{{ detail.importView.id }}</h3>
        <div class="grade__actions">
          <span class="badge" :class="statusMeta(detail.importView.status).cls">{{ statusMeta(detail.importView.status).label }}</span>
          <button
            v-if="detail.importView.status === 'PARSED'"
            class="btn btn--primary btn--sm"
            :disabled="confirming"
            @click="confirmCurrent"
          >
            {{ confirming ? '确认中…' : '确认导入' }}
          </button>
          <button v-if="detail.importView.status === 'CONFIRMED'" class="btn btn--primary btn--sm" @click="createPeriod">
            下一步：创建申报周期
          </button>
        </div>
      </header>
      <div class="card__body">
        <div class="grade__metrics">
          <div><b>{{ detail.importView.totalRows }}</b><span>数据行</span></div>
          <div><b>{{ detail.importView.validRows }}</b><span>有效行</span></div>
          <div><b class="grade__danger">{{ detail.importView.errorRows }}</b><span>错误行</span></div>
          <div><b>{{ detail.importView.studentCount ?? detail.students.length }}</b><span>学生数</span></div>
          <div><b class="grade__danger">{{ invalidStudentRows }}</b><span>无效学号行</span></div>
        </div>
        <p class="text-3 text-xs">
          {{ detail.importView.academicYear }} · {{ detail.importView.className }} · {{ detail.importView.term }} ·
          上传 {{ formatDateTime(detail.importView.createdAt) }} · 文件 {{ detail.importView.originalFilename }}
        </p>

        <h4 class="grade__subtitle">学生绩点汇总</h4>
        <div v-if="!detail.students.length" class="text-3 text-sm">暂无可汇总学生</div>
        <div v-else class="grade__table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th>学号</th>
                <th>姓名</th>
                <th>课程数</th>
                <th>总学分</th>
                <th>加权平均分</th>
                <th>平均绩点</th>
                <th>智育折算分</th>
                <th>档案匹配</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in detail.students" :key="row.studentNumber">
                <td class="fw-6">{{ row.studentNumber }}</td>
                <td>{{ row.studentName || '—' }}</td>
                <td>{{ row.courseCount }}</td>
                <td>{{ row.totalCredits }}</td>
                <td>{{ row.weightedAverage }}</td>
                <td>{{ row.weightedGpa }}</td>
                <td>{{ row.academicScore }}</td>
                <td>
                  <span v-if="row.matchedStudentId" class="badge badge--success">已匹配</span>
                  <span v-else class="badge badge--warning">未匹配</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <template v-if="detail.errors.length">
          <h4 class="grade__subtitle">问题行（已跳过，不参与绩点计算）</h4>
          <div class="grade__table-wrap">
            <table class="table">
              <thead>
                <tr><th>行</th><th>学号</th><th>课程</th><th>原始成绩</th><th>错误</th></tr>
              </thead>
              <tbody>
                <tr v-for="row in detail.errors" :key="`${row.rowNumber}-${row.courseName}`">
                  <td>{{ row.rowNumber }}</td>
                  <td>{{ row.studentNumber || '—' }}</td>
                  <td>{{ row.courseName || '—' }}</td>
                  <td>{{ row.rawScore || '—' }}</td>
                  <td class="grade__danger">{{ row.error }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>
    </section>

    <section class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="History" :size="17" /> 导入记录</h3>
        <button class="btn btn--outline btn--sm" @click="loadImports">刷新</button>
      </header>
      <div v-if="loading" class="grade__state">加载中…</div>
      <div v-else-if="!imports.length" class="grade__state">暂无成绩导入记录</div>
      <div v-else class="grade__table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>批次</th>
              <th>学年</th>
              <th>班级</th>
              <th>学期</th>
              <th>状态</th>
              <th>行数</th>
              <th>上传时间</th>
              <th>文件</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in imports" :key="item.id">
              <td>#{{ item.id }}</td>
              <td>{{ item.academicYear }}</td>
              <td>{{ item.className }}</td>
              <td>{{ item.term }}</td>
              <td><span class="badge" :class="statusMeta(item.status).cls">{{ statusMeta(item.status).label }}</span></td>
              <td>{{ item.validRows }}/{{ item.totalRows }}</td>
              <td class="text-3 text-xs">{{ formatDateTime(item.createdAt) }}</td>
              <td class="text-3 text-xs">{{ item.originalFilename }}</td>
              <td class="grade__actions">
                <button class="btn btn--ghost btn--sm" @click="openDetail(item)">查看</button>
                <button
                  v-if="item.status !== 'CONFIRMED'"
                  class="btn btn--ghost btn--sm grade__danger"
                  :disabled="deleting"
                  @click="remove(item)"
                >
                  删除
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.grade { display: flex; flex-direction: column; gap: 14px; }
.grade__intro { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 18px 20px; flex-wrap: wrap; }
.grade__intro h3 { display: flex; align-items: center; gap: 8px; font-size: 17px; }
.grade__intro p { margin-top: 5px; max-width: 820px; }
.grade__alert { display: flex; align-items: center; gap: 8px; padding: 9px 13px; border-radius: 9px; font-size: 13px; }
.grade__alert--error { background: var(--danger-soft); color: var(--danger); }
.grade__alert--ok { background: var(--success-soft); color: var(--success); }
.grade__alert .btn { margin-left: auto; }
.grade__form { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; align-items: end; }
.grade__field { display: flex; flex-direction: column; gap: 5px; }
.grade__field--file { grid-column: span 2; }
.grade__form-actions { display: flex; align-items: center; justify-content: flex-end; gap: 10px; }
.grade__hint { grid-column: 1 / -1; }
.grade__precheck { display: flex; align-items: center; gap: 6px; margin: 0 16px 12px; padding: 8px 11px; border-radius: 8px; font-size: 12.5px; }
.grade__precheck--ok { background: var(--success-soft); color: var(--success); }
.grade__precheck--warn { background: var(--warning-soft); color: var(--warning); }
.grade__actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.grade__metrics { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; margin-bottom: 10px; }
.grade__metrics div { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 1px solid var(--border); border-radius: 9px; background: var(--surface-2); }
.grade__metrics b { font-size: 18px; }
.grade__metrics span { font-size: 11.5px; color: var(--text-3); }
.grade__subtitle { margin: 16px 0 8px; font-size: 13.5px; }
.grade__table-wrap { overflow: auto; max-height: 420px; }
.grade__state { padding: 26px; text-align: center; color: var(--text-3); font-size: 13px; }
.grade__danger { color: var(--danger); }
.grade__preview-errors { margin-top: 8px; }
.grade__field .input[type='file'] { padding: 6px 8px; }
.grade__manual-tools { display: flex; flex-direction: column; gap: 8px; margin-bottom: 10px; }
.grade__paste { font-size: 12.5px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.grade__manual-btns { display: flex; gap: 8px; flex-wrap: wrap; }
.grade__manual-wrap { max-height: 360px; }
.grade__manual-table { table-layout: fixed; min-width: 880px; }
.grade__manual-table th,
.grade__manual-table td { padding: 5px 6px; }
.grade__manual-table th em { color: var(--danger); font-style: normal; margin-left: 2px; }
.grade__cell { width: 100%; min-width: 0; padding: 5px 7px; font-size: 12.5px; }
.grade__manual-actions { justify-content: space-between; margin-top: 10px; }
@media (max-width: 900px) {
  .grade__form { grid-template-columns: 1fr 1fr; }
  .grade__metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 640px) {
  .grade__form { grid-template-columns: 1fr; }
  .grade__field--file { grid-column: auto; }
}
</style>
