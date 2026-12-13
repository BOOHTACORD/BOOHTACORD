# Web presentation measurement for #666

On 12 December 2026 the Web measurement harness was verified on base
cf4e3599255feb8541a8f141e4bc052e741d0a65. Before the fix a two-second
window without any callbacks returned zero long gaps. A test with gaps
before the first callback and after the last callback also failed.
The fixed probe tracks the entire declared measurement interval.

The current Playwright measurement suite passed all six cases in
Chromium, including a real requestVideoFrameCallback on a local canvas
stream followed by an intentional pause. Four nearby Vitest viewport
and metadata tests passed. The existing diagnostic threshold of
500 ms and the per-second FPS percentile retain their definitions.

Run the two native checks from clients/web.

    node node_modules/@playwright/test/cli.js test --config tests/screen_profile/playwright.config.ts baseline/metrics.browser.spec.ts
    node node_modules/vitest/vitest.mjs run --config tests/screen_profile/stage.vitest.config.ts

The observation is browser callback timing from a synthetic source.
The original macOS bottleneck, physical compositor, paired hardware,
performance SLO and codec acceptance remain open under
[#666](https://github.com/BOOHTACORD/BOOHTACORD/issues/666).
