// The demo tells one story: every name a page gives leads to an object, every count is the list's.
import { describe, expect, it, vi } from 'vitest';
import { answer } from './answers';
import { logs } from './console';
import { all, CLUSTER, falls, get, kinds, loadOf, NODES, podsOf } from './world';

const api = `/api/c/${CLUSTER}`;
const ask = (path: string, body?: unknown): any => {
  const url = new URL(path, 'http://demo.invalid');
  return answer(decodeURIComponent(url.pathname), url.searchParams, body);
};
const rows = (query: string): any[] => ask(`${api}/r/${query}`).data.rows;

/** Every console address found anywhere in an answer. */
function hrefs(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const one of value) hrefs(one, found);
  else if (value !== null && typeof value === 'object') for (const [key, one] of Object.entries(value)) {
    if (key === 'href' && typeof one === 'string') found.add(one); else hrefs(one, found);
  }
  return found;
}
/** What an address opens, asked as its page asks it; the reason it opens nothing, if so. */
function dead(href: string): string | undefined {
  const [path = '', query = ''] = href.split('?');
  const [, , , kind = '', ...where] = path.split('/');
  if (kind === 'x') return undefined;
  const got = ask(kind === 'helm' ? `${api}/helm` : `${api}/r/${[kind, ...where].join('/')}${query === '' ? '' : `?${query}`}`);
  if (got?.state !== 'ok') return href;
  return where.length === 0 && kind !== 'helm' && got.data.rows.length === 0 ? `${href} (empty)` : undefined;
}

describe('the world', () => {
  it('is a cluster of about three hundred pods that fits on its nodes', () => {
    expect(all('pods').length).toBeGreaterThan(270);
    expect(all('pods').length).toBeLessThan(340);
    for (const node of NODES) {
      const load = loadOf(node.name);
      expect(load.pods, node.name).toBeLessThan(110);
      expect(load.cpuAsked, node.name).toBeLessThan(node.cores * 1000);
      expect(load.memoryAsked, node.name).toBeLessThan(node.gib * 1073741824);
    }
  });
  it('names nothing that is not there', () => {
    const lost: string[] = [];
    for (const obj of kinds().flatMap(all)) {
      for (const one of obj.relations) if (one.linkable && get(one.kind ?? '', one.namespace, one.name ?? '') === undefined) lost.push(`${obj.kind}/${obj.name} -> ${one.kind ?? ''}/${one.name ?? ''}`);
      if (obj.owner !== undefined && !['Cluster', 'StrimziPodSet'].includes(obj.owner.title) && get(obj.owner.kind, obj.ns, obj.owner.name) === undefined) lost.push(`${obj.name} is owned by ${obj.owner.name}`);
    }
    expect(lost).toEqual([]);
  });
  it('fails in three places and no other', () => {
    expect([...new Set(all('pods').filter((one) => one.pod?.phase === 'Running' && !one.pod.ready).map((one) => one.pod?.workload))].sort()).toEqual(['checkout-api', 'ledger-db']);
    expect([...new Set(all('pods').filter((one) => (one.pod?.restarts ?? 0) > 1).map((one) => one.pod?.workload))].sort()).toEqual(['checkout-api', 'sessions']);
    expect([...new Set(all('events').filter((one) => one.body.type === 'Warning').map((one) => one.about?.pod?.workload))].sort()).toEqual(['checkout-api', 'ledger-db']);
  });
});

