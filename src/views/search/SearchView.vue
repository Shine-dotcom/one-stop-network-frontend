<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowDownUp, ChevronLeft, ChevronRight, History, RotateCcw, X } from 'lucide-vue-next'
import {
  clearSearchHistory,
  deleteSearchHistory,
  globalSearch,
  listSearchHistory,
  searchOptions
} from '@/api/search'
import { useUserStore } from '@/stores/user'
import LIcon from '@/components/LIcon.vue'
import HighlightText from '@/components/HighlightText.vue'

/**
 * 全局搜索页：
 * - 关键词跨栏目、跨历史公告检索（标题 / 摘要 / 正文 / 发文部门）；
 * - 时间区间（近 7 天 / 近 30 天 / 自定义）、栏目、发文部门、公告状态（管理员）组合筛选；
 * - 结果按发布时间倒序，可切正序 / 相关度；命中的关键词高亮；
 * - 分页（每页条数可配）、页码跳转；
 * - 最近检索历史一键再检索与清空；
 * - 条件同步到 URL，便于分享与刷新还原，结果始终受当前账号权限约束。
 */

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const DEFAULT_SORT = 'publish_desc'
const DEFAULT_SIZE = 10
const SIZE_STORAGE_KEY = 'osn.search.pageSize'
const PAGE_SIZES = [10, 20, 50]

const rangeOptions = [
  { value: '', label: '全部时间' },
  { value: '7d', label: '近 7 天' },
  { value: '30d', label: '近 30 天' },
  { value: 'custom', label: '自定义' }
]

const form = reactive({
  keyword: '',
  range: '',
  from: '',
  to: '',
  columnId: '',
  publisher: '',
  status: '',
  sort: DEFAULT_SORT
})

const options = ref({ scope: 'PUBLIC_ONLY', columns: [], publishers: [], statuses: [], sorts: [] })
const items = ref([])
const total = ref(0)
const totalPages = ref(0)
const tookMs = ref(0)
const terms = ref([])
const page = ref(0)
const size = ref(DEFAULT_SIZE)
const scope = ref('PUBLIC_ONLY')
const loading = ref(false)
const searched = ref(false)
const error = ref('')
const history = ref([])
const historyLoading = ref(false)
const keywordInput = ref(null)
const jumpPage = ref('')
let lastQueryKey = ''

const isAdminScope = computed(() => scope.value === 'ADMIN_ALL')
const sortOptions = computed(() =>
  options.value.sorts?.length
    ? options.value.sorts
    : [
        { value: 'publish_desc', label: '发布时间（新→旧）' },
        { value: 'publish_asc', label: '发布时间（旧→新）' },
        { value: 'relevance', label: '相关度' }
      ]
)
const canPrev = computed(() => page.value > 0)
const canNext = computed(() => page.value + 1 < totalPages.value)
const pageNumbers = computed(() => {
  const tp = totalPages.value
  if (tp <= 7) return Array.from({ length: tp }, (_, i) => i)
  const start = Math.min(Math.max(page.value - 2, 0), tp - 5)
  return Array.from({ length: 5 }, (_, i) => start + i)
})
const hasMorePages = computed(() => totalPages.value > 1)
const scopeHint = computed(() => {
  if (scope.value === 'ADMIN_ALL') return { label: '管理员 · 全部状态', cls: 'badge--primary' }
  if (scope.value === 'VISIBLE_TO_ME') return { label: '含本人相关公告', cls: 'badge--info' }
  return { label: '未登录 · 仅已发布', cls: '' }
})

/* ---------------- URL 同步 ---------------- */

const queryKey = (q) =>
  Object.keys(q)
    .filter((k) => q[k] !== undefined && q[k] !== null && q[k] !== '')
    .sort()
    .map((k) => `${k}=${q[k]}`)
    .join('&')

