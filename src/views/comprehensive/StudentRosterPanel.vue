<script setup>
/**
 * 学生信息批量导入（管理员）。
 *
 * 流程：下载标准模板 → 上传名单 → 服务端逐行校验并返回预览（总行数/新增/更新/跳过/失败
 * 与逐行错误明细）→ 管理员确认后才正式入库。全量覆盖必须二次确认，名单外学生只移出在册，
 * 成绩与历史申报数据全部保留。导入即创建学生账号与默认“普通学生”角色。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import LIcon from '@/components/LIcon.vue'
import {
  addStudentOrgUnit,
  cancelStudentImport,
  previewStudentImportRollback,
  rollbackStudentImport,
  confirmStudentImport,
  getStudentImport,
  listStudentImports,
  previewStudentRoster,
  studentRosterDictionary,
  studentRosterTemplateUrl
} from '@/api/evaluation'

const emit = defineEmits(['changed'])

const MODES = [
  { value: 'INCREMENTAL', label: '增量导入', hint: '只新增与更新，名单外学生不受影响（默认）' },
  { value: 'FULL', label: '全量覆盖', hint: '文件视为完整名单；名单外学生移出在册，需二次确认' }
]
const POLICIES = [
  { value: 'SKIP', label: '跳过已存在学号', hint: '默认策略，只在结果中提示' },
  { value: 'UPDATE', label: '更新已有学生信息', hint: '更新班级/联系方式等档案字段，不覆盖成绩与历史申报' }
]
const ACTIONS = {
  NEW: { label: '新增', cls: 'badge--success' },
  UPDATE: { label: '更新', cls: 'badge--primary' },
  SKIP: { label: '跳过', cls: 'badge--info' },
  ERROR: { label: '校验失败', cls: 'badge--danger' }
}
const STATUSES = {
  PARSED: { label: '待确认', cls: 'badge--warning' },
  CONFIRMED: { label: '已入库', cls: 'badge--success' },
  CANCELLED: { label: '已取消', cls: 'badge--info' },
  ROLLED_BACK: { label: '已撤销', cls: 'badge--danger' }
}
const HEADERS = ['学号', '姓名', '性别', '学院', '专业', '班级', '入学年份', '联系电话']

/** 折叠状态：师生档案里默认收起，点「批量导入」按钮再展开，避免档案列表被长表挤走。 */
const importOpen = ref(false)
const mode = ref('INCREMENTAL')
const policy = ref('SKIP')
const selectedFile = ref(null)
const fileInput = ref(null)
const preview = ref(null)
const imports = ref([])
const dictionary = ref({ colleges: [] })
const detail = ref(null)
const rollingBack = ref(false)
const loading = ref(false)
const previewing = ref(false)
const confirming = ref(false)
const cancelling = ref(false)
const error = ref('')
const notice = ref('')
const fullConfirm = ref(null)
const fullConfirmChecked = ref(false)
const dictForm = reactive({ college: '', major: '', className: '' })
const dictSubmitting = ref(false)
const showDictForm = ref(false)

const batch = computed(() => preview.value?.batch || null)
const errorRows = computed(() => (batch.value?.rows || []).filter((row) => row.action === 'ERROR'))
const canConfirm = computed(
  () => Boolean(batch.value) && batch.value.status === 'PARSED' && batch.value.errorRows === 0
)
const modeHint = computed(() => MODES.find((item) => item.value === mode.value)?.hint || '')
const policyHint = computed(() => POLICIES.find((item) => item.value === policy.value)?.hint || '')
const actionMeta = (value) => ACTIONS[value] || { label: value || '—', cls: 'badge--info' }
const statusMeta = (value) => STATUSES[value] || { label: value || '—', cls: 'badge--info' }
const formatDateTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('zh-CN')
}
const fileSize = (bytes) =>
  !bytes ? '—' : bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
const shortHash = (hash) => (hash ? `${hash.slice(0, 12)}…` : '—')

