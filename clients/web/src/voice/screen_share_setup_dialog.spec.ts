import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'

import ScreenShareSetupDialog from './ScreenShareSetupDialog.vue'
import ScreenDiagnosticsPanel from './ScreenDiagnosticsPanel.vue'
import { normalizeScreenQualitySelection, selectScreenQualityMode, selectScreenQualityResolution } from './screen_share_quality_selection'

describe('screen-share setup dialog', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers motion/text scenarios and ceiling choices before browser capture', async () => {
    const html = await renderToString(createSSRApp(ScreenShareSetupDialog, {
      initialProfile: 'P1080_30',
    }))

    expect(html).toContain('Демонстрация экрана')
    expect(html).toContain('Плавность')
    expect(html).toContain('Игры и видео')
    expect(html).toContain('Чёткость текста')
    expect(html).toContain('Документы и код')
    expect(html).toContain('Максимальное разрешение')
    expect(html).toContain('Частота кадров')
    expect(html).not.toContain('Рекомендуемый профиль')
    expect(html).toContain('Профиль задаёт цель; фактическое качество зависит')
    expect(html).toContain('Текущий выбор: 1080p · 30 FPS')
    expect(html).toContain('<section class="screen-share-quality__settings" aria-labelledby="screen-share-quality-settings-title">')
    expect(html).toContain('<h4 id="screen-share-quality-settings-title">Качество изображения</h4>')
    expect(html).toContain('720p')
    expect(html).toContain('1080p')
    expect(html).toContain('1440p')
    expect(html).toContain('15 FPS')
    expect(html).toContain('30 FPS')
    expect(html).toContain('<span>60 FPS</span>')
    expect([...html.matchAll(/<span>(\d{3,4}p)<\/span>/g)].map((match) => match[1]))
      .toEqual(['720p', '1080p', '1440p'])
    expect([...html.matchAll(/<span>(15|30|60) FPS<\/span>/g)].map((match) => match[1]))
      .toEqual(['15', '30', '60'])
    expect(html).toContain('Источник выберете в окне браузера')
    expect(html).toContain('Суммарный лимит двух слоёв')
    expect(html).toContain('не гарантированный сетевой расход')
    expect(html).toContain('Начать трансляцию')
  })

  it('keeps content intent independent of all existing FPS choices', async () => {
    const html = await renderToString(createSSRApp(ScreenShareSetupDialog, { initialProfile: 'P1080_60' }))
    expect(html).toContain('<legend>Частота кадров</legend>')
    expect(html).not.toContain('screen-share-quality__single-value')
    expect(html).toContain('Игры и видео')
    expect(html).toContain('Документы и код')
    expect(html).toMatch(/<input[^>]*name="screen-share-resolution" value="1440"[^>]*>/)
    expect(html).not.toMatch(/<input[^>]*disabled[^>]*value="1440"[^>]*>/)
    expect(html).toContain('Для 1440p доступно до 30 FPS; сценарий выбирается отдельно.')
  })

  it('preserves intent while enforcing the existing 1440p FPS ceiling', () => {
    const motion = { mode: 'motion' as const, resolution: 1080 as const, frameRate: 60 as const }
    expect(selectScreenQualityResolution(motion, 1440)).toEqual({ mode: 'motion', resolution: 1440, frameRate: 30 })
    expect(selectScreenQualityMode({ ...motion, resolution: 1440 }, 'motion')).toEqual({ mode: 'motion', resolution: 1440, frameRate: 30 })
    expect(selectScreenQualityMode(motion, 'text')).toEqual({ mode: 'text', resolution: 1080, frameRate: 60 })
    expect(normalizeScreenQualitySelection({ mode: 'motion', resolution: 1440, frameRate: 60 }))
      .toEqual({ mode: 'motion', resolution: 1440, frameRate: 30 })
  })

  it('opens the same dialog from nearby controls and the viewer quality action', () => {
    const workspace = readFileSync(new URL('../workspace/WorkspaceApp.vue', import.meta.url), 'utf8')
    const pane = readFileSync(new URL('../conversation/ConversationPane.vue', import.meta.url), 'utf8')

    expect(workspace).toContain('<ScreenShareSetupDialog')
    expect(workspace).toContain('@start-screen="openScreenShareSetup"')
    expect(workspace).toContain('@start="confirmScreenShare"')
    const dock = readFileSync(new URL('./VoiceDock.vue', import.meta.url), 'utf8')
    const main = readFileSync(new URL('../workspace/WorkspaceMain.vue', import.meta.url), 'utf8')
    expect(workspace).toContain('<template #voiceControls>')
    expect(workspace).toContain(':start-screen="openScreenShareSetup"')
    expect(main).toContain('<template #controls><slot name="voiceControls" /></template>')
    expect(main).toContain('@start-screen="startScreen"')
    expect(dock).toContain('@start-screen="emit(\'startScreen\')"')
    expect(pane).not.toContain('<VoiceRoomControls')
    expect(pane).toContain('@change-quality="emit(\'startScreen\', screenProfile ?? selectedScreenProfile)"')
    expect(pane).not.toContain('Целевой профиль<select')
  })

  it('normalizes a saved 1440p60 profile without inventing a text scenario', async () => {
    const html = await renderToString(createSSRApp(ScreenShareSetupDialog, {
      initialProfile: 'P1440_60',
    }))

    expect(html).toMatch(/<input[^>]*checked[^>]*name="screen-share-resolution" value="1440"[^>]*>/)
    expect(html).toMatch(/<input[^>]*checked[^>]*name="screen-share-mode" value="motion"[^>]*>/)
    expect(html).toMatch(/<input[^>]*checked[^>]*name="screen-share-frame-rate" value="30"[^>]*>/)
    expect(html).toContain('Текущий выбор: 1440p · 30 FPS')
    expect(html).toContain('Этот браузер не поддерживает показ экрана')
  })

  it('shows the current stream quality editor only for an updating sender', async () => {
    const html = await renderToString(createSSRApp(ScreenShareSetupDialog, { initialProfile: 'P1440_60', updating: true }))
    expect(html).toMatch(/<section class="screen-share-quality" aria-labelledby="screen-share-quality-title">/)
    expect(html).toMatch(/<h3[^>]*id="screen-share-quality-title"/)
    expect(html).toContain('Качество трансляции')
    expect(html).toContain('Изменения применятся к текущему показу.')
    expect(html).toContain('При ухудшении сети качество может временно снижаться.')
    expect(html).toContain('<summary>Возможности и ограничения источника</summary>')
    expect(html).toContain('<section class="screen-share-quality__settings" aria-labelledby="screen-share-quality-settings-title">')
    expect(html).toContain('Применить')
    expect(html).not.toContain('Источник выберете в окне браузера')
  })

  it('labels pre-picker support separately from tracks actually received after selection', async () => {
    const setup = await renderToString(createSSRApp(ScreenShareSetupDialog, { initialProfile: 'P1080_30' }))
    expect(setup).toContain('Поддержка до выбора источника')
    expect(setup).toContain('<summary>Возможности и ограничения источника</summary>')
    expect(setup).toContain('Звук определяется после выбора источника')
    expect(setup).toContain('выбранный источник может не передать аудио')
    expect(setup).not.toContain('игровой звук поддерживается')

    const diagnostics = await renderToString(createSSRApp(ScreenDiagnosticsPanel, {
      profile: 'P1080_30',
      diagnostics: { audioTrack: 'ABSENT', connectionQuality: 'GOOD', measured: null, source: 'ACTIVE' },
    }))
    expect(diagnostics).toContain('Фактически полученные дорожки')
    expect(diagnostics).toContain('Видео: есть')
    expect(diagnostics).toContain('Аудио: нет')
    expect(diagnostics).toContain('Голос остаётся доступен без аудиодорожки экрана')
  })

  // #965 U18 B packet 6: the Web capture plan always requests audio, so the setup disclosure
  // states that request as its own fact and never claims the audio is granted; the grant stays a
  // post-selection observation. No checkbox is fabricated on the Web setup surface.
  it('states the requested screen audio without claiming it is granted', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/152.0', mediaDevices: { getDisplayMedia: vi.fn() } })
    const html = await renderToString(createSSRApp(ScreenShareSetupDialog, { initialProfile: 'P1080_30' }))
    expect(html).toContain('Запрашивается при захвате; передаётся ли он, зависит от источника и браузера')
    expect(html).toContain('Звук определяется после выбора источника')
    expect(html).toContain('выбранный источник может не передать аудио')
    expect(html).not.toContain('<dd>Неизвестно</dd>')
    expect(html).not.toContain('type="checkbox"')

    vi.unstubAllGlobals()
    const blocked = await renderToString(createSSRApp(ScreenShareSetupDialog, { initialProfile: 'P1080_30' }))
    expect(blocked).toContain('<dd>Неизвестно</dd>')
    expect(blocked).not.toContain('Запрашивается при захвате')
  })

  it('keeps the dialog styling on shared tokens and adapts quality rows on mobile', () => {
    const styles = readFileSync(new URL('../design/screen_share_setup.css', import.meta.url), 'utf8')
    const imports = readFileSync(new URL('../style.css', import.meta.url), 'utf8')

    expect(imports).toContain("@import './design/screen_share_setup.css';")
    expect(styles).toContain('width: min(560px, calc(100vw - 40px))')
    expect(styles).toContain('var(--gc-sidebar)')
    expect(styles).toContain('@media (max-width: 600px)')
    expect(styles).toContain('grid-template-columns: minmax(0, 1fr)')
    expect(styles).toContain('.screen-share-quality__scenario-title {')
    expect(styles).toContain('white-space: normal;')
    expect(styles).toContain('.screen-share-quality__single-value {')
    expect(styles).toContain('.screen-share-quality__segments { display: grid;')
    expect(styles).toContain('box-shadow: inset 0 0 0 1px var(--gc-accent-text);')
    const updating = readFileSync(new URL('../design/design_v2_screen_quality.css', import.meta.url), 'utf8')
    expect(updating).toContain('.screen-share-setup-dialog--updating::backdrop { background: var(--gc-overlay); backdrop-filter: none; }')
    expect(updating).toContain('background: var(--gc-surface)')
    expect(updating).toContain('background: var(--gc-accent)')
    expect(updating).toContain('background: var(--gc-sidebar)')
    expect(updating).toContain('font-weight: 600; letter-spacing: -.2px')
    expect(updating).toContain('font-weight: 500;')
    expect(updating).toContain('.screen-share-setup-dialog--updating .screen-share-setup__footer button { min-height: 44px; flex: 1; }')
    expect(updating).toContain('.screen-share-setup-dialog--updating .screen-share-setup__footer button { min-height: 36px; padding: 0 14px; font-size: 0.875rem; font-weight: 500; }')
    expect(updating).toContain('.screen-share-setup-dialog--updating .screen-share-setup__close svg { width: 20px; height: 20px; stroke-width: 1.8; }')
    expect(updating).toContain('.screen-share-setup-dialog--updating .screen-share-setup__header { position: relative;')
    expect(updating).toContain('.screen-share-setup-dialog--updating .screen-share-setup__close { position: absolute; top: 24px; right: 24px; width: 36px; height: 36px; }')
    expect(updating).toContain('.screen-share-setup-dialog--updating .screen-share-setup__close { top: 26px; right: 20px; width: 44px; height: 44px; }')
  })
})
