// Every `repo:` in src/data/site.ts must be a PUBLIC GitHub repository.
// With CI's GITHUB_TOKEN (scoped to this repository only, against rate limits) or none:
// a private repository elsewhere answers 404 either way, and `visibility` must say public.
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/data/site.ts', import.meta.url), 'utf8');
const repos = [...src.matchAll(/^\s*repo:\s*'([\w.-]+\/[\w.-]+)'/gm)].map((m) => m[1]);
let bad = 0;
for (const r of repos) {
  const res = await fetch(`https://api.github.com/repos/${r}`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'site-public-ci', ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) } });
  const vis = res.ok ? (await res.json()).visibility : `HTTP ${res.status}`;
  console.log(`${r}: ${vis}`);
  if (vis !== 'public') bad++;
}
if (bad) { console.error(`${bad} repository link(s) not public`); process.exit(1); }
