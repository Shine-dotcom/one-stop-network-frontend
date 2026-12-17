<script setup>
/**
 * 师生档案 · 教师部分：手动新增、编辑、停用/启用与教师名单导入。
 * 接口统一在 /api/evaluation/teachers；导入与学生名单导入同一套“校验 → 预览 → 确认”流程。
 */
import { computed, onMounted, ref, watch } from 'vue'
import LIcon from '@/components/LIcon.vue'
import {
  confirmTeacherImport,
  createTeacherManually,
  getTeacherImportBatch,
  listTeacherImportBatches,
  previewTeacherImport,
  previewTeacherImportRollback,
  rollbackTeacherImport,
  teacherTemplateUrl,
  toggleTeacherActive,
  updateTeacherManually
} from '@/api/evaluation'

const props = defineProps({
  /** 由父级传入的教师列表刷新触发（父级也可自行维护列表）。 */
  reloadKey: { type: Number, default: 0 }
})
const emit = defineEmits(['changed'])

const MODES = [
  { value: 'INCREMENTAL', label: '增量导入', hint: '只新增与更新，名单外教师不受影响（默认）' },
  { value: 'FULL', label: '全量覆盖', hint: '文件视为完整名单；名单外教师移出在册，需二次确认' }
]
const POLICIES = [
  { value: 'SKIP', label: '跳过已存在工号', hint: '默认策略，只在结果中提示' },
  { value: 'UPDATE', label: '更新已有教师信息', hint: '更新姓名/学院/职称等档案字段，不改变账号角色' }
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
const HEADERS = ['工号', '姓名', '性别', '学院', '职称', '职务', '联系电话', '邮箱']

const mode = ref('INCREMENTAL')
const policy = ref('SKIP')
const selectedFile = ref(null)
const fileInput = ref(null)
const preview = ref(null)
const batches = ref([])
const detail = ref(null)
const loading = ref(false)
const previewing = ref(false)
const confirming = ref(false)
const error = ref('')
const notice = ref('')
const fullConfirm = ref(null)
const fullConfirmChecked = ref(false)
const showImport = ref(false)
const rollingBack = ref(false)

const batch = computed(() => preview.value?.batch || null)
const errorRows = computed(() => (batch.value?.rows || []).filter((row) => row.action === 'ERROR'))
const canConfirm = computed(
  () => Boolean(batch.value) && batch.value.status === 'PARSED' && batch.value.errorRows === 0
)
const actionMeta = (value) => ACTIONS[value] || { label: value || '—', cls: 'badge--info' }
const statusMeta = (value) => STATUSES[value] || { label: value || '—', cls: 'badge--info' }
const formatDateTime = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('zh-CN')
}
const fileSize = (bytes) => (!bytes ? '—' : `${Math.max(1, Math.round(bytes / 1024))} KB`)

onMounted(loadBatches)
watch(
  () => props.reloadKey,
  () => loadBatches()
)

function flash(type, text) {
  error.value = ''
  notice.value = ''
  if (type === 'error') error.value = text
  else notice.value = text
}

async function loadBatches() {
  loading.value = true
  try {
    batches.value = (await listTeacherImportBatches()) || []
  } catch (e) {
    flash('error', e.message || '加载教师导入记录失败')
  } finally {
    loading.value = false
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
    flash('error', '仅支持 .xlsx 文件，请使用系统提供的教师标准模板')
    event.target.value = ''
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
    preview.value = await previewTeacherImport(selectedFile.value, {
      mode: mode.value,
      duplicatePolicy: policy.value
    })
    const result = preview.value.batch
    flash(
      result.errorRows > 0 ? 'error' : 'success',
      result.errorRows > 0
        ? `校验完成：${result.errorRows} 行未通过，失败行不会入库，请修正后重新上传`
        : `校验通过：共 ${result.totalRows} 行，可确认入库`
    )
    await loadBatches()
  } catch (e) {
    preview.value = null
    flash('error', e.message || '校验失败，请检查模板与文件内容')
  } finally {
    previewing.value = false
  }
}

