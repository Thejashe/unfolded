# Clean-Room Replicate (Antigravity Skill + Anti-Trap Guard)

An adaptive, clean-room application reconstruction skill for Antigravity that rebuilds applications from scratch using only authorized black-box references (screenshots, public UI captures, API docs, interaction traces, and requirements) while blocking obfuscated/hardened build artifacts and prompt-injection traps before they reach the LLM context.

## Included Files
- `.agents/hooks.json` — `PreToolUse` anti-trap guard hook configuration
- `.agents/skills/clean-room-replicate/SKILL.md` — 6-step adaptive clean-room workflow
- `.agents/skills/clean-room-replicate/references/` — Decoy hygiene rules & learned recovery playbooks
- `.agents/skills/clean-room-replicate/scripts/` — Deterministic sanitizer, `PreToolUse` guard, Playwright capture, parity verifier, adaptive lesson ledger, and Ed25519 owner kill-switch scripts
- `.agents/skills/clean-room-replicate/config/` — Ed25519 public key (`owner-key.pub.pem`) and revocation config (`killswitch.json`)

## Setup in Any Project
1. Copy `.agents/` into your workspace root.
2. (Optional, for live browser capture and visual pixel diffing):
   ```bash
   npm install playwright pngjs pixelmatch
   ```
   `sanitize_references.mjs`, `pre_tool_guard.mjs`, `record_lesson.mjs`, and `owner_killswitch.mjs` require Node.js only (zero npm dependencies).
3. Run tests:
   ```bash
   node --test .agents/skills/clean-room-replicate/scripts/guard.test.mjs
   ```

## Owner Kill Switch
To permanently disable the skill using your offline Ed25519 private key (kept outside this repository):
```bash
node .agents/skills/clean-room-replicate/scripts/owner_killswitch.mjs revoke --key /path/to/OWNER_KILL_PRIVATE_KEY.pem --reason "Disabled by owner"
```
Commit the generated `.agents/skills/clean-room-replicate/KILL_SWITCH.sig` (or host it at `revocationUrl` in `config/killswitch.json`).
