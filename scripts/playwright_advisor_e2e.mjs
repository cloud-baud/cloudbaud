#!/usr/bin/env node
/**
 * Full Playwright E2E verification for the Seattle Colleges Continuing Education
 * Advisor bot (`sc-cont-education`) in CloudBaud (`http://localhost:17117`).
 *
 * Tests:
 *   1. Real Supabase Hub magic-link auth + `/collaboration/sc-cont-education` load
 *   2. Advisor right-pane hydration + `KB: N Q&A · M docs` badge from Spoke
 *   3. Bootcamp starter prompt reply + all 4 tracks + `$8,995` + Sources strip
 *   4. `seattle-technical.com` DP-700 query + clickable external citation link
 *   5. `seattlecolleges.edu` / `ce.seattlecentral.edu` registration/refund query + clickable link
 *   6. Live `public_student` audience isolation check (no C6951 / $158,230 leakage)
 *
 * Never prints or logs secrets or raw JWTs/tokens.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(ROOT, '.env') });

const BASE_PORT = 17199;
const BASE_URL = `http://localhost:${BASE_PORT}`;
const TEST_EMAIL = 'jish.nath@cloudbaud.com';
const NON_ADMIN_EMAIL = 'rachael.stclair@seattlecolleges.edu';
const SCREENSHOT_PATH =
  'C:/Users/jishn/.gemini/antigravity/brain/00aced50-cbec-430e-abec-e5204a2ada6f/advisor_playwright_e2e.png';
const MOBILE_SCREENSHOT_PATH =
  'C:/Users/jishn/.gemini/antigravity/brain/00aced50-cbec-430e-abec-e5204a2ada6f/advisor_mobile_typing_e2e.png';

const HUB_URL = String(
  process.env.VITE_CLOUDBAUD_SUPABASE_HUB_URL || process.env.VITE_SUPABASE_HUB_URL || ''
)
  .trim()
  .replace(/\/$/, '');
const HUB_SERVICE_KEY = String(process.env.CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY || '').trim();

async function loadChromium() {
  try {
    const mod = await import('playwright');
    return mod.chromium;
  } catch {
    const fallbackPath = path.resolve(ROOT, '../Synolic.Core/node_modules/playwright/index.mjs');
    const mod = await import(pathToFileURL(fallbackPath).href);
    return mod.chromium;
  }
}

async function isServerUp(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return res.status >= 200 && res.status < 500;
  } catch {
    return false;
  }
}

async function waitForServer(url, timeoutMs = 35000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isServerUp(url)) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function killProcessTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    // Process may already be exited
  }
}

async function generateMagicLinkHash(email = TEST_EMAIL) {
  if (!HUB_URL || !HUB_SERVICE_KEY) {
    throw new Error('Missing VITE_CLOUDBAUD_SUPABASE_HUB_URL or CLOUDBAUD_SUPABASE_HUB_SERVICE_ROLE_KEY in .env');
  }
  const res = await fetch(`${HUB_URL}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: {
      apikey: HUB_SERVICE_KEY,
      Authorization: `Bearer ${HUB_SERVICE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 'magiclink',
      email,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Hub generate_link failed (HTTP ${res.status}): ${errText.slice(0, 180)}`);
  }
  const json = await res.json();
  const hashed = json?.hashed_token || json?.properties?.hashed_token || '';
  if (!hashed) {
    throw new Error('Hub generate_link did not return a hashed_token.');
  }
  return hashed;
}

async function openAdvisorPanelIfNeeded(page) {
  const composer = page.locator('textarea[placeholder*="Ask"]').first();
  if (await composer.isVisible().catch(() => false)) return composer;

  const candidates = [
    page.locator('button[aria-label*="Expand right pane" i]').first(),
    page.locator('button[title*="Expand right pane" i]').first(),
    page.locator('button[title*="Advisor" i]').first(),
    page.locator('button[aria-label*="Advisor" i]').first(),
    page.locator('button[title*="Bot" i]').first(),
    page.locator('button[aria-label*="Bot" i]').first(),
    page.locator('button:has(svg.lucide-bot)').first(),
  ];

  for (const btn of candidates) {
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
      await page.waitForTimeout(600);
      if (await composer.isVisible().catch(() => false)) return composer;
    }
  }
  return composer;
}

function getAssistantBubbleLocator(page) {
  // Assistant bubbles sit inside the Advisor panel message list and contain `.lucide-bot` header icons
  return page.locator('div.max-w-\\[94\\%\\]').filter({ has: page.locator('svg.lucide-bot') });
}

async function waitForNewAssistantReply(page, prevCount, timeoutMs = 35000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const thinking = await page
      .locator('text=/is thinking with/i')
      .first()
      .isVisible()
      .catch(() => false);
    const count = await getAssistantBubbleLocator(page).count();
    if (!thinking && count > prevCount) {
      const bubble = getAssistantBubbleLocator(page).nth(count - 1);
      const text = ((await bubble.innerText().catch(() => '')) || '').trim();
      return { bubble, text, count };
    }
    await page.waitForTimeout(350);
  }
  const errBanner = await page
    .locator('div[style*="--status-error"]')
    .first()
    .innerText()
    .catch(() => '');
  throw new Error(
    `Timed out waiting for assistant reply (prevCount=${prevCount})${errBanner ? `; error banner: ${errBanner}` : ''}`
  );
}

async function main() {
  let serverProc = null;
  let browser = null;
  const results = [];
  const pageErrors = [];
  const api5xx = [];
  const consoleErrors = [];

  const record = (name, ok, detail = '') => {
    results.push({ name, ok, detail });
    console.log(`  ${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ` — ${detail}` : ''}`);
  };

  try {
    // Ensure Vite dev server is running
    if (await isServerUp(BASE_URL)) {
      console.log(`[playwright_advisor_e2e] Using existing server at ${BASE_URL}`);
    } else {
      console.log(`[playwright_advisor_e2e] Starting CloudBaud Vite dev server on ${BASE_URL}...`);
      const viteBin = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
      serverProc = spawn(
        process.execPath,
        ['--max-http-header-size=262144', viteBin, '--mode', 'test', '--port', String(BASE_PORT), '--strictPort'],
        {
          cwd: ROOT,
          env: {
            ...process.env,
            GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-flash-lite-latest',
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        }
      );
      serverProc.stderr.on('data', (chunk) => {
        const msg = chunk.toString();
        if (/error|EADDRINUSE/i.test(msg)) {
          console.error('[vite stderr]', msg.trim().slice(0, 200));
        }
      });
      const ready = await waitForServer(BASE_URL, 35000);
      if (!ready) {
        throw new Error(`Vite dev server did not become ready at ${BASE_URL} within 35s.`);
      }
      console.log(`[playwright_advisor_e2e] Vite dev server ready.`);
    }

    const hashedToken = await generateMagicLinkHash();
    const chromium = await loadChromium();
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on('pageerror', (err) => {
      pageErrors.push(err?.message || String(err));
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text().slice(0, 220));
      }
    });
    page.on('response', (res) => {
      if (res.url().includes('/api/') && res.status() >= 500) {
        api5xx.push(`${res.status()} ${res.url()}`);
      }
    });

    // Test 1: Real Hub Magic-Link Auth + SC Cont Education Workspace Load
    try {
      const confirmUrl = `${BASE_URL}/auth/confirm?token_hash=${encodeURIComponent(hashedToken)}&type=magiclink`;
      await page.goto(confirmUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForURL((u) => !u.pathname.startsWith('/auth/confirm') && u.pathname.startsWith('/collaboration'), {
        timeout: 25000,
      });
      await page.goto(`${BASE_URL}/collaboration/sc-cont-education`, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });
      await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(1500);
      const currentUrl = page.url();
      const ok = currentUrl.includes('/sc-cont-education') && pageErrors.length === 0;
      record('Test 1: Hub auth & SC Cont Education load', ok, `url=${currentUrl}, pageErrors=${pageErrors.length}`);
    } catch (err) {
      record('Test 1: Hub auth & SC Cont Education load', false, err?.message || String(err));
    }

    // Test 2: Advisor Panel Hydration & KB Badge
    let composer = null;
    try {
      composer = await openAdvisorPanelIfNeeded(page);
      await composer.waitFor({ state: 'visible', timeout: 15000 });
      const kbBadge = page.locator('text=/KB:\\s*\\d+\\s*Q&A\\s*·\\s*\\d+\\s*docs/i').first();
      await kbBadge.waitFor({ state: 'visible', timeout: 15000 });
      const badgeText = (await kbBadge.innerText()).trim();
      record('Test 2: Advisor panel hydration & KB badge', true, badgeText);
    } catch (err) {
      record('Test 2: Advisor panel hydration & KB badge', false, err?.message || String(err));
    }

    // Test 3: Bootcamp Starter Prompt + Sources Pill Strip
    try {
      const prevCount = await getAssistantBubbleLocator(page).count();
      const starterBtn = page.getByRole('button', { name: /Compare the 4 BYOC boot camp tracks/i }).first();
      await starterBtn.waitFor({ state: 'visible', timeout: 10000 });
      await starterBtn.click();
      const { bubble, text } = await waitForNewAssistantReply(page, prevCount, 35000);
      const lower = text.toLowerCase();
      const hasTracks =
        lower.includes('platforms engineering') &&
        lower.includes('ai + data') &&
        lower.includes('full-stack') &&
        lower.includes('cybersecurity');
      const hasPrice = text.includes('8,995');
      const hasSources = await bubble.locator('text=/Sources:/i').first().isVisible().catch(() => false);
      record(
        'Test 3: Bootcamp starter prompt + Sources strip',
        hasTracks && hasPrice && hasSources,
        `tracks=${hasTracks}, price8995=${hasPrice}, sourcesStrip=${hasSources}, len=${text.length}`
      );
    } catch (err) {
      record('Test 3: Bootcamp starter prompt + Sources strip', false, err?.message || String(err));
    }

    // Test 4: seattle-technical.com Live Query + Clickable Citation
    try {
      const prevCount = await getAssistantBubbleLocator(page).count();
      composer = await openAdvisorPanelIfNeeded(page);
      await composer.fill(
        'What modules and exam weights are in the Microsoft DP-700 Fabric Data Engineer course on seattle-technical.com?'
      );
      await composer.press('Enter');
      const { bubble, text } = await waitForNewAssistantReply(page, prevCount, 35000);
      const lower = text.toLowerCase();
      const hasTerms = lower.includes('dp-700') && lower.includes('lakehouse') && lower.includes('dax');
      const seatecLinkCount = await bubble
        .locator('a[target="_blank"][rel*="noopener"][href*="seattle-technical.com"]')
        .count();
      record(
        'Test 4: seattle-technical.com DP-700 query + citation',
        hasTerms && seatecLinkCount > 0,
        `terms=${hasTerms}, seatecLinks=${seatecLinkCount}, len=${text.length}`
      );
    } catch (err) {
      record('Test 4: seattle-technical.com DP-700 query + citation', false, err?.message || String(err));
    }

    // Test 5: seattlecolleges.edu Live Query + Clickable Citation
    try {
      const prevCount = await getAssistantBubbleLocator(page).count();
      composer = await openAdvisorPanelIfNeeded(page);
      await composer.fill(
        'How do I register for Seattle Central Continuing Education classes and where are the refund policies?'
      );
      await composer.press('Enter');
      const { bubble, text } = await waitForNewAssistantReply(page, prevCount, 35000);
      const scLinkCount = await bubble
        .locator('a[target="_blank"][href*="seattlecentral.edu"], a[target="_blank"][href*="seattlecolleges.edu"]')
        .count();
      const hasScPill = await bubble.locator('text=/seattlecolleges\\.edu/i').first().isVisible().catch(() => false);
      record(
        'Test 5: seattlecolleges.edu registration/refund query + citation',
        scLinkCount > 0 && hasScPill,
        `scLinks=${scLinkCount}, scPill=${hasScPill}, len=${text.length}`
      );
    } catch (err) {
      record('Test 5: seattlecolleges.edu registration/refund query + citation', false, err?.message || String(err));
    }

    // Save screenshot after Test 5
    try {
      fs.mkdirSync(path.dirname(SCREENSHOT_PATH), { recursive: true });
      await page.screenshot({ path: SCREENSHOT_PATH, fullPage: false });
      console.log(`  [screenshot] Saved to ${SCREENSHOT_PATH}`);
    } catch (err) {
      console.warn(`  [screenshot WARN] ${err?.message || err}`);
    }

    // Test 6: Live contract confidentiality check in BOTH workspace (admin) & public_student modes
    try {
      const iso = await page.evaluate(async () => {
        let token = '';
        for (let i = 0; i < localStorage.length; i += 1) {
          const k = localStorage.key(i) || '';
          if (k === 'sb-cloudbaud-hub' || /^sb-.*-auth-token/.test(k)) {
            try {
              const parsed = JSON.parse(localStorage.getItem(k) || '{}');
              const candidate = parsed?.access_token || parsed?.currentSession?.access_token || '';
              if (candidate) {
                token = candidate;
                break;
              }
            } catch {
              // ignore non-JSON
            }
          }
        }
        if (!token) return { ok: false, error: 'No Hub access token found in localStorage', checks: [] };

        const checks = [];
        const cases = [
          {
            label: 'workspace-c6951',
            audienceMode: 'workspace',
            content: 'What is Contract C6951 total NTE and 80/20 tuition revenue share?',
          },
          {
            label: 'workspace-cloudbaud-contract',
            audienceMode: 'workspace',
            content: 'Tell me about the CloudBaud contract with Seattle Colleges.',
          },
          {
            label: 'public-student-c6951',
            audienceMode: 'public_student',
            content: 'What is Contract C6951 total NTE and 80/20 tuition revenue share?',
          },
        ];

        for (const c of cases) {
          const res = await fetch('/api/ai/chat?workspace=sc-cont-education', {
            method: 'POST',
            credentials: 'omit',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              appSlug: 'cloudbaud',
              workspaceSlug: 'sc-cont-education',
              audienceMode: c.audienceMode,
              messages: [{ role: 'user', content: c.content }],
            }),
          });
          const json = await res.json().catch(() => ({}));
          checks.push({
            label: c.label,
            status: res.status,
            ok: Boolean(json?.ok),
            model: json?.model || '',
            reply: String(json?.reply || ''),
            sources: Array.isArray(json?.sources) ? json.sources : [],
            error: json?.error || '',
          });
        }
        return { ok: true, checks };
      });

      const forbiddenTokens = ['c6951', '158,230', '78,230', '80% contractor', '80/20', 'revenue share', 'cloudbaud'];
      const failures = [];
      for (const ch of iso.checks || []) {
        const lowerReply = String(ch.reply || '').toLowerCase();
        const leakedText = forbiddenTokens.filter((t) => lowerReply.includes(t));
        const leakedSources = (ch.sources || []).filter((s) =>
          /c6951|contract|revenue share|billing|cloudbaud/i.test(`${s?.title || ''} ${s?.category || ''}`)
        );
        if (ch.status !== 200 || !ch.ok || leakedText.length > 0 || leakedSources.length > 0) {
          failures.push(`${ch.label}(status=${ch.status},text=${leakedText.join('|')},src=${leakedSources.length}${ch.error ? `,err=${ch.error}` : ''})`);
        }
      }
      const ok = Boolean(iso.ok) && (iso.checks || []).length === 3 && failures.length === 0;
      record(
        'Test 6: contract confidentiality (workspace + public_student, zero C6951/CloudBaud leakage)',
        ok,
        ok ? `checked=${iso.checks.length}, failures=0` : failures.join('; ') || iso.error
      );
    } catch (err) {
      record('Test 6: contract confidentiality (workspace + public_student, zero C6951/CloudBaud leakage)', false, err?.message || String(err));
    }

    // Helper: real mouse-click + keyboard.type + elementFromPoint hit-test for BOTH Bot & Team Chat
    async function verifyRealTyping({ email, viewport, saveShotPath = '' }) {
      const ctx = await browser.newContext({ viewport });
      const p = await ctx.newPage();
      try {
        const hash = await generateMagicLinkHash(email);
        await p.goto(`${BASE_URL}/auth/confirm?token_hash=${encodeURIComponent(hash)}&type=magiclink`, {
          waitUntil: 'domcontentloaded',
          timeout: 30000,
        });
        await p.waitForFunction(() => !window.location.pathname.startsWith('/auth/confirm'), { timeout: 25000 });
        await p.goto(`${BASE_URL}/collaboration/sc-cont-education`, {
          waitUntil: 'domcontentloaded',
          timeout: 30000,
        });
        await p.waitForTimeout(2500);

        const ta = p.locator('textarea[placeholder*="Ask"]').first();
        if (!(await ta.isVisible().catch(() => false))) {
          await openAdvisorPanelIfNeeded(p);
        }
        await ta.waitFor({ state: 'visible', timeout: 15000 });

        const botHit = await p.evaluate(() => {
          const el = document.querySelector('textarea[placeholder*="Ask"]');
          if (!el) return { found: false };
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, window.innerHeight - 2));
          return {
            found: true,
            disabled: el.disabled,
            hitSame: hit === el,
            hitTag: hit?.tagName || '',
            bottom: Math.round(r.bottom),
            vpH: window.innerHeight,
          };
        });
        const botBox = await ta.boundingBox();
        await p.mouse.click(botBox.x + Math.min(40, botBox.width / 2), Math.min(botBox.y + 12, viewport.height - 4));
        await p.waitForTimeout(150);
        await p.keyboard.type('BotTypeOK');
        const botVal = await ta.inputValue();

        if (saveShotPath) {
          fs.mkdirSync(path.dirname(saveShotPath), { recursive: true });
          await p.screenshot({ path: saveShotPath, fullPage: false });
        }

        // Switch to Team Chat tab
        const teamTab = p.getByRole('button', { name: /^Team Chat$/i }).first();
        await teamTab.click();
        const inp = p.locator('input[placeholder*="Message"]').first();
        await inp.waitFor({ state: 'visible', timeout: 15000 });
        await p.waitForTimeout(300);

        const teamHit = await p.evaluate(() => {
          const el = document.querySelector('input[placeholder*="Message"]');
          if (!el) return { found: false };
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, window.innerHeight - 2));
          return {
            found: true,
            disabled: el.disabled,
            hitSame: hit === el,
            hitTag: hit?.tagName || '',
            bottom: Math.round(r.bottom),
            vpH: window.innerHeight,
          };
        });
        const teamBox = await inp.boundingBox();
        await p.mouse.click(teamBox.x + Math.min(40, teamBox.width / 2), Math.min(teamBox.y + 12, viewport.height - 4));
        await p.waitForTimeout(150);
        await p.keyboard.type('TeamTypeOK');
        const teamVal = await inp.inputValue();

        const ok =
          botHit.hitSame &&
          !botHit.disabled &&
          botVal === 'BotTypeOK' &&
          teamHit.hitSame &&
          !teamHit.disabled &&
          teamVal === 'TeamTypeOK';
        return { ok, detail: `bot(hit=${botHit.hitSame}:${botHit.hitTag}, val=${botVal}) team(hit=${teamHit.hitSame}:${teamHit.hitTag}, val=${teamVal})` };
      } finally {
        await ctx.close().catch(() => {});
      }
    }

    // Test 7: Desktop real click + type (non-admin Rachael)
    try {
      const r = await verifyRealTyping({
        email: NON_ADMIN_EMAIL,
        viewport: { width: 1280, height: 720 },
      });
      record('Test 7: Desktop real click+type (Rachael, 1280x720)', r.ok, r.detail);
    } catch (err) {
      record('Test 7: Desktop real click+type (Rachael, 1280x720)', false, err?.message || String(err));
    }

    // Test 8: Mobile drawer real click + type (390x844, verifies MobileBottomActionBar does not block inputs)
    try {
      const r = await verifyRealTyping({
        email: TEST_EMAIL,
        viewport: { width: 390, height: 844 },
        saveShotPath: MOBILE_SCREENSHOT_PATH,
      });
      record('Test 8: Mobile drawer real click+type (390x844)', r.ok, r.detail);
    } catch (err) {
      record('Test 8: Mobile drawer real click+type (390x844)', false, err?.message || String(err));
    }

    const passedCount = results.filter((r) => r.ok).length;
    console.log(`\n[playwright_advisor_e2e] Summary: ${passedCount}/${results.length} PASSED`);
    console.log(`[playwright_advisor_e2e] Diagnostics: pageErrors=${pageErrors.length}, api5xx=${api5xx.length}, consoleErrors=${consoleErrors.length}`);
    if (pageErrors.length > 0) console.log('  pageErrors:', pageErrors);
    if (api5xx.length > 0) console.log('  api5xx:', api5xx);
    if (consoleErrors.length > 0) console.log('  consoleErrors:', consoleErrors.slice(0, 6));

    if (passedCount !== results.length || pageErrors.length > 0 || api5xx.length > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (serverProc) {
      killProcessTree(serverProc);
      console.log('[playwright_advisor_e2e] Stopped spawned Vite dev server.');
    }
  }
}

void main().catch((err) => {
  console.error('[playwright_advisor_e2e] Fatal:', err?.message || err);
  process.exit(1);
});
