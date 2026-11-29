<script setup>
import { onMounted, reactive, ref } from 'vue'
import {
  createNews,
  deleteNews,
  listColumns,
  listMine,
  submitNews,
  updateNews,
  withdrawNews
} from '@/api/news'
import LIcon from '@/components/LIcon.vue'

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
const form = reactive({
  title: '',
  summary: '',
  content: '',
  coverImageUrl: '',
  imageUrls: '',
  columnId: null
})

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
  showForm.value = true
}

const save = async () => {
  if (!form.title.trim()) {
    error.value = '标题不能为空'
    return
  }
  error.value = ''
  const payload = {
    title: form.title.trim(),
    summary: form.summary,
    content: form.content,
    coverImageUrl: form.coverImageUrl,
    imageUrls: form.imageUrls,
    columnId: form.columnId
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
          <span>正文</span>
          <textarea v-model="form.content" class="input mynews__textarea" rows="8" placeholder="支持 HTML 或纯文本" />
        </label>
        <label class="mynews__field">
          <span>封面图 URL</span>
          <input v-model="form.coverImageUrl" class="input" placeholder="https://…" />
        </label>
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
