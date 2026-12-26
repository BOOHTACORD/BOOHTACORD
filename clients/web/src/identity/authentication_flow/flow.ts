import { ref } from 'vue'
import { AuthenticationFieldError, login, register, type AuthenticationInput } from '../auth_client'

export function createAuthenticationFlow(transport = { login, register }) {
  const pending = ref(false), error = ref<string | null>(null), notice = ref(''), registered = ref(false)
  const invalidField = ref<keyof AuthenticationInput | null>(null)
  function clearError() {
    invalidField.value = null
    error.value = null
  }
  let active = true, registeredLogin: string | null = null

  function reset(): void {
    if (pending.value) return
    registeredLogin = null
    registered.value = false
    clearError()
    notice.value = ''
  }

  async function submit(mode: 'login' | 'register', source: AuthenticationInput): Promise<boolean> {
    if (!active || pending.value) return false
    const input = { ...source }
    if (registeredLogin !== input.login) reset()
    if (registered.value) notice.value = 'Аккаунт создан. Выполняем вход…'
    pending.value = true
    clearError()
    try {
      if (!/^[A-Za-z0-9_.-]{3,32}$/.test(input.login)) {
        throw new AuthenticationFieldError('login', 'Логин должен содержать от 3 до 32 латинских букв, цифр или знаков _ . -')
      }
      if (!input.password) throw new AuthenticationFieldError('password', 'Введите пароль.')
      if (mode === 'register' && !registered.value) {
        await transport.register(input)
        if (!active) return false
        registeredLogin = input.login
        registered.value = true
        notice.value = 'Аккаунт создан. Выполняем автоматический вход…'
      }
      await transport.login(input)
      if (!active) return false
      notice.value = registered.value ? 'Аккаунт создан. Вы вошли автоматически.' : 'Вход выполнен.'
      return true
    } catch (cause) {
      if (active) {
        if (cause instanceof AuthenticationFieldError) invalidField.value = cause.field
        const message = cause instanceof Error ? cause.message : 'Не удалось выполнить вход.'
        error.value = input.password ? message.split(input.password).join('[скрыто]') : message
        if (registered.value) notice.value = 'Аккаунт создан. Автоматический вход не выполнен. Нажмите «Войти», чтобы повторить только вход.'
      }
      return false
    } finally { input.password = ''; if (active) pending.value = false }
  }

  return { pending, invalidField, clearError, error, notice, registered, submit, reset, dispose: () => { active = false } }
}