const buildQuery = () => {
  const q = {}
  const keyword = form.keyword.trim()
  if (keyword) q.keyword = keyword
  if (form.range) q.range = form.range
  if (form.range === 'custom') {
    if (form.from) q.from = form.from
    if (form.to) q.to = form.to
  }
  if (form.columnId) q.columnId = String(form.columnId)
  if (form.publisher) q.publisher = form.publisher
  if (form.status) q.status = form.status
  if (form.sort && form.sort !== DEFAULT_SORT) q.sort = form.sort
  if (page.value > 0) q.page = String(page.value)
  if (size.value !== DEFAULT_SIZE) q.size = String(size.value)
  return q
}

const buildParams = () => {
  const p = { page: page.value, size: size.value, sort: form.sort || DEFAULT_SORT }
  const keyword = form.keyword.trim()
  if (keyword) p.keyword = keyword
  if (form.range) p.range = form.range
  if (form.range === 'custom') {
    if (form.from) p.from = form.from
    if (form.to) p.to = form.to
  }
  if (form.columnId) p.columnId = form.columnId
  if (form.publisher) p.publisher = form.publisher
  if (form.status) p.status = form.status
  return p
}

const hydrate = () => {
  const q = route.query
  form.keyword = q.keyword ? String(q.keyword) : ''
  form.range = q.range ? String(q.range) : ''
  form.from = q.from ? String(q.from) : ''
  form.to = q.to ? String(q.to) : ''
  form.columnId = q.columnId ? String(q.columnId) : ''
  form.publisher = q.publisher ? String(q.publisher) : ''
  form.status = q.status ? String(q.status) : ''
  form.sort = q.sort ? String(q.sort) : DEFAULT_SORT
  page.value = Math.max(Number.parseInt(q.page || '0', 10) || 0, 0)
  size.value = clampSize(Number.parseInt(q.size || '', 10) || savedSize())
}

const syncQuery = () => {
  const q = buildQuery()
  lastQueryKey = queryKey(q)
  router.replace({ name: 'search', query: q }).catch(() => {})
}

/* ---------------- 数据加载 ---------------- */

const savedSize = () => {
  const n = Number.parseInt(window.localStorage.getItem(SIZE_STORAGE_KEY) || '', 10)
  return PAGE_SIZES.includes(n) ? n : DEFAULT_SIZE
}

const clampSize = (n) => (PAGE_SIZES.includes(n) ? n : DEFAULT_SIZE)

const loadOptions = async () => {
  try {
    const res = await searchOptions()
    options.value = res
    scope.value = res.scope || scope.value
    if (!res.sorts?.some((s) => s.value === form.sort)) form.sort = DEFAULT_SORT
  } catch {
    // 筛选项失败不阻塞检索，用默认值兜底
  }
}

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    const res = await globalSearch(buildParams())
    items.value = res.items || []
    total.value = res.total || 0
    totalPages.value = res.totalPages || 0
    tookMs.value = res.tookMs || 0
    terms.value = res.terms || []
    scope.value = res.scope || 'PUBLIC_ONLY'
    page.value = res.page ?? page.value
    size.value = clampSize(res.size || size.value)
    searched.value = true
  } catch (e) {
    error.value = e.message
    items.value = []
    total.value = 0
    totalPages.value = 0
  } finally {
    loading.value = false
  }
}

const loadHistory = async () => {
  if (!userStore.isLoggedIn) {
    history.value = []
    return
  }
  historyLoading.value = true
  try {
    history.value = await listSearchHistory()
  } catch {
    history.value = []
  } finally {
    historyLoading.value = false
  }
}

const go = async () => {
  syncQuery()
  await load()
  await loadHistory()
}

const submit = () => {
  page.value = 0
  go()
}

const applyFilters = () => {
  page.value = 0
  go()
}

const setRange = (value) => {
  form.range = value
  if (value !== 'custom') {
    form.from = ''
    form.to = ''
  }
  applyFilters()
}

const setSort = (value) => {
  if (form.sort === value) return
  form.sort = value
  page.value = 0
  go()
}