onMounted(async () => {
  await Promise.all([loadImports(), loadDictionary()])
})

function flash(type, text) {
  error.value = ''
  notice.value = ''
  if (type === 'error') error.value = text
  else notice.value = text
}

async function loadImports() {
  loading.value = true
  try {
    imports.value = (await listStudentImports()) || []
  } catch (e) {
    flash('error', e.message || '加载导入记录失败')
  } finally {
    loading.value = false
  }
}

async function loadDictionary() {
  try {
    dictionary.value = (await studentRosterDictionary()) || { colleges: [] }
  } catch {
    dictionary.value = { colleges: [] }
  }
}

function onFileChange(event) {
  const file = event.target.files?.[0] || null
  error.value = ''
  preview.value = null
  if (!file) {
    selectedFile.value = null
    return
  }
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    flash('error', '仅支持 .xlsx 文件，请使用系统提供的标准模板')
    if (fileInput.value) fileInput.value.value = ''
    selectedFile.value = null
    return
  }
  if (file.size > 10 * 1024 * 1024) {
    flash('error', '导入文件不能超过 10MB')
    if (fileInput.value) fileInput.value.value = ''
    selectedFile.value = null
    return
  }
  selectedFile.value = file
}

async function runPreview() {
  if (!selectedFile.value || previewing.value) return
  previewing.value = true
  error.value = ''
  notice.value = ''
  try {
    preview.value = await previewStudentRoster(selectedFile.value, {
      mode: mode.value,
      duplicatePolicy: policy.value
    })
    const result = preview.value.batch
    if (result.errorRows > 0) {
      flash('error', `校验完成：${result.errorRows} 行未通过，失败行不会入库，请修正后重新上传`)
    } else {
      flash('success', `校验通过：共 ${result.totalRows} 行，可确认入库`)
    }
    await loadImports()
  } catch (e) {
    preview.value = null
    flash('error', e.message || '校验失败，请检查模板与文件内容')
  } finally {
    previewing.value = false
  }
}

async function confirmCurrent() {
  if (!canConfirm.value || confirming.value) return
  const result = batch.value
  if (result.mode === 'FULL') {
    fullConfirmChecked.value = false
    fullConfirm.value = result
    return
  }
  await doConfirm(false)
}

async function doConfirm(confirmFullOverwrite) {
  if (!batch.value || confirming.value) return
  confirming.value = true
  try {
    const confirmed = await confirmStudentImport(batch.value.id, {
      confirmFullOverwrite,
      note: confirmFullOverwrite ? '全量覆盖导入，已二次确认' : ''
    })
    preview.value = { batch: confirmed, removals: [] }
    fullConfirm.value = null
    flash(
      'success',
      `已入库：新增 ${confirmed.createdRows} 人、更新 ${confirmed.updatedRows} 人、跳过 ${confirmed.skippedRows} 人` +
        (confirmed.removedRows ? `、移出名单 ${confirmed.removedRows} 人` : '')
    )
    emit('changed')
    await loadImports()
  } catch (e) {
    flash('error', e.message || '确认入库失败')
  } finally {
    confirming.value = false
  }
}

async function cancelCurrent() {
  if (!batch.value || cancelling.value) return
  const reason = window.prompt('取消本批次校验结果？填写原因后将写入审计日志。', '重新整理名单后再次上传')
  if (reason === null) return
  cancelling.value = true
  try {
    await cancelStudentImport(batch.value.id, reason)
    preview.value = null
    selectedFile.value = null
    if (fileInput.value) fileInput.value.value = ''
    flash('success', '已取消该导入批次，未写入任何学生数据')
    await loadImports()
  } catch (e) {
    flash('error', e.message || '取消失败')
  } finally {
    cancelling.value = false
  }
}

/**
 * 撤销导入：先问服务端“会删多少、能不能撤”，再把影响写在确认框里。
 * 有学生已产生申报时服务端会拒绝并返回原因，这里原样提示，不强行撤销。
 */
