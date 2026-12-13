<script setup>
import { onMounted, ref } from 'vue'
import { listColumns, listNews } from '@/api/news'
import LIcon from '@/components/LIcon.vue'
import { excerpt } from '@/utils/plainText'

const columns = ref([])
const activeColumn = ref(null)
const items = ref([])
const loading = ref(false)
const error = ref('')

const loadColumns = async () => {
  columns.value = await listColumns()
  if (!activeColumn.value && columns.value.length) {
    activeColumn.value = columns.value[0].id
  }
}

const loadNews = async () => {
  if (!activeColumn.value) return
  loading.value = true
  error.value = ''
  try {
    const page = await listNews({ columnId: activeColumn.value, page: 0, size: 50 })
    // 正文是富文本 HTML，列表只展示纯文本摘要，避免把标签源码显示出来
    items.value = page.content.map((item) => ({
      ...item,
      previewText: excerpt(item.summary || item.content, 120)
    }))
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

const selectColumn = (id) => {
  activeColumn.value = id
  loadNews()
}

onMounted(async () => {
  try {
    await loadColumns()
    await loadNews()
  } catch (e) {
    error.value = e.message
  }
})
</script>

<template>
  <div class="news">
    <div class="news__head">
      <div>
        <h2>新闻公告</h2>
        <p class="text-3 text-sm">按栏目浏览已发布新闻 · 展示发布人与发布时间</p>
      </div>
      <router-link class="btn btn--outline btn--sm" to="/news/my">
        <LIcon name="FileText" :size="15" /> 我的新闻
      </router-link>
    </div>

    <div class="news__cols segmented">
      <button
        v-for="c in columns"
        :key="c.id"
        class="segmented__item"
        :class="{ 'is-active': activeColumn === c.id }"
        @click="selectColumn(c.id)"
      >
        {{ c.name }}
      </button>
    </div>

    <p v-if="error" class="news__error">{{ error }}</p>

    <div v-if="loading" class="card news__state">加载中…</div>
    <div v-else-if="!items.length" class="card news__state">
      <LIcon name="Inbox" :size="28" />
      <p>该栏目暂无已发布新闻</p>
    </div>

    <div v-else class="news__list">
      <router-link
        v-for="item in items"
        :key="item.id"
        :to="`/news/${item.id}`"
        class="card card--hover news__item"
      >
        <div class="news__item-main">
          <div class="news__item-meta">
            <span class="badge" :style="{ background: item.displayStatusColor + '22', color: item.displayStatusColor }">
              {{ item.displayStatusLabel }}
            </span>
            <span class="text-3 text-xs">{{ item.columnName }}</span>
          </div>
          <h3>{{ item.title }}</h3>
          <p class="text-2 text-sm news__summary">{{ item.previewText }}</p>
        </div>
        <div class="news__item-side text-3 text-xs">
          <span>{{ item.publisherName }} 发布</span>
          <span>{{ item.publishTimeShortText }}</span>
        </div>
      </router-link>
    </div>
  </div>
</template>

<style scoped>
.news__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
.news__cols {
  margin-bottom: 16px;
  flex-wrap: wrap;
}
.news__error {
  color: var(--danger);
  font-size: 13px;
  margin-bottom: 12px;
}
.news__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 20px;
  color: var(--text-3);
  font-size: 13px;
}
.news__list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.news__item {
  display: flex;
  align-items: flex-start;
  gap: 24px;
  padding: 18px 20px;
}
.news__item-main {
  flex: 1;
  min-width: 0;
}
.news__item-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 6px;
}
.news__item h3 {
  font-size: 16px;
  margin-bottom: 6px;
}
.news__summary {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.news__item-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  white-space: nowrap;
  padding-top: 4px;
}
@media (max-width: 720px) {
  .news__item {
    flex-direction: column;
    gap: 8px;
  }
  .news__item-side {
    align-items: flex-start;
  }
}
</style>