const reset = () => {
  form.keyword = ''
  form.range = ''
  form.from = ''
  form.to = ''
  form.columnId = ''
  form.publisher = ''
  form.status = ''
  form.sort = DEFAULT_SORT
  page.value = 0
  go()
}

const clearKeyword = () => {
  form.keyword = ''
  keywordInput.value?.focus()
}

const goto = (n) => {
  const target = Math.min(Math.max(n, 0), Math.max(totalPages.value - 1, 0))
  if (target === page.value) return
  page.value = target
  go()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const jump = () => {
  const n = Number.parseInt(jumpPage.value, 10)
  jumpPage.value = ''
  if (!Number.isFinite(n)) return
  goto(n - 1)
}

const changeSize = () => {
  window.localStorage.setItem(SIZE_STORAGE_KEY, String(size.value))
  page.value = 0
  go()
}

const replay = (h) => {
  form.keyword = h.keyword || ''
  form.range = h.range || ''
  form.from = h.fromDate || ''
  form.to = h.toDate || ''
  form.columnId = h.columnId ? String(h.columnId) : ''
  form.publisher = h.publisher || ''
  form.status = h.status || ''
  form.sort = h.sort || DEFAULT_SORT
  page.value = 0
  go()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const removeHistory = async (h) => {
  try {
    await deleteSearchHistory(h.id)
    history.value = history.value.filter((x) => x.id !== h.id)
  } catch (e) {
    error.value = e.message
  }
}

const clearHistory = async () => {
  if (!history.value.length) return
  if (!window.confirm('确定清空最近检索历史？')) return
  try {
    await clearSearchHistory()
    history.value = []
  } catch (e) {
    error.value = e.message
  }
}

const statusStyle = (item) => ({
  background: `${item.displayStatusColor}22`,
  color: item.displayStatusColor
})

/* ---------------- 生命周期 ---------------- */

onMounted(async () => {
  hydrate()
  lastQueryKey = queryKey(route.query)
  await loadOptions()
  await load()
  await loadHistory()
  nextTick(() => keywordInput.value?.focus())
  window.addEventListener('osn:global-search', onExternalSearch)
})

onBeforeUnmount(() => window.removeEventListener('osn:global-search', onExternalSearch))

// 顶栏搜索框在搜索页回车：直接按新关键词重新检索
const onExternalSearch = (e) => {
  form.keyword = e.detail?.keyword || ''
  submit()
}

// 顶栏搜索框跳转 / 浏览器前进后退：URL 变化时按新条件重新检索
watch(
  () => route.fullPath,
  () => {
    if (route.name !== 'search') return
    if (queryKey(route.query) === lastQueryKey) return
    hydrate()
    load()
  }
)
</script>

<template>
  <div class="search-page">
    <!-- 检索入口 -->
    <section class="hero">
      <div class="hero__title">
        <h2>全局搜索</h2>
        <p class="text-3 text-sm">
          跨栏目、跨历史公告一次检索 · 支持标题 / 摘要 / 正文 / 发文部门
        </p>
      </div>

      <div class="search-box">
        <LIcon name="Search" :size="18" />
        <input
          ref="keywordInput"
          v-model="form.keyword"
          type="search"
          placeholder="输入关键词，例如：社区服务、奖学金、报修"
          aria-label="搜索关键词"
          @keyup.enter="submit"
        />
        <button v-if="form.keyword" class="search-box__clear" title="清空关键词" @click="clearKeyword">
          <X :size="14" />
        </button>
        <button class="btn btn--primary search-box__btn" @click="submit">搜索</button>
      </div>

      <!-- 最近检索历史 -->
      <div v-if="history.length" class="history">
        <div class="history__head">
          <span class="history__title"><History :size="14" /> 最近检索</span>
          <span class="history__actions">
            <span v-if="historyLoading" class="text-3 text-xs">同步中…</span>
            <button class="history__clear" @click="clearHistory">清空</button>
          </span>
        </div>
        <div class="history__list">
          <button
            v-for="h in history"
            :key="h.id"
            class="history__item"
            :title="`${h.keyword} · ${h.label}`"
            @click="replay(h)"
          >
            <span class="history__kw">{{ h.keyword }}</span>
            <span class="history__label">{{ h.label }}</span>
            <span class="history__meta">{{ h.resultCount }} 条 · {{ h.searchedAtText }}</span>
            <span class="history__del" title="删除这条历史" @click.stop="removeHistory(h)">
              <X :size="11" />
            </span>
          </button>
        </div>
      </div>
    </section>

    <!-- 筛选条件 -->
    <section class="card filters">
      <div class="filters__row">
        <div class="filters__field">
          <span class="filters__label">发布时间</span>
          <div class="segmented">
            <button
              v-for="opt in rangeOptions"
              :key="opt.value"
              class="segmented__item"
              :class="{ 'is-active': form.range === opt.value }"
              @click="setRange(opt.value)"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <div v-if="form.range === 'custom'" class="filters__field filters__field--dates">
          <input v-model="form.from" type="date" class="input input--sm" aria-label="起始日期" @change="applyFilters" />
          <span class="text-3 text-xs">至</span>
          <input v-model="form.to" type="date" class="input input--sm" aria-label="截止日期" @change="applyFilters" />
        </div>

        <div class="filters__field">
          <span class="filters__label">栏目</span>
          <select v-model="form.columnId" class="select select--sm" @change="applyFilters">
            <option value="">全部栏目</option>
            <option v-for="c in options.columns" :key="c.id" :value="String(c.id)">{{ c.name }}</option>
          </select>
        </div>

        <div class="filters__field">
          <span class="filters__label">发文部门 / 来源</span>
          <select v-model="form.publisher" class="select select--sm" @change="applyFilters">
            <option value="">全部部门</option>
            <option v-for="p in options.publishers" :key="p" :value="p">{{ p }}</option>
          </select>
        </div>

        <div v-if="isAdminScope" class="filters__field">
          <span class="filters__label">公告状态</span>
          <select v-model="form.status" class="select select--sm" @change="applyFilters">
            <option value="">全部状态</option>
            <option v-for="s in options.statuses" :key="s.value" :value="s.value">{{ s.label }}</option>
          </select>
        </div>

        <button class="btn btn--ghost btn--sm filters__reset" @click="reset">
          <RotateCcw :size="14" /> 重置
        </button>
      </div>
    </section>

    <!-- 结果 -->
    <section class="results">
      <div class="results__head">
        <div class="results__summary">
          <template v-if="searched">
            找到 <b class="results__count">{{ total }}</b> 条公告
            <span class="text-3 text-xs">· 用时 {{ tookMs }} ms</span>
          </template>
          <template v-else>
            输入关键词开始检索<span class="text-3 text-xs">，也可只用筛选条件浏览</span>
          </template>
          <span class="badge results__scope" :class="scopeHint.cls">{{ scopeHint.label }}</span>
        </div>

        <div class="results__tools">
          <span class="results__sort-label text-3 text-xs"><ArrowDownUp :size="13" /> 排序</span>
          <div class="segmented">
            <button
              v-for="s in sortOptions"
              :key="s.value"
              class="segmented__item"
              :class="{ 'is-active': form.sort === s.value }"
              @click="setSort(s.value)"
            >
              {{ s.label }}
            </button>
          </div>
          <label class="results__size text-3 text-xs">
            每页
            <select v-model.number="size" class="select select--xs" @change="changeSize">
              <option v-for="n in PAGE_SIZES" :key="n" :value="n">{{ n }}</option>
            </select>
            条
          </label>
        </div>
      </div>

      <p v-if="error" class="results__error">{{ error }}</p>

      <div v-if="loading" class="card results__state">正在检索…</div>

      <div v-else-if="!items.length" class="card results__state results__state--empty">
        <LIcon name="Inbox" :size="30" />
        <p v-if="searched">没有找到匹配的公告</p>
        <p v-else>暂无检索结果</p>
        <p class="text-3 text-xs">
          {{ terms.length ? `关键词：${terms.join(' / ')}` : '试试更短的关键词，或放宽时间与栏目筛选' }}
        </p>
      </div>

      <div v-else class="results__list">
        <router-link v-for="item in items" :key="item.id" :to="`/news/${item.id}`" class="card card--hover hit">
          <div class="hit__head">
            <h3 class="hit__title">
              <HighlightText :segments="item.titleSegments" />
            </h3>
            <span class="hit__badges">
              <span class="badge" :style="statusStyle(item)">{{ item.displayStatusLabel }}</span>
              <span
                v-if="item.workflowStatus !== 'PUBLISHED' && item.workflowStatusLabel !== item.displayStatusLabel"
                class="badge badge--warning"
              >{{ item.workflowStatusLabel }}</span>
            </span>
          </div>

          <p class="hit__text text-2 text-sm">
            <HighlightText
              :segments="item.summary ? item.summarySegments : item.snippetSegments"
            />
          </p>

          <div class="hit__meta text-3 text-xs">
            <span class="hit__meta-item"><LIcon name="Megaphone" :size="13" /> {{ item.columnName }}</span>
            <span v-if="item.publisherName" class="hit__meta-item">
              <LIcon name="Building2" :size="13" /> {{ item.publisherName }}
            </span>
            <span class="hit__meta-item">
              <LIcon name="Clock" :size="13" /> {{ item.publishTimeText || '尚未发布' }}
            </span>
            <span class="hit__fields">命中：{{ item.matchedFields.join(' / ') }}</span>
          </div>
        </router-link>
      </div>

      <!-- 分页 -->
      <div v-if="!loading && hasMorePages" class="pager">
        <button class="pager__btn" :disabled="!canPrev" title="上一页" @click="goto(page - 1)">
          <ChevronLeft :size="16" />
        </button>
        <button
          v-for="n in pageNumbers"
          :key="n"
          class="pager__btn"
          :class="{ 'is-active': n === page }"
          @click="goto(n)"
        >
          {{ n + 1 }}
        </button>
        <button class="pager__btn" :disabled="!canNext" title="下一页" @click="goto(page + 1)">
          <ChevronRight :size="16" />
        </button>

        <span v-if="hasMorePages" class="pager__jump text-3 text-xs">
          跳至
          <input
            v-model="jumpPage"
            class="input input--tiny"
            inputmode="numeric"
            placeholder="页码"
            @keyup.enter="jump"
          />
          页 / 共 {{ totalPages }} 页
        </span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.search-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: var(--content-max);
}

/* ---------- 入口 ---------- */
.hero {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 22px 24px;
  border-radius: var(--radius-lg);
  background: var(--panel);
  border: 1px solid var(--border);
  box-shadow: var(--shadow-sm);
}

.hero__title h2 {
  font-size: 20px;
  margin-bottom: 2px;
}

.search-box {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 48px;
  padding: 0 8px 0 16px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--panel-soft);
  color: var(--text-3);
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
  max-width: 760px;
}

