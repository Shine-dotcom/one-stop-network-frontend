<script setup>
import { computed, ref, watch } from 'vue'
import LIcon from '@/components/LIcon.vue'
import { sanitizeFileName, withExtension } from '@/utils/filename'

/**
 * 问卷导出命名弹窗。
 *
 * - 打开时预填「问卷名称 + 导出时间」建议名，可直接采用或改写；
 * - 输入过程中提示是否触发了非法字符过滤；
 * - 留空或过滤后为空时回退建议名，不阻断导出；
 * - 扩展名由导出类型决定，不在输入框里重复填写。
 */
const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '导出文件' },
  defaultName: { type: String, default: '' },
  extension: { type: String, default: '' },
  hint: { type: String, default: '' },
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' }
})

const emit = defineEmits(['close', 'confirm'])

const name = ref('')
const filtered = ref(false)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    name.value = props.defaultName
    filtered.value = false
  }
)

const clean = computed(() => sanitizeFileName(name.value))
const usingDefault = computed(() => !clean.value)
const finalName = computed(() => withExtension(clean.value || props.defaultName, props.extension))

function onInput() {
  filtered.value = sanitizeFileName(name.value) !== name.value
}

function onBlur() {
  name.value = sanitizeFileName(name.value)
  filtered.value = false
}

function confirm() {
  if (props.busy) return
  emit('confirm', name.value.trim())
}
</script>

<template>
  <div v-if="open" class="export-mask" @click.self="emit('close')">
    <section class="card export-dialog" role="dialog" aria-modal="true" :aria-label="title">
      <header class="export-dialog__head">
        <strong><LIcon name="Download" :size="15" /> {{ title }}</strong>
        <button class="export-dialog__close" type="button" @click="emit('close')">
          <LIcon name="X" :size="14" />
        </button>
      </header>

      <div class="export-dialog__body">
        <p v-if="hint" class="text-3 text-xs export-dialog__hint">{{ hint }}</p>

        <label class="export-dialog__field">
          <span class="text-3 text-xs">文件名</span>
          <input
            v-model="name"
            class="input"
            maxlength="120"
            placeholder="留空则使用建议命名"
            @input="onInput"
            @blur="onBlur"
            @keydown.enter.prevent="confirm"
          />
        </label>

        <p class="text-3 text-xs export-dialog__default">
          建议命名：<code>{{ defaultName }}{{ extension }}</code>
        </p>
        <p class="text-xs export-dialog__final">
          最终导出：<b>{{ finalName }}</b>
        </p>
        <p v-if="usingDefault" class="text-3 text-xs">文件名留空，将使用「问卷名称 + 导出时间」默认命名。</p>
        <p v-else-if="filtered" class="text-3 text-xs export-dialog__filtered">
          <LIcon name="CircleAlert" :size="12" />
          已自动过滤系统保留字符（\ / : * ? " < > |）并限制长度。
        </p>

        <p v-if="error" class="export-dialog__error">
          <LIcon name="CircleAlert" :size="13" /> {{ error }}
        </p>
      </div>

      <footer class="export-dialog__foot">
        <button class="btn btn--outline btn--sm" type="button" @click="emit('close')">取消</button>
        <button class="btn btn--primary btn--sm" type="button" :disabled="busy" @click="confirm">
          <LIcon name="Download" :size="14" />
          {{ busy ? '导出中…' : '导出' }}
        </button>
      </footer>
    </section>
  </div>
</template>

<style scoped>
.export-mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.45);
}

.export-dialog {
  width: min(520px, 100%);
  display: flex;
  flex-direction: column;
  gap: 0;
}

.export-dialog__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border-soft, #e6eaf0);
}

.export-dialog__head strong {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
}

.export-dialog__close {
  border: 0;
  background: transparent;
  color: var(--text-3, #6b7280);
  cursor: pointer;
  display: inline-flex;
}

.export-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px 18px;
}

.export-dialog__hint {
  margin: 0;
  line-height: 1.6;
}

.export-dialog__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.export-dialog__default code {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--surface-2, #f3f5f9);
  word-break: break-all;
}

.export-dialog__final {
  margin: 2px 0 0;
  color: var(--text-1, #1f2937);
  word-break: break-all;
}

.export-dialog__filtered {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--warning, #b45309);
}

.export-dialog__error {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin: 4px 0 0;
  padding: 7px 10px;
  border-radius: 6px;
  background: var(--danger-soft, #fef2f2);
  color: var(--danger, #dc2626);
  font-size: 12.5px;
}

.export-dialog__foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 18px;
  border-top: 1px solid var(--border-soft, #e6eaf0);
}
</style>
