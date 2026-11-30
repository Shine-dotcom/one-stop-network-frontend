<script setup>
import { computed, reactive, ref, watch } from 'vue'
import LIcon from '@/components/LIcon.vue'

/**
 * 学生端问卷呈现（5.x.2 预览）。
 *
 * - 编辑器预览：可试填，数据只存在组件内存里，提交按钮只做必填校验并提示「不入库」；
 * - 只读预览：readonly=true 时全部控件禁用，用于核对线上版本；
 * - 两种视图：逐题查看（一次一题，带进度）/ 整体查看（整卷滚动）。
 */
const props = defineProps({
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  deadline: { type: String, default: '' },
  questions: { type: Array, default: () => [] },
  readonly: { type: Boolean, default: false },
  /** 预览来源：editor=编排中预览，published=发布后只读核对 */
  source: { type: String, default: 'editor' }
})

const emit = defineEmits(['close'])

const viewMode = ref('step')
const current = ref(0)
const answers = reactive({})
const notice = ref('')

watch(
  () => props.questions,
  (list) => {
    const alive = new Set(list.map((q) => String(q.key ?? q.id)))
    Object.keys(answers).forEach((key) => {
      if (!alive.has(String(key))) delete answers[key]
    })
    if (current.value >= list.length) current.value = Math.max(0, list.length - 1)
  },
  { deep: false }
)

function qkey(question) {
  return question.key ?? question.id
}

function isChoice(type) {
  return type === 'SINGLE_CHOICE' || type === 'MULTI_CHOICE'
}

const typeLabels = {
  SINGLE_CHOICE: '单选题',
  MULTI_CHOICE: '多选题',
  TEXT: '填空题',
  SCORE: '打分题',
  FILE: '文件上传题'
}

const requiredCount = computed(() => props.questions.filter((q) => q.required).length)
const optionalCount = computed(() => props.questions.filter((q) => !q.required).length)

function isAnswered(question) {
  const value = answers[qkey(question)]
  if (question.type === 'MULTI_CHOICE') return Array.isArray(value) && value.length > 0
  if (question.type === 'SCORE') return value !== undefined && value !== null && value !== ''
  if (question.type === 'FILE') return false
  return value !== undefined && value !== null && String(value).trim() !== ''
}

const answeredCount = computed(() => props.questions.filter(isAnswered).length)
const progress = computed(() =>
  props.questions.length ? Math.round((answeredCount.value / props.questions.length) * 100) : 0
)

function toggleMulti(question, option) {
  const key = qkey(question)
  const list = Array.isArray(answers[key]) ? [...answers[key]] : []
  const index = list.indexOf(option)
  if (index >= 0) list.splice(index, 1)
  else list.push(option)
  answers[key] = list
}

function isChecked(question, option) {
  const value = answers[qkey(question)]
  if (question.type === 'MULTI_CHOICE') return Array.isArray(value) && value.includes(option)
  return value === option
}

function pick(question, option) {
  if (props.readonly) return
  if (question.type === 'MULTI_CHOICE') toggleMulti(question, option)
  else answers[qkey(question)] = option
}

function scoreRange(question) {
  const min = Number(question.scoreMin ?? 1)
  const max = Number(question.scoreMax ?? 5)
  return { min, max: max > min ? max : min + 1 }
}

function scoreTicks(question) {
  const { min, max } = scoreRange(question)
  const ticks = []
  for (let i = min; i <= max; i += 1) ticks.push(i)
  return ticks
}

function fileHint(question) {
  const types = (question.allowedFileTypes || 'png,jpg,jpeg,pdf')
    .split(',')
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean)
  const size = question.maxFileSizeMb ?? 10
  const count = question.maxFiles ?? 1
  return `支持 ${types.join(' / ')}，单个不超过 ${size}MB，最多 ${count} 份`
}

