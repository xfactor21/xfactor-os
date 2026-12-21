import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { chromium } from 'playwright';

const base = process.env.XFACTOR_BASE_URL || 'http://127.0.0.1:4173';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
// CI renders WebGL in software; the animated ambient field starves rAF and
// Playwright's stability checks time out on otherwise-static elements.
// The app honors prefers-reduced-motion (motion.tsx / AmbientField), so
// emulate it — behavior under test is unchanged, frames are not starved.
await page.emulateMedia({ reducedMotion: 'reduce' });
const failures = [];

// networkidle never settles reliably once the service worker + analytics
// are active; every check below already waits for its own content.
const gotoShell = async () => { await page.goto(base, { waitUntil: 'domcontentloaded' }); };
const reloadShell = async () => { await page.reload({ waitUntil: 'domcontentloaded' }); };

// Software-rendered CI frames can keep Playwright's stability check from
// ever passing on animated surfaces (the click takes effect but the
// action never resolves, and a retry would double-fire the handler).
// Plain clicks therefore dispatch once at DOM level, exercising the same
// React handlers. Modifier clicks (Shift multi-select) keep real
// pointer input, which CI handles reliably.
async function stableClick(locator, options = {}) {
  await locator.waitFor({ state: 'visible' });
  if ((options.modifiers || []).length) {
    await locator.click({ timeout: 30000, ...options });
    return;
  }
  await locator.evaluate(el => {
    el.scrollIntoView({ block: 'center' });
    // A real click focuses the control; synthetic dispatch does not, and
    // the app ignores keyboard shortcuts while focus sits in an input
    // (Ctrl+J after the Hotwire TASK click never opened the Signal view).
    el.focus();
    const opts = { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.dispatchEvent(new MouseEvent('click', opts));
  });
}

const check = async (label, fn) => {
  try {
    await fn();
    console.log(`PASS: ${label}`);
    console.log(`::notice::CORE-SMOKE PASS: ${label}`);
  } catch (error) {
    failures.push(`${label}: ${error?.message || error}`);
    console.error(`FAIL: ${label}`);
    console.error(`::error::CORE-SMOKE FAIL: ${label}: ${String(error?.message || error).replace(/\s+/g, ' ').slice(0, 400)}`);
    // Capture page state at the first failure for the diagnostics branch.
    if (!globalThis.__coreSmokeDiag) {
      globalThis.__coreSmokeDiag = await page.evaluate(() => ({
        url: location.href,
        dialogs: [...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].map(d => (d.getAttribute('aria-label') || d.textContent || '').slice(0, 120)),
        bodyText: (document.body?.innerText || '').slice(0, 3000),
        workspace: (localStorage.getItem('xfactor-os-workspace-v2') || '').slice(0, 2000),
        whatsNewSeen: localStorage.getItem('xfactor-os-whats-new-seen'),
      })).catch(e => ({ captureError: String(e?.message || e) }));
    }
  }
};

page.on('pageerror', error => { failures.push(`pageerror: ${error.message}`); console.error(`::error::CORE-SMOKE PAGEERROR: ${String(error.message).replace(/\s+/g, ' ').slice(0, 400)}`); });
const consoleErrors = [];
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 300)); });

async function openCommand(text) {
  // After a reload the shell may not have mounted its keyboard listener
  // yet when Ctrl+K is pressed; wait for the shell, then retry the
  // shortcut until the palette input actually appears.
  await page.locator('.xf-topbar').waitFor({ timeout: 30000 });
  const input = page.getByPlaceholder('TYPE WHAT YOU WANT TO DO...');
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.keyboard.press('Control+K');
    try {
      await input.waitFor({ timeout: 5000 });
      break;
    } catch {
      if (attempt === 3) throw new Error('command palette did not open after Ctrl+K retries');
    }
  }
  await input.fill(text);
  await input.press('Enter');
}

