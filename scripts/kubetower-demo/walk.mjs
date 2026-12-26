// Walks the built demo in a browser and fails on a read nobody answered, a page error, an alert,
// a page wider than the screen or a request that leaves the demo.
// Usage: node walk.mjs <address of the demo> <out-dir> [seconds]     (PLAYWRIGHT=<a file beside @playwright/test>)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const { chromium } = createRequire(process.env.PLAYWRIGHT ?? import.meta.url)('@playwright/test');
const [base, dir, seconds = '40'] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const C = '/c/prod-eu-west';
const SEEN = { overview: C, pods: `${C}/pods`, crash: `${C}/pods?filter=Status:CrashLoopBackOff`, checkout: `${C}/deployments/shop/checkout-api`, sessions: `${C}/pods/shop/sessions-0`, config: `${C}/configmaps/shop/checkout-api-config`,
  secret: `${C}/secrets/shop/checkout-api-env`, nodes: `${C}/nodes`, events: `${C}/events`, helm: `${C}/helm`, release: `${C}/helm/ingress-nginx/ingress-nginx`, argocd: `${C}/x/argocd`, application: `${C}/x/argocd/applications/argocd/checkout-api`, cnpg: `${C}/x/cnpg`,
  ledger: `${C}/x/cnpg/clusters/payments/ledger-db`, table: `/w${C}/x/cnpg/clusters/shop/orders-db/table?db=orders&schema=public&table=orders`, redis: `${C}/x/redis`, redisone: `${C}/x/redis/shop/sessions/6379`, kafka: `${C}/x/kafka`, kafkaone: `${C}/x/kafka/clusters/kafka/events`, groups: `${C}/x/kafka/clusters/kafka/events?tab=groups`, brokers: `${C}/x/kafka/clusters/kafka/events?tab=brokers`, acls: `${C}/x/kafka/clusters/kafka/events?tab=acls`,
  topic: `${C}/x/kafka/clusters/kafka/events/topics/order.placed`, group: `${C}/x/kafka/clusters/analytics/clickstream/group?id=daily-rollup`, settings: '/settings', volumes: `${C}/persistentvolumeclaims` };
const browser = await chromium.launch();
const faults = new Set();
const queue = Object.values(SEEN);
const known = new Set(queue);
let walked = 0;
async function open(page, at, inside = false) {
  const errors = [];
  const hear = (error) => errors.push(error.message);
  page.on('pageerror', hear);
  if (inside) await page.evaluate((to) => { window.__ktDemoMissing.clear(); location.hash = to; }, at);
  else { await page.goto('about:blank'); await page.goto(`${base}#${at}`); }
  await page.waitForFunction(() => (document.querySelector('main')?.innerText ?? '').trim().length >= 20 && document.querySelector('[aria-busy=true]') === null, undefined, { timeout: 5000 }).catch(() => undefined);
  await page.waitForTimeout(inside ? 200 : 350);
  const found = await page.evaluate(() => ({
    missing: [...window.__ktDemoMissing], wide: document.documentElement.scrollWidth - innerWidth,
    alerts: [...document.querySelectorAll('[role=alert]')].map((one) => one.textContent.trim().slice(0, 140)).filter(Boolean),
    links: [...document.querySelectorAll('a[href^="#/"]')].map((one) => one.getAttribute('href').slice(1)), lost: /No such page in this console/.test(document.body.innerText), empty: (document.querySelector('main')?.innerText ?? '').trim().length < 20,
  }));
  page.off('pageerror', hear);
  for (const one of [...errors.map((text) => `error ${text}`), ...found.missing.map((text) => `unanswered ${text}`), ...found.alerts.map((text) => `alert ${text}`), ...(found.wide > 0 ? [`${found.wide}px too wide`] : []), ...(found.empty ? ['nothing drawn'] : []), ...(found.lost ? ['no such page'] : [])]) faults.add(`${at} ${page.viewportSize().width}: ${one}`);
  return found.links;
}
async function tab(width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('request', (one) => { if (!one.url().startsWith(base) && !/^(data|blob|about):/.test(one.url())) faults.add(`left the demo: ${one.url()}`); });
  return page;
}
const end = Date.now() + Number(seconds) * 1000;
await Promise.all([[1280, 800], [390, 844]].map(async ([width, height]) => {
  const page = await tab(width, height);
  for (const [name, at] of Object.entries(SEEN)) { await open(page, at).then((links) => { for (const one of links) if (!known.has(one)) { known.add(one); queue.push(one); } }); await page.screenshot({ path: `${dir}/${name}-${width}.png` }); }
}));
let next = Object.keys(SEEN).length;
await Promise.all([1, 2, 3, 4].map(async () => {
  const page = await tab(1280, 800);
  await open(page, C);
  while (next < queue.length && Date.now() < end) { const at = queue[next++]; walked++; for (const one of await open(page, at, true)) if (!known.has(one)) { known.add(one); queue.push(one); } }
}));
await browser.close();
console.log(`${Object.keys(SEEN).length} pages at two widths, then ${walked} of the ${queue.length} addresses found`);
console.log([...faults].join('\n') || 'no fault');
process.exit(faults.size === 0 ? 0 : 1);