function previewSubmit() {
  const missing = props.questions.filter((q) => q.required && !isAnswered(q))
  if (props.readonly) return
  if (missing.length) {
    notice.value = `预览：还有 ${missing.length} 道必填题未填写（第 ${props.questions
      .map((q, i) => (missing.includes(q) ? i + 1 : null))
      .filter(Boolean)
      .join('、')} 题）`
    return
  }
  notice.value = '预览：必填校验通过，试填内容不会提交、不会入库'
}

function goPrev() {
  if (current.value > 0) current.value -= 1
}

function goNext() {
  if (current.value < props.questions.length - 1) current.value += 1
}

function scrollToQuestion(question) {
  const el = document.getElementById(`preview-q-${qkey(question)}`)
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
}
</script>

<template>
  <div class="fill">
    <header class="fill__head">
      <div class="fill__head-top">
        <span class="badge badge--info">{{ readonly ? '只读预览' : '预览环境' }}</span>
        <div v-if="!readonly" class="segmented fill__seg">
          <button
            class="segmented__item"
            :class="{ 'is-active': viewMode === 'step' }"
            @click="viewMode = 'step'"
          >
            逐题查看
          </button>
          <button
            class="segmented__item"
            :class="{ 'is-active': viewMode === 'all' }"
            @click="viewMode = 'all'"
          >
            整体查看
          </button>
        </div>
        <button class="btn btn--ghost btn--sm fill__close" @click="emit('close')">
          <LIcon name="X" :size="14" /> 返回编辑
        </button>
      </div>

      <h2 class="fill__title">{{ title || '未填写问卷标题' }}</h2>
      <p v-if="description" class="fill__desc">{{ description }}</p>

      <div class="fill__meta">
        <span><LIcon name="ListChecks" :size="13" /> 共 {{ questions.length }} 题</span>
        <span class="fill__meta-req"><LIcon name="Asterisk" :size="13" /> 必答 {{ requiredCount }} 题</span>
        <span v-if="optionalCount"><LIcon name="Circle" :size="13" /> 选填 {{ optionalCount }} 题</span>
        <span v-if="deadline"><LIcon name="CalendarDays" :size="13" /> 截止 {{ deadline }}</span>
      </div>

      <div class="fill__progress">
        <i :style="{ width: progress + '%' }"></i>
      </div>
      <p class="fill__progress-text">
        已填 {{ answeredCount }} / {{ questions.length }} 题
        <template v-if="!readonly">（试填仅在本页生效，不产生数据）</template>
      </p>
    </header>

    <p v-if="notice" class="fill__notice">
      <LIcon name="CircleAlert" :size="14" /> {{ notice }}
      <button class="fill__notice-close" @click="notice = ''"><LIcon name="X" :size="13" /></button>
    </p>

    <!-- 逐题查看 -->
    <section v-if="!readonly && viewMode === 'step'" class="fill__step">
      <div v-if="questions.length" class="fill__card">
        <article
          v-if="questions[current]"
          :id="`preview-q-${qkey(questions[current])}`"
          class="fill__q"
        >
          <div class="fill__q-head">
            <span class="fill__q-no">{{ current + 1 }}.</span>
            <span class="fill__q-type">{{ typeLabels[questions[current].type] }}</span>
            <span class="fill__q-req" :class="{ 'is-optional': !questions[current].required }">
              {{ questions[current].required ? '必填' : '选填' }}
            </span>
          </div>
          <h4 class="fill__q-title">{{ questions[current].title || '未填写题目' }}</h4>
          <p v-if="questions[current].description" class="fill__q-desc">{{ questions[current].description }}</p>

          <div v-if="isChoice(questions[current].type)" class="fill__options">
            <label
              v-for="(option, oi) in questions[current].options || []"
              :key="oi"
              class="fill__option"
              :class="{ 'is-picked': isChecked(questions[current], option) }"
            >
              <input
                :type="questions[current].type === 'MULTI_CHOICE' ? 'checkbox' : 'radio'"
                :name="`preview-${qkey(questions[current])}`"
                :checked="isChecked(questions[current], option)"
                :disabled="readonly"
                @change="pick(questions[current], option)"
              />
              <span>{{ option || `选项 ${oi + 1}` }}</span>
            </label>
          </div>

          <textarea
            v-else-if="questions[current].type === 'TEXT'"
            v-model="answers[qkey(questions[current])]"
            class="input fill__text"
            rows="4"
            maxlength="2000"
            placeholder="请输入作答内容（最多 2000 字）"
            :disabled="readonly"
          ></textarea>

          <div v-else-if="questions[current].type === 'SCORE'" class="fill__score">
            <template v-if="questions[current].scoreStyle === 'SLIDER'">
              <input
                v-model.number="answers[qkey(questions[current])]"
                type="range"
                class="fill__range"
                :min="scoreRange(questions[current]).min"
                :max="scoreRange(questions[current]).max"
                :disabled="readonly"
              />
              <span class="fill__score-value">
                {{ answers[qkey(questions[current])] ?? '—' }} / {{ scoreRange(questions[current]).max }}
              </span>
            </template>
            <template v-else-if="questions[current].scoreStyle === 'NUMBER'">
              <input
                v-model.number="answers[qkey(questions[current])]"
                type="number"
                class="input fill__score-number"
                :min="scoreRange(questions[current]).min"
                :max="scoreRange(questions[current]).max"
                :disabled="readonly"
              />
              <span class="fill__score-value">
                （{{ scoreRange(questions[current]).min }}–{{ scoreRange(questions[current]).max }} 分）
              </span>
            </template>
            <template v-else>
              <button
                v-for="tick in scoreTicks(questions[current])"
                :key="tick"
                class="fill__star"
                :class="{ 'is-on': Number(answers[qkey(questions[current])]) >= tick }"
                :disabled="readonly"
                :title="`${tick} 分`"
                @click="answers[qkey(questions[current])] = tick"
              >
                <LIcon name="Star" :size="22" />
              </button>
              <span class="fill__score-value">
                {{ answers[qkey(questions[current])] ?? '—' }} / {{ scoreRange(questions[current]).max }}
              </span>
            </template>
          </div>

          <div v-else-if="questions[current].type === 'FILE'" class="fill__upload">
            <LIcon name="Upload" :size="18" />
            <p>点击或拖拽文件到此处上传</p>
            <small>{{ fileHint(questions[current]) }}</small>
            <small v-if="readonly" class="fill__upload-tip">只读预览不可上传</small>
            <small v-else class="fill__upload-tip">预览环境不会真正上传，正式作答时才写入附件</small>
          </div>
        </article>

        <footer class="fill__step-foot">
          <button class="btn btn--outline btn--sm" :disabled="current === 0" @click="goPrev">
            <LIcon name="ChevronRight" :size="14" style="transform: rotate(180deg)" /> 上一题
          </button>
          <span class="text-3 text-xs">第 {{ current + 1 }} / {{ questions.length }} 题</span>
          <button
            class="btn btn--outline btn--sm"
            :disabled="current >= questions.length - 1"
            @click="goNext"
          >
            下一题 <LIcon name="ChevronRight" :size="14" />
          </button>
        </footer>
      </div>
      <p v-else class="fill__empty">这份问卷还没有题目。</p>
    </section>

    <!-- 整体查看 / 只读预览 -->
    <section v-else class="fill__all">
      <article
        v-for="(question, index) in questions"
        :id="`preview-q-${qkey(question)}`"
        :key="qkey(question)"
        class="fill__card fill__q"
      >
        <div class="fill__q-head">
          <span class="fill__q-no">{{ index + 1 }}.</span>
          <span class="fill__q-type">{{ typeLabels[question.type] }}</span>
          <span class="fill__q-req" :class="{ 'is-optional': !question.required }">
            {{ question.required ? '必填' : '选填' }}
          </span>
        </div>
        <h4 class="fill__q-title">{{ question.title || '未填写题目' }}</h4>
        <p v-if="question.description" class="fill__q-desc">{{ question.description }}</p>

        <div v-if="isChoice(question.type)" class="fill__options">
          <label
            v-for="(option, oi) in question.options || []"
            :key="oi"
            class="fill__option"
            :class="{ 'is-picked': isChecked(question, option) }"
          >
            <input
              :type="question.type === 'MULTI_CHOICE' ? 'checkbox' : 'radio'"
              :name="`preview-${qkey(question)}`"
              :checked="isChecked(question, option)"
              :disabled="readonly"
              @change="pick(question, option)"
            />
            <span>{{ option || `选项 ${oi + 1}` }}</span>
          </label>
        </div>

        <textarea
          v-else-if="question.type === 'TEXT'"
          v-model="answers[qkey(question)]"
          class="input fill__text"
          rows="3"
          maxlength="2000"
          placeholder="请输入作答内容（最多 2000 字）"
          :disabled="readonly"
        ></textarea>

        <div v-else-if="question.type === 'SCORE'" class="fill__score">
          <template v-if="question.scoreStyle === 'SLIDER'">
            <input
              v-model.number="answers[qkey(question)]"
              type="range"
              class="fill__range"
              :min="scoreRange(question).min"
              :max="scoreRange(question).max"
              :disabled="readonly"
            />
            <span class="fill__score-value">
              {{ answers[qkey(question)] ?? '—' }} / {{ scoreRange(question).max }}
            </span>
          </template>
          <template v-else-if="question.scoreStyle === 'NUMBER'">
            <input
              v-model.number="answers[qkey(question)]"
              type="number"
              class="input fill__score-number"
              :min="scoreRange(question).min"
              :max="scoreRange(question).max"
              :disabled="readonly"
            />
            <span class="fill__score-value">
              （{{ scoreRange(question).min }}–{{ scoreRange(question).max }} 分）
            </span>
          </template>
          <template v-else>
            <button
              v-for="tick in scoreTicks(question)"
              :key="tick"
              class="fill__star"
              :class="{ 'is-on': Number(answers[qkey(question)]) >= tick }"
              :disabled="readonly"
              :title="`${tick} 分`"
              @click="answers[qkey(question)] = tick"
            >
              <LIcon name="Star" :size="20" />
            </button>
            <span class="fill__score-value">
              {{ answers[qkey(question)] ?? '—' }} / {{ scoreRange(question).max }}
            </span>
          </template>
        </div>

        <div v-else-if="question.type === 'FILE'" class="fill__upload">
          <LIcon name="Upload" :size="18" />
          <p>点击或拖拽文件到此处上传</p>
          <small>{{ fileHint(question) }}</small>
          <small v-if="readonly" class="fill__upload-tip">只读预览不可上传</small>
          <small v-else class="fill__upload-tip">预览环境不会真正上传，正式作答时才写入附件</small>
        </div>
      </article>

      <p v-if="!questions.length" class="fill__empty">这份问卷还没有题目。</p>
    </section>

    <footer class="fill__foot">
      <span class="fill__foot-note">
        <LIcon name="Info" :size="14" />
        <template v-if="readonly">只读预览：线上问卷的最终呈现，不可填写。</template>
        <template v-else>预览为模拟环境，可试填，数据不入库、不提交。</template>
      </span>
      <div class="fill__foot-ops">
        <button v-if="!readonly && viewMode === 'all'" class="btn btn--outline btn--sm" @click="scrollToQuestion(questions[0])">
          <LIcon name="ArrowUp" :size="13" /> 回到顶部
        </button>
        <button v-if="!readonly" class="btn btn--primary" @click="previewSubmit">
          <LIcon name="Send" /> 试填提交（不入库）
        </button>
        <button v-else class="btn btn--primary" @click="emit('close')">
          <LIcon name="Check" /> 我已核对完成
        </button>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.fill {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.fill__head {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  background: var(--panel);
  border: 1px solid var(--grid-line-strong);
  border-top: 3px solid var(--primary);
}

.fill__head-top {
  display: flex;
  align-items: center;
  gap: 10px;
}

.fill__seg {
  margin-left: auto;
}

.fill__close {
  flex-shrink: 0;
}

.fill__title {
  font-size: 20px;
  font-weight: 700;
  line-height: 1.35;
}

.fill__desc {
  font-size: 13px;
  color: var(--text-2);
  line-height: 1.6;
  white-space: pre-wrap;
}

.fill__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  font-size: 12px;
  color: var(--text-3);
}

