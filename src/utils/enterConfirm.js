/**
 * 全局「回车确认」：当前打开的弹窗存在主操作按钮时，按 Enter 触发它。
 *
 * 规则：
 * - 只在弹窗打开时生效，找不到弹窗不拦截回车（避免影响页面内的普通操作）；
 * - 光标在文本框 / 文本域 / 下拉框 / 可编辑区域里时不接管，保留回车本身的行为
 *   （文本域换行、下拉框选择等）；
 * - 焦点在弹窗自己的按钮（取消、关闭、预设原因等）上时不接管，让按钮的原生回车生效，
 *   避免一次回车同时触发两个动作；
 * - 焦点还停在弹窗背后的页面按钮上时（弹窗刚打开的情况），接管回车并触发弹窗的主操作。
 */

/** 弹窗遮罩 / 对话框容器：覆盖综测、问卷导出、新闻管理等页面里的弹窗。 */
const MODAL_SELECTOR = [
  '.eval__mask',
  '.roster__mask',
  '.apply__mask',
  '.teacher-archive__mask',
  '.manage__mask',
  '.export-dialog',
  '[role="dialog"][aria-modal="true"]'
].join(',')

/** 主操作按钮所在的底部操作区（各页面弹窗命名统一为 xxx__modal-actions / export-dialog__foot）。 */
const FOOTER_SELECTOR = '[class*="modal-actions"], .export-dialog__foot'

function isEditable(el) {
  if (!el) return false
  if (el.isContentEditable) return true
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return Boolean(el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'))
}

function isVisible(el) {
  if (!el || !el.isConnected) return false
  const style = window.getComputedStyle(el)
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false
  const rect = el.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

/** 取元素自身或祖先上声明的 z-index，用于判断哪个弹窗在最上层。 */
function zIndexOf(el) {
  let node = el
  while (node && node !== document.body) {
    const z = Number.parseInt(window.getComputedStyle(node).zIndex, 10)
    if (Number.isFinite(z)) return z
    node = node.parentElement
  }
  return 0
}

/** 当前最上层的可见弹窗：先比 z-index，再按 DOM 顺序取后渲染的那个。 */
function findTopModal() {
  const modals = Array.from(document.querySelectorAll(MODAL_SELECTOR)).filter(isVisible)
  if (!modals.length) return null
  let top = null
  let topZ = -Infinity
  for (const modal of modals) {
    const z = zIndexOf(modal)
    // 同一层级时后渲染的在视觉上更靠上，因此用 >= 取最后一个。
    if (z >= topZ) {
      top = modal
      topZ = z
    }
  }
  return top
}

/** 在弹窗里找主操作按钮：优先显式标记，其次底部操作区的主按钮。 */
function findConfirmButton(modal) {
  const usable = (el) =>
    Boolean(el) && isVisible(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true'
  const explicit = modal.querySelector('[data-enter-confirm]')
  if (usable(explicit)) return explicit
  const footers = modal.querySelectorAll(FOOTER_SELECTOR)
  for (let i = footers.length - 1; i >= 0; i -= 1) {
    const button = footers[i].querySelector('button.btn--primary')
    if (usable(button)) return button
  }
  return null
}

function onKeydown(event) {
  if (event.key !== 'Enter' || event.defaultPrevented || event.isComposing || event.keyCode === 229) return
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return

  const active = document.activeElement
  if (isEditable(event.target) || isEditable(active)) return

  const modal = findTopModal()
  if (!modal) return
  const button = findConfirmButton(modal)
  if (!button) return

  // 焦点在弹窗内的按钮 / 链接上时交给原生回车，免得冲突或重复触发。
  if (active && modal.contains(active) && active.closest('button, a[href], [role="button"], summary')) return

  event.preventDefault()
  button.click()
}

/** 安装全局监听；重复调用不会重复绑定。 */
export function installEnterConfirm() {
  if (window.__enterConfirmInstalled) return
  window.__enterConfirmInstalled = true
  document.addEventListener('keydown', onKeydown)
}
