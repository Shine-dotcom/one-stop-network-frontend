/**
 * 导出文件名工具：与后端 SurveyExportNaming 保持同一套过滤口径。
 *
 * - 去除 Windows / Linux 系统保留字符 \ / : * ? " < > | 与控制字符；
 * - 折叠空白、去掉首尾点与空格，按码点限制长度；
 * - 过滤后为空时回退默认命名，不影响导出；
 * - Windows 保留设备名（CON、PRN 等）自动加前缀。
 */
export const MAX_FILENAME_LENGTH = 60

const ILLEGAL = /[\\/:*?"<>|]/g
const CONTROL = /[\u0000-\u001f]/g
const WHITESPACE = /\s+/g
const EDGE_DOTS_OR_SPACES = /^[. ]+|[. ]+$/g
const RESERVED_NAMES = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9'
])
const KNOWN_EXTENSIONS = ['.xlsx', '.xls', '.zip', '.png', '.csv']

export function sanitizeFileName(raw) {
  if (raw === null || raw === undefined) return ''
  let value = String(raw).normalize('NFC')
  value = value.replace(CONTROL, '').replace(ILLEGAL, '')
  value = value.replace(WHITESPACE, ' ').trim()
  value = value.replace(EDGE_DOTS_OR_SPACES, '')
  const chars = Array.from(value)
  if (chars.length > MAX_FILENAME_LENGTH) {
    value = chars.slice(0, MAX_FILENAME_LENGTH).join('').trim().replace(EDGE_DOTS_OR_SPACES, '')
  }
  if (!value) return ''
  return RESERVED_NAMES.has(value.toUpperCase()) ? `_${value}` : value
}

export function timestampName(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

/** 默认命名：「问卷名称 + 导出时间」，如 学生满意度问卷_20261130_205321。 */
export function defaultExportName(title, date = new Date()) {
  const name = sanitizeFileName(title) || '问卷导出'
  const stamp = timestampName(date)
  // 先给时间戳留出预算，避免长问卷名把导出时间截掉。
  const budget = Math.max(1, MAX_FILENAME_LENGTH - stamp.length - 1)
  const chars = Array.from(name).slice(0, budget).join('').trim()
  return sanitizeFileName(`${chars || '问卷导出'}_${stamp}`)
}

export function withExtension(base, extension) {
  const ext = String(extension || '').trim()
  if (!ext) return base || ''
  return `${base || ''}${ext.startsWith('.') ? ext : `.${ext}`}`
}

function stripKnownExtension(value) {
  const lower = value.toLowerCase()
  for (const ext of KNOWN_EXTENSIONS) {
    if (lower.endsWith(ext)) return value.slice(0, -ext.length).trim()
  }
  return value
}

/** 解析最终导出名：自定义名过滤后为空则回退默认名，再补扩展名。 */
export function resolveExportFileName(raw, fallback, extension) {
  const custom = sanitizeFileName(stripKnownExtension(String(raw || '').trim()))
  return withExtension(custom || fallback, extension)
}
