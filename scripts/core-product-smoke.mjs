import fs from 'node:fs';
import { chromium } from 'playwright';

const base = process.env.XFACTOR_BASE_URL || 'http://127.0.0.1:4173';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
const failures = [];

const check = async (label, fn) => {
  try {
    await fn();
    console.log(`PASS: ${label}`);
    console.log(`::notice::CORE-SMOKE PASS: ${label}`);
  } catch (error) {
    failures.push(`${label}: ${error?.message || error}`);
    console.error(`FAIL: ${label}`);
    console.error(`::error::CORE-SMOKE FAIL: ${label}: ${String(error?.message || error).replace(/\s+/g, ' ').slice(0, 400)}`);
  }
};

page.on('pageerror', error => { failures.push(`pageerror: ${error.message}`); console.error(`::error::CORE-SMOKE PAGEERROR: ${String(error.message).replace(/\s+/g, ' ').slice(0, 400)}`); });
const consoleErrors = [];
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text().slice(0, 300)); });

async function openCommand(text) {
  await page.keyboard.press('Control+K');
  const input = page.getByPlaceholder('TYPE WHAT YOU WANT TO DO...');
  await input.fill(text);
  await input.press('Enter');
}

await check('clean local-only shell boots', async () => {
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise(resolve => {
      const req = indexedDB.deleteDatabase('xfactor-os-assets');
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    });
  });
  await page.reload({ waitUntil: 'networkidle' });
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
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText('CORE ALPHA', { exact: true }).first().waitFor();
  await page.getByText('CORE BETA', { exact: true }).first().waitFor();
});

await check('multi-select creates an overlapping-safe Pile and collapse state persists', async () => {
  const alpha = page.locator('.xf-shard').filter({ hasText: 'CORE ALPHA' });
  const beta = page.locator('.xf-shard').filter({ hasText: 'CORE BETA' });
  await alpha.click();
  await beta.click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: /PILES/i }).first().click();
  const pileButton = page.getByRole('button', { name: /PILE SELECTED \(2\)/i });
  await pileButton.waitFor();
  await pileButton.click();
  await page.getByText('2 INCIDENTS', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'COLLAPSE PILE', exact: true }).click();
  await page.getByRole('button', { name: 'EXPLODE PILE', exact: true }).waitFor();
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /PILES/i }).first().click();
  await page.getByRole('button', { name: 'EXPLODE PILE', exact: true }).waitFor();
});

await check('Hotwire Signal can be edited, retyped, routed, completed, and persisted', async () => {
  await page.getByRole('button', { name: /FLOOR/i }).first().click();
  const hotwire = page.locator('.xf-hotwire input');
  await hotwire.fill('core smoke task');
  await page.getByRole('button', { name: 'TASK', exact: true }).click();
  await page.keyboard.press('Control+J');
  let row = page.locator('.signal-row-full').filter({ hasText: 'core smoke task' });
  await row.waitFor();
  await row.locator('textarea').fill('core smoke edited');
  row = page.locator('.signal-row-full').filter({ hasText: 'core smoke edited' });
  await row.waitFor();
  const selects = row.locator('select');
  await selects.nth(0).selectOption('note');
  await selects.nth(1).selectOption({ label: 'CORE ALPHA' });
  await row.locator('button').first().click();
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /SIGNAL/i }).first().click();
  const persisted = page.locator('.signal-row-full').filter({ hasText: 'core smoke edited' });
  await persisted.waitFor();
  if ((await persisted.locator('select').nth(0).inputValue()) !== 'note') throw new Error('Signal type did not persist');
  const routedLabel = await persisted.locator('select').nth(1).locator('option:checked').innerText();
  if (routedLabel !== 'CORE ALPHA') throw new Error(`Signal route did not persist: ${routedLabel}`);
  if (!await persisted.evaluate(el => el.classList.contains('done'))) throw new Error('Signal done state did not persist');
});

let backupText = '';
await check('workspace backup exports current core relationships', async () => {
  await page.getByRole('button', { name: /TAPE/i }).first().click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /BACKUP WORKSPACE/i }).click(),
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
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText('YOUR FLOOR IS EMPTY.').waitFor();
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
    await page.getByRole('dialog', { name: /Restore backup preview/i }).getByRole('button', { name: 'RESTORE BACKUP' }).click();
  }
  await Promise.race([restored.waitFor(), restoreFailed.waitFor()]);
  if (await restoreFailed.isVisible().catch(() => false)) {
    throw new Error(`restore failed in app: ${await restoreFailed.first().innerText()} | console: ${consoleErrors.slice(-3).join(' ; ')}`);
  }
  await page.getByRole('button', { name: /FLOOR/i }).first().click();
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
  await page.reload({ waitUntil: 'networkidle' });
  await openCommand('open vault');
  await page.getByText('core-audit-vault.txt').waitFor();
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
  process.exit(1);
}

console.log('\nCore product regression passed.');
