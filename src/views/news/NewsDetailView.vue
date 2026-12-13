<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getNews } from '@/api/news'
import LIcon from '@/components/LIcon.vue'
import { toPlainText } from '@/utils/plainText'

const route = useRoute()
const router = useRouter()
const news = ref(null)
const loading = ref(true)
const error = ref('')

onMounted(async () => {
  try {
    news.value = await getNews(route.params.id)
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="detail">
    <button class="btn btn--ghost btn--sm detail__back" @click="router.back()">
      <LIcon name="ChevronRight" :size="15" style="transform: rotate(180deg)" /> 返回
    </button>

    <div v-if="loading" class="card detail__state">加载中…</div>
    <div v-else-if="error" class="card detail__state">{{ error }}</div>

    <article v-else class="card detail__card">
      <div class="detail__meta">
        <span
          class="badge"
          :style="{ background: news.displayStatusColor + '22', color: news.displayStatusColor }"
        >
          {{ news.displayStatusLabel }}
        </span>
        <span class="text-3 text-xs">{{ news.columnName }}</span>
      </div>
      <h1>{{ news.title }}</h1>
      <div class="detail__info text-3 text-sm">
        <span>发布人：{{ news.publisherName || '—' }}</span>
        <span>发布时间：{{ news.publishTimeText || '—' }}</span>
      </div>
      <p v-if="news.summary" class="detail__summary">{{ toPlainText(news.summary) }}</p>
      <div class="detail__content" v-html="news.content"></div>

      <div v-if="news.attachments && news.attachments.length" class="detail__attachments">
        <p class="detail__attach-title">
          <LIcon name="Paperclip" :size="15" /> 附件（{{ news.attachments.length }}）
        </p>
        <a
          v-for="file in news.attachments"
          :key="file.id"
          class="detail__attach"
          :href="file.downloadUrl"
          target="_blank"
          rel="noopener"
        >
          <LIcon name="Download" :size="15" />
          <span class="detail__attach-name">{{ file.name }}</span>
          <span class="text-3 text-xs">{{ file.sizeText }}</span>
        </a>
      </div>

      <p v-if="news.editable" class="detail__hint text-3 text-xs">
        该新闻仍在草稿状态，可前往「我的新闻」继续编辑。
      </p>
    </article>
  </div>
</template>

<style scoped>
.detail__back {
  margin-bottom: 12px;
}
.detail__state {
  padding: 48px;
  text-align: center;
  color: var(--text-3);
  font-size: 13px;
}
.detail__card {
  padding: 32px 36px 40px;
}
.detail__meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.detail__card h1 {
  font-size: 26px;
  line-height: 1.4;
  margin-bottom: 12px;
}
.detail__info {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--border-soft);
  margin-bottom: 20px;
}
.detail__summary {
  padding: 12px 16px;
  background: var(--panel-soft);
  border-left: 3px solid var(--primary);
  border-radius: 8px;
  color: var(--text-2);
  font-size: 13.5px;
  margin-bottom: 20px;
}
.detail__content {
  font-size: 15px;
  line-height: 1.9;
  color: var(--text-1);
  word-break: break-word;
}
.detail__content :deep(p) {
  margin-bottom: 14px;
}
.detail__content :deep(div) {
  margin-bottom: 8px;
}
.detail__content :deep(img) {
  max-width: 100%;
  height: auto;
  border-radius: 6px;
}
.detail__content :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin-bottom: 14px;
}
.detail__content :deep(table td),
.detail__content :deep(table th) {
  border: 1px solid var(--border);
  padding: 6px 10px;
}
.detail__attachments {
  margin-top: 26px;
  padding-top: 16px;
  border-top: 1px dashed var(--border);
}
.detail__attach-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text-2);
  margin-bottom: 10px;
}
.detail__attach {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  margin-bottom: 8px;
  border: 1px solid var(--border-soft);
  border-radius: 8px;
  background: var(--panel-soft);
  font-size: 13px;
  color: var(--text-1);
  transition: border-color 0.16s ease, background 0.16s ease;
}
.detail__attach:hover {
  border-color: var(--primary-soft-2);
  background: var(--primary-soft);
  color: var(--primary);
}
.detail__attach-name {
  flex: 1;
  min-width: 0;
  word-break: break-all;
}
.detail__hint {
  margin-top: 24px;
}
</style>
