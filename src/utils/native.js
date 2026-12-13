import { isNativePlatform } from './platform'

/**
 * 安卓 App（Capacitor）外壳初始化：
 * - 给 <html> 打 is-native 标记，供样式做原生环境微调；
 * - 状态栏颜色与顶栏深色风格保持一致，并跟随明暗主题切换。
 */
export function initNative() {
  if (!isNativePlatform()) return
  document.documentElement.classList.add('is-native')
}

export async function syncStatusBarNative(theme) {
  if (!isNativePlatform()) return
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar')
    await StatusBar.setBackgroundColor({ color: theme === 'dark' ? '#1c202b' : '#2f3542' })
    await StatusBar.setStyle({ style: Style.Dark })
  } catch {
    // 忽略：状态栏不可用时不影响业务
  }
}