.fill__meta span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.fill__meta-req {
  color: var(--danger);
}

.fill__progress {
  height: 6px;
  border-radius: 99px;
  background: var(--border-soft);
  overflow: hidden;
}

.fill__progress i {
  display: block;
  height: 100%;
  background: var(--grad);
  transition: width 0.3s ease;
}

.fill__progress-text {
  font-size: 11.5px;
  color: var(--text-3);
}

.fill__notice {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  font-size: 12.5px;
  color: var(--warning);
  background: var(--warning-soft);
  border: 1px solid var(--warning);
}

.fill__notice-close {
  margin-left: auto;
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  display: inline-flex;
}

.fill__card {
  padding: 16px;
  background: var(--panel);
  border: 1px solid var(--grid-line-strong);
}

.fill__q {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.fill__all {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.fill__q-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}

.fill__q-no {
  font-weight: 700;
  color: var(--primary);
}

.fill__q-type {
  color: var(--text-3);
}

.fill__q-req {
  padding: 1px 7px;
  font-size: 11px;
  color: var(--danger);
  background: var(--danger-soft);
  border: 1px solid var(--danger);
}

.fill__q-req.is-optional {
  color: var(--text-3);
  background: var(--panel-soft);
  border: 1px solid var(--grid-line);
}

.fill__q-title {
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.5;
}

.fill__q-desc {
  font-size: 12.5px;
  color: var(--text-3);
  line-height: 1.55;
}

.fill__options {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.fill__option {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  font-size: 13px;
  border: 1px solid var(--grid-line);
  background: var(--panel-soft);
  cursor: pointer;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.fill__option:hover {
  border-color: var(--primary);
}

.fill__option.is-picked {
  border-color: var(--primary);
  background: var(--primary-soft);
  color: var(--primary);
}

.fill__option input {
  accent-color: var(--primary);
}

.fill__text {
  resize: vertical;
  line-height: 1.6;
}

.fill__score {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.fill__star {
  display: inline-flex;
  padding: 2px;
  border: none;
  background: transparent;
  color: var(--grid-line-strong);
  cursor: pointer;
}

.fill__star.is-on {
  color: var(--warning);
}

.fill__star:disabled {
  cursor: default;
}

.fill__range {
  flex: 1;
  min-width: 160px;
  accent-color: var(--primary);
}

.fill__score-number {
  width: 100px;
}

.fill__score-value {
  font-size: 12.5px;
  color: var(--text-3);
}

.fill__upload {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 18px;
  text-align: center;
  color: var(--text-3);
  border: 1px dashed var(--grid-line-strong);
  background: var(--panel-soft);
}

.fill__upload p {
  font-size: 12.5px;
  color: var(--text-2);
}

.fill__upload small {
  font-size: 11.5px;
}

.fill__upload-tip {
  color: var(--warning);
}

.fill__step-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 10px;
}

.fill__empty {
  padding: 32px;
  text-align: center;
  color: var(--text-3);
  border: 1px dashed var(--grid-line-strong);
}

.fill__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 16px;
  background: var(--panel);
  border: 1px solid var(--grid-line-strong);
}

.fill__foot-note {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--text-3);
}

.fill__foot-ops {
  display: flex;
  gap: 8px;
}

@media (max-width: 720px) {
  .fill__foot {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
