<script setup>
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import LIcon from '@/components/LIcon.vue'

const route = useRoute()
const router = useRouter()
</script>

<template>
  <div class="card">
    <EmptyState
      :title="`${route.query.title || '该模块'} · 建设中`"
      hint="此处为细分模块占位页。框架已就位，具体功能将在后续迭代逐步填充。"
    >
      <button class="btn btn--outline btn--sm" style="margin-top: 12px" @click="router.back()">
        <LIcon name="ChevronRight" style="transform: rotate(180deg)" /> 返回上一页
      </button>
    </EmptyState>
  </div>
</template>
