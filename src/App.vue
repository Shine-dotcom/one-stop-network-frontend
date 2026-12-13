<script setup>
import { onMounted, watch } from 'vue'
import { useAppStore } from '@/stores/app'
import { initNative, syncStatusBarNative } from '@/utils/native'

const appStore = useAppStore()
onMounted(() => {
  appStore.applyTheme()
  initNative()
  syncStatusBarNative(appStore.theme)
})
watch(() => appStore.theme, (t) => syncStatusBarNative(t))
</script>

<template>
  <router-view v-slot="{ Component }">
    <transition name="fade-slide" mode="out-in">
      <component :is="Component" />
    </transition>
  </router-view>
</template>
