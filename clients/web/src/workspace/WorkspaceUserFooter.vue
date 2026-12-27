<script setup lang="ts">
import { avatarInitials } from '../design/avatar_initials'
import { avatarBackground, avatarForeground } from '../design/avatar_color'
import { sections, useSettingsMenu, type Destination } from '../shared/personal_settings/menu'
const props = defineProps<{ lastSetting?: Destination; role: 'MEMBER' | 'ADMINISTRATOR'; displayName?: string; avatarURL?: string; accountID?: string; online?: boolean; supportOpening?: boolean }>()
const emit = defineEmits<{ openSettings: [target: Destination]; openProfile: []; openSupport: [] }>()
const settingsMenu = useSettingsMenu(() => props.lastSetting ?? 'profile', id => emit('openSettings', id))
const { trigger, menu, expanded, index } = settingsMenu
</script>

<template>
  <footer class="user-footer">
    <button class="user-footer-profile" type="button" aria-label="Открыть настройки профиля" @click="emit('openProfile')">
      <span class="user-footer-identity">
      <img v-if="avatarURL" class="user-footer-avatar" :src="avatarURL" alt="">
      <span v-else class="user-footer-avatar" :style="{ backgroundColor: avatarBackground(accountID ?? displayName ?? 'Вы'), color: avatarForeground(accountID ?? displayName ?? 'Вы') }" aria-hidden="true">{{ avatarInitials(displayName, 'В') }}</span>
      <span v-if="online" class="user-footer-presence" role="img" aria-label="В сети" />
      </span>
      <span class="username"><span class="user-footer-name">{{ displayName || 'Профиль' }}</span><small>{{ role === 'ADMINISTRATOR' ? 'Администратор' : 'Участник' }}</small></span>
    </button>
    <button class="user-footer-settings user-footer-help" type="button" aria-label="Помощь и обратная связь" title="Помощь и обратная связь" :disabled="supportOpening" :aria-busy="supportOpening || undefined" @click="emit('openSupport')">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .5c0 2-2.5 2-2.5 4M12 17h.01"/></svg>
    </button>
    <button class="user-footer-settings" type="button" aria-label="Личные настройки" title="Личные настройки"
      ref="trigger" aria-haspopup="menu" :aria-expanded="expanded" :aria-controls="expanded ? 'personal-settings-menu' : undefined"
      @click="settingsMenu.toggle" @keydown.down.prevent="settingsMenu.move(0)" @keydown.up.prevent="settingsMenu.move(-1)">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33h-.07a1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.08a1.65 1.65 0 0 0-1-1.51h-.07a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82v-.07a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.08a1.65 1.65 0 0 0 1.51-1v-.07a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.07a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.08a1.65 1.65 0 0 0 1 1.51h.07a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.07a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.08a1.65 1.65 0 0 0-1.51 1z" /></svg>
    </button>
    <div v-if="expanded" id="personal-settings-menu" ref="menu" class="personal-settings-menu"
      role="menu" aria-label="Личные настройки" @keydown="settingsMenu.keys">
      <button v-for="([id, label], i) in sections" :key="id" type="button" role="menuitem"
        :tabindex="index === i ? 0 : -1" :aria-current="id === lastSetting ? 'true' : undefined"
        @focus="index = i" @click="settingsMenu.choose(id)">{{ label }}</button>
    </div>
  </footer>
</template>

<style scoped>
.user-footer-help {width:44px;height:44px;flex:0 0 44px;}
.user-footer { position: relative; }
.personal-settings-menu {
  position: absolute;
  z-index: calc(var(--gc-z-drawer) + 2);
  inset: auto 8px calc(100% + 4px) 8px;
  max-height: calc(100dvh - 120px);
  overflow: auto;
  padding: 6px;
  border: 1px solid var(--gc-border-control);
  border-radius: var(--gc-radius-md);
  box-shadow: var(--gc-shadow-popup);
  background: var(--gc-surface-raised);
}
.personal-settings-menu button {
  display: block;
  width: 100%;
  min-height: 44px;
  border: 0;
  border-radius: var(--gc-radius-sm);
  padding: 8px 12px;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
  color: var(--gc-text-primary);
  background: transparent;
  cursor: pointer;
}
.personal-settings-menu button[aria-current] { background: var(--gc-surface-selected); }
.personal-settings-menu button:hover { background: var(--gc-surface-hover); }
.personal-settings-menu button:focus-visible { outline: 2px solid var(--gc-focus); outline-offset: -2px; }
</style>
