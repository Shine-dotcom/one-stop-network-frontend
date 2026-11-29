<script setup>
import { useRoute, useRouter } from 'vue-router'
import EmptyState from '@/components/EmptyState.vue'
import LIcon from '@/components/LIcon.vue'

const route = useRoute()
const router = useRouter()
</script>

<template>
  <div class="card detail">
    <EmptyState
      icon="PenLine"
      :title="`问卷 #${route.params.id} · 答题模块建设中`"
      hint="问卷题目渲染、作答进度、提交校验等细分功能将在后续迭代实现。"
    >
      <div class="detail__ops">
        <button class="btn btn--outline btn--sm" @click="router.push('/survey')">
          <LIcon name="ChevronRight" style="transform: rotate(180deg)" /> 返回列表
        </button>
        <button class="btn btn--primary btn--sm" @click="router.push('/placeholder?title=问卷答题')">
          <LIcon name="Sparkles" /> 预览答题流程
        </button>
      </div>
    </EmptyState>
  </div>
</template>

<style scoped>
.detail__ops {
  display: flex;
  gap: 10px;
  margin-top: 14px;
}
</style>