.search-box:focus-within {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px var(--primary-soft);
}

.search-box input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: none;
  outline: none;
  background: transparent;
  font-size: 15px;
  font-family: inherit;
  color: var(--text-1);
}

.search-box input::-webkit-search-cancel-button {
  display: none;
}

.search-box__clear {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}

.search-box__clear:hover {
  background: var(--border-soft);
  color: var(--text-1);
}

.search-box__btn {
  height: 34px;
  padding: 0 20px;
  border-radius: 999px;
}

/* ---------- 历史 ---------- */
.history {
  border-top: 1px dashed var(--border);
  padding-top: 12px;
}

.history__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.history__title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--text-3);
}

.history__actions {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.history__clear {
  border: none;
  background: transparent;
  color: var(--text-3);
  font-size: 12.5px;
  font-family: inherit;
  cursor: pointer;
}

.history__clear:hover {
  color: var(--danger);
}

.history__list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.history__item {
  position: relative;
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  max-width: 100%;
  padding: 6px 26px 6px 12px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--panel-soft);
  font-family: inherit;
  cursor: pointer;
  transition: all 0.16s ease;
}

.history__item:hover {
  border-color: var(--primary-soft-2);
  background: var(--primary-soft);
}

.history__kw {
  font-size: 13px;
  font-weight: 600;
  color: var(--text-1);
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history__label,
.history__meta {
  font-size: 11.5px;
  color: var(--text-3);
  white-space: nowrap;
}

.history__del {
  position: absolute;
  top: 50%;
  right: 8px;
  transform: translateY(-50%);
  display: grid;
  place-items: center;
  width: 15px;
  height: 15px;
  border-radius: 50%;
  color: var(--text-3);
}

.history__del:hover {
  background: var(--danger-soft);
  color: var(--danger);
}

/* ---------- 筛选 ---------- */
.filters {
  padding: 14px 16px;
}

.filters__row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px 20px;
}

