<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Editor, { ListType, PageLayout, PageMode, RowFlex, TitleLevel } from '@hufe921/canvas-editor'
import LIcon from '@/components/LIcon.vue'
import { uploadNewsFile } from '@/api/news'

/**
 * Word 风格的新闻正文编辑器（基于 @hufe921/canvas-editor）。
 *
 * - 画布渲染、A4 分页，排版与 Word 接近：字体/字号/加粗/下划线/颜色/高亮/对齐/
 *   缩进/标题/列表/表格/分页符，可打印与缩放；
 * - 图片通过后端上传后插入正文（单张不超过 15MB）；
 * - 对外输出 HTML（editor.command.getHTML().main），详情页直接渲染。
 */
const props = defineProps({
  modelValue: { type: String, default: '' },
  height: { type: Number, default: 560 },
  placeholder: { type: String, default: '在此撰写新闻正文，可插入图片、表格与分页符…' }
})

const emit = defineEmits(['update:modelValue', 'uploaded', 'error'])

const MIN_IMAGE_BYTES = 1
const MAX_FILE_BYTES = 15 * 1024 * 1024
const MAX_IMAGE_WIDTH = 640

const fontOptions = [
  { label: '宋体', value: '宋体' },
  { label: '微软雅黑', value: 'Microsoft YaHei' },
  { label: '黑体', value: '黑体' },
  { label: '楷体', value: '楷体' },
  { label: '仿宋', value: '仿宋' },
  { label: 'Arial', value: 'Arial' },
  { label: 'Times New Roman', value: 'Times New Roman' }
]

const sizeOptions = [
  { label: '五号 10.5pt', value: 14 },
  { label: '小四 12pt', value: 16 },
  { label: '四号 14pt', value: 19 },
  { label: '小三 15pt', value: 20 },
  { label: '三号 16pt', value: 21 },
  { label: '小二 18pt', value: 24 },
  { label: '二号 22pt', value: 29 },
  { label: '一号 26pt', value: 35 }
]

const titleOptions = [
  { label: '正文', value: '' },
  { label: '标题一', value: TitleLevel.FIRST },
  { label: '标题二', value: TitleLevel.SECOND },
  { label: '标题三', value: TitleLevel.THIRD }
]

const hostRef = ref(null)
const fileRef = ref(null)
const uploading = ref(false)
const zoom = ref(1)
const wordCount = ref(0)
const showTablePanel = ref(false)
const tableRows = ref(3)
const tableCols = ref(3)
const active = ref({
  bold: false,
  italic: false,
  underline: false,
  strikeout: false,
  color: '#2b2f3a',
  highlight: '#ffff00',
  font: '宋体',
  size: 16,
  rowFlex: RowFlex.LEFT,
  level: null,
  listType: null,
  indentLeft: 0,
  undo: false,
  redo: false
})

let editor = null
let resizeObserver = null
let emitTimer = null
let lastEmitted = ''
let lastWidth = 0

const colorSwatch = computed(() => active.value.color || '#2b2f3a')
const highlightSwatch = computed(() => active.value.highlight || '#ffff00')

/** 兼容历史纯文本内容：按行拆成段落，避免整段黏在一起 */
const normalizeHtml = (html) => {
  const text = (html || '').trim()
  if (!text) return '<p></p>'
  if (text.startsWith('<')) return text
  return text
    .split(/\r?\n/)
    .map((line) => `<p>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') || '<br>'}</p>`)
    .join('')
}

const currentHtml = () => {
  if (!editor) return props.modelValue || ''
  try {
    const result = editor.command.getHTML()
    return (result && result.main) || ''
  } catch (e) {
    return props.modelValue || ''
  }
}

/**
 * 画布编辑器导出的是“行内换行”文本（\n），直接存入 HTML 会在详情页折叠成一行；
 * 统一转换为 <br>，保证详情页与编辑区换行一致（回填编辑器时 <br> 也能正确还原）。
 */
const toStorageHtml = (raw) => (raw || '').replace(/\r?\n/g, '<br>')

const storageHtml = () => toStorageHtml(currentHtml())

const refreshWordCount = async () => {
  const instance = editor
  if (!instance) return
  try {
    const count = await instance.command.getWordCount()
    if (editor === instance) wordCount.value = count
  } catch (e) {
    /* 忽略 */
  }
}

const emitValue = () => {
  const html = storageHtml()
  if (html === lastEmitted) return
  lastEmitted = html
  emit('update:modelValue', html)
}

