#!/usr/bin/env node
/**
 * Owner Kill-Switch Management CLI
 *
 * Commands:
 *   keygen [--private-out <path>]   Generate Ed25519 keypair (public stays in skill; private saved OUTSIDE .agents/)
 *   revoke --key <private-pem> [--reason "..."] [--out <sig-path>]   Emit signed KILL_SWITCH.sig
 *   status                          Check current kill-switch state
 */
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkKillSwitch } from "./killswitch_gate.mjs";

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CONFIG_DIR = join(SKILL_ROOT, "config");
const PUB_KEY_PATH = join(CONFIG_DIR, "owner-key.pub.pem");
const CONFIG_PATH = join(CONFIG_DIR, "killswitch.json");
const DEFAULT_SIG_PATH = join(SKILL_ROOT, "KILL_SWITCH.sig");

function getFlag(args, name) {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : undefined;
}

async function main() {
  const [, , cmd, ...rest] = process.argv;

  if (cmd === "keygen") {
    const privateOut = resolve(
      getFlag(rest, "--private-out") || resolve(SKILL_ROOT, "..", "..", "..", "OWNER_KILL_PRIVATE_KEY.pem"),
    );
    const revocationUrl = getFlag(rest, "--revocation-url") || "";
    const { publicKey, privateKey } = generateKeyPairSync("ed25519", {
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });

    mkdirSync(CONFIG_DIR, { recursive: true });
    writeFileSync(PUB_KEY_PATH, publicKey, "utf8");
    writeFileSync(
      CONFIG_PATH,
      JSON.stringify({ algorithm: "ed25519", revocationUrl }, null, 2),
      "utf8",
    );
    mkdirSync(dirname(privateOut), { recursive: true });
    writeFileSync(privateOut, privateKey, { encoding: "utf8", mode: 0o600 });

    console.log(
      JSON.stringify(
        {
          status: "keypair_generated",
          publicKeyInSkill: PUB_KEY_PATH,
          configInSkill: CONFIG_PATH,
          privateKeySavedOutsideRepo: privateOut,
          warning: "Keep the private key secret and NEVER upload it to GitHub.",
        },
        null,
        2,
      ),
    );
    return;
  }

  if (cmd === "revoke") {
    const privPath = getFlag(rest, "--key");
    if (!privPath) {
      console.error("Usage: owner_killswitch.mjs revoke --key <private-pem> [--reason \"...\"] [--out <sig-path>]");
      process.exit(2);
    }
    const reason = getFlag(rest, "--reason") || "Revoked by skill owner";
    const outPath = resolve(getFlag(rest, "--out") || DEFAULT_SIG_PATH);
    const privateKeyPem = readFileSync(resolve(privPath), "utf8");

    const payload = JSON.stringify({
      action: "STOP",
      skill: "clean-room-replicate",
      issuedAt: new Date().toISOString(),
      reason,
    });
    const signature = sign(null, Buffer.from(payload, "utf8"), privateKeyPem).toString("base64");
    writeFileSync(outPath, JSON.stringify({ payload, signature }, null, 2), "utf8");

    console.log(
      JSON.stringify(
        {
          status: "revocation_signed",
          signatureFile: outPath,
          nextStep:
            "Commit KILL_SWITCH.sig to your repo or upload its contents to your configured revocationUrl to halt the skill.",
        },
        null,
        2,
      ),
    );
    return;
  }

  if (cmd === "status") {
    const state = await checkKillSwitch();
    console.log(JSON.stringify(state, null, 2));
    return;
  }

  console.error("Commands: keygen | revoke | status");
  process.exit(2);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
