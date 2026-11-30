<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import LIcon from '@/components/LIcon.vue'
import EmptyState from '@/components/EmptyState.vue'

/**
 * 站内消息：数据来自综测模块 `/api/evaluation/notifications`。
 * 目前两种通知：申报截止提醒（PERIOD_CLOSING）与综测成绩已生成（SCORE_READY）。
 */
const router = useRouter()
const userStore = useUserStore()
const filter = ref('all')
const loading = ref(false)

const KIND_META = {
  PERIOD_CLOSING: { label: '截止提醒', badge: 'badge--warning', icon: 'Clock', to: '/evaluation/apply' },
  SCORE_READY: { label: '成绩通知', badge: 'badge--success', icon: 'Trophy', to: '/comprehensive' }
}
const kindMeta = (kind) => KIND_META[kind] || { label: '系统通知', badge: 'badge--info', icon: 'BellRing', to: '' }

const notifications = computed(() => userStore.notifications || [])
const unread = computed(() => notifications.value.filter((n) => !n.readAt))
const kinds = computed(() =>
  Object.keys(KIND_META)
    .map((key) => ({
      key,
      label: KIND_META[key].label,
      count: notifications.value.filter((n) => n.kind === key).length
    }))
    .filter((k) => k.count > 0)
)

const tabs = computed(() => [
  { key: 'all', label: `全部 ${notifications.value.length}` },
  { key: 'unread', label: `未读 ${unread.value.length}` },
  ...kinds.value
])

const list = computed(() =>
  notifications.value.filter((n) => {
    if (filter.value === 'all') return true
    if (filter.value === 'unread') return !n.readAt
    return n.kind === filter.value
  })
)

const formatTime = (value) => {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  const now = new Date()
  const sameDay = d.toDateString() === now.toDateString()
  const pad = (n) => String(n).padStart(2, '0')
  return sameDay
    ? `今天 ${pad(d.getHours())}:${pad(d.getMinutes())}`
    : `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const reload = async () => {
  loading.value = true
  await userStore.fetchNotifications()
  loading.value = false
}

async function open(item) {
  await userStore.markRead(item.id)
  const to = kindMeta(item.kind).to
  if (to) router.push(to)
}

onMounted(reload)
</script>

<template>
  <div class="msg">
    <div class="msg__bar">
      <div class="segmented msg__tabs">
        <button
          v-for="t in tabs"
          :key="t.key"
          class="segmented__item"
          :class="{ 'is-active': filter === t.key }"
          @click="filter = t.key"
        >
          {{ t.label }}
        </button>
      </div>
      <div class="msg__actions">
        <button class="btn btn--outline btn--sm" :disabled="loading" @click="reload">
          <LIcon name="Undo2" /> {{ loading ? '刷新中…' : '刷新' }}
        </button>
        <button class="btn btn--outline btn--sm" :disabled="!unread.length" @click="userStore.markAllRead()">
          <LIcon name="MailOpen" /> 全部已读
        </button>
      </div>
    </div>

    <section v-if="list.length" class="msg__list">
      <article
        v-for="m in list"
        :key="m.id"
        class="msg__item card card--hover"
        :class="{ 'is-unread': !m.readAt }"
        @click="open(m)"
      >
        <span class="msg__type" :class="kindMeta(m.kind).badge">
          <LIcon :name="kindMeta(m.kind).icon" :size="17" />
        </span>
        <div class="msg__body">
          <h4>{{ m.title }} <i v-if="!m.readAt" class="msg__dot"></i></h4>
          <p>{{ m.content }}</p>
        </div>
        <div class="msg__aside">
          <span class="badge" :class="kindMeta(m.kind).badge">{{ kindMeta(m.kind).label }}</span>
          <time>{{ formatTime(m.createdAt) }}</time>
        </div>
      </article>
    </section>

    <EmptyState
      v-else
      icon="Inbox"
      :title="loading ? '加载中…' : '暂时没有消息'"
      hint="综测申报截止提醒、成绩生成通知会出现在这里。"
    />
  </div>
</template>

<style scoped>
.msg {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.msg__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.msg__tabs {
  flex-wrap: wrap;
}

.msg__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.msg__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.msg__item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 18px;
  cursor: pointer;
}

.msg__item.is-unread {
  border-left: 3px solid var(--primary);
}

.msg__type {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  flex-shrink: 0;
}

.msg__body {
  flex: 1;
  min-width: 0;
}

.msg__body h4 {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
}

.msg__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--danger);
}

.msg__body p {
  margin-top: 2px;
  font-size: 12.5px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.msg__aside {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  flex-shrink: 0;
}

.msg__aside time {
  font-size: 11.5px;
  color: var(--text-3);
}

@media (max-width: 720px) {
  .msg__aside .badge { display: none; }
  .msg__body p { white-space: normal; }
}
</style>
