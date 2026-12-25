// Uses the built demo as a visitor would: search, filter, sort, logs, a crash, lag, SQL tables, keys, a refused write.
// Usage: node act.mjs <address of the demo>     (PLAYWRIGHT=<a file beside @playwright/test>)
import { createRequire } from 'node:module';
const { chromium, expect } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)('@playwright/test');
const [base] = process.argv.slice(2);
const C = '/c/prod-eu-west';
const browser = await chromium.launch();
const soon = { timeout: 6000 };
const ACTS = {
  'search narrows the pods': async (page) => { await page.goto(`${base}#${C}/pods`); await expect(page.getByText('313 listed')).toBeVisible(soon); await page.getByPlaceholder(/search all columns/).fill('ledger-db'); await expect(page.getByText('3 listed')).toBeVisible(soon); },
  'a heading sorts': async (page) => { await page.goto(`${base}#${C}/pods`); const memory = page.getByRole('columnheader', { name: /Memory/ }).getByRole('button').first(); await memory.click(); await page.waitForTimeout(300); if (!(await page.getByText('sessions-0').first().isVisible())) await memory.click(); await expect(page.getByText('sessions-0').first()).toBeVisible(soon); },
  'a pod log runs': async (page) => { await page.goto(`${base}#${C}/pods/shop/sessions-0`); await page.getByRole('button', { name: 'Logs' }).first().click(); await expect(page.getByText(/close to maxmemory/).first()).toBeVisible(soon); },
  'the crash explains itself': async (page) => { await page.goto(`${base}#${C}/pods?filter=Status:CrashLoopBackOff`); await page.getByText(/^checkout-api-/).first().click(); await page.getByRole('button', { name: 'Logs' }).first().click(); await expect(page.getByText(/PAYMENTS_TIMEOUT_MS/).first()).toBeVisible(soon); },
  'the memory of sessions climbs': async (page) => { await page.goto(`${base}#${C}/pods/shop/sessions-0`); await page.getByRole('button', { name: '6h', exact: true }).click(); await expect(page.getByText(/now · peak/).first()).toBeVisible(soon); await page.waitForTimeout(400); },
  'the lag is read': async (page) => { await page.goto(`${base}#${C}/x/cnpg/clusters/payments/ledger-db`); await page.getByRole('button', { name: 'Read lag' }).click(); await expect(page.getByRole('cell', { name: /21\.4\s*min/ })).toBeVisible(soon); },
  'the database lists its tables': async (page) => { await page.goto(`${base}#${C}/x/cnpg/clusters/payments/ledger-db`); await page.getByRole('button', { name: 'Connect' }).click(); await expect(page.getByText('entries').first()).toBeVisible(soon); },
  'a key opens': async (page) => { await page.goto(`${base}#${C}/x/redis/shop/sessions/6379`); await page.getByText('0c2edbb8').click(); await expect(page.getByText('cart_items').first()).toBeVisible(soon); },
  'the messages of a topic are read': async (page) => { await page.goto(`${base}#${C}/x/kafka/clusters/kafka/events/topics/order.placed`); await page.getByRole('tab', { name: 'Messages' }).click(); await expect(page.getByText('100 shown')).toBeVisible(soon); await page.locator('[data-message] button').first().click(); await expect(page.getByText('trace-id')).toBeVisible(soon); await page.locator('[data-more]').click(); await expect(page.getByText('200 shown')).toBeVisible(soon); },
  'a consumer group says how far behind it is': async (page) => { await page.goto(`${base}#${C}/x/kafka/clusters/analytics/clickstream?tab=groups`); await page.getByRole('link', { name: 'daily-rollup' }).click(); await expect(page.getByText('Kept by')).toBeVisible(soon); await page.getByRole('tab', { name: 'Members' }).click(); await expect(page.getByText('No member.')).toBeVisible(soon); },
  'the names of the groups and topics stay whole on a tablet': async (page) => { for (const width of [768, 820, 1024]) for (const tab of ['', '?tab=groups']) { await page.setViewportSize({ width, height: 900 }); await page.goto('about:blank'); await page.goto(`${base}#${C}/x/kafka/clusters/kafka/events${tab}`); await expect(page.locator('[data-name]').first()).toBeVisible(soon); const cut = await page.locator('[data-name]').evaluateAll((all) => all.filter((one) => one.scrollWidth > one.clientWidth || one.clientWidth < 20).map((one) => one.textContent)); if (cut.length > 0) throw new Error(`${width}: ${cut.join(', ')}`); } },
  'a write is refused': async (page) => { await page.goto(`${base}#${C}/pods`); await page.waitForTimeout(500); const status = await page.evaluate(async () => (await fetch('/api/c/prod-eu-west/actions', { method: 'POST', body: '{}' })).status); if (status !== 403) throw new Error(String(status)); },
  'a key is not deleted': async (page) => { await page.goto(`${base}#${C}/x/redis/shop/sessions/6379`); await page.waitForTimeout(500); const status = await page.evaluate(async () => (await fetch('/x/prod-eu-west/redis/instances/shop/sessions/6379/key/delete', { method: 'POST', body: '{}' })).status); if (status !== 403) throw new Error(String(status)); },
  'the badge gives the sources and the licenses': async (page) => { await page.goto(`${base}#${C}`); await page.locator('#kt-demo-badge').click(); const links = page.locator('#kt-demo-about a'); await expect(links.first()).toBeVisible(soon); await expect(links).toHaveCount(4); for (const file of ['LICENSE.txt', 'THIRD_PARTY_NOTICES.txt']) { await expect(page.locator(`#kt-demo-about a[href="./${file}"]`)).toBeVisible(); const got = await page.request.get(new URL(file, base).href); if (!got.ok() || (await got.text()).length < 5000) throw new Error(file); } },
  'the sign-in address opens the cluster': async (page) => { await page.goto(`${base}#/login`); await expect(page.getByText('6 of 6 nodes ready')).toBeVisible(soon); await page.evaluate(() => { location.hash = '#/login'; }); await expect(page.getByText('6 of 6 nodes ready')).toBeVisible(soon); },
  'the overview counts what the list holds': async (page) => { await page.goto(`${base}#${C}`); await expect(page.locator('[data-phase="Running"]')).toHaveAttribute('title', 'Running: 294', soon); await page.goto(`${base}#${C}/pods?filter=Status:Running`); await expect(page.getByText('294 listed')).toBeVisible(soon); },
  'nothing leaves the page': async (page) => { await page.goto(`${base}#${C}`); await page.waitForTimeout(300); const left = await page.evaluate(() => new Promise((done) => { const x = new XMLHttpRequest(); x.onload = () => done(true); x.onerror = () => done(false); try { x.open('GET', 'https://example.com/'); x.send(); } catch { done(false); } })); if (left) throw new Error('a request left'); },
};
const only = process.argv[4];
const results = await Promise.all(Object.entries(ACTS).filter(([name]) => only === undefined || name.includes(only)).map(async ([name, act], i) => {
  await new Promise((go) => setTimeout(go, i * 250));
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try { await act(page); const missing = await page.evaluate(() => [...window.__ktDemoMissing]); if (missing.length > 0) throw new Error(`unanswered ${missing.join(', ')}`); return `ok    ${name}`; }
  catch (error) { return `FAIL  ${name}: ${error.message.split('\n').slice(0, 4).join(' ')}`; }
  finally { if (process.argv[3] !== undefined) await page.screenshot({ path: `${process.argv[3]}/act-${name.replaceAll(' ', '-')}.png` }); }
}));
await browser.close();
console.log(results.join('\n'));
process.exit(results.every((one) => one.startsWith('ok')) ? 0 : 1);
