/**
 * 富文本 → 纯文本工具。
 *
 * 新闻正文由富文本编辑器产生，存的是 HTML（后端 HtmlSanitizer 白名单清洗后入库）。
 * 列表卡片、摘要等纯文本位置如果直接绑定 content，会把 `<span style="font-family: 宋体">`
 * 这类源码原样显示给用户，因此统一在这里转成纯文本再展示。
 * 正文详情页仍然用 v-html 渲染（数据已清洗），不受本工具影响。
 */

/** 块级标签替换为空格，避免去标签后段落文字粘连 */
const BLOCK_TAG =
  /<\/?(?:p|div|br|hr|li|ul|ol|h[1-6]|tr|td|th|section|article|blockquote|pre|table|tbody|thead)\b[^>]*>/gi

/** 其余标签直接去掉；要求 `<` 后紧跟字母、`/` 或 `!`，避免把「a < b > c」这类普通文字误当标签删掉 */
const ANY_TAG = /<[a-zA-Z!/][^>]*>/g

/** 连续空白（含全角空格、换行、制表符）压缩为一个半角空格 */
const WHITESPACE = /[\s\u00a0\u3000]+/g

const NAMED_ENTITIES = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  '#x27': "'",
  mdash: '—',
  ndash: '–',
  hellip: '…',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’'
}

function decodeChar(code, fallback) {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return fallback
  try {
    return String.fromCodePoint(code)
  } catch {
    return fallback
  }
}

function decodeEntities(text) {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    const key = String(entity).toLowerCase()
    if (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key)) {
      return NAMED_ENTITIES[key]
    }
    if (key.startsWith('#x')) return decodeChar(parseInt(key.slice(2), 16), match)
    if (key.startsWith('#')) return decodeChar(parseInt(key.slice(1), 10), match)
    return match
  })
}

/**
 * 把可能含 HTML 的文本转成纯文本：块级标签留空格、去标签、解常见实体、压缩空白。
 * 传入 null / undefined / 非字符串时返回空串。
 */
export function toPlainText(value) {
  if (value == null) return ''
  const spaced = String(value).replace(BLOCK_TAG, ' ')
  const withoutTags = spaced.replace(ANY_TAG, '')
  return decodeEntities(withoutTags).replace(WHITESPACE, ' ').trim()
}

/**
 * 生成列表用的纯文本摘要：先转纯文本，再按长度截断并补省略号。
 *
 * @param {*} value 原始文本（可含 HTML）
 * @param {number} maxLength 最多展示的字符数，默认 120
 */
export function excerpt(value, maxLength = 120) {
  const text = toPlainText(value)
  if (!text) return ''
  const limit = Number(maxLength) > 0 ? Math.floor(Number(maxLength)) : 120
  if (text.length <= limit) return text
  return `${text.slice(0, limit).trimEnd()}…`
}
