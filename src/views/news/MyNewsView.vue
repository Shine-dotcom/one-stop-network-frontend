<script setup>
import { onMounted, reactive, ref } from 'vue'
import {
  createNews,
  deleteNews,
  listColumns,
  listMine,
  submitNews,
  updateNews,
  uploadNewsFile,
  withdrawNews
} from '@/api/news'
import LIcon from '@/components/LIcon.vue'
import NewsEditor from '@/components/news/NewsEditor.vue'

const MAX_FILE_BYTES = 15 * 1024 * 1024
/** WPS 三件套：格式互不兼容且无法在线预览，禁止作为附件上传 */
const WPS_EXTENSIONS = ['wps', 'wpt', 'et', 'ett', 'dps', 'dpt']

const tabs = [
  { key: '', label: '全部' },
  { key: 'DRAFT', label: '草稿' },
  { key: 'PENDING_REVIEW', label: '待审核' },
  { key: 'IN_REVIEW', label: '审核中' },
  { key: 'APPROVED', label: '已通过' },
  { key: 'REJECTED', label: '被打回' },
  { key: 'PUBLISHED', label: '已发布' }
]

const activeTab = ref('')
const items = ref([])
const columns = ref([])
const total = ref(0)
const page = ref(0)
const pageSize = 10
const loading = ref(false)
const error = ref('')

const showForm = ref(false)
const editingId = ref(null)
const editorRef = ref(null)
const attachInput = ref(null)
const coverInput = ref(null)
const uploadingAttach = ref(false)
const uploadingCover = ref(false)
const form = reactive({
  title: '',
  summary: '',
  content: '',
  coverImageUrl: '',
  imageUrls: '',
  columnId: null,
  attachments: []
})

