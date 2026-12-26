// What the extras read, from the same world: Argo CD's applications, the CloudNativePG clusters
// and the Redis servers. Kafka's answers are in kafka-answers.ts.
import type { Application } from '../app/extras/argocd/data';
import type { ApplicationDetail, Resource } from '../app/extras/argocd/application';
import type { Tracked } from '../app/extras/argocd/tracked';
import type { View as Report } from '../app/extras/argocd/report';
import type { Detail, Lag, Overview as PostgresOverview, Rows, Stats, Summary, Tables } from '../app/extras/cnpg/data';
import type { Deployment as RedisDeployment, Door, InstanceAnswer, Inventory, KeyDetail, KeyRow, Server } from '../app/extras/redis/data';
import { kafka } from './kafka-answers';
import { all, between, chance, CLUSTER, falls, get, hex, iso, LAG, NOW, podsOf, POSTGRES, REDIS, titles, versionsOf, WORKLOADS, type Obj, type Workload } from './world';

const DAY = 1440;
const GIB = 1073741824;

/* ---- Argo CD ---------------------------------------------------------------------- */

const APPS = WORKLOADS.filter((one) => one.app !== undefined);
const DRIFTED = 'pricing-api';
const revisionOf = (w: Workload, version = w.version): string => hex(`${w.name}${version}`, 40);
const sourceOf = (w: Workload) => ({ repoURL: 'https://git.example.com/platform/deploy.git', path: `apps/${w.ns}/${w.name}`, targetRevision: 'main' });
const rolled = (w: Workload, version = w.version): number => {
  const sets = all('replicasets').filter((one) => one.ns === w.ns && one.owner?.name === w.name && String(one.cells[4]).endsWith(`:${version}`));
  return sets[0]?.min ?? between(`${w.name}sync`, 3, 40) * DAY;
};
function lineOf(w: Workload): Application {
  const degraded = w.name === 'checkout-api';
  const drifted = w.name === DRIFTED;
  return {
    namespace: 'argocd', name: w.name, project: w.ns, sync: drifted ? 'OutOfSync' : 'Synced', health: degraded ? 'Degraded' : 'Healthy', deleting: false,
    destination: { server: 'https://kubernetes.default.svc', namespace: w.ns }, source: sourceOf(w), revision: revisionOf(w), automatedSync: !drifted,
    ...(drifted ? { outOfSyncCount: 1 } : {}), ...(degraded ? { healthMessage: 'Deployment "checkout-api" exceeded its progress deadline' } : {}),
    lastSync: { phase: 'Succeeded', startedAt: iso(rolled(w) + 0.3), finishedAt: iso(rolled(w)), message: 'successfully synced (all tasks run)' },
  };
}
const ORDER = ['serviceaccounts', 'configmaps', 'secrets', 'services', 'deployments', 'statefulsets', 'horizontalpodautoscalers', 'ingresses'];
const carriedBy = (app: string): Obj[] => ORDER.flatMap((kind) => all(kind).filter((one) => one.app === app));
function resourceOf(obj: Obj): Resource {
  const [title = obj.kind, api = 'v1'] = titles[obj.kind] ?? [];
  const [group, version] = api.includes('/') ? api.split('/') as [string, string] : ['', api];
  const degraded = obj.kind === 'deployments' && obj.name === 'checkout-api';
  return {
    ...(group === '' ? {} : { group }), version, kind: title, ...(obj.ns === undefined ? {} : { namespace: obj.ns }), name: obj.name, path: obj.kind, requiresPruning: false,
    status: obj.kind === 'horizontalpodautoscalers' && obj.name === DRIFTED ? 'OutOfSync' : 'Synced',
    ...(['services', 'deployments', 'statefulsets', 'ingresses', 'horizontalpodautoscalers'].includes(obj.kind) ? { health: degraded ? 'Degraded' : 'Healthy' } : {}), ...(degraded ? { healthMessage: 'Deployment "checkout-api" exceeded its progress deadline' } : {}),
  };
}
function application(w: Workload): ApplicationDetail {
  const { lastSync, revision, outOfSyncCount: _count, sources: _sources, condition: _condition, source: _source, destination: _destination, automatedSync, ...line } = lineOf(w);
  const versions = versionsOf(w);
  const resources = carriedBy(w.name).map(resourceOf);
  return {
    ...line, projectNamespace: 'argocd', source: sourceOf(w), destination: { server: 'https://kubernetes.default.svc', namespace: w.ns }, automatedSync: automatedSync === true,
    ...(revision === undefined ? {} : { syncRevision: revision }), reconciledAt: iso(1.6), conditions: [], resources,
    operation: { phase: 'Succeeded', ...(lastSync?.message === undefined ? {} : { message: lastSync.message }), startedAt: iso(rolled(w) + 0.3), finishedAt: iso(rolled(w)), automated: automatedSync === true, ...(revision === undefined ? {} : { revision }),
      results: resources.map((one) => ({ kind: one.kind, ...(one.namespace === undefined ? {} : { namespace: one.namespace }), name: one.name, status: 'Synced', message: `${one.kind.toLowerCase()} ${one.kind === 'Deployment' ? 'configured' : 'unchanged'}` })) },
    history: versions.map((version, i) => ({ id: versions.length - i + 20, revision: revisionOf(w, version), startedAt: iso((i === 0 ? rolled(w) : rolled(w, version)) + 0.3 + i * 0.01), deployedAt: iso((i === 0 ? rolled(w) : rolled(w, version)) + i * 0.01), source: sourceOf(w) })),
    events: [{ type: 'Normal', reason: 'OperationCompleted', message: `Sync operation to ${revisionOf(w).slice(0, 7)} succeeded`, count: 1, at: iso(rolled(w)) },
      ...(w.name === 'checkout-api' ? [{ type: 'Normal', reason: 'ResourceUpdated', message: 'Updated health status: Progressing -> Degraded', count: 1, at: iso(16) }] : [])],
  };
}
function tracked(params: URLSearchParams): Tracked | undefined {
  const kind = params.get('kind') ?? '';
  const namespace = params.get('namespace') ?? undefined;
  const name = params.get('name') ?? '';
  const asked = get(kind, namespace, name);
  const nothing = { compared: false, masked: false, fields: [] };
  const self = { kind, ...(namespace === undefined ? {} : { namespace }), name };
  if (asked === undefined) return { ...self, managed: false, copied: false, drift: nothing };
  const through = [];
  let obj: Obj | undefined = asked;
  while (obj?.owner !== undefined) { obj = get(obj.owner.kind, obj.ns, obj.owner.name); if (obj !== undefined) through.push({ kind: obj.kind, ...(obj.ns === undefined ? {} : { namespace: obj.ns }), name: obj.name, path: obj.kind }); }
  const w = obj?.app === undefined ? undefined : APPS.find((one) => one.name === obj?.app);
  if (obj === undefined || w === undefined) return { ...self, managed: false, copied: false, drift: nothing };
  const resource = resourceOf(obj);
  return {
    kind: obj.kind, ...(obj.ns === undefined ? {} : { namespace: obj.ns }), name: obj.name, ...(obj === asked ? {} : { of: { ...self, path: kind }, through }), managed: true, via: 'annotation', copied: false,
    mark: `${w.name}:${resource.group ?? ''}/${resource.kind}:${obj.ns ?? ''}/${obj.name}`, application: application(w), resource, syncedRevision: revisionOf(w), ...(obj.kind === 'secrets' ? { secret: true } : {}),
    drift: { compared: true, masked: obj.kind === 'secrets', fields: resource.status === 'OutOfSync' ? [{ path: 'spec.minReplicas', applied: '4', live: String((obj.body.spec as { minReplicas: number }).minReplicas), change: 'changed' }] : [] },
  };
}
const report = (): Report => ({
  collected: iso(0), state: 'present', allWell: false, sync: [], health: [], areas: [], offenders: [], causes: [], sets: [], setTotal: 0, setFailing: 0, notes: [], projectTotal: all('appprojects.argoproj.io').length,
  projects: all('appprojects.argoproj.io').map(({ name }) => {
    const mine = APPS.filter((one) => one.ns === name);
    return { namespace: 'argocd', name, applications: mine.length, offending: mine.filter((one) => one.name === 'checkout-api' || one.name === DRIFTED).length };
  }),
});
function argocd(rest: string[], params: URLSearchParams): unknown {
  if (rest.length === 0) return { applications: APPS.map(lineOf), complete: true };
  if (rest[0] === 'resource') return tracked(params);
  if (rest[0] === 'settings') return { tool: 'auto', argoUrl: 'https://argocd.example.com' };
  if (rest[0] === 'flux') return { objects: [], complete: true, absent: 'kind_unknown', message: 'This cluster serves no kustomizations.kustomize.toolkit.fluxcd.io, so Flux CD is not installed on it.' };
  if (rest[0] === 'report') return report();
  const w = rest[0] === 'applications' && rest[1] === 'argocd' && rest.length === 3 ? APPS.find((one) => one.name === rest[2]) : undefined;
  return w === undefined ? undefined : application(w);
}

