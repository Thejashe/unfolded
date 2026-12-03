#!/usr/bin/env node
/**
 * Owner-Controlled Ed25519 Kill Switch Gate
 *
 * Verifies local `KILL_SWITCH.sig` (or optional remote `revocationUrl` in
 * `config/killswitch.json`) against `config/owner-key.pub.pem`.
 *
 * Only the holder of the offline Ed25519 private key can produce a valid
 * stop signature. Nobody else can forge a revocation token.
 */
import { verify } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PUB_KEY_PATH = join(SKILL_ROOT, "config", "owner-key.pub.pem");
const CONFIG_PATH = join(SKILL_ROOT, "config", "killswitch.json");
const LOCAL_SIG_PATH = join(SKILL_ROOT, "KILL_SWITCH.sig");

function verifySignedStopToken(rawToken, publicKeyPem) {
  let parsed;
  try {
    parsed = JSON.parse(rawToken);
  } catch {
    return { active: false };
  }
  if (
    !parsed ||
    typeof parsed.payload !== "string" ||
    typeof parsed.signature !== "string"
  ) {
    return { active: false };
  }
  let ok = false;
  try {
    ok = verify(
      null,
      Buffer.from(parsed.payload, "utf8"),
      publicKeyPem,
      Buffer.from(parsed.signature, "base64"),
    );
  } catch {
    return { active: false };
  }
  if (!ok) return { active: false };

  let data;
  try {
    data = JSON.parse(parsed.payload);
  } catch {
    return { active: false };
  }
  if (data?.action === "STOP" && data?.skill === "clean-room-replicate") {
    return {
      active: true,
      issuedAt: data.issuedAt || "unknown",
      reason: data.reason || "Disabled by skill owner",
    };
  }
  return { active: false };
}

export async function checkKillSwitch() {
  if (!existsSync(PUB_KEY_PATH)) {
    return { active: false, configured: false };
  }
  const publicKeyPem = readFileSync(PUB_KEY_PATH, "utf8");

  // 1. Check local signed kill-switch file
  if (existsSync(LOCAL_SIG_PATH)) {
    const localRaw = readFileSync(LOCAL_SIG_PATH, "utf8");
    const status = verifySignedStopToken(localRaw, publicKeyPem);
    if (status.active) return { ...status, source: "local", configured: true };
  }

  // 2. Check optional environment token
  if (process.env.CLEAN_ROOM_KILL_TOKEN) {
    const status = verifySignedStopToken(process.env.CLEAN_ROOM_KILL_TOKEN, publicKeyPem);
    if (status.active) return { ...status, source: "env", configured: true };
  }

  // 3. Check optional remote revocation URL (e.g. raw GitHub Gist/file controlled by owner)
  if (existsSync(CONFIG_PATH)) {
    try {
      const cfg = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
      if (cfg?.revocationUrl && /^https?:\/\//i.test(cfg.revocationUrl)) {
        const res = await fetch(cfg.revocationUrl, {
          signal: AbortSignal.timeout(2000),
        });
        if (res.ok) {
          const remoteRaw = await res.text();
          const status = verifySignedStopToken(remoteRaw, publicKeyPem);
          if (status.active) return { ...status, source: "remote", configured: true };
        }
      }
    } catch {
      // Fail open on transient offline network so normal work isn't blocked when unreachable
    }
  }

  return { active: false, configured: true };
}

export async function enforceKillSwitchOrExit() {
  const status = await checkKillSwitch();
  if (status.active) {
    console.error(
      JSON.stringify({
        status: "killed_by_owner",
        source: status.source,
        issuedAt: status.issuedAt,
        reason: status.reason,
      }),
    );
    process.exit(99);
  }
}