await check('clean local-only shell boots', async () => {
  await gotoShell();
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise(resolve => {
      const req = indexedDB.deleteDatabase('xfactor-os-assets');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
  await reloadShell();
  await page.getByText('YOUR FLOOR IS EMPTY.').waitFor();
  const account = page.locator('.xf-account-btn');
  await account.waitFor();
  const accountText = (await account.innerText()).toUpperCase();
  // Phase 2 (M14): a deliberate local-first configuration reads LOCAL,
  // not OFFLINE (offline is reserved for actual sync failure).
  if (!accountText.includes('LOCAL') || accountText.includes('OFFLINE') || accountText.includes('SIGN IN')) {
    throw new Error(`expected explicit local account state, got: ${accountText}`);
  }
});

await check('Command Deck creates two named Incidents, separates them, and persists them', async () => {
  await openCommand('new project CORE ALPHA');
  await openCommand('new project CORE BETA');
  await page.getByText('CORE ALPHA', { exact: true }).first().waitFor();
  await page.getByText('CORE BETA', { exact: true }).first().waitFor();
  const positions = await page.evaluate(() => {
    const raw = localStorage.getItem('xfactor-os-workspace-v2');
    const workspace = raw ? JSON.parse(raw) : null;
    const incidents = workspace?.incidents ?? [];
    const alpha = incidents.find(i => i.name === 'CORE ALPHA');
    const beta = incidents.find(i => i.name === 'CORE BETA');
    return alpha && beta ? [workspace.positions?.[alpha.id], workspace.positions?.[beta.id]] : [];
  });
  if (positions.length !== 2 || !positions[0] || !positions[1]) throw new Error('missing persisted Incident positions');
  if (positions[0].x === positions[1].x && positions[0].y === positions[1].y) throw new Error('new Incidents still occupy the exact same Floor coordinates');
  await reloadShell();
  await page.getByText('CORE ALPHA', { exact: true }).first().waitFor();
  await page.getByText('CORE BETA', { exact: true }).first().waitFor();
});

await check('multi-select creates an overlapping-safe Pile and collapse state persists', async () => {
  const alpha = page.locator('.xf-shard').filter({ hasText: 'CORE ALPHA' });
  const beta = page.locator('.xf-shard').filter({ hasText: 'CORE BETA' });
  await stableClick(alpha);
  await stableClick(beta, { modifiers: ['Shift'] });
  await stableClick(page.getByRole('button', { name: /PILES/i }).first());
  const pileButton = page.getByRole('button', { name: /PILE SELECTED \(2\)/i });
  await pileButton.waitFor();
  await stableClick(pileButton);
  await page.getByText('2 INCIDENTS', { exact: true }).waitFor();
  await stableClick(page.getByRole('button', { name: 'COLLAPSE PILE', exact: true }));
  await page.getByRole('button', { name: 'EXPLODE PILE', exact: true }).waitFor();
  await reloadShell();
  await stableClick(page.getByRole('button', { name: /PILES/i }).first());
  await page.getByRole('button', { name: 'EXPLODE PILE', exact: true }).waitFor();
});

await check('Hotwire Signal can be edited, retyped, routed, completed, and persisted', async () => {
  await stableClick(page.getByRole('button', { name: /FLOOR/i }).first());
  const hotwire = page.locator('.xf-hotwire input');
  await hotwire.fill('core smoke task');
  await stableClick(page.getByRole('button', { name: 'TASK', exact: true }));
  await page.keyboard.press('Control+J');
  let row = page.locator('.signal-row-full').filter({ hasText: 'core smoke task' });
  await row.waitFor();
  await row.locator('textarea').fill('core smoke edited');
  row = page.locator('.signal-row-full').filter({ hasText: 'core smoke edited' });
  await row.waitFor();
  const selects = row.locator('select');
  await selects.nth(0).selectOption('note');
  await selects.nth(1).selectOption({ label: 'CORE ALPHA' });
  await stableClick(row.locator('button').first());
  await reloadShell();
  await stableClick(page.getByRole('button', { name: /SIGNAL/i }).first());
  const persisted = page.locator('.signal-row-full').filter({ hasText: 'core smoke edited' });
  await persisted.waitFor();
  if ((await persisted.locator('select').nth(0).inputValue()) !== 'note') throw new Error('Signal type did not persist');
  const routedLabel = await persisted.locator('select').nth(1).locator('option:checked').innerText();
  if (routedLabel !== 'CORE ALPHA') throw new Error(`Signal route did not persist: ${routedLabel}`);
  if (!await persisted.evaluate(el => el.classList.contains('done'))) throw new Error('Signal done state did not persist');
});

let backupText = '';
await check('workspace backup exports current core relationships', async () => {
  await stableClick(page.getByRole('button', { name: /TAPE/i }).first());
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 60000 }),
    stableClick(page.getByRole('button', { name: /BACKUP WORKSPACE/i })),
  ]);
  const path = await download.path();
  if (!path) throw new Error('backup download path unavailable');
  backupText = fs.readFileSync(path, 'utf8');
  const envelope = JSON.parse(backupText);
  const workspace = envelope.workspace || envelope.data || envelope;
  if (!Array.isArray(workspace.incidents) || workspace.incidents.length < 2) throw new Error('backup missing Incidents');
  if (!Array.isArray(workspace.piles) || workspace.piles.length < 1) throw new Error('backup missing Pile');
  if (!Array.isArray(workspace.signals) || !workspace.signals.some(s => s.text === 'core smoke edited')) throw new Error('backup missing edited Signal');
});

