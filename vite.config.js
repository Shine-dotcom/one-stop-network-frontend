import { fileURLToPath, URL } from 'node:url'
import os from 'node:os'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

/** 探测本机局域网 IPv4：作为安卓 App 默认后端地址（手机与电脑同网时可直接用） */
function detectLanIp() {
  const ifaces = os.networkInterfaces()
  // 跳过虚拟网卡（VirtualBox / VMware / WSL / Hyper-V），优先真实 WLAN / 以太网
  const isVirtual = (name) =>
    /vEthernet|VirtualBox|VMware|WSL|Hyper-V|Loopback|Docker|TAP|Bluetooth/i.test(name)
  const names = Object.keys(ifaces).sort((a, b) => isVirtual(a) - isVirtual(b))
  for (const name of names) {
    if (isVirtual(name)) continue
    for (const iface of ifaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address
    }
  }
  return ''
}

// 安卓 App 默认服务器地址：优先 VITE_MOBILE_SERVER，其次本机局域网 IP:8080
const lanIp = detectLanIp()
const defaultServer = process.env.VITE_MOBILE_SERVER || (lanIp ? `http://${lanIp}:8080` : '')

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  define: {
    __DEFAULT_SERVER__: JSON.stringify(defaultServer)
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  server: {
    port: 5173,
    open: false,
    // 忽略编辑器/系统生成的临时文件，避免 Windows 下 watch EBUSY 崩溃
    watch: {
      ignored: ['**/*.tmp', '**/*.tmpdir/**', '**/.*.tmpdir/**']
    },
    // 前后端联调：/api 代理到 Spring Boot
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true
      }
    }
  }
})
