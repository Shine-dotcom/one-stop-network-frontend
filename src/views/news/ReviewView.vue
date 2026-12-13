<script setup>
import { onMounted, ref } from 'vue'
import { claimNews, pendingReviews, reviewNews } from '@/api/news'
import { useUserStore } from '@/stores/user'
import LIcon from '@/components/LIcon.vue'
import { toPlainText } from '@/utils/plainText'

const userStore = useUserStore()
const items = ref([])
const loading = ref(false)
const error = ref('')
const busyId = ref(null)

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    items.value = await pendingReviews()
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

const claim = async (item) => {
  busyId.value = item.id
  try {
    await claimNews(item.id)
    await load()
  } catch (e) {
    error.value = e.message
  } finally {
    busyId.value = null
  }
}

const approve = async (item) => {
  const comment = window.prompt('审核意见（可留空）：', '同意发布')
  if (comment === null) return
  busyId.value = item.id
  try {
    await reviewNews(item.id, { action: 'APPROVE', comment })
    await load()
  } catch (e) {
    error.value = e.message
  } finally {
    busyId.value = null
  }
}

const reject = async (item) => {
  const comment = window.prompt('驳回意见（必填）：', '')
  if (comment === null) return
  if (!comment.trim()) {
    error.value = '驳回意见必填，不能为空'
    return
  }
  busyId.value = item.id
  try {
    await reviewNews(item.id, { action: 'REJECT', comment: comment.trim() })
    await load()
  } catch (e) {
    error.value = e.message
  } finally {
    busyId.value = null
  }
}

onMounted(load)
</script>

<template>
  <div class="review">
    <div class="review__head">
      <div>
        <h2>审核待办</h2>
        <p class="text-3 text-sm">三级逐级审核：学生会/班委 → 普通老师 → 校领导；普通审核人不可越级、不能审核自己提交的新闻</p>
        <p v-if="userStore.isSuperAdmin" class="text-3 text-xs review__super">
          超级管理员：可审核任意级别、任意作者的新闻（包括自己提交的）
        </p>
      </div>
      <button class="btn btn--outline btn--sm" @click="load">
        <LIcon name="Send" :size="15" /> 刷新
      </button>
    </div>

    <p v-if="error" class="review__error">{{ error }}</p>

    <div v-if="loading" class="card review__state">加载中…</div>
    <div v-else-if="!items.length" class="card review__state">
      <LIcon name="CircleCheck" :size="28" />
      <p>当前级别暂无待审核新闻</p>
    </div>

    <div v-else class="review__list">
      <div v-for="item in items" :key="item.id" class="card review__item">
        <div class="review__main">
          <div class="review__meta">
            <span
              class="badge"
              :style="{ background: item.workflowStatusColor + '22', color: item.workflowStatusColor }"
            >
              {{ item.workflowStatusLabel }}
            </span>
            <span class="text-3 text-xs">当前级别：{{ item.currentReviewLevelLabel }}</span>
            <span v-if="item.claimedByName" class="text-3 text-xs">认领人：{{ item.claimedByName }}</span>
            <span v-if="item.everRejected" class="badge badge--danger">曾被驳回</span>
          </div>
          <h3>{{ item.title }}</h3>
          <p class="text-2 text-sm review__summary">{{ toPlainText(item.summary) }}</p>
          <p class="text-3 text-xs">作者：{{ item.authorName }} · 提交版本 v{{ item.version }}</p>
        </div>
        <div class="review__actions">
          <button
            v-if="item.canReview && item.workflowStatus === 'PENDING_REVIEW'"
            class="btn btn--outline btn--sm"
            :disabled="busyId === item.id"
            @click="claim(item)"
          >
            认领
          </button>
          <router-link :to="`/news/${item.id}`" class="btn btn--ghost btn--sm">查看全文</router-link>
          <button
            v-if="item.canReview"
            class="btn btn--primary btn--sm"
            :disabled="busyId === item.id"
            @click="approve(item)"
          >
            通过
          </button>
          <button
            v-if="item.canReview"
            class="btn btn--outline btn--sm review__danger"
            :disabled="busyId === item.id"
            @click="reject(item)"
          >
            驳回
          </button>
          <span v-if="!item.canReview" class="text-3 text-xs review__locked">
            暂不可审核（本人提交或已被他人认领）
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.review__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
.review__error {
  color: var(--danger);
  font-size: 13px;
  margin-bottom: 12px;
}
.review__super {
  margin-top: 4px;
  color: var(--primary);
}
.review__locked {
  align-self: center;
}
.review__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 48px 20px;
  color: var(--text-3);
  font-size: 13px;
}
.review__list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.review__item {
  display: flex;
  align-items: flex-start;
  gap: 20px;
  padding: 16px 20px;
}
.review__main {
  flex: 1;
  min-width: 0;
}
.review__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 6px;
}
.review__item h3 {
  font-size: 15.5px;
  margin-bottom: 6px;
}
.review__summary {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin-bottom: 6px;
}
.review__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
  max-width: 260px;
}
.review__danger {
  color: var(--danger);
}
@media (max-width: 720px) {
  .review__item {
    flex-direction: column;
  }
  .review__actions {
    max-width: none;
    justify-content: flex-start;
  }
}
</style>