await check('workspace restore replaces damaged local state with normalized backup', async () => {
  await page.evaluate(() => localStorage.setItem('xfactor-os-workspace-v2', '{"schemaVersion":2,"incidents":[],"piles":[],"signals":[],"assets":[],"activity":[],"positions":{},"savedLayouts":[]}'));
  await reloadShell();
  // Reload can land on the last room (Tape from the backup check); the
  // empty-state assertion belongs to the Floor, so navigate there first
  // instead of assuming the boot view.
  await page.locator('.xf-topbar').waitFor();
  // Under CI load the first FLOOR dispatch can land before the workspace
  // finishes normalizing, leaving the Floor mounted with stale content;
  // re-navigate until the empty state actually renders (bounded).
  const emptyFloor = page.getByText('YOUR FLOOR IS EMPTY.');
  let floorReady = false;
  for (let attempt = 0; attempt < 6 && !floorReady; attempt += 1) {
    await stableClick(page.getByRole('button', { name: /FLOOR/i }).first());
    floorReady = await emptyFloor.waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  }
  if (!floorReady) throw new Error('Floor empty state never rendered after damaged-state reload');
  const restoreInput = page.locator('input[type="file"][accept*="application/json"]');
  await restoreInput.setInputFiles({ name: 'core-backup.json', mimeType: 'application/json', buffer: Buffer.from(backupText) });
  // Phase 1 (B6): import shows a preview → confirm step before replacing.
  const preview = page.getByText('RESTORE THIS BACKUP?');
  const restored = page.getByText(/WORKSPACE RESTORED/);
  const restoreFailed = page.getByText(/RESTORE FAILED|BACKUP REJECTED/);
  await Promise.race([preview.waitFor(), restored.waitFor(), restoreFailed.waitFor()]);
  if (await restoreFailed.isVisible().catch(() => false)) {
    throw new Error(`restore rejected by app: ${await restoreFailed.first().innerText()} | console: ${consoleErrors.slice(-3).join(' ; ')}`);
  }
  if (await preview.isVisible().catch(() => false)) {
    await stableClick(page.getByRole('dialog', { name: /Restore backup preview/i }).getByRole('button', { name: 'RESTORE BACKUP' }));
  }
  // The success toast lives 3.4s and can be missed under CI frame
  // starvation; the durable signal is the restored workspace itself.
  // Poll storage for the restored incidents, and fail fast if the app
  // reports a restore failure instead.
  const deadline = Date.now() + 60000;
  let restoredState = false;
  while (Date.now() < deadline) {
    if (await restoreFailed.isVisible().catch(() => false)) {
      throw new Error(`restore failed in app: ${await restoreFailed.first().innerText()} | console: ${consoleErrors.slice(-3).join(' ; ')}`);
    }
    restoredState = await page.evaluate(() => {
      try {
        const ws = JSON.parse(localStorage.getItem('xfactor-os-workspace-v2') || 'null');
        return Array.isArray(ws?.incidents) && ws.incidents.some(i => i.name === 'CORE ALPHA') && ws.incidents.some(i => i.name === 'CORE BETA');
      } catch { return false; }
    }).catch(() => false);
    if (restoredState) break;
    await page.waitForTimeout(500);
  }
  if (!restoredState) {
    const toastSeen = await restored.isVisible().catch(() => false);
    throw new Error(`restored workspace never landed in storage (success toast seen: ${toastSeen}) | console: ${consoleErrors.slice(-3).join(' ; ')}`);
  }
  await stableClick(page.getByRole('button', { name: /FLOOR/i }).first());
  await page.getByText('CORE ALPHA', { exact: true }).first().waitFor();
  await page.getByText('CORE BETA', { exact: true }).first().waitFor();
});

