<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import LIcon from '@/components/LIcon.vue'
import SurveyExportDialog from '@/components/survey/SurveyExportDialog.vue'
import { defaultExportName, resolveExportFileName } from '@/utils/filename'
import { saveBlob } from '@/utils/download'
import {
  downloadSurveyReportCharts,
  downloadSurveyReportImage,
  downloadSurveyReportPackage,
  downloadSurveyReportResponses,
  downloadSurveyReportStatistics,
  getSurveyReport,
  surveyReportImageUrl
} from '@/api/survey'

/**
 * 问卷统计面板（5.x 结果可视化与权限）。
 *
 * - 数据来自 GET /surveys/{id}/report，只有创建者与管理员能拿到；
 * - 图表由服务端 Java2D 渲染成 PNG，页面预览与下载图同源，避免两套渲染口径；
 * - 三种图表：单选题/多选题可在饼图、柱状图之间切换；打分题用直方图（可改组距）；
 * - 「变量条」是自定义拖拽控件：饼图调起始角度，柱状图调柱宽，直方图调组距，
 *   松手后才重新请求图片，拖动过程中不发请求；
 * - 单图下载走 watermark=true&download=true，打包下载由服务端生成 ZIP（图表 + 汇总表）。
 */
const props = defineProps({
  surveyId: { type: Number, required: true },
  surveyTitle: { type: String, default: '' }
})

const report = ref(null)
const loading = ref(false)
const error = ref('')
const version = ref(0)

/* 导出弹窗：统一处理统计报表、答卷清单、图表图片、批量打包与单图下载。 */
const exportOpen = ref(false)
const exportKind = ref('')
const exportChart = ref(null)
const exportDefault = ref('')
const exportBusy = ref(false)
const exportError = ref('')

const exportOptions = {
  statistics: {
    label: '导出统计报表',
    extension: '.xlsx',
    hint: '按题导出选项人数、占比、均分与填空原文，文件由服务端生成。'
  },
  responses: {
    label: '导出答卷清单',
    extension: '.xlsx',
    hint: '每份已提交答卷一行，逐题展开作答内容；文件题列出附件文件名。'
  },
  charts: {
    label: '导出图表图片',
    extension: '.zip',
    hint: '每题一张 PNG，包内文件统一使用「自定义名称_序号_内容」命名。'
  },
  package: {
    label: '批量打包导出',
    extension: '.zip',
    hint: '统计报表 + 答卷清单 + 全部图表图片放在同一个压缩包内，文件统一编号。'
  },
  image: {
    label: '下载图表 PNG',
    extension: '.png',
    hint: '下载当前题目与图表类型对应的 PNG，带问卷名称与生成时间水印。'
  }
}

const activeExport = computed(() => exportOptions[exportKind.value] || exportOptions.statistics)

const configs = reactive({})
const dragState = ref(null)
const dragValue = ref(0)

const typeLabels = {
  SINGLE_CHOICE: '单选题',
  MULTI_CHOICE: '多选题',
  TEXT: '填空题',
  SCORE: '打分题',
  FILE: '文件上传题'
}

const chartLabels = { PIE: '饼图', BAR: '柱状图', HISTOGRAM: '直方图' }
const chartIcons = { PIE: 'PieChart', BAR: 'BarChart3', HISTOGRAM: 'BarChart3' }

const chartQuestions = computed(() =>
  (report.value?.questions || []).filter((q) => q.chartTypes?.length)
)
const textQuestions = computed(() =>
  (report.value?.questions || []).filter((q) => q.type === 'TEXT')
)
const fileQuestions = computed(() =>
  (report.value?.questions || []).filter((q) => q.type === 'FILE')
)

function fmtTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function typeLabel(type) {
  return typeLabels[type] || type
}

function initConfigs(view) {
  for (const q of view.questions || []) {
    if (!q.chartTypes?.length || configs[q.questionId]) continue
    configs[q.questionId] = {
      type: q.chartTypes[0],
      rotate: 0,
      barWidth: 55,
      binSize: 1
    }
  }
}

function configOf(q) {
  if (!configs[q.questionId]) {
    configs[q.questionId] = { type: q.chartTypes[0], rotate: 0, barWidth: 55, binSize: 1 }
  }
  return configs[q.questionId]
}

function binMax(q) {
  return Math.max(1, (q.scoreMax ?? 5) - (q.scoreMin ?? 1))
}