describe('the lists', () => {
  it.each(kinds())('%s: a cell for each column, and each row opens', (kind) => {
    const { data } = ask(`${api}/r/${kind}`);
    expect(new Set(all(kind).map((one) => one.cells.length))).toEqual(new Set([data.columns.length]));
    expect(data.rows).toHaveLength(all(kind).length);
    for (const row of data.rows) {
      const where = row.namespace === undefined ? row.name : `${row.namespace}/${row.name}`;
      const query = `kind=${kind}${row.namespace === undefined ? '' : `&namespace=${row.namespace}`}&name=${row.name}`;
      const { data: object } = ask(`${api}/r/${kind}/${where}`);
      expect(ask(`${api}/manifest?${query}`).data.raw).toContain(`name: ${row.name}`);
      expect(ask(`${api}/changes?${query}`).state).toBe('ok');
      if (object.metrics !== undefined) expect(ask(object.metrics).data.series).toHaveLength(2);
      if (object.data !== undefined) expect(ask(object.data).state).toBe('ok');
    }
  });
  it('are narrowed by namespace, filter, search and selector', () => {
    const shop = rows('pods?namespace=shop');
    expect(new Set(shop.map((one) => one.namespace))).toEqual(new Set(['shop']));
    expect(rows('pods?namespace=shop&namespace=payments').length).toBeGreaterThan(shop.length);
    expect(rows('pods?filter=Status:CrashLoopBackOff').map((one) => one.name)).toHaveLength(3);
    expect(rows('pods?search=ledger').every((one) => /ledger/.test(JSON.stringify(one)))).toBe(true);
    expect(rows('pods?selector=app.kubernetes.io/name%3Dcart-api')).toHaveLength(9);
    expect(ask(`${api}/r/pods?filter=Status:Running&filter=Node:worker-01`).data.filters).toHaveLength(2);
    expect(rows('pods?search=nothing-like-this')).toEqual([]);
  });
});