async function rollbackBatch(item) {
  if (rollingBack.value) return
  rollingBack.value = true
  try {
    const impact = await previewStudentImportRollback(item.id)
    if (!impact.canRollback) {
      flash('error', impact.blockedReason || '该批次当前不能撤销')
      return
    }
    const confirmed = window.confirm(
      `撤销导入「${item.originalFilename || '批次 #' + item.id}」？\n\n` +
        `将删除本批次新建的学生账号 ${impact.deleteAccounts} 个（含登录账号、档案与角色）；\n` +
        `将把被本批次覆盖的档案恢复原值 ${impact.revertProfiles} 条；\n` +
        `将把本批次移出名单的学生恢复在册 ${impact.removeFromRoster} 人。\n\n` +
        `已有的成绩与历史申报数据不会删除。撤销后不可恢复，建议先导出结果留存。`
    )
    if (!confirmed) return
    const reason = window.prompt('请填写撤销原因（写入审计日志）', '名单导入有误，撤销后重新导入')
    if (reason === null) return
    const result = await rollbackStudentImport(item.id, reason)
    if (batch.value?.id === item.id) preview.value = { batch: result.batch, removals: [] }
    flash('success', `已撤销：删除账号 ${result.deletedAccounts} 个、恢复档案 ${result.revertedProfiles} 条、恢复在册 ${result.removedFromRoster} 人`)
    emit('changed')
    await loadImports()
  } catch (e) {
    flash('error', e.message || '撤销失败')
  } finally {
    rollingBack.value = false
  }
}

async function openDetail(item) {
  try {
    detail.value = await getStudentImport(item.id)
  } catch (e) {
    flash('error', e.message || '加载批次详情失败')
  }
}

async function addOrgUnit() {
  if (dictSubmitting.value) return
  if (!dictForm.college.trim() || !dictForm.major.trim() || !dictForm.className.trim()) {
    flash('error', '学院、专业、班级都不能为空')
    return
  }
  dictSubmitting.value = true
  try {
    await addStudentOrgUnit({
      college: dictForm.college.trim(),
      major: dictForm.major.trim(),
      className: dictForm.className.trim()
    })
    dictForm.className = ''
    await loadDictionary()
    showDictForm.value = false
    flash('success', '字典项已添加，导入时即可使用该班级')
  } catch (e) {
    flash('error', e.message || '添加字典项失败')
  } finally {
    dictSubmitting.value = false
  }
}

function resetUpload() {
  preview.value = null
  selectedFile.value = null
  if (fileInput.value) fileInput.value.value = ''
  error.value = ''
  notice.value = ''
}