const humanSize = (bytes) => {
  if (!bytes && bytes !== 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

const extOf = (name) => {
  const idx = (name || '').lastIndexOf('.')
  return idx < 0 ? '' : name.slice(idx + 1).toLowerCase()
}

const validateUpload = (file, { imageOnly = false } = {}) => {
  if (!file) return '未选择文件'
  if (file.size > MAX_FILE_BYTES) return `「${file.name}」超过 15MB，无法上传`
  if (imageOnly) {
    if (!file.type.startsWith('image/')) return `「${file.name}」不是图片文件`
    return ''
  }
  if (WPS_EXTENSIONS.includes(extOf(file.name))) {
    return `「${file.name}」属于 WPS 三件套格式，请另存为 Office 格式或 PDF 后再上传`
  }
  return ''
}

const uploadAttachment = async (event) => {
  const files = Array.from(event.target.files || [])
  if (!files.length) return
  error.value = ''
  uploadingAttach.value = true
  try {
    for (const file of files) {
      const invalid = validateUpload(file)
      if (invalid) {
        error.value = invalid
        continue
      }
      const uploaded = await uploadNewsFile(file, 'ATTACHMENT')
      form.attachments.push(uploaded)
    }
  } catch (e) {
    error.value = e.message
  } finally {
    uploadingAttach.value = false
    if (attachInput.value) attachInput.value.value = ''
  }
}

const removeAttachment = (file) => {
  form.attachments = form.attachments.filter((item) => item.id !== file.id)
}

const uploadCover = async (event) => {
  const file = event.target.files && event.target.files[0]
  if (!file) return
  const invalid = validateUpload(file, { imageOnly: true })
  if (invalid) {
    error.value = invalid
    if (coverInput.value) coverInput.value.value = ''
    return
  }
  error.value = ''
  uploadingCover.value = true
  try {
    const uploaded = await uploadNewsFile(file, 'IMAGE')
    form.coverImageUrl = uploaded.url
  } catch (e) {
    error.value = e.message
  } finally {
    uploadingCover.value = false
    if (coverInput.value) coverInput.value.value = ''
  }
}

const onEditorError = (message) => {
  error.value = message
}

const loadColumns = async () => {
  columns.value = await listColumns()
  if (!form.columnId && columns.value.length) form.columnId = columns.value[0].id
}

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    const params = { page: page.value, size: pageSize }
    if (activeTab.value) params.status = activeTab.value
    const result = await listMine(params)
    items.value = result.content
    total.value = result.totalElements
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

const switchTab = (key) => {
  activeTab.value = key
  page.value = 0
  load()
}

const resetForm = () => {
  editingId.value = null
  form.title = ''
  form.summary = ''
  form.content = ''
  form.coverImageUrl = ''
  form.imageUrls = ''
  form.columnId = columns.value[0]?.id ?? null
  form.attachments = []
}

const openCreate = () => {
  resetForm()
  showForm.value = true
}

const openEdit = (item) => {
  editingId.value = item.id
  form.title = item.title
  form.summary = item.summary || ''
  form.content = item.content || ''
  form.coverImageUrl = item.coverImageUrl || ''
  form.imageUrls = (item.imageUrls || '').replace(/^\[|\]$/g, '').replace(/"/g, '').replace(/,/g, '\n')
  form.columnId = item.columnId
  form.attachments = (item.attachments || []).filter((f) => f.kind === 'ATTACHMENT')
  showForm.value = true
}

const save = async () => {
  if (!form.title.trim()) {
    error.value = '标题不能为空'
    return
  }
  error.value = ''
  const content = editorRef.value?.getHTML() ?? form.content
  const payload = {
    title: form.title.trim(),
    summary: form.summary,
    content,
    coverImageUrl: form.coverImageUrl,
    imageUrls: form.imageUrls,
    columnId: form.columnId,
    fileIds: form.attachments.map((file) => file.id)
  }
  try {
    if (editingId.value) await updateNews(editingId.value, payload)
    else await createNews(payload)
    showForm.value = false
    await load()
  } catch (e) {
    error.value = e.message
  }
}

const submit = async (item) => {
  if (!window.confirm(`确认提交《${item.title}》进入审核？提交后内容将锁定。`)) return
  try {
    await submitNews(item.id)
    await load()
  } catch (e) {
    error.value = e.message
  }
}

const withdraw = async (item) => {
  if (!window.confirm('确认撤回审核？撤回后将回到草稿，可继续修改。')) return
  try {
    await withdrawNews(item.id)
    await load()
  } catch (e) {
    error.value = e.message
  }
}

const remove = async (item) => {
  const reason = window.prompt('请输入删除原因（必填）：')
  if (!reason || !reason.trim()) return
  if (item.displayStatus === 'PUBLISHED') {
    if (!window.confirm('已发布新闻删除后不可恢复，仅留日志，确认删除？')) return
  } else if (!window.confirm('确认删除该新闻？')) {
    return
  }
  try {
    await deleteNews(item.id, reason.trim())
    await load()
  } catch (e) {
    error.value = e.message
  }
}

onMounted(async () => {
  try {
    await loadColumns()
  } catch (e) {
    error.value = e.message
  }
  await load()
})
</script>

<template>
  <div class="mynews">
    <div class="mynews__head">
      <div>
        <h2>我的新闻</h2>
        <p class="text-3 text-sm">草稿可自由编辑；提交后锁定；被打回会保留审核意见</p>
      </div>
      <button class="btn btn--grad btn--sm" @click="openCreate">
        <LIcon name="Plus" :size="15" /> 新建草稿
      </button>
    </div>

    <div v-if="showForm" class="card mynews__form">
      <div class="mynews__form-head">
        <b>{{ editingId ? '编辑新闻' : '新建草稿' }}</b>
        <button class="btn btn--ghost btn--sm" @click="showForm = false">关闭</button>
      </div>
      <div class="mynews__grid">
        <label class="mynews__field mynews__field--wide">
          <span>标题</span>
          <input v-model="form.title" class="input" placeholder="请输入标题" />
        </label>
        <label class="mynews__field">
          <span>栏目</span>
          <select v-model.number="form.columnId" class="select">
            <option v-for="c in columns" :key="c.id" :value="c.id">{{ c.name }}</option>
          </select>
        </label>
        <label class="mynews__field mynews__field--wide">
          <span>摘要</span>
          <input v-model="form.summary" class="input" placeholder="列表页展示的摘要" />
        </label>
        <label class="mynews__field mynews__field--wide">
          <span>正文（Word 式排版，支持图片 / 表格 / 分页符）</span>
          <NewsEditor
            ref="editorRef"
            v-model="form.content"
            :height="560"
            @error="onEditorError"
          />
        </label>
        <div class="mynews__field mynews__field--wide">
          <span>封面图（可填 URL，或上传图片，单张不超过 15MB）</span>
          <div class="mynews__cover">
            <input v-model="form.coverImageUrl" class="input" placeholder="https://… 或上传后自动填入" />
            <button
              class="btn btn--outline btn--sm"
              type="button"
              :disabled="uploadingCover"
              @click="coverInput && coverInput.click()"
            >
              <LIcon name="Upload" :size="14" /> {{ uploadingCover ? '上传中…' : '上传封面' }}
            </button>
            <img v-if="form.coverImageUrl" :src="form.coverImageUrl" class="mynews__cover-preview" alt="封面预览" />
            <input ref="coverInput" type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" class="mynews__file" @change="uploadCover" />
          </div>
        </div>
        <div class="mynews__field mynews__field--wide">
          <span>附件（支持 doc/docx/xls/xlsx/ppt/pptx/pdf/zip/txt 等；不支持 WPS 三件套；单个文件不超过 15MB）</span>
          <div class="mynews__attach">
            <ul v-if="form.attachments.length" class="mynews__attach-list">
              <li v-for="file in form.attachments" :key="file.id">
                <LIcon name="Paperclip" :size="14" />
                <b>{{ file.name }}</b>
                <span class="text-3 text-xs">{{ file.sizeText || humanSize(file.size) }}</span>
                <button type="button" class="mynews__attach-remove" title="移除" @click="removeAttachment(file)">
                  <LIcon name="X" :size="14" />
                </button>
              </li>
            </ul>
            <p v-else class="text-3 text-xs">暂未上传附件</p>
            <button
              class="btn btn--outline btn--sm"
              type="button"
              :disabled="uploadingAttach"
              @click="attachInput && attachInput.click()"
            >
              <LIcon name="Plus" :size="14" /> {{ uploadingAttach ? '上传中…' : '添加附件' }}
            </button>
            <input ref="attachInput" type="file" multiple class="mynews__file" @change="uploadAttachment" />
          </div>
        </div>
        <label class="mynews__field">
          <span>配图 URL（每行一个）</span>
          <textarea v-model="form.imageUrls" class="input mynews__textarea" rows="3" />
        </label>
      </div>
      <div class="mynews__form-actions">
        <button class="btn btn--primary btn--sm" @click="save">保存草稿</button>
        <button class="btn btn--outline btn--sm" @click="showForm = false">取消</button>
      </div>
    </div>

    <div class="mynews__tabs segmented">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        class="segmented__item"
        :class="{ 'is-active': activeTab === tab.key }"
        @click="switchTab(tab.key)"
      >
        {{ tab.label }}
      </button>
    </div>

    <p v-if="error" class="mynews__error">{{ error }}</p>

    <div v-if="loading" class="card mynews__state">加载中…</div>
    <div v-else-if="!items.length" class="card mynews__state">
      <LIcon name="Inbox" :size="28" />
      <p>暂无内容，点击「新建草稿」开始</p>
    </div>

    <div v-else class="mynews__list">
      <div v-for="item in items" :key="item.id" class="card mynews__item">
        <div class="mynews__item-main">
          <div class="mynews__item-meta">
            <span
              class="badge"
              :style="{ background: item.workflowStatusColor + '22', color: item.workflowStatusColor }"
            >
              {{ item.workflowStatusLabel }}
            </span>
            <span class="text-3 text-xs">{{ item.columnName }} · v{{ item.version }}</span>
            <span v-if="item.everRejected" class="badge badge--danger">曾被驳回 {{ item.rejectCount }} 次</span>
          </div>
          <h3>{{ item.title }}</h3>
          <p v-if="item.lastRejectComment" class="mynews__reject">
            驳回意见：{{ item.lastRejectComment }}
          </p>
          <p class="text-3 text-xs">
            {{ item.displayStatusLabel }}
            <template v-if="item.publishTimeText"> · 发布于 {{ item.publishTimeText }}</template>
            <template v-if="item.currentReviewLevelLabel"> · 当前级别：{{ item.currentReviewLevelLabel }}</template>
          </p>
        </div>
        <div class="mynews__actions">
          <button v-if="item.editable" class="btn btn--outline btn--sm" @click="openEdit(item)">编辑</button>
          <button
            v-if="item.workflowStatus === 'DRAFT' || item.workflowStatus === 'REJECTED'"
            class="btn btn--primary btn--sm"
            @click="submit(item)"
          >
            提交审核
          </button>
          <button v-if="item.canWithdraw" class="btn btn--outline btn--sm" @click="withdraw(item)">撤回</button>
          <router-link v-if="item.displayStatus === 'PUBLISHED'" :to="`/news/${item.id}`" class="btn btn--ghost btn--sm">
            查看
          </router-link>
          <button v-if="item.deletable" class="btn btn--ghost btn--sm mynews__danger" @click="remove(item)">
            删除
          </button>
        </div>
      </div>
    </div>

    <div v-if="total > pageSize" class="mynews__pager">
      <button class="btn btn--outline btn--sm" :disabled="page === 0" @click="page--; load()">上一页</button>
      <span class="text-3 text-xs">{{ page + 1 }} / {{ Math.ceil(total / pageSize) }}</span>
      <button
        class="btn btn--outline btn--sm"
        :disabled="(page + 1) * pageSize >= total"
        @click="page++; load()"
      >
        下一页
      </button>
    </div>
  </div>
</template>

<style scoped>
.mynews__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
.mynews__form {
  padding: 18px 20px;
  margin-bottom: 16px;
}
.mynews__form-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}
.mynews__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.mynews__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12.5px;
  color: var(--text-3);
}
.mynews__field--wide {
  grid-column: 1 / -1;
}
.mynews__field .input,
.mynews__field .select {
  width: 100%;
}
.mynews__textarea {
  height: auto;
  padding: 10px 12px;
  resize: vertical;
  line-height: 1.6;
}
.mynews__cover {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.mynews__cover .input {
  flex: 1;
  min-width: 220px;
}
.mynews__cover-preview {
  width: 72px;
  height: 48px;
  object-fit: cover;
  border: 1px solid var(--border);
  border-radius: 6px;
}
.mynews__attach {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border: 1px dashed var(--border);
  border-radius: 8px;
  background: var(--panel-soft);
}
.mynews__attach-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
}
.mynews__attach-list li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--panel);
  border: 1px solid var(--border-soft);
  font-size: 13px;
  color: var(--text-1);
}
.mynews__attach-list b {
  flex: 1;
  min-width: 0;
  font-weight: 500;
  word-break: break-all;
}
.mynews__attach-remove {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}
.mynews__attach-remove:hover {
  background: var(--danger-soft);
  color: var(--danger);
}
.mynews__file {
  display: none;
}
.mynews__form-actions {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}
.mynews__tabs {
  margin-bottom: 16px;
  flex-wrap: wrap;
}
.mynews__error {
  color: var(--danger);
  font-size: 13px;
  margin-bottom: 12px;
}
.mynews__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 20px;
  color: var(--text-3);
  font-size: 13px;
}
.mynews__list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.mynews__item {
  display: flex;
  align-items: flex-start;
  gap: 20px;
  padding: 16px 20px;
}
.mynews__item-main {
  flex: 1;
  min-width: 0;
}
.mynews__item-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 6px;
}
.mynews__item h3 {
  font-size: 15.5px;
  margin-bottom: 6px;
}
.mynews__reject {
  font-size: 13px;
  color: var(--danger);
  background: var(--danger-soft);
  border-radius: 8px;
  padding: 8px 12px;
  margin-bottom: 8px;
}
.mynews__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
  max-width: 260px;
}
.mynews__danger {
  color: var(--danger);
}
.mynews__pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-top: 16px;
}
@media (max-width: 720px) {
  .mynews__grid {
    grid-template-columns: 1fr;
  }
  .mynews__item {
    flex-direction: column;
  }
  .mynews__actions {
    max-width: none;
    justify-content: flex-start;
  }
}
</style>
