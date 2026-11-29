<script setup>
/**
 * 高亮片段渲染：后端返回 [{ text, hit }]，这里命中片段渲染为 <mark>。
 * 不拼 HTML，天然避免 XSS；非命中片段按纯文本输出。
 */
defineProps({
  segments: { type: Array, default: () => [] }
})
</script>

<template>
  <span class="hl">
    <template v-for="(seg, i) in segments" :key="i">
      <mark v-if="seg.hit" class="hl__mark">{{ seg.text }}</mark>
      <template v-else>{{ seg.text }}</template>
    </template>
  </span>
</template>

<style scoped>
.hl__mark {
  padding: 0 2px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--warning) 30%, transparent);
  color: inherit;
  font-weight: 600;
}
</style>