const scheduleEmit = () => {
  if (emitTimer) clearTimeout(emitTimer)
  emitTimer = setTimeout(() => {
    emitValue()
    refreshWordCount()
  }, 250)
}

const syncActive = () => {
  if (!editor) return
  refreshWordCount()
}

/**
 * 工具栏点击守卫。
 *
 * 在画布上拖选文字时，撤销/重做等按钮会因为选区样式变化而由 disabled 变为可用，
 * 浏览器会把 mouseup 产生的 click 派发到这些“刚刚解禁”的按钮上，于是选中文字的同时
 * 悄悄执行了一次撤销——正文凭空少掉一个字，用户看到的就是“一选中文字就被撤销”。
 * 这里要求 click 必须来自同一按钮上的 mousedown；键盘激活（detail === 0）直接放行。
 */
let menuPressedButton = null

const onMenuMouseDown = (e) => {
  menuPressedButton = e.target && e.target.closest ? e.target.closest('button') : null
}

const onMenuClickCapture = (e) => {
  const button = e.target && e.target.closest ? e.target.closest('button') : null
  if (!button || e.detail === 0) return
  if (button !== menuPressedButton) {
    e.preventDefault()
    e.stopPropagation()
    // 兜底：把焦点还给画布输入框，否则退格键会打到按钮上、删不掉字符。
    // 注意不能调用 executeFocus()，那会重置画布里的选区/光标。
    const textarea = hostRef.value && hostRef.value.querySelector('textarea')
    if (textarea && document.activeElement !== textarea) textarea.focus({ preventScroll: true })
  }
  menuPressedButton = null
}

const buildEditor = (html) => {
  const host = hostRef.value
  if (!host) return
  const width = Math.min(Math.max(host.clientWidth || 0, 720), 880)
  lastWidth = width
  editor = new Editor(host, { main: [] }, {
    width,
    height: props.height,
    pageMode: PageMode.PAGING,
    pageLayout: PageLayout.SINGLE,
    pageGap: 14,
    scale: 1,
    defaultFont: '宋体',
    defaultSize: 16,
    defaultColor: '#2b2f3a',
    margins: [70, 80, 70, 80],
    historyMaxRecordCount: 80,
    placeholder: {
      data: props.placeholder,
      color: '#b4bac7',
      size: 15
    }
  })

  editor.listener.contentChange = () => scheduleEmit()
  editor.listener.rangeStyleChange = (style) => {
    if (!style) return
    active.value = {
      bold: !!style.bold,
      italic: !!style.italic,
      underline: !!style.underline,
      strikeout: !!style.strikeout,
      color: style.color || '#2b2f3a',
      highlight: style.highlight || '#ffff00',
      font: style.font || '宋体',
      size: style.size || 16,
      rowFlex: style.rowFlex || RowFlex.LEFT,
      level: style.level || null,
      listType: style.listType || null,
      indentLeft: style.indentLeft || 0,
      undo: !!style.undo,
      redo: !!style.redo
    }
    refreshWordCount()
  }

  editor.command.executeSetHTML({ main: normalizeHtml(html) })
  lastEmitted = storageHtml()
  nextTick(() => {
    syncActive()
    editor.command.executeFocus()
  })
}

const destroyEditor = () => {
  if (editor) {
    try {
      editor.destroy()
    } catch (e) {
      /* 忽略销毁异常 */
    }
    editor = null
  }
  if (hostRef.value) hostRef.value.innerHTML = ''
}

const recreate = (html) => {
  destroyEditor()
  buildEditor(html)
}

onMounted(() => {
  buildEditor(props.modelValue)
  resizeObserver = new ResizeObserver(() => {
    const host = hostRef.value
    if (!host || !editor) return
    const width = host.clientWidth
    if (!width || Math.abs(width - lastWidth) < 24) return
    const html = currentHtml()
    clearTimeout(resizeObserver.timer)
    resizeObserver.timer = setTimeout(() => {
      if (editor) recreate(html)
    }, 260)
  })
  if (hostRef.value) resizeObserver.observe(hostRef.value)
})

onBeforeUnmount(() => {
  if (emitTimer) clearTimeout(emitTimer)
  if (resizeObserver) {
    if (resizeObserver.timer) clearTimeout(resizeObserver.timer)
    resizeObserver.disconnect()
  }
  destroyEditor()
})

watch(
  () => props.modelValue,
  (value) => {
    if (!editor) return
    if ((value || '') === lastEmitted) return
    lastEmitted = value || ''
    editor.command.executeSetHTML({ main: normalizeHtml(value) })  }
)

// ---------------- 工具栏动作 ----------------