/** 由父级「批量导入」按钮调用：展开导入面板并滚动到可见位置。 */
function expand() {
  importOpen.value = true
  requestAnimationFrame(() => {
    document.querySelector('.roster')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

defineExpose({ expand })
</script>

<template>
  <div class="roster">
    <section class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="FileSpreadsheet" :size="17" /> 学生名单批量导入</h3>
        <div class="roster__actions">
          <span class="text-3 text-xs">仅管理员可用；校验通过才允许入库</span>
          <a class="btn btn--outline btn--sm" :href="studentRosterTemplateUrl" download>
            <LIcon name="Download" :size="15" /> 下载标准模板
          </a>
          <button class="btn btn--ghost btn--sm" @click="importOpen = !importOpen">
            {{ importOpen ? '收起导入' : '展开导入' }}
          </button>
        </div>
      </header>
      <div class="card__body roster__brief">
        <p class="text-3 text-xs">
          用于初始化学年学生库、补充新生或批量更新班级归属。表头固定为
          <b>学号、姓名、性别、学院、专业、班级、入学年份、联系电话（选填）</b>，
          缺列、改名或调序都会在校验阶段被拒绝；导入成功即创建学生账号与默认“普通学生”角色，
          后续可在下方「学生档案」中调整角色权限等级（如进入班委 / 学生会）。
        </p>
        <p class="text-3 text-xs roster__headers">
          标准表头：<span v-for="item in HEADERS" :key="item" class="roster__chip">{{ item }}</span>
        </p>
      </div>

      <template v-if="importOpen">
        <div class="card__body roster__upload">
          <h4 class="roster__subtitle"><LIcon name="Upload" :size="15" /> 上传名单</h4>
          <div class="roster__form">
            <label class="roster__field">
              <span class="text-3 text-xs">导入模式</span>
              <select v-model="mode" class="select">
                <option v-for="item in MODES" :key="item.value" :value="item.value">{{ item.label }}</option>
              </select>
              <span class="text-3 text-xs">{{ modeHint }}</span>
            </label>
            <label class="roster__field">
              <span class="text-3 text-xs">学号已存在时</span>
              <select v-model="policy" class="select">
                <option v-for="item in POLICIES" :key="item.value" :value="item.value">{{ item.label }}</option>
              </select>
              <span class="text-3 text-xs">{{ policyHint }}</span>
            </label>
            <label class="roster__field roster__field--file">
              <span class="text-3 text-xs">名单文件（.xlsx）</span>
              <input ref="fileInput" class="input" type="file" accept=".xlsx" @change="onFileChange" />
              <span class="text-3 text-xs">{{ selectedFile ? `${selectedFile.name} · ${fileSize(selectedFile.size)}` : '请选择按标准模板填写的 .xlsx 文件' }}</span>
            </label>
            <div class="roster__form-actions">
              <button class="btn btn--ghost btn--sm" :disabled="!selectedFile || previewing" @click="resetUpload">清空</button>
              <button class="btn btn--primary btn--sm" :disabled="!selectedFile || previewing" @click="runPreview">
                <LIcon name="ScanLine" :size="15" /> {{ previewing ? '校验中…' : '上传并校验' }}
              </button>
            </div>
          </div>
          <p v-if="error" class="roster__alert roster__alert--error"><LIcon name="CircleAlert" :size="15" /> {{ error }}</p>
          <p v-else-if="notice" class="roster__alert roster__alert--ok"><LIcon name="CircleCheck" :size="15" /> {{ notice }}</p>
        </div>
      </template>
    </section>

    <section v-if="importOpen && batch" class="card">
      <header class="card__header">
        <h3 class="card__title">
          <LIcon name="Table" :size="17" /> 校验结果 · 批次 #{{ batch.id }}
        </h3>
        <div class="roster__actions">
          <span class="badge" :class="statusMeta(batch.status).cls">{{ statusMeta(batch.status).label }}</span>
          <span class="badge badge--info">{{ batch.modeLabel }}</span>
          <button v-if="batch.status === 'PARSED'" class="btn btn--ghost btn--sm" :disabled="cancelling" @click="cancelCurrent">
            取消批次
          </button>
          <button
            v-if="batch.status === 'PARSED'"
            class="btn btn--primary btn--sm"
            :disabled="!canConfirm || confirming"
            :title="canConfirm ? '确认后正式写入学生库' : '存在失败行或已入库，不能提交'"
            @click="confirmCurrent"
          >
            {{ confirming ? '入库中…' : '确认入库' }}
          </button>
        </div>
      </header>
      <div class="card__body">
        <div class="roster__metrics">
          <div><b>{{ batch.totalRows }}</b><span>总行数</span></div>
          <div><b class="roster__ok">{{ batch.newRows }}</b><span>新增</span></div>
          <div><b>{{ batch.updateRows }}</b><span>更新</span></div>
          <div><b>{{ batch.skipRows }}</b><span>跳过</span></div>
          <div><b class="roster__danger">{{ batch.errorRows }}</b><span>校验失败</span></div>
          <div v-if="batch.mode === 'FULL'"><b class="roster__danger">{{ batch.removeRows }}</b><span>将移出名单</span></div>
        </div>
        <p class="text-3 text-xs">
          文件 {{ batch.originalFilename }}（{{ fileSize(batch.fileSize) }}，标识 {{ shortHash(batch.fileSha256) }}）·
          {{ batch.modeLabel }} · 学号重复策略：{{ batch.duplicatePolicyLabel }} ·
          上传 {{ formatDateTime(batch.createdAt) }}<template v-if="batch.uploadedByName"> · 操作人 {{ batch.uploadedByName }}</template>
        </p>
        <p v-if="batch.errorRows > 0" class="roster__alert roster__alert--error">
          <LIcon name="CircleAlert" :size="15" />
          存在 {{ batch.errorRows }} 行校验失败：失败行不会入库，全部通过后才能提交。请修正后重新上传。
        </p>
        <p v-if="batch.mode === 'FULL' && batch.status === 'PARSED'" class="roster__alert roster__alert--warn">
          <LIcon name="TriangleAlert" :size="15" />
          全量覆盖：未出现在本文件中的 {{ batch.removeRows }} 名学生将被移出在册（账号停用，成绩与历史申报保留）。
        </p>

        <h4 class="roster__subtitle">错误明细（{{ errorRows.length }} 行）</h4>
        <div v-if="!errorRows.length" class="text-3 text-sm">无错误行，全部数据通过校验。</div>
        <div v-else class="roster__table-wrap">
          <table class="table">
            <thead>
              <tr><th>行号</th><th>学号</th><th>姓名</th><th>学院</th><th>专业</th><th>班级</th><th>入学年份</th><th>联系电话</th><th>错误原因</th></tr>
            </thead>
            <tbody>
              <tr v-for="row in errorRows" :key="row.rowNumber" class="roster__error-row">
                <td>{{ row.rowNumber }}</td>
                <td class="fw-6">{{ row.studentNumber || '—' }}</td>
                <td>{{ row.studentName || '—' }}</td>
                <td>{{ row.college || '—' }}</td>
                <td>{{ row.major || '—' }}</td>
                <td>{{ row.className || '—' }}</td>
                <td>{{ row.enrollmentYear || '—' }}</td>
                <td>{{ row.phone || '—' }}</td>
                <td class="roster__danger">{{ row.error }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h4 class="roster__subtitle">逐行处理结果（{{ batch.rows.length }} 行）</h4>
        <div class="roster__table-wrap">
          <table class="table">
            <thead>
              <tr><th>行号</th><th>学号</th><th>姓名</th><th>性别</th><th>班级</th><th>入学年份</th><th>联系电话</th><th>处理</th></tr>
            </thead>
            <tbody>
              <tr v-for="row in batch.rows" :key="row.rowNumber">
                <td>{{ row.rowNumber }}</td>
                <td class="fw-6">{{ row.studentNumber || '—' }}</td>
                <td>{{ row.studentName || '—' }}</td>
                <td>{{ row.gender || '—' }}</td>
                <td>{{ row.className || '—' }}</td>
                <td>{{ row.enrollmentYear || '—' }}</td>
                <td>{{ row.phone || '—' }}</td>
                <td><span class="badge" :class="actionMeta(row.action).cls">{{ actionMeta(row.action).label }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>

        <template v-if="preview?.removals?.length">
          <h4 class="roster__subtitle">将被移出名单的学生（{{ preview.removals.length }} 人）</h4>
          <div class="roster__table-wrap">
            <table class="table">
              <thead><tr><th>学号</th><th>姓名</th><th>班级</th></tr></thead>
              <tbody>
                <tr v-for="row in preview.removals" :key="row.studentId">
                  <td class="fw-6">{{ row.studentNumber }}</td>
                  <td>{{ row.studentName || '—' }}</td>
                  <td>{{ row.className || '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>
    </section>

    <section v-if="importOpen" class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="History" :size="17" /> 导入记录</h3>
        <div class="roster__actions">
          <button class="btn btn--outline btn--sm" @click="loadImports">刷新</button>
        </div>
      </header>
      <div v-if="loading" class="roster__state">加载中…</div>
      <div v-else-if="!imports.length" class="roster__state">暂无导入记录</div>
      <div v-else class="roster__table-wrap">
        <table class="table">
          <thead>
            <tr>
              <th>批次</th><th>文件名</th><th>模式</th><th>状态</th><th>总行数</th>
              <th>新增/更新/跳过/失败</th><th>移出名单</th><th>操作人</th><th>时间</th><th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in imports" :key="item.id">
              <td>#{{ item.id }}</td>
              <td class="text-xs">
                {{ item.originalFilename }}
                <div class="text-3">标识 {{ shortHash(item.fileSha256) }}</div>
              </td>
              <td>{{ item.modeLabel }}</td>
              <td><span class="badge" :class="statusMeta(item.status).cls">{{ statusMeta(item.status).label }}</span></td>
              <td>{{ item.totalRows }}</td>
              <td class="text-xs">
                {{ item.createdRows }}/{{ item.updatedRows }}/{{ item.skippedRows }}/
                <span class="roster__danger">{{ item.errorRows }}</span>
              </td>
              <td>{{ item.removedRows }}</td>
              <td class="text-xs">{{ item.uploadedByName || '—' }}</td>
              <td class="text-3 text-xs">{{ formatDateTime(item.createdAt) }}</td>
              <td>
                <button class="btn btn--ghost btn--sm" @click="openDetail(item)">详情</button>
                <button
                  v-if="item.canRollback"
                  class="btn btn--ghost btn--sm roster__danger"
                  title="撤销该批次的入库结果"
                  :disabled="rollingBack"
                  @click="rollbackBatch(item)"
                >
                  <LIcon name="Undo2" :size="14" /> 撤销导入
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-if="importOpen" class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="School" :size="17" /> 学院-专业-班级字典</h3>
        <div class="roster__actions">
          <span class="text-3 text-xs">导入时学院/专业/班级必须是字典项，否则该行报“班级不存在”</span>
          <button class="btn btn--outline btn--sm" @click="showDictForm = !showDictForm">
            <LIcon name="Plus" :size="15" /> 新增班级
          </button>
        </div>
      </header>
      <div class="card__body">
        <div v-if="!dictionary.colleges.length" class="text-3 text-sm">暂无字典项，请先新增班级。</div>
        <div v-else class="roster__dict">
          <div v-for="college in dictionary.colleges" :key="college.name" class="roster__dict-college">
            <div class="roster__dict-title">{{ college.name }}</div>
            <div v-for="major in college.majors" :key="major.name" class="roster__dict-major">
              <span class="roster__dict-major-name">{{ major.name }}</span>
              <span v-for="item in major.classes" :key="item" class="roster__chip">{{ item }}</span>
            </div>
          </div>
        </div>

        <div v-if="showDictForm" class="roster__dict-form">
          <input v-model="dictForm.college" class="input" maxlength="128" placeholder="学院，如 数字技术应用产业学院" />
          <input v-model="dictForm.major" class="input" maxlength="128" placeholder="专业，如 计算机科学与技术" />
          <input v-model="dictForm.className" class="input" maxlength="128" placeholder="班级，如 计科2026级1班" />
          <button class="btn btn--primary btn--sm" :disabled="dictSubmitting" @click="addOrgUnit">
            {{ dictSubmitting ? '保存中…' : '保存' }}
          </button>
        </div>

        <p v-if="showDictForm" class="text-3 text-xs">
          新增后即可在导入文件与手动新增学生时使用该学院 / 专业 / 班级。
        </p>
      </div>
    </section>

    <!-- 全量覆盖二次确认 -->
    <div v-if="fullConfirm" class="roster__mask" @click.self="fullConfirm = null">
      <div class="roster__modal">
        <header class="roster__modal-head">
          <b>全量覆盖二次确认</b>
          <button class="btn btn--ghost btn--sm" @click="fullConfirm = null">关闭</button>
        </header>
        <div class="roster__modal-body">
          <p>
            本次导入为 <b>全量覆盖</b>：文件将被视为完整学生名单，未出现在文件中的
            <b class="roster__danger">{{ fullConfirm.removeRows }}</b> 名学生会被移出在册。
          </p>
          <p class="text-3 text-xs">
            移出名单只停用账号与在册标记，成绩、申报与审核历史全部保留，可重新导入恢复；
            但请先确认当前文件确实是完整名单，避免误清名单。
          </p>
          <label class="roster__check">
            <input v-model="fullConfirmChecked" type="checkbox" />
            我已确认该文件是本次完整名单，同意将名单外学生移出在册
          </label>
        </div>
        <footer class="roster__modal-actions">
          <button class="btn btn--outline btn--sm" @click="fullConfirm = null">取消</button>
          <button
            class="btn btn--primary btn--sm roster__danger-btn"
            :disabled="!fullConfirmChecked || confirming"
            @click="doConfirm(true)"
          >
            {{ confirming ? '入库中…' : '确认覆盖并入库' }}
          </button>
        </footer>
      </div>
    </div>

    <!-- 批次详情 -->
    <div v-if="detail" class="roster__mask" @click.self="detail = null">
      <div class="roster__modal roster__modal--wide">
        <header class="roster__modal-head">
          <b>导入批次 #{{ detail.id }} · {{ detail.originalFilename }}</b>
          <button class="btn btn--ghost btn--sm" @click="detail = null">关闭</button>
        </header>
        <div class="roster__modal-body">
          <div class="roster__metrics">
            <div><b>{{ detail.totalRows }}</b><span>总行数</span></div>
            <div><b>{{ detail.createdRows }}</b><span>新增</span></div>
            <div><b>{{ detail.updatedRows }}</b><span>更新</span></div>
            <div><b>{{ detail.skippedRows }}</b><span>跳过</span></div>
            <div><b class="roster__danger">{{ detail.errorRows }}</b><span>失败</span></div>
            <div><b>{{ detail.removedRows }}</b><span>移出名单</span></div>
          </div>
          <p class="text-3 text-xs">
            {{ detail.modeLabel }} · {{ detail.duplicatePolicyLabel }} ·
            {{ statusMeta(detail.status).label }} · 文件标识 {{ detail.fileSha256 }} ·
            上传 {{ formatDateTime(detail.createdAt) }}
            <template v-if="detail.confirmedAt"> · 入库 {{ formatDateTime(detail.confirmedAt) }}</template>
          </p>
          <p v-if="detail.note" class="text-3 text-xs">备注：{{ detail.note }}</p>
          <div class="roster__table-wrap">
            <table class="table">
              <thead>
                <tr><th>行号</th><th>学号</th><th>姓名</th><th>学院</th><th>专业</th><th>班级</th><th>入学年份</th><th>联系电话</th><th>处理</th><th>错误原因</th></tr>
              </thead>
              <tbody>
                <tr v-for="row in detail.rows" :key="row.rowNumber">
                  <td>{{ row.rowNumber }}</td>
                  <td class="fw-6">{{ row.studentNumber || '—' }}</td>
                  <td>{{ row.studentName || '—' }}</td>
                  <td>{{ row.college || '—' }}</td>
                  <td>{{ row.major || '—' }}</td>
                  <td>{{ row.className || '—' }}</td>
                  <td>{{ row.enrollmentYear || '—' }}</td>
                  <td>{{ row.phone || '—' }}</td>
                  <td><span class="badge" :class="actionMeta(row.action).cls">{{ actionMeta(row.action).label }}</span></td>
                  <td class="roster__danger">{{ row.error || '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.roster { display: flex; flex-direction: column; gap: 14px; }
/* 师生档案内嵌：头部说明保持一行高度，展开后才显示上传表单与历史 */
.roster__brief { display: flex; flex-direction: column; gap: 6px; padding: 10px 20px 14px; }
.roster__brief p { max-width: 980px; line-height: 1.7; }
.roster__upload { border-top: 1px dashed var(--border, #eceff4); margin: 0 20px; padding: 12px 0 16px; }
.roster__upload > .roster__subtitle { margin: 0 0 10px; display: flex; align-items: center; gap: 6px; }
.roster__form { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px 16px; align-items: start; }
.roster__field { display: flex; flex-direction: column; gap: 6px; }
.roster__field--file { grid-column: span 2; }
.roster__form-actions { display: flex; align-items: flex-end; justify-content: flex-end; gap: 8px; grid-column: 1 / -1; }
.roster__actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.roster__alert { display: flex; align-items: center; gap: 8px; margin: 10px 0 0; padding: 9px 13px; border-radius: 9px; font-size: 13px; }
.roster__alert--error { background: var(--danger-soft); color: var(--danger); }
.roster__alert--ok { background: var(--success-soft); color: var(--success); }
.roster__alert--warn { background: var(--warning-soft, #fdf3e2); color: #a35d00; }
.roster__metrics { display: flex; gap: 22px; flex-wrap: wrap; margin-bottom: 10px; }
.roster__metrics div { display: flex; flex-direction: column; gap: 2px; }
.roster__metrics b { font-size: 20px; }
.roster__metrics span { font-size: 12px; color: var(--text-3); }
.roster__subtitle { margin: 16px 0 8px; font-size: 13px; font-weight: 700; }
.roster__table-wrap { overflow-x: auto; max-height: 420px; overflow-y: auto; }
.roster__error-row td { background: var(--danger-soft); }
.roster__danger { color: var(--danger); }
.roster__ok { color: var(--success); }
.roster__state { padding: 26px 20px; text-align: center; color: var(--text-3); font-size: 13px; }
.roster__dict { display: flex; flex-direction: column; gap: 14px; }
.roster__dict-college { display: flex; flex-direction: column; gap: 8px; }
.roster__dict-title { font-weight: 700; font-size: 13px; }
.roster__dict-major { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding-left: 8px; }
.roster__dict-major-name { font-size: 12px; color: var(--text-3); min-width: 140px; }
.roster__chip { display: inline-block; padding: 2px 9px; border-radius: 999px; background: var(--surface-2, #f2f4f7); font-size: 12px; }
.roster__dict-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; margin-top: 14px; align-items: center; }
.roster__headers { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-top: 14px; }
.roster__mask { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45); display: flex; align-items: center; justify-content: center; padding: 24px; z-index: 60; }
.roster__modal { background: var(--surface, #fff); border-radius: 14px; width: min(560px, 100%); max-height: 86vh; display: flex; flex-direction: column; }
.roster__modal--wide { width: min(1180px, 100%); }
.roster__modal-head { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid var(--border, #eceff4); }
.roster__modal-body { padding: 16px 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
.roster__modal-actions { display: flex; justify-content: flex-end; gap: 10px; padding: 14px 20px; border-top: 1px solid var(--border, #eceff4); }
.roster__check { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; margin-top: 6px; }
.roster__danger-btn { background: var(--danger); border-color: var(--danger); }

/* 手机端：导入表单改单列，说明文字收窄，避免下拉框与提示被裁切 */
@media (max-width: 720px) {
  .roster__brief { padding: 10px 14px 12px; }
  .roster__upload { margin: 0 14px; }
  .roster__form { grid-template-columns: 1fr; }
  .roster__field--file { grid-column: auto; }
  .roster__alert { margin: 10px 0 0; }
}
</style>
