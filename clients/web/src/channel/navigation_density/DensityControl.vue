<script setup lang="ts">
import { injectNavigationDensity } from './preferences'

const preference = injectNavigationDensity()
const choices = [['compact', 'Компактная'], ['regular', 'Обычная']] as const
</script>

<template>
  <section v-if="preference" class="navigation-density" aria-labelledby="interface-title">
    <h2 id="interface-title">Интерфейс</h2>
    <fieldset>
      <legend>Плотность навигации</legend>
      <label v-for="([id, label]) in choices" :key="id">
        <input type="radio" name="navigation-density" :value="id"
          :checked="preference.value.value === id" @change="preference.select(id)">
        {{ label }}
      </label>
    </fieldset>
    <p v-if="preference.unsaved.value" role="status">Браузер не сохраняет настройку. Выбор действует до выхода или перезагрузки.</p>
  </section>
</template>

<style scoped>
.navigation-density { min-width: 0; margin: 20px 0; }
fieldset { display: flex; flex-wrap: wrap; gap: 4px 20px; min-width: 0; border: 0; margin: 12px 0 0; padding: 0; }
legend { color: var(--gc-text-secondary); overflow-wrap: anywhere; }
label { display: flex; align-items: center; gap: 8px; min-height: 44px; cursor: pointer; overflow-wrap: anywhere; }
input { flex: 0 0 18px; width: 18px; height: 18px; margin: 0; accent-color: var(--gc-accent); }
p { color: var(--gc-text-secondary); }
</style>
