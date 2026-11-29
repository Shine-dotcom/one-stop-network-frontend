<script setup>
import { useRouter } from 'vue-router'
import LIcon from '@/components/LIcon.vue'

const router = useRouter()
</script>

<template>
  <div class="nf">
    <p class="nf__code">404</p>
    <p class="nf__text">页面走丢了，也许它被收进了社区仓库深处。</p>
    <button class="btn btn--primary" @click="router.push('/home')">
      <LIcon name="House" /> 回到主页
    </button>
  </div>
</template>

<style scoped>
.nf {
  min-height: 70vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.nf__code {
  font-size: 84px;
  font-weight: 800;
  line-height: 1;
  background: var(--grad);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.nf__text {
  color: var(--text-3);
  margin-bottom: 10px;
}
</style>
