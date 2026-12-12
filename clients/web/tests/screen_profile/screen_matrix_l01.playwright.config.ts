import { defineConfig } from '@playwright/test'
import base from './screen_share_sfu.playwright.config'

// Opt-in only: exact probe matcher for the profile correctness pilot (L01 default, L02 selected
// with SCREEN_MATRIX_PROFILE). The generic browser profile and the screen_share_sfu profile stay
// untouched, and nothing here is wired into hosted workflows.
export default defineConfig({ ...base, testMatch: 'screen_matrix_l01.probe.ts', testIgnore: [] })