const run = (fn) => {
  if (!editor) return
  fn(editor.command)
  editor.command.executeFocus()
  syncActive()
}

// 撤销/重做用 is-disabled 类而不是原生 disabled：
// 拖选文本会让这两个按钮在鼠标手势中途由不可用变可用，浏览器会把 mouseup 的 click
// 甚至焦点派发到按钮上，结果既误触发撤销，又让画布输入框失去焦点（退格键失效）。
const undo = () => active.value.undo && run((c) => c.executeUndo())
const redo = () => active.value.redo && run((c) => c.executeRedo())
const bold = () => run((c) => c.executeBold())
const italic = () => run((c) => c.executeItalic())
const underline = () => run((c) => c.executeUnderline())
const strikeout = () => run((c) => c.executeStrikeout())
const align = (type) => run((c) => c.executeRowFlex(type))
const bulletList = () => run((c) => c.executeList(active.value.listType ? null : ListType.UL))
const orderedList = () => run((c) => c.executeList(active.value.listType ? null : ListType.OL))
const indentIncrease = () => run((c) => c.executeIndentLeft(Math.min(active.value.indentLeft + 32, 320)))
const indentDecrease = () => run((c) => c.executeIndentLeft(Math.max(active.value.indentLeft - 32, 0)))
const pageBreak = () => run((c) => c.executePageBreak())
const printDoc = () => editor && editor.command.executePrint()
const onFontChange = (e) => run((c) => c.executeFont(e.target.value))
const onSizeChange = (e) => run((c) => c.executeSize(Number(e.target.value)))
const onTitleChange = (e) => run((c) => c.executeTitle(e.target.value || null))
const onColorChange = (e) => run((c) => c.executeColor(e.target.value))
const onHighlightChange = (e) => run((c) => c.executeHighlight(e.target.value))
const zoomOut = () => {
  if (!editor) return
  zoom.value = Math.max(0.5, Math.round((zoom.value - 0.1) * 10) / 10)
  editor.command.executePageScale(zoom.value)
}
const zoomIn = () => {
  if (!editor) return
  zoom.value = Math.min(2, Math.round((zoom.value + 0.1) * 10) / 10)
  editor.command.executePageScale(zoom.value)
}
const zoomReset = () => {
  if (!editor) return
  zoom.value = 1
  editor.command.executePageScaleRecovery()
}

const insertTable = () => {
  const rows = Math.min(Math.max(Number(tableRows.value) || 1, 1), 20)
  const cols = Math.min(Math.max(Number(tableCols.value) || 1, 1), 10)
  run((c) => c.executeInsertTable(rows, cols))
  showTablePanel.value = false
}

// ---------------- 图片上传 ----------------

const triggerImage = () => fileRef.value && fileRef.value.click()

const uploadImage = async (file) => {
  if (!file) return
  if (!file.type.startsWith('image/')) {
    emit('error', '只能上传图片文件（jpg/png/gif/webp/bmp）')
    return
  }
  if (file.size < MIN_IMAGE_BYTES || file.size > MAX_FILE_BYTES) {
    emit('error', '单张图片不能超过 15MB')
    return
  }
  uploading.value = true
  try {
    const result = await uploadNewsFile(file, 'IMAGE')
    const natural = await new Promise((resolve) => {
      const img = new Image()
      img.onload = () => resolve({ width: img.naturalWidth || 480, height: img.naturalHeight || 320 })
      img.onerror = () => resolve({ width: 480, height: 320 })
      img.src = result.url
    })
    const scale = Math.min(1, MAX_IMAGE_WIDTH / natural.width)
    run((c) =>
      c.executeImage({
        value: result.url,
        width: Math.max(24, Math.round(natural.width * scale)),
        height: Math.max(24, Math.round(natural.height * scale))
      })
    )
    emit('uploaded', result)
  } catch (e) {
    emit('error', e.message || '图片上传失败')
  } finally {
    uploading.value = false
    if (fileRef.value) fileRef.value.value = ''
  }
}

const onImagePicked = (e) => uploadImage(e.target.files && e.target.files[0])

const exportHtml = () => storageHtml()

defineExpose({ getHTML: exportHtml, focus: () => editor && editor.command.executeFocus() })
</script>