/* ---- CloudNativePG -------------------------------------------------------------------- */

const behind = (w: Workload): boolean => w.name === LAG.cluster;
/** Backups are nightly, at 02:00 UTC; the last one that has had the time to finish comes first. */
const LAST_NIGHT = NOW / 60_000 - (falls('0 2 * * *', Math.floor(NOW / 60_000) - 12, -1, 1)[0] as number);
const backupMinutes = (_: Workload, i: number): number => LAST_NIGHT + i * DAY;
const backups = (w: Workload) => Array.from({ length: 14 }, (_, i) => {
  const begun = backupMinutes(w, i);
  const done = begun - between(`${w.name}${String(i)}took`, 4, 9);
  return { name: `${w.name}-nightly-${iso(done).slice(0, 10).replaceAll('-', '')}`, phase: 'completed', method: 'volumeSnapshot', createdAt: iso(begun), startedAt: iso(begun), stoppedAt: iso(done) };
});
function summary(w: Workload): Summary {
  const pods = podsOf(w.ns, w.name);
  const late = behind(w);
  const certificates = ['server', 'replication', 'ca'].map((what) => ({ secret: `${w.name}-${what}`, expiresAt: iso(-between(`${w.name}${what}`, 34, 83) * DAY) }));
  const instances = pods.map((one, i) => ({ name: one.name, role: i === 0 ? 'primary' as const : 'replica' as const, state: one.name === LAG.instance ? 'replicating' as const : 'healthy' as const, timeline: 3 }));
  return {
    namespace: w.ns, name: w.name, phase: late ? 'Waiting for the instances to become active' : 'Cluster in healthy state', ...(late ? { phaseReason: `Some instances are not yet active: ${LAG.instance}` } : {}),
    health: late ? 'degraded' : 'healthy', expected: w.replicas, ready: pods.filter((one) => one.pod?.ready).length, primary: `${w.name}-1`, target: `${w.name}-1`, timeline: 3, promotedAt: iso(between(`${w.name}up`, 20, 80) * DAY), instances,
    archive: { state: 'ok' }, backup: { state: 'ok', expected: true, late: false, lastSuccess: backups(w)[0]?.stoppedAt ?? '', scheduled: 1, recent: backups(w).slice(0, 7), total: 14 },
    certs: { state: 'ok', earliest: certificates.map((one) => one.expiresAt).sort()[0] as string, list: certificates }, image: `${w.image}:${w.version}`,
    nodesUsed: new Set(pods.map((one) => one.pod?.node)).size, poolers: 0, storageBytes: (w.disk ?? 0) * GIB, createdAt: iso(w.days * DAY),
  };
}
const SOURCES = ['backups', 'scheduledbackups', 'poolers', 'databases'].map((kind) => ({ kind: `${kind}.postgresql.cnpg.io`, state: 'read' as const, complete: true }));
function postgresOverview(): PostgresOverview {
  const clusters = POSTGRES.map(summary);
  const degraded = clusters.filter((one) => one.health === 'degraded').length;
  return { now: iso(0), complete: true, counts: { clusters: clusters.length, healthy: clusters.length - degraded, degraded, switchover: 0, archiveFailing: 0, backupLate: 0, notBackedUp: 0, certsSoon: 0 }, clusters, sources: SOURCES, staleAfterHours: 26, certWarnDays: 7 };
}
const usedPercent = (w: Workload, claim: string): number => Number(/\d+/.exec((get('persistentvolumeclaims', w.ns, claim)?.cells[4] as { text: string }).text)?.[0]);
function postgresDetail(w: Workload): Detail {
  const database = w.name.replace(/-db$/, '');
  return {
    now: iso(0), summary: summary(w),
    members: podsOf(w.ns, w.name).map((one, i) => ({
      ...(summary(w).instances[i] as Summary['instances'][number]), pod: { phase: 'Running', ready: one.pod?.ready === true, restarts: one.pod?.restarts ?? 0, node: one.pod?.node ?? '', startedAt: iso(one.min), roleLabel: i === 0 ? 'primary' : 'replica' },
      data: { claim: one.name, usedBytes: Math.round((usedPercent(w, one.name) / 100) * (w.disk ?? 0) * GIB), capacityBytes: (w.disk ?? 0) * GIB, declaredBytes: (w.disk ?? 0) * GIB, trustworthy: true },
    })),
    conditions: [
      behind(w) ? { type: 'Ready', status: 'False', reason: 'ClusterIsNotReady', message: 'Cluster Is Not Ready', at: iso(LAG.since) } : { type: 'Ready', status: 'True', reason: 'ClusterIsReady', message: 'Cluster is Ready' },
      { type: 'ContinuousArchiving', status: 'True', reason: 'ContinuousArchivingSuccess', message: 'Continuous archiving is working' }, { type: 'LastBackupSucceeded', status: 'True', reason: 'LastBackupSucceeded', message: 'Backup was successful' },
    ],
    events: behind(w) ? [{ type: 'Warning', reason: 'Unhealthy', message: `Readiness probe failed on ${LAG.instance}`, count: 412, at: iso(0.2) }] : [],
    backups: backups(w), scheduled: [{ name: `${w.name}-nightly`, schedule: '0 0 2 * * *', suspended: false, method: 'volumeSnapshot', last: iso(backupMinutes(w, 0)), next: iso(backupMinutes(w, -1)) }], poolers: [],
    declared: [{ kind: 'Database', name: `${w.name}-${database}`, pgName: database, applied: true }], databases: [{ name: database, owner: database, bootstrap: true }], writeService: `${w.name}-rw`, readService: `${w.name}-ro`, sources: SOURCES,
    commands: [{ act: 'backup', line: `kubectl cnpg backup ${w.name} -n ${w.ns}` }, { act: 'restart', line: `kubectl cnpg restart ${w.name} -n ${w.ns}` }, { act: 'reload', line: `kubectl cnpg reload ${w.name} -n ${w.ns}` },
      ...podsOf(w.ns, w.name).slice(1).map((one) => ({ act: 'promote' as const, instance: one.name, line: `kubectl cnpg promote ${w.name} ${one.name} -n ${w.ns}` }))],
  };
}
const lag = (w: Workload): Lag => ({ primary: `${w.name}-1`, replicas: podsOf(w.ns, w.name).slice(1).map((one) => {
  const late = one.name === LAG.instance;
  const small = 0.002 + chance(`${one.name}lag`) * 0.01;
  return { name: one.name, state: late ? 'catchup' : 'streaming', sync: 'async', write: late ? LAG.seconds - 9.2 : small, flush: late ? LAG.seconds - 4.4 : small * 1.6, replay: late ? LAG.seconds : small * 2.3 };
}) });

