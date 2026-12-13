import { isNativePlatform } from './platform'

/**
 * 保存/下载 Blob 文件：
 * - 浏览器：创建 object URL 触发下载，统一回收避免长时间占用内存；
 * - 安卓 App：WebView 不支持 <a download>，改为写入应用缓存目录后调起系统分享/保存面板。
 */
export async function saveBlob(blob, filename) {
  if (isNativePlatform()) {
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem')
      const { Share } = await import('@capacitor/share')
      const base64 = await blobToBase64(blob)
      const saved = await Filesystem.writeFile({
        path: filename,
        data: base64,
        directory: Directory.Cache
      })
      await Share.share({
        title: filename,
        text: filename,
        url: saved.uri,
        dialogTitle: '保存或分享文件'
      })
    } catch (e) {
      console.error('原生保存文件失败', e)
    }
    return
  }
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

/** Blob → 纯 base64 字符串（去掉 data:...;base64, 前缀） */
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = String(reader.result || '')
      const idx = result.indexOf(',')
      resolve(idx >= 0 ? result.slice(idx + 1) : result)
    }
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}