<template>
  <div class="ne">
    <div class="ne__menu" @mousedown.capture="onMenuMouseDown" @click.capture="onMenuClickCapture">
      <div class="ne__group">
        <button class="ne__btn" :class="{ 'is-disabled': !active.undo }" :aria-disabled="!active.undo" title="撤销" @click="undo">
          <LIcon name="Undo2" :size="16" />
        </button>
        <button class="ne__btn" :class="{ 'is-disabled': !active.redo }" :aria-disabled="!active.redo" title="重做" @click="redo">
          <LIcon name="Redo2" :size="16" />
        </button>
      </div>
      <span class="ne__sep"></span>
      <div class="ne__group">
        <button class="ne__btn" :class="{ 'is-active': active.bold }" title="加粗" @click="bold">
          <LIcon name="Bold" :size="16" />
        </button>
        <button class="ne__btn" :class="{ 'is-active': active.italic }" title="斜体" @click="italic">
          <LIcon name="Italic" :size="16" />
        </button>
        <button class="ne__btn" :class="{ 'is-active': active.underline }" title="下划线" @click="underline">
          <LIcon name="Underline" :size="16" />
        </button>
        <button class="ne__btn" :class="{ 'is-active': active.strikeout }" title="删除线" @click="strikeout">
          <LIcon name="Strikethrough" :size="16" />
        </button>
      </div>
      <span class="ne__sep"></span>
      <div class="ne__group">
        <select class="ne__select ne__select--font" :value="active.font" title="字体" @change="onFontChange">
          <option v-for="f in fontOptions" :key="f.value" :value="f.value">{{ f.label }}</option>
        </select>
        <select class="ne__select" :value="active.size" title="字号" @change="onSizeChange">
          <option v-for="s in sizeOptions" :key="s.value" :value="s.value">{{ s.label }}</option>
        </select>
        <select class="ne__select" :value="active.level || ''" title="段落标题" @change="onTitleChange">
          <option v-for="t in titleOptions" :key="t.label" :value="t.value">{{ t.label }}</option>
        </select>
      </div>
      <span class="ne__sep"></span>
      <div class="ne__group">
        <label class="ne__color" title="字体颜色" :style="{ color: colorSwatch }">
          <LIcon name="Palette" :size="16" />
          <input type="color" :value="colorSwatch" @input="onColorChange" />
        </label>
        <label class="ne__color" title="背景高亮" :style="{ color: highlightSwatch }">
          <LIcon name="Highlighter" :size="16" />
          <input type="color" :value="highlightSwatch" @input="onHighlightChange" />
        </label>
      </div>
      <span class="ne__sep"></span>
      <div class="ne__group">
        <button class="ne__btn" :class="{ 'is-active': active.rowFlex === 'left' }" title="左对齐" @click="align(RowFlex.LEFT)">
          <LIcon name="AlignLeft" :size="16" />
        </button>
        <button class="ne__btn" :class="{ 'is-active': active.rowFlex === 'center' }" title="居中" @click="align(RowFlex.CENTER)">
          <LIcon name="AlignCenter" :size="16" />
        </button>
        <button class="ne__btn" :class="{ 'is-active': active.rowFlex === 'right' }" title="右对齐" @click="align(RowFlex.RIGHT)">
          <LIcon name="AlignRight" :size="16" />
        </button>
        <button class="ne__btn" :class="{ 'is-active': active.rowFlex === 'justify' }" title="两端对齐" @click="align(RowFlex.JUSTIFY)">
          <LIcon name="AlignJustify" :size="16" />
        </button>
      </div>
      <span class="ne__sep"></span>
      <div class="ne__group">
        <button class="ne__btn" :class="{ 'is-active': active.listType === 'ul' }" title="无序列表" @click="bulletList">
          <LIcon name="List" :size="16" />
        </button>
        <button class="ne__btn" :class="{ 'is-active': active.listType === 'ol' }" title="有序列表" @click="orderedList">
          <LIcon name="ListOrdered" :size="16" />
        </button>
        <button class="ne__btn" title="增加缩进" @click="indentIncrease">
          <LIcon name="IndentIncrease" :size="16" />
        </button>
        <button class="ne__btn" title="减少缩进" @click="indentDecrease">
          <LIcon name="IndentDecrease" :size="16" />
        </button>
      </div>
      <span class="ne__sep"></span>
      <div class="ne__group ne__group--relative">
        <button class="ne__btn" :class="{ 'is-active': showTablePanel }" title="插入表格" @click="showTablePanel = !showTablePanel">
          <LIcon name="Table" :size="16" />
        </button>
        <div v-if="showTablePanel" class="ne__popover">
          <div class="ne__popover-row">
            <label>行 <input v-model.number="tableRows" type="number" min="1" max="20" /></label>
            <label>列 <input v-model.number="tableCols" type="number" min="1" max="10" /></label>
          </div>
          <button class="btn btn--primary btn--sm" @click="insertTable">插入表格</button>
        </div>
      </div>
      <div class="ne__group">
        <button class="ne__btn" title="插入图片（≤15MB）" :disabled="uploading" @click="triggerImage">
          <LIcon name="Image" :size="16" />
        </button>
        <button class="ne__btn" title="分页符" @click="pageBreak">
          <LIcon name="FileDown" :size="16" />
        </button>
      </div>
      <span class="ne__sep"></span>
      <div class="ne__group">
        <button class="ne__btn" title="打印预览" @click="printDoc">
          <LIcon name="Printer" :size="16" />
        </button>
      </div>
      <div class="ne__zoom">
        <button class="ne__btn" title="缩小" @click="zoomOut"><LIcon name="ZoomOut" :size="15" /></button>
        <button class="ne__zoom-value" title="恢复 100%" @click="zoomReset">{{ Math.round(zoom * 100) }}%</button>
        <button class="ne__btn" title="放大" @click="zoomIn"><LIcon name="ZoomIn" :size="15" /></button>
      </div>
      <input ref="fileRef" type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" class="ne__file" @change="onImagePicked" />
    </div>

    <div class="ne__canvas-wrap">
      <div ref="hostRef" class="ne__canvas" :style="{ height: height + 'px' }"></div>
      <div v-if="uploading" class="ne__uploading">图片上传中…</div>
    </div>

    <div class="ne__status">
      <span>字数 {{ wordCount }}</span>
      <span class="text-3">A4 分页 · 支持图片 / 表格 / 分页符，可直接打印</span>
    </div>
  </div>
