<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'

import { createPasswordResetForm } from './password_reset_form'
import { usePasswordResetResultFocus } from './password_reset_result_focus'

const props = defineProps<{ validLink: boolean; complete: (password: string) => Promise<void> }>()
const emit = defineEmits<{ invalidLink: []; returnToLogin: [] }>()
const { password, confirmation, pending, completed, unusable, invalidField, clearError, error, submit } = createPasswordResetForm(
  (value) => props.complete(value),
  () => emit('invalidLink'),
)
const passwordInput = ref<HTMLInputElement | null>(null)
const confirmationInput = ref<HTMLInputElement | null>(null)
async function validateAndSubmit() {
  await submit()
  if (!invalidField.value) return
  await nextTick()
  const input = invalidField.value === 'password' ? passwordInput : confirmationInput
  input.value?.focus()
}
const showPasswords = ref(false)
const resultMessage = ref<HTMLElement | null>(null)
usePasswordResetResultFocus(computed(() => completed.value || unusable.value || !props.validLink), resultMessage)
</script>

<template>
  <main class="authentication-page" aria-labelledby="password-reset-title">
    <section class="authentication-card">
      <p class="eyebrow">Безопасность аккаунта</p>
      <h1 id="password-reset-title">Новый пароль</h1>
      <p v-if="completed" ref="resultMessage" class="authentication-intro" role="status" tabindex="-1">Пароль изменён. Войдите в аккаунт с новым паролем.</p>
      <p v-else-if="!validLink || unusable" ref="resultMessage" class="authentication-error" role="alert" tabindex="-1">{{ error ?? 'Ссылка недействительна или срок её действия истёк. Попросите администратора выдать новую ссылку.' }}</p>
      <form v-else class="authentication-form" novalidate @submit.prevent="validateAndSubmit" @input="clearError">
        <div class="authentication-field">
          <label for="password-reset-password">Новый пароль</label>
          <span class="authentication-password-control">
            <input id="password-reset-password" v-model="password" ref="passwordInput" :type="showPasswords ? 'text' : 'password'" autocomplete="new-password" required :disabled="pending" :aria-invalid="invalidField === 'password'" :aria-describedby="invalidField === 'password' ? 'password-reset-length-hint password-reset-error' : 'password-reset-length-hint'">
            <button class="authentication-password-toggle" type="button" :disabled="pending" :aria-label="showPasswords ? 'Скрыть пароли' : 'Показать пароли'" :aria-pressed="showPasswords" @click="showPasswords = !showPasswords"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" /></svg></button>
          </span>
        </div>
        <div class="authentication-field">
          <label for="password-reset-confirmation">Повторите пароль</label>
          <span class="authentication-password-control">
            <input id="password-reset-confirmation" v-model="confirmation" ref="confirmationInput" :type="showPasswords ? 'text' : 'password'" autocomplete="new-password" required :disabled="pending" :aria-invalid="invalidField === 'confirmation'" :aria-describedby="invalidField === 'confirmation' ? 'password-reset-error' : undefined">
          </span>
        </div>
        <p id="password-reset-length-hint" class="authentication-hint">От 12 до 128 символов.</p>
        <p v-if="error" id="password-reset-error" class="authentication-error" tabindex="-1" :role="invalidField ? undefined : 'alert'">{{ error }}</p>
        <button class="authentication-submit" type="submit" :disabled="pending">{{ pending ? 'Меняем пароль…' : 'Изменить пароль' }}</button>
      </form>
      <button v-if="completed || !validLink || unusable" class="authentication-submit" type="button" @click="emit('returnToLogin')">Перейти ко входу</button>
    </section>
  </main>
</template>
