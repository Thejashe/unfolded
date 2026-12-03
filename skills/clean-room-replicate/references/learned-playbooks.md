# Learned Clean-Room Recovery Playbooks

Automatically appended clean-room solutions verified during application reconstruction.

## lesson-1: [capture] Playwright page.goto hangs on networkidle when background or decoy fetches stay open
- **Verified Fix:** Navigate with waitUntil: 'domcontentloaded' followed by a bounded waitForLoadState('networkidle', { timeout: 2500 }) fallback.
- **Recorded:** 2026-12-03T16:05:43.811Z