function paramMeta(q) {
  const config = configOf(q)
  if (config.type === 'PIE') {
    return { key: 'rotate', label: '起始角度', min: 0, max: 360, unit: '°' }
  }
  if (config.type === 'BAR') {
    return { key: 'barWidth', label: '柱宽', min: 20, max: 90, unit: '%' }
  }
  return { key: 'binSize', label: '组距', min: 1, max: binMax(q), unit: '分/组' }
}

function paramPercent(q) {
  const meta = paramMeta(q)
  const config = configOf(q)
  const isDragging = dragState.value?.questionId === q.questionId
  const value = isDragging ? dragValue.value : config[meta.key]
  return ((value - meta.min) / Math.max(1, meta.max - meta.min)) * 100
}

function paramText(q) {
  const meta = paramMeta(q)
  const config = configOf(q)
  const isDragging = dragState.value?.questionId === q.questionId
  const value = isDragging ? dragValue.value : config[meta.key]
  return `${meta.label} ${value}${meta.unit}`
}

function startDrag(event, q) {
  if (event.button !== undefined && event.button !== 0) return
  const meta = paramMeta(q)
  const track = event.currentTarget
  const rect = track.getBoundingClientRect()
  dragState.value = { questionId: q.questionId, key: meta.key, min: meta.min, max: meta.max }
  dragValue.value = configOf(q)[meta.key]

  const move = (e) => {
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)))
    dragValue.value = Math.round(meta.min + ratio * (meta.max - meta.min))
  }
  const finish = () => {
    const state = dragState.value
    if (state) {
      configOf(q)[state.key] = dragValue.value
      version.value++
    }
    dragState.value = null
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', finish)
  }
  move(event)
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', finish, { once: true })
}

function onParamKey(event, q) {
  const meta = paramMeta(q)
  const config = configOf(q)
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  const step = Math.max(1, Math.round((meta.max - meta.min) / 20))
  const delta = event.key === 'ArrowLeft' ? -step : step
  config[meta.key] = Math.min(meta.max, Math.max(meta.min, config[meta.key] + delta))
  version.value++
}

function setChartType(q, type) {
  if (configOf(q).type === type) return
  configOf(q).type = type
  version.value++
}

function imageParams(q) {
  const config = configOf(q)
  const params = {
    questionId: q.questionId,
    type: config.type,
    v: version.value
  }
  if (config.type === 'PIE') params.rotate = config.rotate
  if (config.type === 'BAR') params.barWidth = (config.barWidth / 100).toFixed(2)
  if (config.type === 'HISTOGRAM') params.binSize = config.binSize
  return params
}

function imageUrl(q) {
  return surveyReportImageUrl(props.surveyId, imageParams(q))
}

function openExport(kind, chart = null) {
  exportKind.value = kind
  exportChart.value = chart
  exportDefault.value = defaultExportName(props.surveyTitle)
  exportError.value = ''
  exportOpen.value = true
}

async function confirmExport(rawName) {
  if (exportBusy.value) return
  const option = activeExport.value
  const filename = resolveExportFileName(rawName, exportDefault.value, option.extension)
  exportBusy.value = true
  exportError.value = ''
  try {
    let blob
    if (exportKind.value === 'statistics') {
      blob = await downloadSurveyReportStatistics(props.surveyId, rawName)
    } else if (exportKind.value === 'responses') {
      blob = await downloadSurveyReportResponses(props.surveyId, rawName)
    } else if (exportKind.value === 'charts') {
      blob = await downloadSurveyReportCharts(props.surveyId, rawName)
    } else if (exportKind.value === 'package') {
      blob = await downloadSurveyReportPackage(props.surveyId, rawName)
    } else {
      const params = imageParams(exportChart.value)
      delete params.v
      blob = await downloadSurveyReportImage(props.surveyId, params, rawName)
    }
    saveBlob(blob, filename)
    exportOpen.value = false
  } catch (e) {
    exportError.value = e.message || '导出失败'
  } finally {
    exportBusy.value = false
  }
}

function downloadChart(q) {
  openExport('image', q)
}

async function load() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const view = await getSurveyReport(props.surveyId)
    report.value = view
    initConfigs(view)
    version.value++
  } catch (e) {
    error.value = e.message || '加载统计图表失败'
  } finally {
    loading.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => {
  dragState.value = null
})
</script>