</template>

<style scoped>
.ne {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--panel);
  overflow: visible;
}

.ne__menu {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  padding: 6px 10px;
  background: var(--panel-soft);
  border-bottom: 1px solid var(--border);
  border-radius: var(--radius) var(--radius) 0 0;
  color: var(--text-2);
}

.ne__group {
  display: flex;
  align-items: center;
  gap: 2px;
}

.ne__group--relative {
  position: relative;
}

.ne__sep {
  width: 1px;
  height: 20px;
  margin: 0 6px;
  background: var(--border);
}

.ne__btn {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 5px;
  background: transparent;
  color: var(--text-2);
  cursor: pointer;
  transition: all 0.15s ease;
}

.ne__btn:hover:not(:disabled) {
  background: var(--primary-soft);
  color: var(--primary);
}

.ne__btn.is-active {
  background: var(--primary);
  color: #fff;
}

.ne__btn:disabled,
.ne__btn.is-disabled {
  opacity: 0.38;
  cursor: not-allowed;
}

.ne__select {
  height: 28px;
  padding: 0 6px;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--panel);
  color: var(--text-1);
  font-size: 12.5px;
  font-family: inherit;
  outline: none;
}

.ne__select--font {
  width: 108px;
}

.ne__color {
  position: relative;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 5px;
  cursor: pointer;
  border: 1px solid transparent;
}

.ne__color:hover {
  background: var(--primary-soft);
}

.ne__color input {
  position: absolute;
  inset: 0;
  opacity: 0;
  cursor: pointer;
}

.ne__zoom {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}

.ne__zoom-value {
  height: 28px;
  padding: 0 6px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--text-3);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
}

.ne__zoom-value:hover {
  background: var(--primary-soft);
  color: var(--primary);
}

.ne__popover {
  position: absolute;
  top: 34px;
  left: 0;
  z-index: 30;
  width: 190px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-md);
}

.ne__popover-row {
  display: flex;
  gap: 10px;
  font-size: 12.5px;
  color: var(--text-2);
}

.ne__popover-row label {
  display: flex;
  align-items: center;
  gap: 6px;
}

.ne__popover-row input {
  width: 56px;
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--border);
  border-radius: 5px;
  font-family: inherit;
  font-size: 13px;
  color: var(--text-1);
  background: var(--panel);
}

.ne__canvas-wrap {
  position: relative;
  padding: 14px;
  background: #eef1f5;
  border-radius: 0 0 var(--radius) var(--radius);
}

.ne__canvas {
  width: 100%;
  max-width: 880px;
  margin: 0 auto;
  overflow: hidden;
}

.ne__uploading {
  position: absolute;
  left: 50%;
  top: 16px;
  transform: translateX(-50%);
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(47, 53, 66, 0.86);
  color: #fff;
  font-size: 12.5px;
}

.ne__status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 14px;
  border-top: 1px solid var(--border-soft);
  font-size: 12px;
  color: var(--text-2);
}

.ne__file {
  display: none;
}
</style>