// The invented tables: name, rows, bytes a row takes, then `column type` pairs; the first column is the key.
const TABLES: Record<string, Array<[string, number, number, string]>> = {
  'orders-db': [['orders', 2_402_118, 412, 'id bigint,customer_id bigint,status text,paid boolean,total numeric(12;2),placed_at timestamptz'], ['order_lines', 9_120_400, 168, 'id bigint,order_id bigint,sku text,quantity integer,unit_price numeric(12;2)'], ['shipments', 2_188_040, 204, 'id bigint,order_id bigint,carrier text,shipped_at timestamptz']],
  'catalog-db': [['products', 48_310, 1180, 'id bigint,sku text,name text,price numeric(12;2),active boolean'], ['categories', 412, 240, 'id integer,name text'], ['reviews', 918_220, 390, 'id bigint,product_id bigint,rating integer,written_at timestamptz']],
  'ledger-db': [['entries', 18_204_551, 196, 'id bigint,account text,amount numeric(14;2),currency text,booked_at timestamptz'], ['accounts', 88_104, 220, 'id bigint,account text,opened_at timestamptz'], ['invoices', 1_840_220, 310, 'id bigint,order_id bigint,total numeric(12;2),issued_at timestamptz']],
  'users-db': [['accounts', 612_940, 420, 'id bigint,plan text,locale text,active boolean,created_at timestamptz'], ['sessions_archive', 7_211_008, 150, 'id bigint,account_id bigint,ended_at timestamptz']],
  'shipping-db': [['parcels', 1_990_312, 260, 'id bigint,order_id bigint,carrier text,weight_g integer,created_at timestamptz'], ['carriers', 9, 512, 'id integer,name text,active boolean']],
};
/** The tables weigh, together, most of what the primary's disk holds. */
const weight = (w: Workload): number => {
  const declared = (TABLES[w.name] ?? []).reduce((sum, [, rows, width]) => sum + rows * width, 0);
  return (0.86 * (usedPercent(w, `${w.name}-1`) / 100) * (w.disk ?? 0) * GIB) / declared;
};
const databaseOf = (w: Workload): string => w.name.replace(/-db$/, '');
const tables = (w: Workload): Tables => ({
  database: databaseOf(w), databases: [databaseOf(w)], role: 'app_read', verified: true, schemas: ['public'], complete: true,
  tables: (TABLES[w.name] ?? []).map(([name, rows, width]) => ({ schema: 'public', name, kind: 'table' as const, rows, bytes: Math.round(rows * width * weight(w)) })).sort((a, b) => a.name.localeCompare(b.name)),
});
const stats = (w: Workload): Stats => ({
  database: databaseOf(w), verified: true, version: w.version, startedAt: iso(podsOf(w.ns, w.name)[0]?.min ?? 0), connections: between(`${w.name}c`, 24, 71), maxConnections: 200, cacheHit: 0.97 + chance(w.name) * 0.028,
  commits: between(`${w.name}k`, 9_000_000, 88_000_000), rollbacks: between(`${w.name}r`, 300, 4000), deadlocks: 0,
  databases: [{ name: databaseOf(w), bytes: tables(w).tables.reduce((sum, one) => sum + one.bytes, 0) }, { name: 'postgres', bytes: 7_861_740 }],
  replicas: podsOf(w.ns, w.name).slice(1).map((one) => ({ name: one.name, state: one.name === LAG.instance ? 'catchup' : 'streaming', lagBytes: one.name === LAG.instance ? LAG.bytes : between(`${one.name}b`, 0, 9000) })),
});
const WORDS: Record<string, string[]> = {
  status: ['placed', 'packed', 'shipped', 'delivered', 'returned'], carrier: ['north-post', 'swift-parcel', 'green-bike'], plan: ['free', 'plus', 'business'], locale: ['en', 'fr', 'de', 'es'], currency: ['EUR', 'USD', 'GBP'],
  name: ['Trail Runner', 'Rain Jacket', 'Wool Beanie', 'City Backpack', 'Desk Lamp'], account: ['sales', 'refunds', 'fees', 'taxes'],
};
function value(table: string, column: string, type: string, row: number): string {
  const seed = `${table}${column}${String(row)}`;
  if (type === 'boolean') return chance(seed) > 0.12 ? 'true' : 'false';
  if (type.startsWith('numeric')) return (4 + chance(seed) * 240).toFixed(2);
  if (type === 'timestamptz') return iso(row * 3.7 + chance(seed)).replace('T', ' ').replace('Z', '+00');
  if (column === 'sku') return `SKU-${String(between(seed, 10_000, 48_310))}`;
  if (type === 'text') { const words = WORDS[column] ?? ['—']; return words[between(seed, 0, words.length - 1)] as string; }
  if (column === 'rating') return String(between(seed, 2, 5));
  if (column === 'quantity') return String(between(seed, 1, 4));
  return String(between(seed, 1000, 612_940));
}
interface Ask { cursor?: string; filters?: Array<{ column: string; op: string; value?: string }>; sort?: { column: string; desc?: boolean } }
const PAGE = 50;
function rowsOf(w: Workload, name: string, ask: Ask): Rows | undefined {
  const table = TABLES[w.name]?.find((one) => one[0] === name);
  if (table === undefined) return undefined;
  const columns = table[3].split(',').map((one, i) => { const cut = one.indexOf(' '); return { name: one.slice(0, cut), type: one.slice(cut + 1).replace(';', ','), ...(i === 0 ? { primary: true } : {}) }; });
  const total = Math.min(table[1], 500);
  let rows = Array.from({ length: total }, (_, i) => columns.map((column, at) => (at === 0 ? String(table[1] - i) : value(name, column.name, column.type, i))));
  const compare = (a: string, b: string) => (a !== '' && b !== '' && !Number.isNaN(Number(a)) && !Number.isNaN(Number(b)) ? Number(a) - Number(b) : a.localeCompare(b));
  for (const filter of ask.filters ?? []) {
    const at = columns.findIndex((column) => column.name === filter.column);
    const to = filter.value ?? '';
    const tests: Record<string, (text: string) => boolean> = { eq: (t) => t === to, ne: (t) => t !== to, lt: (t) => compare(t, to) < 0, gt: (t) => compare(t, to) > 0, le: (t) => compare(t, to) <= 0, ge: (t) => compare(t, to) >= 0, contains: (t) => t.toLowerCase().includes(to.toLowerCase()), starts: (t) => t.startsWith(to), null: () => false, notnull: () => true };
    rows = rows.filter((row) => tests[filter.op]?.(row[at] ?? '') ?? true);
  }
  if (ask.sort !== undefined) {
    const at = columns.findIndex((column) => column.name === ask.sort?.column);
    rows.sort((a, b) => compare(a[at] ?? '', b[at] ?? '') * (ask.sort?.desc === true ? -1 : 1));
  }
  const start = Number(ask.cursor ?? '') || 0;
  const more = start + PAGE < rows.length;
  return { schema: 'public', table: name, columns, rows: rows.slice(start, start + PAGE).map((row) => row.map((text) => ({ text }))), verified: true, columnsTotal: columns.length, more, key: 'primary', start, ...(more ? { next: String(start + PAGE) } : {}), ...((ask.filters?.length ?? 0) > 0 ? { filtered: true } : {}) };
}
function cnpg(rest: string[], body: unknown): unknown {
  if (rest.length === 0) return postgresOverview();
  const roles = (one: Obj) => ({ role: one.labels['cnpg.io/instanceRole'] as string, cluster: one.labels['cnpg.io/cluster'] as string });
  if (rest[0] === 'pods') {
    const members = POSTGRES.flatMap((w) => podsOf(w.ns, w.name));
    if (rest.length === 1) return { complete: true, pods: Object.fromEntries(members.map((one) => [`${one.ns ?? ''}/${one.name}`, roles(one)])) };
    const one = members.find((each) => each.ns === rest[1] && each.name === rest[2]);
    const w = one === undefined ? undefined : POSTGRES.find((each) => each.ns === one.ns && each.name === one.pod?.workload);
    return one === undefined || w === undefined ? { problem: 404, code: 'not_instance', message: 'This pod is not a CloudNativePG instance' } : { pod: one.name, role: roles(one).role, of: summary(w) };
  }
  const w = rest[0] === 'clusters' ? POSTGRES.find((one) => one.ns === rest[1] && one.name === rest[2]) : undefined;
  if (w === undefined) return undefined;
  switch (rest[3]) {
    case undefined: return postgresDetail(w);
    case 'lag': return lag(w);
    case 'stats': return stats(w);
    case 'tables': return rest.length === 4 ? tables(w) : rowsOf(w, rest[5] ?? '', (body ?? {}) as Ask);
    case 'statement': return { problem: 404, code: 'sql_unavailable', message: 'Not in the demo' };
    default: return undefined;
  }
}