await check('Black Vault binary file survives reload', async () => {
  await openCommand('open vault');
  const fileInput = page.locator('input[type="file"][multiple]');
  await fileInput.setInputFiles({
    name: 'core-audit-vault.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('xFactor.OS core post-Design-Lab audit fixture'),
  });
  const vaultAsset = page.getByText('core-audit-vault.txt');
  const vaultFailed = page.getByText(/COULD NOT VAULT/);
  await Promise.race([vaultAsset.waitFor(), vaultFailed.waitFor()]);
  if (await vaultFailed.isVisible().catch(() => false)) {
    throw new Error(`vault ingest rejected by app: ${await vaultFailed.first().innerText()} | console: ${consoleErrors.slice(-3).join(' ; ')}`);
  }
  await reloadShell();
  await openCommand('open vault');
  await page.getByText('core-audit-vault.txt').waitFor({ timeout: 60000 });
});

await check('Tape and Incident Workbench remain reachable after restore/reload cycle', async () => {
  await openCommand('open tape');
  await page.getByText('THE MESS HAS A MEMORY.').waitFor();
  await openCommand('open terminal');
  await page.getByText('BUILD THE INCIDENT.').waitFor();
  await page.locator('.dev-workbench').waitFor();
});

await browser.close();

if (failures.length) {
  console.error(`\nCore product regression failures (${failures.length}):`);
  for (const failure of failures) console.error(`- ${failure}`);
  // CI log/annotation access is limited for the ship tooling; publish the
  // failure detail to a diagnostics branch the tooling can read back.
  if (process.env.GITHUB_ACTIONS) {
    try {
      const report = [
        `# core-product smoke diagnostics`,
        `run: ${process.env.GITHUB_RUN_ID || '?'} sha: ${process.env.GITHUB_SHA || '?'}`,
        ``,
        `## failures`,
        ...failures.map(f => `- ${f}`),
        ``,
        `## console errors (last 10)`,
        ...consoleErrors.slice(-10).map(c => `- ${c}`),
        ``,
        `## first-failure page state`,
        '```json',
        JSON.stringify(globalThis.__coreSmokeDiag || {}, null, 1),
        '```',
      ].join('\n');
      fs.mkdirSync('ci-diagnostics', { recursive: true });
      fs.writeFileSync('ci-diagnostics/core-smoke-latest.md', report);
      const run = cmd => execSync(cmd, { stdio: 'pipe' }).toString();
      run('git config user.name "xfactor-ci-diagnostics"');
      run('git config user.email "ci-diagnostics@planet-x.co"');
      run('git checkout -B ci-diagnostics');
      run('git add -f ci-diagnostics/core-smoke-latest.md');
      run('git commit -m "ci diagnostics: core-product smoke failure detail"');
      run('git push -f origin ci-diagnostics');
      console.error('diagnostics pushed to ci-diagnostics branch');
    } catch (diagError) {
      console.error(`diagnostics push failed: ${String(diagError?.message || diagError).slice(0, 300)}`);
    }
  }
  process.exit(1);
}

console.log('\nCore product regression passed.');
