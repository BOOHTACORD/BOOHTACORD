import { defineConfig } from '@playwright/test'
import base from './playwright.config'

export default defineConfig({ ...base, testMatch: ['screen_share_sfu.browser.spec.ts', 'screen_share_sfu_fanout.browser.spec.ts', 'screen_share_sfu_republish.browser.spec.ts'], testIgnore: [] })