describe('the pages agree', () => {
  const { data } = ask(`${api}/overview`);
  it('the overview counts what the lists hold', () => {
    for (const one of data.counts.items) expect(one.count, one.kind).toBe(rows(one.kind).length);
    expect(data.phases.items.reduce((sum: number, one: any) => sum + one.count, 0)).toBe(rows('pods').length);
    for (const one of data.phases.items) expect(rows(`pods?filter=Status:${one.phase}`), one.phase).toHaveLength(one.count);
  });
  it('the overview and the menu lead somewhere', () => {
    expect([...hrefs(data), ...hrefs(ask(`${api}/nav`))].map(dead).filter(Boolean)).toEqual([]);
  });
  it('Argo CD carries objects the lists hold', () => {
    const { applications } = ask(`/x/${CLUSTER}/argocd/`);
    expect(applications.filter((one: any) => one.health !== 'Healthy').map((one: any) => one.name)).toEqual(['checkout-api']);
    for (const one of applications) {
      const { resources } = ask(`/x/${CLUSTER}/argocd/applications/${one.namespace}/${one.name}`);
      expect(resources.length, one.name).toBeGreaterThan(2);
      for (const each of resources) expect(get(each.path, each.namespace, each.name), `${one.name} ${each.name}`).toBeDefined();
    }
    const pod = podsOf('shop', 'checkout-api')[0];
    expect(ask(`/x/${CLUSTER}/argocd/resource?kind=pods&namespace=shop&name=${pod?.name ?? ''}`).application.health).toBe('Degraded');
  });
  it('Postgres is the pods, claims and services of the lists', () => {
    const { clusters } = ask(`/x/${CLUSTER}/cnpg/`);
    expect(clusters.filter((one: any) => one.health !== 'healthy').map((one: any) => one.name)).toEqual(['ledger-db']);
    for (const one of clusters) {
      const at = `/x/${CLUSTER}/cnpg/clusters/${one.namespace}/${one.name}`;
      const detail = ask(at);
      for (const each of detail.members) { expect(get('pods', one.namespace, each.name)).toBeDefined(); expect(get('persistentvolumeclaims', one.namespace, each.data.claim)).toBeDefined(); }
      expect(get('services', one.namespace, detail.writeService)).toBeDefined();
      expect(get('services', one.namespace, detail.readService)).toBeDefined();
      for (const table of ask(`${at}/tables`).tables) expect(ask(`${at}/tables/public/${table.name}`, { cursor: '' }).rows.length, table.name).toBeGreaterThan(0);
      expect(ask(`${at}/lag`).replicas).toHaveLength(one.instances.length - 1);
    }
  });
  it('Redis is the pods and services of the lists', () => {
    for (const one of ask(`/x/${CLUSTER}/redis/`).namespaces.flatMap((each: any) => each.deployments.map((d: any) => ({ ns: each.name, ...d })))) {
      expect(get('services', one.ns, one.name)).toBeDefined();
      const at = `/x/${CLUSTER}/redis/instances/${String(one.ns)}/${String(one.name)}/6379`;
      expect(ask(at).pod).toBe(one.nodes[0].name);
      expect(ask(`${at}/key?key=${encodeURIComponent(ask(at).scan.keys[0].name)}`).key.entries.length).toBeGreaterThan(0);
    }
  });
  it('Kafka is the pods, claims, services and secrets of the lists', () => {
    const { clusters } = ask(`/x/${CLUSTER}/kafka/`);
    expect(clusters.map((one: any) => one.name)).toEqual(['clickstream', 'events']);
    for (const one of clusters) {
      const at = `/x/${CLUSTER}/kafka/clusters/${String(one.namespace)}/${String(one.name)}`;
      const detail = ask(at);
      const state = ask(`${at}/brokers`, {});
      expect(get('services', one.namespace, `${String(one.name)}-kafka-bootstrap`)).toBeDefined();
      for (const user of detail.users) expect(get('secrets', one.namespace, user.name), user.name).toBeDefined();
      expect(state.brokers.reduce((sum: number, b: any) => sum + b.leaders, 0)).toBe(state.topics.reduce((sum: number, t: any) => sum + t.partitions, 0));
      for (const b of state.brokers) {
        expect(get('pods', one.namespace, b.pod)?.pod?.node).toBe(detail.nodes[b.id].node);
        const claim = get('persistentvolumeclaims', one.namespace, `data-${String(b.pod)}`);
        const taken = Math.round((1 - b.disk.usable / b.disk.total) * 100);
        expect(claim?.facts.find((f) => f.label === 'Used')?.value).toBe(`${String(taken)}%`);
        // The topics are what the volume holds, with little beside them.
        const held = (b.disk.used / b.disk.total) * 100;
        expect(held, one.name).toBeLessThan(taken); expect(held, one.name).toBeGreaterThan(taken - 3);
      }
    }
  });
  it('a consumer group is the pods of its service, and its lag the messages it has not read', () => {
    for (const [ns, name] of [['kafka', 'events'], ['analytics', 'clickstream']]) {
      const at = `/x/${CLUSTER}/kafka/clusters/${String(ns)}/${String(name)}`;
      const { groups } = ask(`${at}/groups`, {});
      for (const g of groups) {
        const d = ask(`${at}/group`, { group: g.id });
        expect(d.group).toEqual(g);
        expect(d.members.length, g.id).toBe(g.id === 'daily-rollup' ? 0 : all('pods').filter((one) => one.pod?.workload === g.id).length);
        for (const m of d.members) { expect(get('pods', all('pods').find((one) => one.name === m.client)?.ns, m.client)?.pod?.ip).toBe(m.host); expect(d.partitions.filter((p: any) => p.member === m.id)).toHaveLength(m.partitions); }
        expect(d.partitions.reduce((sum: number, p: any) => sum + p.lag, 0)).toBe(g.lag);
        for (const p of d.partitions) {
          const there = ask(`${at}/topic`, { topic: p.topic }).partitions[p.partition];
          expect(p.end).toBe(there.end); expect(p.committed).toBeGreaterThanOrEqual(there.begin); expect(p.committed).toBeLessThanOrEqual(p.end);
        }
      }
      expect(Object.keys(all('configmaps').find((one) => one.name === 'cart-api-config')?.data ?? {})).toContain('KAFKA_BROKERS');
    }
  });
  it('the messages of a topic go on page after page, both ways', () => {
    const at = `/x/${CLUSTER}/kafka/clusters/kafka/events/messages`;
    const seen = new Set<string>();
    let next: any[] = [];
    let before = Infinity;
    for (let page = 0; page < 3; page++) {
      const got = ask(at, { topic: 'order.placed', from: 'newest', at: next });
      expect(got.messages).toHaveLength(100);
      for (const m of got.messages) { expect(m.timestamp).toBeLessThanOrEqual(before); before = m.timestamp; const id = `${String(m.partition)}/${String(m.offset)}`; expect(seen.has(id)).toBe(false); seen.add(id); }
      next = got.next;
    }
    const time = Date.now() - 3_600_000;
    const since = ask(at, { topic: 'order.placed', from: 'time', time, at: [] }).messages;
    expect(since[0].timestamp).toBeGreaterThanOrEqual(time); expect(since[0].timestamp).toBeLessThan(time + 60_000);
    const first = ask(at, { topic: 'order.placed.dead-letter', from: 'offset', offset: 0, at: [] });
    expect(first.next).toEqual([]); expect(first.messages.length).toBeGreaterThan(10); expect(first.messages.length).toBeLessThan(100);
    const key = atob(first.messages[3].key);
    expect(ask(at, { topic: 'order.placed.dead-letter', from: 'newest', search: key.toLowerCase(), at: [] }).messages.map((m: any) => m.offset)).toEqual([first.messages[3].offset]);
    expect(ask(at, { topic: '__consumer_offsets', from: 'newest', at: [] }).problem).toBe(403);
  });
  it('sessions weighs the same wherever it is read', () => {
    const mib = 963;
    const { data: panel } = ask(ask(`${api}/r/pods/shop/sessions-0`).data.metrics);
    const memory = panel.series.find((one: any) => one.key === 'memory');
    expect(Math.round(memory.data.values.at(-1) / 1048576)).toBe(mib);
    expect(memory.current.text).toBe(`${String(mib)} MiB`);
    expect(ask(`/x/${CLUSTER}/redis/instances/shop/sessions/6379/probe`).overview.usedMemory).toBe(`${String(mib)}.0 MiB`);
    const said = logs(new URLSearchParams({ kind: 'pods', namespace: 'shop', name: 'sessions-0', tailLines: '60' }))?.first.map((one) => one.text.replace(/^1:M \S+ /, '').replace(/[\d.]+/g, 'n')) ?? [];
    expect(new Set(said).size).toBeGreaterThan(4);
    expect(said.filter((one) => /[{}]/.test(one))).toEqual([]);
  });
  it('a CronJob ran when its schedule says', () => {
    expect(falls('*/20 * * * *', 61, -1, 2)).toEqual([60, 40]);
    expect(falls('0 */6 * * *', 361, 1, 1)).toEqual([720]);
    for (const one of all('cronjobs')) {
      const at = new Date(one.body.status.lastScheduleTime).getTime() / 60_000;
      expect(falls(one.body.spec.schedule, Math.round(at), -1, 1), one.name).toEqual([Math.round(at)]);
    }
  });
  it('every release opens, with its values and notes', () => {
    for (const one of ask(`${api}/helm`).items) {
      const at = `${api}/helm/${String(one.namespace)}/${String(one.name)}`;
      expect(ask(at).data.manifest.lines.length, one.name).toBeGreaterThan(5);
      expect(ask(`${at}/values?revision=1`).state).toBe('ok');
      expect(ask(`${at}/notes?revision=1`).state).toBe('ok');
    }
  });
  it('the crash says in its log what its settings lack', () => {
    const pod = rows('pods?filter=Status:CrashLoopBackOff')[0];
    const { first, next } = logs(new URLSearchParams({ kind: 'pods', namespace: 'shop', name: pod.name })) as NonNullable<ReturnType<typeof logs>>;
    expect(first.some((one) => one.text.includes('PAYMENTS_TIMEOUT_MS'))).toBe(true);
    expect(next).toBeUndefined();
    expect(Object.keys(get('configmaps', 'shop', 'checkout-api-config')?.data ?? {})).not.toContain('PAYMENTS_TIMEOUT_MS');
    for (const one of all('pods')) expect(logs(new URLSearchParams({ kind: 'pods', namespace: one.ns ?? '', name: one.name }))?.first.length, one.name).toBeGreaterThan(0);
  });
});

describe('at any hour', () => {
  it.each(['00:03', '01:10', '02:04', '05:59', '12:00', '23:58'])('opened at %s UTC', async (hour) => {
    vi.useFakeTimers({ now: new Date(`2027-01-31T${hour}:30Z`), toFake: ['Date'] });
    vi.resetModules();
    const then = await import('./world');
    const asked = await import('./answers');
    expect(then.all('pods')).toHaveLength(all('pods').length);
    for (const one of then.all('jobs')) expect(one.min, one.name).toBeGreaterThan(0);
    for (const one of (asked.answer(`/x/${CLUSTER}/cnpg/`, new URLSearchParams(), undefined) as any).clusters) expect(new Date(one.backup.lastSuccess).getTime()).toBeLessThan(Date.now());
    vi.useRealTimers();
  });
});
