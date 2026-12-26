<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

import GuildName from '../guild/profile/GuildName.vue'
import { guildProfile } from '../guild/profile/state'
import { createAuthenticationFlow } from './authentication_flow/flow'
import { generateSecurePassword } from './password_generator'
import PasswordGenerationActions from './password_generation/PasswordGenerationActions.vue'

const props = withDefaults(defineProps<{ focusLoginOnMount?: boolean }>(), { focusLoginOnMount: false })
const guildName = guildProfile.name
const emit = defineEmits<{ authenticated: [] }>()
const mode = ref<'login' | 'register'>('login')
const loginValue = ref('')
const loginInput = ref<HTMLInputElement | null>(null)
const password = ref('')
const flow = createAuthenticationFlow()
const { pending, error, invalidField, notice, registered } = flow
const creating = computed(() => mode.value === 'register' && !registered.value)
const showRecoveryHelp = ref(false)
const showPassword = ref(false)
const passwordInput = ref<HTMLInputElement | null>(null)
const passwordStatus = ref('')
const confirmGeneration = ref(false)

onMounted(() => { if (props.focusLoginOnMount) loginInput.value?.focus() })

function chooseMode(nextMode: 'login' | 'register'): void {
  if (pending.value || mode.value === nextMode) return
  mode.value = nextMode
  flow.reset()
  clearPassword()
}

function clearPassword(): void {
  password.value = ''
  if (passwordInput.value) passwordInput.value.value = ''
  showPassword.value = false
  confirmGeneration.value = false
  passwordStatus.value = ''
}

function requestPasswordGeneration(): void {
  if (password.value) { confirmGeneration.value = true; return }
  generatePassword()
}

function generatePassword(): void {
  flow.clearError()
  try { password.value = generateSecurePassword() }
  catch { error.value = 'Не удалось безопасно сгенерировать пароль. Попробуйте ещё раз или введите его вручную.'; return }
  showPassword.value = true
  confirmGeneration.value = false
  error.value = null
  passwordStatus.value = 'Надёжный пароль сгенерирован'
  void nextTick(() => passwordInput.value?.focus())
}

async function submit(): Promise<void> {
  if (await flow.submit(mode.value, { login: loginValue.value, password: password.value })) {
    clearPassword()
    emit('authenticated')
  } else if (invalidField.value) {
    await nextTick()
    const field = invalidField.value === 'login' ? loginInput : passwordInput
    field.value?.focus()
  }
}

onBeforeUnmount(() => { flow.dispose(); clearPassword() })
</script>

<template>
  <main class="authentication-page" aria-labelledby="authentication-title">
    <section class="authentication-card">
      <div class="authentication-brand"><img src="/brand.png" alt=""><p class="eyebrow"><GuildName /></p></div>
      <h1 id="authentication-title">{{ registered ? 'Аккаунт создан' : creating ? 'Создать аккаунт' : 'Вход' }}</h1>
      <p class="authentication-intro">{{ creating ? 'Создайте аккаунт в' : 'Войдите в' }} «{{ guildName }}».</p>

      <form class="authentication-form" novalidate @submit.prevent="submit">
        <label class="authentication-field">
          Логин
          <input v-model="loginValue" ref="loginInput" @input="flow.reset()" :disabled="pending" autocomplete="username" maxlength="32" minlength="3" pattern="[A-Za-z0-9_.-]{3,32}" required :aria-describedby="invalidField === 'login' ? 'authentication-error' : undefined" :aria-invalid="invalidField === 'login'">
        </label>
        <div class="authentication-field">
          <label for="authentication-password">Пароль</label>
          <span class="authentication-password-control"><input id="authentication-password" ref="passwordInput" v-model="password" :readonly="pending" @input="flow.clearError(); passwordStatus = ''; confirmGeneration = false" :autocomplete="creating ? 'new-password' : 'current-password'" required :type="showPassword ? 'text' : 'password'" :aria-describedby="invalidField === 'password' ? 'authentication-error' : undefined" :aria-invalid="invalidField === 'password'"><button class="authentication-password-toggle" type="button" :disabled="pending" :aria-label="showPassword ? 'Скрыть пароль' : 'Показать пароль'" :aria-pressed="showPassword" @click="showPassword = !showPassword"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" /></svg></button></span>
          <PasswordGenerationActions v-if="creating" :pending="pending" :confirm="confirmGeneration" @generate="requestPasswordGeneration" @replace="generatePassword" @keep="confirmGeneration = false" />
        </div>
        <p v-if="creating" class="authentication-hint">Логин: 3–32 символа A–Z, 0–9, `_`, `.`, `-`. Пароль — от 12 до 128 символов.</p>
        <p class="authentication-password-status" role="status" aria-live="polite" aria-atomic="true">{{ passwordStatus }}</p>
        <p v-if="error && invalidField" id="authentication-error" class="authentication-error">{{ error }}</p>
        <p v-else-if="error" id="authentication-error" class="authentication-error" tabindex="-1" role="alert">{{ error }}</p>
        <p v-if="notice" class="authentication-hint" role="status" aria-live="polite">{{ notice }}</p>
        <button class="authentication-submit" :disabled="pending" type="submit">
          {{ creating ? (pending ? 'Создаём аккаунт…' : 'Создать аккаунт') : (pending ? 'Входим…' : 'Войти') }}
        </button>
      </form>
      <aside class="authentication-account-help" aria-label="Восстановление доступа и регистрация">
        <p class="authentication-recovery-title">Не получается войти?</p>
        <button class="authentication-recovery-toggle" type="button" :aria-expanded="showRecoveryHelp" @click="showRecoveryHelp = !showRecoveryHelp">Как восстановить доступ</button>
        <p v-if="showRecoveryHelp" class="authentication-recovery-details">Попросите администратора гильдии выдать ссылку восстановления.</p>
        <div class="authentication-registration-footer"><p class="authentication-registration-note">Регистрация открыта.</p><button class="authentication-mode-toggle" type="button" :disabled="pending" @click="chooseMode(mode === 'login' ? 'register' : 'login')">{{ mode === 'login' ? 'Создать аккаунт' : 'Уже есть аккаунт? Войти' }}</button></div>
      </aside>
    </section>
  </main>
</template>
