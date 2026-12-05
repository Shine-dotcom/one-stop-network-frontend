<script setup>
/**
 * 强制修改初始密码 / 日常修改密码。
 *
 * - 由导入或手动新增创建的账号首次登录后 mustChangePassword=true，布局与路由都会把用户锁在本页；
 * - 修改成功后清除标记，回到登录前想去的页面，并且不能改回初始密码或与账号相同。
 */
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import LIcon from '@/components/LIcon.vue'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const form = reactive({ oldPassword: '', newPassword: '', confirmPassword: '' })
const loading = ref(false)
const error = ref('')
const done = ref(false)

const initialMode = computed(() => userStore.mustChangePassword)
const account = computed(() => userStore.user?.username || '')

const strength = computed(() => {
  const value = form.newPassword
  let score = 0
  if (value.length >= 8) score++
  if (/[A-Za-z]/.test(value) && /\d/.test(value)) score++
  if (/[^A-Za-z0-9]/.test(value)) score++
  return score
})

function validate() {
  if (!form.oldPassword) return '请输入原密码（导入账号为初始密码 123456）'
  if (form.newPassword.length < 8 || form.newPassword.length > 32) return '新密码长度需为 8~32 位'
  if (!/[A-Za-z]/.test(form.newPassword) || !/\d/.test(form.newPassword)) return '新密码需同时包含字母和数字'
  if (account.value && account.value.length >= 4 && form.newPassword.toLowerCase().includes(account.value.toLowerCase())) {
    return '新密码不能包含账号（学号/工号）'
  }
  if (form.newPassword === form.oldPassword) return '新密码不能与原密码相同'
  if (form.newPassword === account.value) return '新密码不能与账号（学号/工号）相同'
  if (form.newPassword !== form.confirmPassword) return '两次输入的新密码不一致'
  return ''
}

async function submit() {
  if (loading.value) return
  const message = validate()
  if (message) {
    error.value = message
    return
  }
  loading.value = true
  error.value = ''
  try {
    await userStore.changePassword({ oldPassword: form.oldPassword, newPassword: form.newPassword })
    done.value = true
    const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/')
      ? route.query.redirect
      : '/home'
    setTimeout(() => router.replace(redirect), 700)
  } catch (e) {
    error.value = e.message || '修改密码失败'
  } finally {
    loading.value = false
  }
}

async function signOut() {
  await userStore.logout()
  router.replace('/login')
}
</script>

<template>
  <div class="pwd">
    <div class="pwd__card card">
      <span class="pwd__icon"><LIcon name="KeyRound" :size="22" /></span>
      <h2>{{ initialMode ? '请修改初始密码' : '修改密码' }}</h2>
      <p class="pwd__sub">
        <template v-if="initialMode">
          账号 <b>{{ account }}</b> 由管理员创建，初始密码为 123456。为避免账号被他人使用，请先设置自己的密码。
        </template>
        <template v-else>定期更换密码可以降低账号被盗风险。</template>
      </p>

      <form class="pwd__form" @submit.prevent="submit">
        <label class="pwd__field">
          <span>原密码</span>
          <input v-model="form.oldPassword" class="input" type="password" autocomplete="current-password" placeholder="初始密码 123456" />
        </label>
        <label class="pwd__field">
          <span>新密码</span>
          <input v-model="form.newPassword" class="input" type="password" autocomplete="new-password" placeholder="8~32 位，需同时含字母和数字" />
        </label>
        <div class="pwd__strength">
          <i v-for="n in 3" :key="n" :class="{ 'is-on': strength >= n }"></i>
        </div>
        <label class="pwd__field">
          <span>确认新密码</span>
          <input v-model="form.confirmPassword" class="input" type="password" autocomplete="new-password" placeholder="再次输入新密码" />
        </label>
        <p v-if="error" class="pwd__error">{{ error }}</p>
        <p v-if="done" class="pwd__ok"><LIcon name="CircleCheck" :size="15" /> 密码已修改，正在进入系统…</p>
        <button class="btn btn--grad pwd__submit" :disabled="loading || done">
          {{ loading ? '提交中…' : '保存新密码' }}
        </button>
      </form>

      <div class="pwd__footer">
        <span class="text-3 text-xs">新密码不能与原密码或账号相同</span>
        <button class="btn btn--ghost btn--sm" type="button" @click="signOut">
          <LIcon name="LogOut" :size="14" /> 退出登录
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pwd {
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: var(--bg);
  padding: 24px;
}
.pwd__card {
  width: min(440px, 100%);
  padding: 32px 30px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: center;
  box-shadow: var(--shadow-md);
}
.pwd__icon {
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border-radius: 14px;
  background: var(--grad);
  color: #fff;
  box-shadow: 0 8px 20px rgba(45, 140, 240, 0.4);
}
.pwd__card h2 {
  font-size: 19px;
}
.pwd__sub {
  font-size: 12.5px;
  color: var(--text-3);
  line-height: 1.6;
  text-align: center;
  margin-bottom: 10px;
}
.pwd__form {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.pwd__field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.pwd__field span {
  font-size: 12px;
  color: var(--text-3);
}
.pwd__strength {
  display: flex;
  gap: 6px;
  margin-top: -4px;
}
.pwd__strength i {
  flex: 1;
  height: 3px;
  border-radius: 999px;
  background: var(--border);
}
.pwd__strength i.is-on {
  background: var(--grad);
}
.pwd__error {
  font-size: 12.5px;
  color: var(--danger);
}
.pwd__ok {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--success);
}
.pwd__submit {
  height: 42px;
  width: 100%;
}
.pwd__footer {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 6px;
}
</style>