.filters__field {
  display: flex;
  align-items: center;
  gap: 8px;
}

.filters__field--dates {
  gap: 6px;
}

.filters__label {
  font-size: 12.5px;
  color: var(--text-3);
  white-space: nowrap;
}

.filters__reset {
  margin-left: auto;
}

.input--sm,
.select--sm {
  height: 32px;
  font-size: 13px;
}

.input--xs,
.select--xs {
  height: 26px;
  padding: 0 6px;
  font-size: 12px;
  border-radius: 6px;
}

.input--tiny {
  width: 56px;
  height: 28px;
  padding: 0 8px;
  font-size: 12.5px;
  text-align: center;
}

/* ---------- 结果 ---------- */
.results {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 320px;
}

.results__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding: 0 2px;
}

.results__summary {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13.5px;
  color: var(--text-2);
}

.results__count {
  color: var(--primary);
  font-size: 15px;
}

.results__tools {
  display: flex;
  align-items: center;
  gap: 10px;
}

.results__sort-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.results__size {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.results__error {
  color: var(--danger);
  font-size: 13px;
}

.results__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 56px 20px;
  color: var(--text-3);
  font-size: 13px;
}

.results__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.hit {
  display: block;
  padding: 16px 20px;
}

.hit__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
}

.hit__title {
  font-size: 16px;
  font-weight: 600;
  line-height: 1.45;
  min-width: 0;
}

.hit__title :deep(mark) {
  border-radius: 3px;
}

.hit__badges {
  display: inline-flex;
  gap: 6px;
  flex-shrink: 0;
  padding-top: 2px;
}

.hit__text {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin-bottom: 8px;
  line-height: 1.7;
}

.hit__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 16px;
}

.hit__meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.hit__fields {
  color: var(--primary);
  background: var(--primary-soft);
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11.5px;
}

/* ---------- 分页 ---------- */
.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.pager__btn {
  min-width: 32px;
  height: 32px;
  padding: 0 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--panel);
  color: var(--text-2);
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.16s ease;
}

.pager__btn:hover:not(:disabled) {
  border-color: var(--primary);
  color: var(--primary);
}

.pager__btn.is-active {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
  font-weight: 600;
}

.pager__btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.pager__jump {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: 8px;
}

@media (max-width: 900px) {
  .results__head {
    align-items: flex-start;
    flex-direction: column;
  }

  .filters__reset {
    margin-left: 0;
  }
}

@media (max-width: 600px) {
  .hero {
    padding: 18px 16px;
  }

  .search-box {
    height: 44px;
  }

  .hit {
    padding: 14px 16px;
  }

  .history__label {
    display: none;
  }
}
</style>
