#!/usr/bin/env node
/**
 * Clean-Room Visual & Responsive Parity Verifier
 *
 * Captures desktop (1280x800) and mobile (390x844) screenshots of a replicated app,
 * checks console/runtime errors + mobile horizontal overflow, and computes
 * pixelmatch visual diff against reference desktop.png & mobile.png.
 *
 * Usage: node verify_parity.mjs <replicated-url> <capture-dir>
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { enforceKillSwitchOrExit } from "./killswitch_gate.mjs";

const require = createRequire(import.meta.url);
function loadDep(pkg) {
  const candidates = [
    resolve(process.cwd(), "project-replicate", "node_modules", pkg),
    resolve(process.cwd(), "node_modules", pkg),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return require(c);
  }
  return require(pkg);
}

function findCachedChromium() {
  const localAppData = process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local");
  const bases = [join(localAppData, "ms-playwright"), join(homedir(), ".cache", "ms-playwright")];
  for (const base of bases) {
    if (!existsSync(base)) continue;
    for (const dir of require("node:fs").readdirSync(base).sort().reverse()) {
      const p1 = join(base, dir, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
      const p2 = join(base, dir, "chrome-win64", "chrome.exe");
      if (existsSync(p1)) return p1;
      if (existsSync(p2)) return p2;
    }
  }
  return undefined;
}

async function main() {
  await enforceKillSwitchOrExit();
  const url = process.argv[2];
  const captureDir = resolve(process.argv[3] || "clean-room-capture");
  if (!url) {
    console.error("Usage: node verify_parity.mjs <replicated-url> <capture-dir>");
    process.exit(2);
  }

  const { chromium } = loadDep("playwright");
  const { PNG } = loadDep("pngjs");
  const pixelmatchMod = loadDep("pixelmatch");
  const pixelmatch = pixelmatchMod.default || pixelmatchMod;

  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch {
    browser = await chromium.launch({ headless: true, executablePath: findCachedChromium() });
  }

  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 15000 });
    await page.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => {});
    await page.waitForTimeout(300);
    const deskRepPath = join(captureDir, "replicated-desktop.png");
    await page.screenshot({ path: deskRepPath });
    const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const mobRepPath = join(captureDir, "replicated-mobile.png");
    await page.screenshot({ path: mobRepPath });
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);

    const compare = (refName, repPath, diffName) => {
      const refPath = join(captureDir, refName);
      if (!existsSync(refPath)) return null;
      const a = PNG.sync.read(readFileSync(refPath));
      const b = PNG.sync.read(readFileSync(repPath));
      if (a.width !== b.width || a.height !== b.height) return { error: "Dimension mismatch" };
      const diff = new PNG({ width: a.width, height: a.height });
      const mismatched = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.15 });
      writeFileSync(join(captureDir, diffName), PNG.sync.write(diff));
      return {
        mismatchPixels: mismatched,
        mismatchPercent: Number(((mismatched / (a.width * a.height)) * 100).toFixed(2)),
      };
    };

    const result = {
      url,
      pageErrors: errors,
      desktopOverflow,
      mobileOverflow,
      desktopDiff: compare("desktop.png", deskRepPath, "diff-desktop.png"),
      mobileDiff: compare("mobile.png", mobRepPath, "diff-mobile.png"),
    };
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
