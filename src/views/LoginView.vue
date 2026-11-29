<script setup>
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import LIcon from '@/components/LIcon.vue'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const form = reactive({ username: 'superadmin', password: '123456' })
const loading = ref(false)
const error = ref('')

const demoAccounts = [
  { username: 'superadmin', label: '超级管理员', desc: '全部权限 + 三级审核' },
  { username: 'admin', label: '普通管理员', desc: '发布/删除/第二级审核' },
  { username: 'student', label: '学生', desc: '草稿/提交/第三级审核' }
]

const fill = (account) => {
  form.username = account.username
  form.password = '123456'
  error.value = ''
}

const submit = async () => {
  if (!form.username || !form.password) {
    error.value = '请输入账号和密码'
    return
  }
  loading.value = true
  error.value = ''
  try {
    await userStore.login(form.username.trim(), form.password)
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/home'
    router.replace(redirect)
  } catch (e) {
    error.value = e.message || '登录失败'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="login">
    <div class="login__card card">
      <span class="login__logo">
        <svg viewBox="0 0 32 32" width="26" height="26">
          <path d="M6 23c4-12 16-12 20 0" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" />
          <circle cx="16" cy="10.5" r="3.2" fill="#fff" />
        </svg>
      </span>
      <h2>一站式学生社区</h2>
      <p class="login__sub">统一身份认证登录</p>

      <form class="login__form" @submit.prevent="submit">
        <label class="login__field">
          <LIcon name="UserRound" :size="16" />
          <input v-model="form.username" class="input" placeholder="账号" autocomplete="username" />
        </label>
        <label class="login__field">
          <LIcon name="Lock" :size="16" />
          <input
            v-model="form.password"
            class="input"
            type="password"
            placeholder="密码"
            autocomplete="current-password"
          />
        </label>
        <p v-if="error" class="login__error">{{ error }}</p>
        <button class="btn btn--grad login__submit" :disabled="loading">
          <LIcon name="LogOut" style="transform: rotate(180deg)" />
          {{ loading ? '登录中…' : '登录' }}
        </button>
      </form>

      <div class="login__accounts">
        <p class="login__tip">演示账号（密码均为 123456，点击填入）</p>
        <button
          v-for="account in demoAccounts"
          :key="account.username"
          type="button"
          class="login__account"
          @click="fill(account)"
        >
          <b>{{ account.label }}</b>
          <span>{{ account.username }}</span>
          <small>{{ account.desc }}</small>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login {
  min-height: 100vh;
  display: grid;
  place-items: center;
  background:
    radial-gradient(700px 340px at 15% 0%, rgba(99, 102, 241, 0.14), transparent),
    radial-gradient(600px 320px at 90% 100%, rgba(192, 132, 252, 0.12), transparent),
    var(--bg);
  padding: 24px;
}

.login__card {
  width: min(420px, 100%);
  padding: 36px 34px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  box-shadow: var(--shadow-md);
}

.login__logo {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 16px;
  background: var(--grad);
  margin-bottom: 10px;
  box-shadow: 0 8px 20px rgba(99, 102, 241, 0.4);
}

.login__card h2 {
  font-size: 20px;
}

.login__sub {
  font-size: 12.5px;
  color: var(--text-3);
  margin-bottom: 18px;
}

.login__form {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.login__field {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 12px;
  height: 42px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--panel-soft);
  color: var(--text-3);
}

.login__field .input {
  border: none;
  background: transparent;
  flex: 1;
  height: 100%;
  box-shadow: none !important;
}

.login__error {
  font-size: 12.5px;
  color: var(--danger);
  text-align: center;
}

.login__submit {
  height: 42px;
  margin-top: 6px;
  width: 100%;
}

.login__accounts {
  width: 100%;
  margin-top: 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.login__tip {
  font-size: 12px;
  color: var(--text-3);
  text-align: center;
}

.login__account {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--panel-soft);
  color: var(--text-2);
  cursor: pointer;
  font-family: inherit;
  text-align: left;
}

.login__account:hover {
  border-color: var(--primary-soft-2);
  background: var(--primary-soft);
}

.login__account b {
  color: var(--text-1);
  font-size: 13px;
}

.login__account span {
  font-size: 12.5px;
  color: var(--primary);
}

.login__account small {
  font-size: 11.5px;
  color: var(--text-3);
}
</style>