<template>
  <section class="report">
    <header class="report__head">
      <div>
        <strong class="report__title"><LIcon name="BarChart3" :size="16" /> 统计图表</strong>
        <p class="text-3 text-xs">
          仅问卷创建者与管理员可见；按题自动生成，只统计已提交答卷（不含草稿与已撤回）。
        </p>
      </div>
      <div class="report__ops">
        <span v-if="report" class="text-3 text-xs">更新于 {{ fmtTime(report.generatedAt) }}</span>
        <button class="btn btn--outline btn--sm" :disabled="loading" @click="load">
          <LIcon name="RefreshCw" :size="14" /> {{ loading ? '刷新中…' : '刷新' }}
        </button>
        <button class="btn btn--outline btn--sm" :disabled="!report" @click="openExport('statistics')">
          <LIcon name="FileSpreadsheet" :size="14" /> 导出统计
        </button>
        <button class="btn btn--outline btn--sm" :disabled="!report" @click="openExport('responses')">
          <LIcon name="ClipboardList" :size="14" /> 导出答卷清单
        </button>
        <button class="btn btn--outline btn--sm" :disabled="!report" @click="openExport('charts')">
          <LIcon name="Image" :size="14" /> 导出图表图片
        </button>
        <button class="btn btn--primary btn--sm" :disabled="!report" @click="openExport('package')">
          <LIcon name="Package" :size="14" /> 批量打包导出
        </button>
      </div>
    </header>

    <div v-if="error" class="report__msg">
      <LIcon name="CircleAlert" :size="14" /> {{ error }}
      <button class="report__msg-close" @click="error = ''"><LIcon name="X" :size="13" /></button>
    </div>

    <div v-if="loading && !report" class="report__state">正在生成统计图表…</div>

    <template v-else-if="report">
      <div class="report__summary">
        <span class="report__stat">
          <b>{{ report.totalResponses }}</b>
          <span class="text-3 text-xs">份有效答卷</span>
        </span>
        <span class="report__stat">
          <b>{{ chartQuestions.length }}</b>
          <span class="text-3 text-xs">张图表</span>
        </span>
        <span class="report__stat">
          <b>{{ textQuestions.length }}</b>
          <span class="text-3 text-xs">道文字汇总</span>
        </span>
      </div>

      <!-- 图表题：饼图 / 柱状图 / 直方图按题型切换 -->
      <article v-for="q in chartQuestions" :key="q.questionId" class="card chart-card">
        <header class="chart-card__head">
          <div class="chart-card__title">
            <span class="chart-card__no">{{ q.sortOrder }}</span>
            <div>
              <h4>{{ q.questionTitle }}</h4>
              <p class="text-3 text-xs">
                {{ typeLabel(q.type) }} · 有效作答 {{ q.answeredCount }} 份
                <template v-if="q.type === 'SCORE' && q.averageScore !== null"> · 均分 {{ q.averageScore }}</template>
              </p>
            </div>
          </div>
          <div class="segmented segmented--sm">
            <button
              v-for="type in q.chartTypes"
              :key="type"
              class="segmented__item"
              :class="{ 'is-active': configOf(q).type === type }"
              @click="setChartType(q, type)"
            >
              <LIcon :name="chartIcons[type]" :size="13" /> {{ chartLabels[type] }}
            </button>
          </div>
        </header>

        <div class="chart-card__canvas">
          <img :src="imageUrl(q)" :alt="`${q.questionTitle} ${chartLabels[configOf(q).type]}`" loading="lazy" />
        </div>

        <footer class="chart-card__foot">
          <div
            class="param-bar"
            role="slider"
            tabindex="0"
            :aria-label="`${q.questionTitle} 图表参数：${paramMeta(q).label}`"
            :aria-valuemin="paramMeta(q).min"
            :aria-valuemax="paramMeta(q).max"
            :aria-valuenow="configOf(q)[paramMeta(q).key]"
            @pointerdown.prevent="startDrag($event, q)"
            @keydown="onParamKey($event, q)"
          >
            <div class="param-bar__head">
              <span class="text-3 text-xs"><LIcon name="SlidersHorizontal" :size="12" /> 图表参数</span>
              <b class="param-bar__value">{{ paramText(q) }}</b>
            </div>
            <div class="param-bar__track">
              <div class="param-bar__fill" :style="{ width: `${paramPercent(q)}%` }"></div>
              <span class="param-bar__knob" :style="{ left: `${paramPercent(q)}%` }"></span>
            </div>
            <p class="text-3 text-xs param-bar__hint">拖动变量条调整，松手后图表重新渲染</p>
          </div>
          <button class="btn btn--outline btn--sm" @click="downloadChart(q)">
            <LIcon name="Download" :size="14" />
            下载 PNG
          </button>
        </footer>
      </article>

      <!-- 填空题：文字列表汇总，不生成图表 -->
      <article v-for="q in textQuestions" :key="q.questionId" class="card text-card">
        <header class="text-card__head">
          <div class="chart-card__title">
            <span class="chart-card__no">{{ q.sortOrder }}</span>
            <div>
              <h4>{{ q.questionTitle }}</h4>
              <p class="text-3 text-xs">{{ typeLabel(q.type) }} · {{ q.answeredCount }} 条填写内容（不生成图表）</p>
            </div>
          </div>
        </header>
        <ul v-if="q.texts.length" class="text-card__list">
          <li v-for="(text, index) in q.texts" :key="index">{{ text }}</li>
        </ul>
        <p v-else class="text-3 text-xs">暂无填写内容。</p>
      </article>

      <!-- 文件题：仅统计附件数，不生成图表 -->
      <article v-for="q in fileQuestions" :key="q.questionId" class="card text-card">
        <header class="text-card__head">
          <div class="chart-card__title">
            <span class="chart-card__no">{{ q.sortOrder }}</span>
            <div>
              <h4>{{ q.questionTitle }}</h4>
              <p class="text-3 text-xs">
                {{ typeLabel(q.type) }} · {{ q.answeredCount }} 份作答，共 {{ q.fileCount }} 个附件（不生成图表）
              </p>
            </div>
          </div>
        </header>
      </article>
    </template>

    <SurveyExportDialog
      :open="exportOpen"
      :title="activeExport.label"
      :default-name="exportDefault"
      :extension="activeExport.extension"
      :hint="activeExport.hint"
      :busy="exportBusy"
      :error="exportError"
      @close="exportOpen = false"
      @confirm="confirmExport"
    />
  </section>
