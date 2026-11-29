<script setup>
import { computed, ref } from 'vue'
import { useUserStore } from '@/stores/user'
import { messageTypeMeta } from '@/mock/messages'
import LIcon from '@/components/LIcon.vue'
import EmptyState from '@/components/EmptyState.vue'

const userStore = useUserStore()
const filter = ref('all')

const tabs = computed(() => [
  { key: 'all', label: `全部 ${userStore.messages.length}` },
  { key: 'unread', label: `未读 ${userStore.unreadCount}` },
  ...Object.entries(messageTypeMeta).map(([key, m]) => ({
    key,
    label: `${m.label} ${userStore.messages.filter((x) => x.type === key).length}`
  }))
])

const list = computed(() =>
  userStore.messages.filter((m) => {
    if (filter.value === 'all') return true
    if (filter.value === 'unread') return !m.read
    return m.type === filter.value
  })
)

function open(msg) {
  userStore.markRead(msg.id)
}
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
      <button class="btn btn--outline btn--sm" @click="userStore.markAllRead()">
        <LIcon name="MailOpen" /> 全部已读
      </button>
    </div>

    <section v-if="list.length" class="msg__list">
      <article
        v-for="m in list"
        :key="m.id"
        class="msg__item card card--hover"
        :class="{ 'is-unread': !m.read }"
        @click="open(m)"
      >
        <span class="msg__type" :class="messageTypeMeta[m.type].badge">
          <LIcon :name="messageTypeMeta[m.type].icon" :size="17" />
        </span>
        <div class="msg__body">
          <h4>{{ m.title }} <i v-if="!m.read" class="msg__dot"></i></h4>
          <p>{{ m.summary }}</p>
        </div>
        <div class="msg__aside">
          <span class="badge" :class="messageTypeMeta[m.type].badge">{{ messageTypeMeta[m.type].label }}</span>
          <time>{{ m.time }}</time>
        </div>
      </article>
    </section>

    <EmptyState v-else icon="Inbox" title="这里空空如也" hint="当前筛选条件下没有消息。" />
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
}
</style>
