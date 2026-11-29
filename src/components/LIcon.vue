<script setup>
import { computed } from 'vue'
import * as Lucide from './registry'

const props = defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: 18 },
  strokeWidth: { type: [Number, String], default: 1.8 }
})

const comp = computed(() => Lucide[props.name] || Lucide.Circle)
</script>

<template>
  <component :is="comp" :size="size" :stroke-width="strokeWidth" />
</template>