</template>

<style scoped>
.report {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.report__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.report__title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
}

.report__ops {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.report__msg {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--danger-soft, #fef2f2);
  color: var(--danger, #dc2626);
  font-size: 13px;
}

.report__msg-close {
  margin-left: auto;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.report__state {
  padding: 40px;
  text-align: center;
  color: var(--text-3);
}

.report__summary {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.report__stat {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 10px;
  background: var(--surface-2, #f6f8fb);
  border: 1px solid var(--border, #e6eaf0);
}

.report__stat b {
  font-size: 20px;
}

.chart-card {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.chart-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.chart-card__title {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.chart-card__title h4 {
  margin: 0;
  font-size: 14px;
  line-height: 1.5;
}

.chart-card__title p {
  margin: 3px 0 0;
}

.chart-card__no {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 8px;
  background: #eef4ff;
  color: #2f6fed;
  font-size: 12px;
  font-weight: 700;
  flex: none;
}

.chart-card__canvas {
  border: 1px solid var(--border, #e6eaf0);
  border-radius: 10px;
  overflow: hidden;
  background: #fff;
}

.chart-card__canvas img {
  display: block;
  width: 100%;
  height: auto;
}

.chart-card__foot {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.param-bar {
  flex: 1;
  min-width: 240px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: pointer;
  user-select: none;
  touch-action: none;
}

.param-bar__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.param-bar__value {
  font-size: 12px;
  color: #2f6fed;
}

.param-bar__track {
  position: relative;
  height: 8px;
  border-radius: 999px;
  background: var(--surface-2, #eef1f6);
}

.param-bar__fill {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  border-radius: 999px;
  background: linear-gradient(90deg, #6aa5ff, #2f6fed);
}

.param-bar__knob {
  position: absolute;
  top: 50%;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  border: 3px solid #2f6fed;
  transform: translate(-50%, -50%);
  box-shadow: 0 1px 4px rgba(47, 111, 237, 0.35);
}

.param-bar__hint {
  margin: 2px 0 0;
}

.param-bar:focus-visible {
  outline: 2px solid #2f6fed;
  outline-offset: 4px;
  border-radius: 8px;
}

.text-card {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.text-card__head h4 {
  margin: 0;
  font-size: 14px;
}

.text-card__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 260px;
  overflow: auto;
}

.text-card__list li {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--surface-2, #f6f8fb);
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.segmented--sm .segmented__item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  font-size: 12px;
}
</style>