/* ---- Redis -------------------------------------------------------------------------------- */

const door = (w: Workload): Door => ({ namespace: w.ns, service: w.name, port: 6379, portName: 'tcp-redis', why: 'the port is named tcp-redis', role: 'primary', roleFrom: 'info' });
function deployment(w: Workload): RedisDeployment {
  const pods = podsOf(w.ns, w.name);
  const workload = `${w.kind}/${w.name}`;
  const names = pods.map((one) => one.name);
  const have = pods.filter((one) => one.pod?.ready).length;
  return {
    key: `d:${w.ns}/${w.name}`, name: w.name, evidence: w.release === undefined ? ['workload', 'pods'] : ['workload', 'pods', 'release'], ...(w.release === undefined ? {} : { release: w.release }), workloads: [workload],
    members: [{ key: `${w.ns}/${w.name}`, pods: names, behind: names[0] ?? '', ready: have, reachable: true, endpointless: false, doors: [door(w)], role: 'primary', roleFrom: 'info', workloads: [workload] }],
    health: 'healthy', ready: have, total: pods.length, engine: 'Redis', engineFrom: 'image', version: '7.4', image: `${w.image}:${w.version}`, primary: names[0] ?? '', nodes: names.map((name) => ({ name, role: 'primary', state: 'ready' })),
  };
}
function inventory(scope: string): Inventory {
  const inside = REDIS.filter((w) => scope === '' || w.ns === scope);
  return { scope, complete: true, services: inside.length, members: inside.length, redises: inside.length, namespaces: [...new Set(inside.map((w) => w.ns))].sort().map((name) => ({ name, deployments: inside.filter((w) => w.ns === name).map(deployment) })) };
}
const KEYS: Record<string, [prefix: string, type: string, count: number, ttl: string]> = {
  sessions: ['session', 'hash', 1_842_310, '29m'], 'cart-cache': ['cart', 'hash', 218_442, '6d 23h'], 'product-cache': ['product', 'string', 48_310, '11h'], 'idempotency-keys': ['charge', 'string', 91_204, '23h'],
  'token-cache': ['token', 'string', 64_118, '14m'], 'query-cache': ['query', 'list', 122_480, '4m'], 'argocd-redis': ['app|resources-tree', 'string', 212, '1h'],
};
const keysOf = (w: Workload): KeyRow[] => {
  const [prefix, type, , ttl] = KEYS[w.name] ?? ['key', 'string', 1, ''];
  return Array.from({ length: 160 }, (_, i) => ({ name: `${prefix}:${hex(`${w.name}${String(i)}`, 8)}`, type, ttl, memory: between(`${w.name}m${String(i)}`, 88, 940) }));
};
const usedBytes = (w: Workload): number => podsOf(w.ns, w.name)[0]?.usage?.memory ?? 0;
function probe(w: Workload): InstanceAnswer {
  const server: Server = { engine: 'Redis', version: w.version, mode: 'standalone', databases: 16, role: 'primary', replicas: 0 };
  const [, , count] = KEYS[w.name] ?? ['', '', 0];
  return { instance: door(w), pod: podsOf(w.ns, w.name)[0]?.name ?? '', db: 0, server, overview: { keys: count, usedMemory: `${(usedBytes(w) / 1048576).toFixed(1)} MiB`, clients: between(`${w.name}clients`, 12, 88), keyspace: [{ index: 0, keys: count, expires: Math.round(count * 0.98) }] } };
}
const glob = (pattern: string): RegExp => new RegExp(`^${pattern.replace(/[.+^${}()|\\]/g, '\\$&').replaceAll('*', '.*').replaceAll('?', '.')}$`, 'i');
function keyDetail(w: Workload, name: string): KeyDetail {
  const row = keysOf(w).find((one) => one.name === name) ?? { name, type: 'string', ttl: 'no expiry', memory: 96 };
  const entries = row.type === 'hash'
    ? [{ field: w.name === 'sessions' ? 'cart_items' : 'items', value: String(between(name, 1, 9)) }, { field: 'currency', value: 'EUR' }, { field: 'updated_at', value: iso(between(name, 1, 28)) }]
    : row.type === 'list' ? Array.from({ length: 5 }, (_, i) => ({ value: `product:${String(between(name + String(i), 1000, 48_310))}` }))
      : [{ value: JSON.stringify({ id: between(name, 1000, 48_310), state: 'ok', at: iso(between(name, 1, 200)) }) }];
  return { name, type: row.type, ttl: row.ttl, encoding: row.type === 'hash' || row.type === 'list' ? 'listpack' : 'embstr', memory: `${String(row.memory ?? 96)} B`, length: entries.length, entries };
}
function redis(rest: string[], params: URLSearchParams): unknown {
  if (rest.length === 0) return inventory(params.get('ns') ?? '');
  const w = REDIS.find((one) => one.ns === rest[1] && one.name === rest[2]);
  if (rest[0] === 'services') return { namespace: rest[1] ?? '', service: rest[2] ?? '', deployments: w === undefined ? [] : [deployment(w)] };
  if (rest[0] !== 'instances' || w === undefined || rest[3] !== '6379') return undefined;
  if (rest[4] === 'probe') return probe(w);
  const db = Number(params.get('db') ?? '0');
  if (rest[4] === 'key') return { ...probe(w), db, key: keyDetail(w, params.get('key') ?? params.get('raw') ?? '') };
  if (rest[4] !== undefined) return undefined;
  const match = params.get('match') ?? '';
  const start = Number(params.get('cursor') ?? '0') || 0;
  const found = db !== 0 ? [] : keysOf(w).filter((one) => match === '' || glob(match.includes('*') ? match : `*${match}*`).test(one.name));
  const end = start + 50;
  return { ...probe(w), db, scan: { match, cursor: String(start), done: end >= found.length, ...(end >= found.length ? {} : { next: String(end) }), keys: found.slice(start, end) } } satisfies InstanceAnswer;
}

/** What an extra's own server would answer, or undefined where it knows nothing. */
export function extraAnswer(path: string, params: URLSearchParams, body: unknown): unknown {
  const [, , cluster, key, ...rest] = path.split('/');
  if (cluster !== CLUSTER) return undefined;
  const parts = rest.filter((one) => one !== '');
  return key === 'argocd' ? argocd(parts, params) : key === 'cnpg' ? cnpg(parts, body) : key === 'kafka' ? kafka(parts, body) : key === 'redis' ? redis(parts, params) : undefined;
}
