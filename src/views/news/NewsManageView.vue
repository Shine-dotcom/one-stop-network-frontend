<script setup>
import { onMounted, reactive, ref } from 'vue'
import { adminList, deleteLogs, deleteNews, newsHistory, publishNews } from '@/api/news'
import LIcon from '@/components/LIcon.vue'

const statusOptions = [
  { value: '', label: '全部状态' },
  { value: 'DRAFT', label: '草稿' },
  { value: 'PENDING_REVIEW', label: '待审核' },
  { value: 'IN_REVIEW', label: '审核中' },
  { value: 'APPROVED', label: '已通过（待发布）' },
  { value: 'REJECTED', label: '被打回' },
  { value: 'PUBLISHED', label: '已发布' }
]

const filters = reactive({ status: '', everRejected: false, keyword: '' })
const items = ref([])
const total = ref(0)
const page = ref(0)
const pageSize = 10
const loading = ref(false)
const error = ref('')

const showHistory = ref(false)
const historyItems = ref([])
const historyTitle = ref('')
const showLogs = ref(false)
const logs = ref([])

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    const params = { page: page.value, size: pageSize }
    if (filters.status) params.status = filters.status
    if (filters.everRejected) params.everRejected = true
    if (filters.keyword.trim()) params.keyword = filters.keyword.trim()
    const result = await adminList(params)
    items.value = result.content
    total.value = result.totalElements
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

const search = () => {
  page.value = 0
  load()
}

const reset = () => {
  filters.status = ''
  filters.everRejected = false
  filters.keyword = ''
  search()
}

