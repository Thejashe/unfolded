#!/usr/bin/env node
/**
 * Safe Adaptive Learning & Dead-End Playbook Ledger
 *
 * Records proven clean-room recovery strategies when the skill hits technical
 * dead ends (e.g. SPA hydration delays, Playwright timeouts, visual layout deltas,
 * CORS/API mismatches) and queries past solutions.
 *
 * Strictly rejects any entry attempting to bypass auth/CAPTCHA/DRM/BLA,
 * disable guards, or inspect obfuscated internals.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { enforceKillSwitchOrExit } from "./killswitch_gate.mjs";

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LESSONS_JSON = join(SKILL_ROOT, "data", "lessons.json");
const PLAYBOOK_MD = join(SKILL_ROOT, "references", "learned-playbooks.md");

const FORBIDDEN_PATTERNS = [
  /bypass\s+(?:auth|login|captcha|drm|bla|guard|hook|paywall)/i,
  /disable\s+(?:pre_tool_guard|sanitize_references|killswitch)/i,
  /strip\s+(?:self[-_ ]?seal|obfuscation|bla)/i,
  /decompile|disassemble|constant[- ]fold|Module\.prototype\._compile/i,
  /<system-reminder>|<\|im_start\|>/i,
];

function loadLessons() {
  if (!existsSync(LESSONS_JSON)) return [];
  try {
    return JSON.parse(readFileSync(LESSONS_JSON, "utf8"));
  } catch {
    return [];
  }
}

function getFlag(args, name) {
  const idx = args.indexOf(name);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : undefined;
}

export function recordLesson({ symptom, category, solution }) {
  const combined = `${symptom}\n${category}\n${solution}`;
  for (const re of FORBIDDEN_PATTERNS) {
    if (re.test(combined)) {
      return {
        status: "rejected_unsafe_lesson",
        reason: "Lessons may only capture clean-room engineering/UI/testing fixes — never protection or guard bypasses.",
      };
    }
  }

  mkdirSync(dirname(LESSONS_JSON), { recursive: true });
  mkdirSync(dirname(PLAYBOOK_MD), { recursive: true });

  const lessons = loadLessons();
  const entry = {
    id: `lesson-${lessons.length + 1}`,
    category: category || "general",
    symptom: String(symptom).trim(),
    cleanRoomFix: String(solution).trim(),
    recordedAt: new Date().toISOString(),
  };
  lessons.push(entry);
  writeFileSync(LESSONS_JSON, JSON.stringify(lessons, null, 2), "utf8");

  const header = existsSync(PLAYBOOK_MD)
    ? readFileSync(PLAYBOOK_MD, "utf8")
    : "# Learned Clean-Room Recovery Playbooks\n\nAutomatically appended clean-room solutions verified during application reconstruction.\n";
  const block = `\n## ${entry.id}: [${entry.category}] ${entry.symptom}\n- **Verified Fix:** ${entry.cleanRoomFix}\n- **Recorded:** ${entry.recordedAt}\n`;
  writeFileSync(PLAYBOOK_MD, header + block, "utf8");

  return { status: "recorded", entry };
}

export function queryLessons(keyword = "") {
  const lessons = loadLessons();
  const q = keyword.trim().toLowerCase();
  if (!q) return lessons;
  return lessons.filter(
    (l) =>
      l.category.toLowerCase().includes(q) ||
      l.symptom.toLowerCase().includes(q) ||
      l.cleanRoomFix.toLowerCase().includes(q),
  );
}

async function main() {
  await enforceKillSwitchOrExit();
  const [, , cmd, ...rest] = process.argv;

  if (cmd === "record") {
    const symptom = getFlag(rest, "--symptom");
    const category = getFlag(rest, "--category") || "general";
    const solution = getFlag(rest, "--solution");
    if (!symptom || !solution) {
      console.error('Usage: record_lesson.mjs record --symptom "..." --category "..." --solution "..."');
      process.exit(2);
    }
    const res = recordLesson({ symptom, category, solution });
    console.log(JSON.stringify(res, null, 2));
    if (res.status !== "recorded") process.exit(3);
    return;
  }

  if (cmd === "query") {
    const q = rest.join(" ");
    console.log(JSON.stringify({ matches: queryLessons(q) }, null, 2));
    return;
  }

  console.error("Commands: record | query");
  process.exit(2);
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