async function confirmCurrent() {
  if (!canConfirm.value || confirming.value) return
  if (batch.value.mode === 'FULL') {
    fullConfirmChecked.value = false
    fullConfirm.value = batch.value
    return
  }
  await doConfirm(false)
}

async function doConfirm(confirmFullOverwrite) {
  if (!batch.value || confirming.value) return
  confirming.value = true
  try {
    const confirmed = await confirmTeacherImport(batch.value.id, {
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
    await loadBatches()
  } catch (e) {
    flash('error', e.message || '确认入库失败')
  } finally {
    confirming.value = false
  }
}

/** 撤销教师导入：先预检影响与是否被拒，再二次确认。 */
async function rollbackBatch(item) {
  if (rollingBack.value) return
  rollingBack.value = true
  try {
    const impact = await previewTeacherImportRollback(item.id)
    if (!impact.canRollback) {
      flash('error', impact.blockedReason || '该批次当前不能撤销')
      return
    }
    const confirmed = window.confirm(
      `撤销教师导入「${item.originalFilename || '批次 #' + item.id}」？\n\n` +
        `将删除本批次新建的教师账号 ${impact.deleteAccounts} 个（含登录账号与教师档案）；\n` +
        `将把被本批次覆盖的档案恢复原值 ${impact.revertProfiles} 条；\n` +
        `将恢复被移出名单的教师 ${impact.restoreRoster} 人。\n\n撤销后不可恢复。`
    )
    if (!confirmed) return
    const reason = window.prompt('请填写撤销原因（写入审计日志）', '教师名单导入有误，撤销后重新导入')
    if (reason === null) return
    const result = await rollbackTeacherImport(item.id, reason)
    flash('success', `已撤销：删除账号 ${result.deletedAccounts} 个、恢复档案 ${result.revertedProfiles} 条、恢复在册 ${result.restoredRoster} 人`)
    emit('changed')
    await loadBatches()
  } catch (e) {
    flash('error', e.message || '撤销失败')
  } finally {
    rollingBack.value = false
  }
}

async function openDetail(item) {
  try {
    detail.value = await getTeacherImportBatch(item.id)
  } catch (e) {
    flash('error', e.message || '加载批次详情失败')
  }
}

/* ---------------- 手动新增 / 编辑 ---------------- */
const form = ref(null)

function openForm(teacher = null) {
  form.value = {
    teacher,
    employeeNo: teacher?.employeeNo || '',
    name: teacher?.name || '',
    gender: teacher?.gender || '男',
    college: teacher?.college || '',
    title: teacher?.title || '',
    position: teacher?.position || '',
    phone: teacher?.phone || '',
    email: teacher?.email || '',
    remark: '',
    error: '',
    saving: false
  }
}

async function submitForm() {
  const state = form.value
  if (!state || state.saving) return
  state.error = ''
  if (!state.employeeNo.trim()) return (state.error = '工号不能为空')
  if (!state.name.trim()) return (state.error = '姓名不能为空')
  if (!state.college.trim()) return (state.error = '学院不能为空')
  if (state.phone.trim() && !/^1[3-9]\d{9}$/.test(state.phone.trim()))
    return (state.error = '联系电话请填写 11 位手机号，或留空')

  state.saving = true
  try {
    const payload = {
      employeeNo: state.employeeNo.trim(),
      name: state.name.trim(),
      gender: state.gender,
      college: state.college.trim(),
      title: state.title.trim(),
      position: state.position.trim(),
      phone: state.phone.trim(),
      email: state.email.trim(),
      remark: state.remark.trim()
    }
    if (state.teacher) await updateTeacherManually(state.teacher.id, payload)
    else await createTeacherManually(payload)
    flash(
      'success',
      state.teacher
        ? '教师档案已更新'
        : '教师已新增：登录账号为工号，默认角色为普通老师（可在列表用「角色」调整）'
    )
    form.value = null
    emit('changed')
  } catch (e) {
    state.error = e.message || '保存失败'
  } finally {
    if (form.value) form.value.saving = false
  }
}

async function toggleActive(teacher) {
  const active = !teacher.rosterActive
  const reason = window.prompt(
    active ? '恢复该教师在册与账号？可填写原因。' : '停用该教师？将停用账号与在册标记，档案保留。可填写原因。',
    active ? '重新入册' : '调离/离职'
  )
  if (reason === null) return
  try {
    await toggleTeacherActive(teacher.id, active, reason)
    flash('success', active ? '教师已恢复在册与账号' : '教师已停用（档案保留）')
    await loadBatches()
    emit('changed')
  } catch (e) {
    flash('error', e.message || '操作失败')
  }
}

/** 由父级「批量导入」按钮调用：展开导入面板并滚动到可见位置。 */
function openImport() {
  showImport.value = true
  requestAnimationFrame(() => {
    document.querySelector('.teacher-archive')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

defineExpose({ openForm, toggleActive, reload: loadBatches, openImport })
</script>

<template>
  <div class="teacher-archive">
    <section class="card">
      <header class="card__header">
        <h3 class="card__title"><LIcon name="FileSpreadsheet" :size="17" /> 教师名单批量导入</h3>
        <div class="teacher-archive__actions">
          <span class="text-3 text-xs">仅管理员可用；校验通过才允许入库</span>
          <a class="btn btn--outline btn--sm" :href="teacherTemplateUrl" download>
            <LIcon name="Download" :size="15" /> 下载教师模板
          </a>
          <button class="btn btn--ghost btn--sm" @click="showImport = !showImport">
            {{ showImport ? '收起导入' : '展开导入' }}
          </button>
        </div>
      </header>

      <div class="teacher-archive__brief">
        <p class="text-3 text-xs">
          表头固定为：<span v-for="item in HEADERS" :key="item" class="teacher-archive__chip">{{ item }}</span>
          （职称、职务、联系电话、邮箱为选填）；表头不符会被拒绝，导入即创建账号（账号=工号）与教师档案。
          导入没有独立角色列：<b>职务包含“辅导员”的教师会自动获得辅导员权限</b>，其余为普通老师；
          已有账号的角色不会被重复导入改动，需要升降级请在下方「教师档案」列表里用「角色」调整。
        </p>
      </div>

      <template v-if="showImport">
        <div class="card__body">
          <div class="teacher-archive__form">
            <label class="teacher-archive__field">
              <span class="text-3 text-xs">导入模式</span>
              <select v-model="mode" class="select">
                <option v-for="item in MODES" :key="item.value" :value="item.value">{{ item.label }}</option>
              </select>
            </label>
            <label class="teacher-archive__field">
              <span class="text-3 text-xs">工号已存在时</span>
              <select v-model="policy" class="select">
                <option v-for="item in POLICIES" :key="item.value" :value="item.value">{{ item.label }}</option>
              </select>
            </label>
            <label class="teacher-archive__field teacher-archive__field--file">
              <span class="text-3 text-xs">名单文件（.xlsx）</span>
              <input ref="fileInput" class="input" type="file" accept=".xlsx" @change="onFileChange" />
            </label>
            <div class="teacher-archive__form-actions">
              <button class="btn btn--primary btn--sm" :disabled="!selectedFile || previewing" @click="runPreview">
                <LIcon name="ScanLine" :size="15" /> {{ previewing ? '校验中…' : '上传并校验' }}
              </button>
            </div>
          </div>
          <p v-if="error" class="teacher-archive__alert teacher-archive__alert--error"><LIcon name="CircleAlert" :size="15" /> {{ error }}</p>
          <p v-else-if="notice" class="teacher-archive__alert teacher-archive__alert--ok"><LIcon name="CircleCheck" :size="15" /> {{ notice }}</p>

          <template v-if="batch">
            <div class="teacher-archive__metrics">
              <div><b>{{ batch.totalRows }}</b><span>总行数</span></div>
              <div><b class="teacher-archive__ok">{{ batch.newRows }}</b><span>新增</span></div>
              <div><b>{{ batch.updateRows }}</b><span>更新</span></div>
              <div><b>{{ batch.skipRows }}</b><span>跳过</span></div>
              <div><b class="teacher-archive__danger">{{ batch.errorRows }}</b><span>校验失败</span></div>
              <div v-if="batch.mode === 'FULL'"><b class="teacher-archive__danger">{{ batch.removeRows }}</b><span>将移出名单</span></div>
            </div>
            <div class="teacher-archive__actions">
              <span class="badge" :class="statusMeta(batch.status).cls">{{ statusMeta(batch.status).label }}</span>
              <span class="badge badge--info">{{ batch.modeLabel }}</span>
              <button
                v-if="batch.status === 'PARSED'"
                class="btn btn--primary btn--sm"
                :disabled="!canConfirm || confirming"
                @click="confirmCurrent"
              >
                {{ confirming ? '入库中…' : '确认入库' }}
              </button>
            </div>
            <div v-if="errorRows.length" class="teacher-archive__table-wrap">
              <table class="table">
                <thead><tr><th>行号</th><th>工号</th><th>姓名</th><th>学院</th><th>错误原因</th></tr></thead>
                <tbody>
                  <tr v-for="row in errorRows" :key="row.rowNumber">
                    <td>{{ row.rowNumber }}</td>
                    <td class="fw-6">{{ row.employeeNo || '—' }}</td>
                    <td>{{ row.name || '—' }}</td>
                    <td>{{ row.college || '—' }}</td>
                    <td class="teacher-archive__danger">{{ row.error }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
        </div>

        <div v-if="batches.length" class="teacher-archive__table-wrap">
          <table class="table">
            <thead>
              <tr><th>批次</th><th>文件名</th><th>模式</th><th>状态</th><th>总行数</th><th>新增/更新/跳过/失败</th><th>移出</th><th>时间</th><th>操作</th></tr>
            </thead>
            <tbody>
              <tr v-for="item in batches" :key="item.id">
                <td>#{{ item.id }}</td>
                <td class="text-xs">{{ item.originalFilename }}</td>
                <td>{{ item.modeLabel }}</td>
                <td><span class="badge" :class="statusMeta(item.status).cls">{{ statusMeta(item.status).label }}</span></td>
                <td>{{ item.totalRows }}</td>
                <td class="text-xs">{{ item.createdRows }}/{{ item.updatedRows }}/{{ item.skippedRows }}/<span class="teacher-archive__danger">{{ item.errorRows }}</span></td>
                <td>{{ item.removedRows }}</td>
                <td class="text-3 text-xs">{{ formatDateTime(item.createdAt) }}</td>
                <td>
                  <button class="btn btn--ghost btn--sm" @click="openDetail(item)">详情</button>
                  <button
                    v-if="item.canRollback"
                    class="btn btn--ghost btn--sm teacher-archive__danger"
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
      </template>
    </section>

    <!-- 全量覆盖二次确认 -->
    <div v-if="fullConfirm" class="teacher-archive__mask" @click.self="fullConfirm = null">
      <div class="teacher-archive__modal">
        <header class="teacher-archive__modal-head">
          <b>全量覆盖二次确认</b>
          <button class="btn btn--ghost btn--sm" @click="fullConfirm = null">关闭</button>
        </header>
        <div class="teacher-archive__modal-body">
          <p>本次导入为全量覆盖：未出现在文件中的 <b class="teacher-archive__danger">{{ fullConfirm.removeRows }}</b> 名教师会被移出在册（账号停用，档案保留）。</p>
          <label class="teacher-archive__check">
            <input v-model="fullConfirmChecked" type="checkbox" />
            我已确认该文件是完整教师名单，同意将名单外教师移出在册
          </label>
        </div>
        <footer class="teacher-archive__modal-actions">
          <button class="btn btn--outline btn--sm" @click="fullConfirm = null">取消</button>
          <button class="btn btn--primary btn--sm" :disabled="!fullConfirmChecked || confirming" @click="doConfirm(true)">
            {{ confirming ? '入库中…' : '确认覆盖并入库' }}
          </button>
        </footer>
      </div>
    </div>

    <!-- 手动新增 / 编辑教师 -->
    <div v-if="form" class="teacher-archive__mask" @click.self="form = null">
      <div class="teacher-archive__modal">
        <header class="teacher-archive__modal-head">
          <b>{{ form.teacher ? '编辑教师档案' : '手动新增教师' }}</b>
          <button class="btn btn--ghost btn--sm" @click="form = null">关闭</button>
        </header>
        <div class="teacher-archive__modal-body">
          <div class="teacher-archive__grid">
            <label class="teacher-archive__field">
              <span class="text-3 text-xs">工号 *</span>
              <input v-model="form.employeeNo" class="input" maxlength="20" :disabled="Boolean(form.teacher)" placeholder="如 T2026001" />
            </label>
            <label class="teacher-archive__field">
              <span class="text-3 text-xs">姓名 *</span>
              <input v-model="form.name" class="input" maxlength="64" placeholder="如 王老师" />
            </label>
            <label class="teacher-archive__field">
              <span class="text-3 text-xs">性别 *</span>
              <select v-model="form.gender" class="select">
                <option value="男">男</option>
                <option value="女">女</option>
              </select>
            </label>
            <label class="teacher-archive__field">
              <span class="text-3 text-xs">学院 *</span>
              <input v-model="form.college" class="input" maxlength="128" placeholder="如 数字技术应用产业学院" />
            </label>
            <label class="teacher-archive__field">
              <span class="text-3 text-xs">职称</span>
              <input v-model="form.title" class="input" maxlength="64" placeholder="如 讲师 / 副教授" />
            </label>
            <label class="teacher-archive__field">
              <span class="text-3 text-xs">职务</span>
              <input v-model="form.position" class="input" maxlength="64" placeholder="如 辅导员 / 班主任" list="teacher-position-options" />
              <datalist id="teacher-position-options">
                <option value="辅导员" />
                <option value="班主任" />
                <option value="教研室主任" />
                <option value="无" />
              </datalist>
            </label>
            <label class="teacher-archive__field">
              <span class="text-3 text-xs">联系电话（选填）</span>
              <input v-model="form.phone" class="input" maxlength="11" placeholder="11 位手机号" />
            </label>
            <label class="teacher-archive__field">
              <span class="text-3 text-xs">邮箱（选填）</span>
              <input v-model="form.email" class="input" maxlength="128" placeholder="name@example.edu.cn" />
            </label>
            <label class="teacher-archive__field teacher-archive__field--wide">
              <span class="text-3 text-xs">备注（写入审计日志）</span>
              <textarea v-model="form.remark" class="textarea" rows="2" maxlength="500" placeholder="如：新入职 / 职称晋升" />
            </label>
          </div>
          <p class="text-3 text-xs">
            保存后同时创建登录账号（账号=工号，初始密码由系统配置）与教师档案；工号不可修改。
            新账号默认「普通老师」，需要辅导员/班主任/校领导权限时，请在教师列表用「角色」按钮调整
            （班主任必须同时选择所带班级）。
          </p>
          <p v-if="form.error" class="teacher-archive__alert teacher-archive__alert--error">
            <LIcon name="CircleAlert" :size="15" /> {{ form.error }}
          </p>
          <div class="teacher-archive__modal-actions">
            <button class="btn btn--outline btn--sm" @click="form = null">取消</button>
            <button class="btn btn--primary btn--sm" :disabled="form.saving" @click="submitForm">
              {{ form.saving ? '保存中…' : '保存' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 批次详情 -->
    <div v-if="detail" class="teacher-archive__mask" @click.self="detail = null">
      <div class="teacher-archive__modal teacher-archive__modal--wide">
        <header class="teacher-archive__modal-head">
          <b>教师导入批次 #{{ detail.id }} · {{ detail.originalFilename }}</b>
          <button class="btn btn--ghost btn--sm" @click="detail = null">关闭</button>
        </header>
        <div class="teacher-archive__modal-body">
          <p class="text-3 text-xs">
            {{ detail.modeLabel }} · {{ detail.duplicatePolicyLabel }} · {{ statusMeta(detail.status).label }} ·
            文件 {{ fileSize(detail.fileSize) }} · 标识 {{ detail.fileSha256?.slice(0, 12) }}… ·
            {{ formatDateTime(detail.createdAt) }}
          </p>
          <div class="teacher-archive__table-wrap">
            <table class="table">
              <thead><tr><th>行号</th><th>工号</th><th>姓名</th><th>性别</th><th>学院</th><th>职称</th><th>职务</th><th>电话</th><th>邮箱</th><th>处理</th><th>错误原因</th></tr></thead>
              <tbody>
                <tr v-for="row in detail.rows" :key="row.rowNumber">
                  <td>{{ row.rowNumber }}</td>
                  <td class="fw-6">{{ row.employeeNo || '—' }}</td>
                  <td>{{ row.name || '—' }}</td>
                  <td>{{ row.gender || '—' }}</td>
                  <td>{{ row.college || '—' }}</td>
                  <td>{{ row.title || '—' }}</td>
                  <td>{{ row.position || '—' }}</td>
                  <td>{{ row.phone || '—' }}</td>
                  <td>{{ row.email || '—' }}</td>
                  <td><span class="badge" :class="actionMeta(row.action).cls">{{ actionMeta(row.action).label }}</span></td>
                  <td class="teacher-archive__danger">{{ row.error || '—' }}</td>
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
.teacher-archive { display: flex; flex-direction: column; gap: 10px; }
.teacher-archive__brief { padding: 10px 20px 12px; }
.teacher-archive__brief p { max-width: 980px; line-height: 1.7; }
.teacher-archive__actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.teacher-archive__form { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px 16px; align-items: center; margin-bottom: 10px; }
.teacher-archive__field { display: flex; flex-direction: column; gap: 6px; }
.teacher-archive__field--wide { grid-column: 1 / -1; }
.teacher-archive__form-actions { display: flex; justify-content: flex-end; }
.teacher-archive__alert { display: flex; align-items: center; gap: 8px; margin: 8px 0; padding: 9px 13px; border-radius: 9px; font-size: 13px; }
.teacher-archive__alert--error { background: var(--danger-soft); color: var(--danger); }
.teacher-archive__alert--ok { background: var(--success-soft); color: var(--success); }
.teacher-archive__metrics { display: flex; gap: 22px; flex-wrap: wrap; margin: 10px 0; }
.teacher-archive__metrics div { display: flex; flex-direction: column; gap: 2px; }
.teacher-archive__metrics b { font-size: 20px; }
.teacher-archive__metrics span { font-size: 12px; color: var(--text-3); }
.teacher-archive__table-wrap { overflow-x: auto; max-height: 360px; overflow-y: auto; margin-top: 8px; }
.teacher-archive__danger { color: var(--danger); }
.teacher-archive__ok { color: var(--success); }
.teacher-archive__chip { display: inline-block; padding: 2px 9px; margin: 2px; border-radius: 999px; background: var(--surface-2, #f2f4f7); font-size: 12px; }
.teacher-archive__mask { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.45); display: flex; align-items: center; justify-content: center; padding: 24px; z-index: 60; }
.teacher-archive__modal { background: var(--surface, #fff); border-radius: 14px; width: min(640px, 100%); max-height: 86vh; display: flex; flex-direction: column; }
.teacher-archive__modal--wide { width: min(1180px, 100%); }
.teacher-archive__modal-head { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid var(--border, #eceff4); }
.teacher-archive__modal-body { padding: 16px 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
.teacher-archive__modal-actions { display: flex; justify-content: flex-end; gap: 10px; padding: 8px 0 0; }
.teacher-archive__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px 16px; }
.teacher-archive__check { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; }

/* 手机端：导入表单改单列，说明文字收窄 */
@media (max-width: 720px) {
  .teacher-archive__brief { padding: 10px 14px 12px; }
  .teacher-archive__form { grid-template-columns: 1fr; }
}
</style>