const publish = async (item) => {
  if (!window.confirm(`确认发布《${item.title}》？发布后内容锁定，不可再编辑。`)) return
  try {
    await publishNews(item.id)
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

const openHistory = async (item) => {
  historyTitle.value = item.title
  try {
    historyItems.value = await newsHistory(item.id)
    showHistory.value = true
  } catch (e) {
    error.value = e.message
  }
}

const openLogs = async () => {
  try {
    logs.value = await deleteLogs()
    showLogs.value = true
  } catch (e) {
    error.value = e.message
  }
}

onMounted(load)
</script>

<template>
  <div class="manage">
    <div class="manage__head">
      <div>
        <h2>新闻管理</h2>
        <p class="text-3 text-sm">发布、删除（原因必填）与全量审计；仅管理员可见</p>
      </div>
      <button class="btn btn--outline btn--sm" @click="openLogs">
        <LIcon name="FileText" :size="15" /> 删除日志
      </button>
    </div>

    <div class="card manage__filters">
      <select v-model="filters.status" class="select">
        <option v-for="opt in statusOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
      </select>
      <input v-model="filters.keyword" class="input" placeholder="标题 / 内容关键字" @keyup.enter="search" />
      <label class="manage__check">
        <input v-model="filters.everRejected" type="checkbox" /> 仅看被打回过
      </label>
      <button class="btn btn--primary btn--sm" @click="search">筛选</button>
      <button class="btn btn--ghost btn--sm" @click="reset">重置</button>
    </div>

    <p v-if="error" class="manage__error">{{ error }}</p>

    <div v-if="loading" class="card manage__state">加载中…</div>
    <div v-else-if="!items.length" class="card manage__state">暂无数据</div>

    <div v-else class="card manage__table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>标题</th>
            <th>栏目</th>
            <th>对外状态</th>
            <th>内部状态</th>
            <th>作者</th>
            <th>发布人</th>
            <th>发布时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in items" :key="item.id">
            <td class="manage__title">
              <router-link :to="`/news/${item.id}`">{{ item.title }}</router-link>
              <span v-if="item.everRejected" class="badge badge--danger">驳回{{ item.rejectCount }}次</span>
            </td>
            <td>{{ item.columnName }}</td>
            <td>
              <span class="badge" :style="{ background: item.displayStatusColor + '22', color: item.displayStatusColor }">
                {{ item.displayStatusLabel }}
              </span>
            </td>
            <td>
              <span class="text-3 text-xs">{{ item.workflowStatusLabel }}</span>
            </td>
            <td>{{ item.authorName }}</td>
            <td>{{ item.publisherName || '—' }}</td>
            <td class="text-3 text-xs">{{ item.publishTimeText || '—' }}</td>
            <td class="manage__actions">
              <button v-if="item.workflowStatus === 'APPROVED'" class="btn btn--primary btn--sm" @click="publish(item)">
                发布
              </button>
              <button class="btn btn--ghost btn--sm" @click="openHistory(item)">流转记录</button>
              <button class="btn btn--ghost btn--sm manage__danger" @click="remove(item)">删除</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="total > pageSize" class="manage__pager">
      <button class="btn btn--outline btn--sm" :disabled="page === 0" @click="page--; load()">上一页</button>
      <span class="text-3 text-xs">{{ page + 1 }} / {{ Math.ceil(total / pageSize) }}</span>
      <button class="btn btn--outline btn--sm" :disabled="(page + 1) * pageSize >= total" @click="page++; load()">
        下一页
      </button>
    </div>

    <!-- 流转记录 -->
    <div v-if="showHistory" class="manage__mask" @click.self="showHistory = false">
      <div class="card manage__modal">
        <div class="manage__modal-head">
          <b>流转记录 · {{ historyTitle }}</b>
          <button class="btn btn--ghost btn--sm" @click="showHistory = false">关闭</button>
        </div>
        <div class="manage__modal-body">
          <p v-if="!historyItems.length" class="text-3 text-sm">暂无记录</p>
          <div v-for="log in historyItems" :key="log.id" class="manage__log">
            <div class="manage__log-head">
              <span class="badge badge--primary">{{ log.actionLabel }}</span>
              <span class="text-3 text-xs">v{{ log.version }} · {{ log.actorName }}</span>
            </div>
            <p v-if="log.comment" class="text-sm">意见：{{ log.comment }}</p>
            <p class="text-3 text-xs">
              {{ log.fromStatusLabel || '—' }} → {{ log.toStatusLabel || '—' }} ·
              {{ new Date(log.createdAt).toLocaleString('zh-CN') }}
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- 删除日志 -->
    <div v-if="showLogs" class="manage__mask" @click.self="showLogs = false">
      <div class="card manage__modal manage__modal--wide">
        <div class="manage__modal-head">
          <b>删除日志（只读，不可删除）</b>
          <button class="btn btn--ghost btn--sm" @click="showLogs = false">关闭</button>
        </div>
        <div class="manage__modal-body">
          <p v-if="!logs.length" class="text-3 text-sm">暂无删除记录</p>
          <table v-else class="table">
            <thead>
              <tr>
                <th>新闻标题</th>
                <th>删除人</th>
                <th>账号</th>
                <th>删除时间</th>
                <th>原因</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="log in logs" :key="log.id">
                <td>{{ log.newsTitle }}</td>
                <td>{{ log.deletedByName }}</td>
                <td class="text-3 text-xs">{{ log.deletedByAccount }}</td>
                <td class="text-3 text-xs">{{ log.deletedAt?.replace('T', ' ') }}</td>
                <td>{{ log.reason }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.manage__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
.manage__filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 14px 16px;
  margin-bottom: 16px;
}
.manage__filters .input {
  width: 220px;
}
.manage__check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--text-2);
}
.manage__error {
  color: var(--danger);
  font-size: 13px;
  margin-bottom: 12px;
}
.manage__state {
  padding: 48px;
  text-align: center;
  color: var(--text-3);
  font-size: 13px;
}
.manage__table-wrap {
  overflow-x: auto;
  padding: 6px 10px 10px;
}
.manage__title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 220px;
}
.manage__title a {
  color: var(--text-1);
  font-weight: 500;
}
.manage__title a:hover {
  color: var(--primary);
}
.manage__actions {
  display: flex;
  gap: 4px;
  white-space: nowrap;
}
.manage__danger {
  color: var(--danger);
}
.manage__pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-top: 16px;
}
.manage__mask {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.45);
}
.manage__modal {
  width: min(560px, 100%);
  max-height: 80vh;
  display: flex;
  flex-direction: column;
}
.manage__modal--wide {
  width: min(860px, 100%);
}
.manage__modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border-soft);
}
.manage__modal-body {
  padding: 16px 18px;
  overflow-y: auto;
}
.manage__log {
  padding: 10px 0;
  border-bottom: 1px solid var(--border-soft);
}
.manage__log:last-child {
  border-bottom: none;
}
.manage__log-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 4px;
}
</style>
