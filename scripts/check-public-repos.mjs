// Every `repo:` in src/data/site.ts must be a PUBLIC GitHub repository.
// Unauthenticated on purpose: a private repository answers 404 and fails the check.
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/data/site.ts', import.meta.url), 'utf8');
const repos = [...src.matchAll(/^\s*repo:\s*'([\w.-]+\/[\w.-]+)'/gm)].map((m) => m[1]);
let bad = 0;
for (const r of repos) {
  const res = await fetch(`https://api.github.com/repos/${r}`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'site-public-ci' } });
  const vis = res.ok ? (await res.json()).visibility : `HTTP ${res.status}`;
  console.log(`${r}: ${vis}`);
  if (vis !== 'public') bad++;
}
if (bad) { console.error(`${bad} repository link(s) not public`); process.exit(1); }
