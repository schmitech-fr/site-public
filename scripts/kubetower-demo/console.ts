// The console's own routes, answered from the world: lists (searched, filtered and selected as the
// server does), objects, manifests, measurements, changes, logs, Helm and the overview.
import { age, all, between, chance, CLUSTER, CRASH_LINE, get, hex, iso, kinds, loadOf, NAMESPACES, NODES, NOW, RELEASES, titles, VERSION, type Cell, type Fact, type Obj, type Release, type Usage } from './world';

const api = `/api/c/${CLUSTER}`;
const page = (kind: string): string => `/c/${CLUSTER}/${kind}`;
export const pathOf = (obj: Obj): string => `${page(obj.kind)}/${obj.ns === undefined ? '' : `${obj.ns}/`}${obj.name}`;
const ok = (data: unknown) => ({ state: 'ok', data });
const items = (list: unknown[]) => ({ state: list.length === 0 ? 'empty' : 'ok', items: list });

/* ---- columns, as internal/resources/kinds.go declares them --------------------- */

// `#` a figure, `?` filterable, `%` a gauge, `@` an address, `-` hidden until asked for.
const COLUMNS: Record<string, string> = {
  pods: 'Name,Namespace,#Ready,?Status,#Restarts,%CPU,%Memory,-#Containers,-Controlled by,-@IP,?Node,-?QoS,#Age',
  deployments: 'Name,Namespace,#Ready,#Up-to-date,#Available,Image,#Age', statefulsets: 'Name,Namespace,#Ready,#Up-to-date,Image,#Age',
  daemonsets: 'Name,Namespace,#Ready,#Up-to-date,#Available,Image,#Age', replicasets: 'Name,Namespace,#Ready,#Current,Image,-Controlled by,#Age',
  jobs: 'Name,Namespace,?Status,#Completions,#Duration,-Controlled by,#Age', cronjobs: 'Name,Namespace,Schedule,?State,#Active,#Last run,?Last result,#Next run,#Age',
  services: 'Name,Namespace,?Type,@Cluster IP,@External,Ports,#Age', ingresses: 'Name,Namespace,?Class,@Hosts,-@Address,#Age', ingressclasses: 'Name,Controller,Default,#Age',
  configmaps: 'Name,Namespace,#Keys,Names,#Age', secrets: 'Name,Namespace,?Type,#Keys,Key names,#Age', serviceaccounts: 'Name,Namespace,#Secrets,Names,#Age',
  horizontalpodautoscalers: 'Name,Namespace,Reference,#Replicas,#Min,#Max,Metrics,?Status,#Age',
  persistentvolumeclaims: 'Name,Namespace,?Status,#Capacity,%Used,?Access,Volume,?Storage class,#Age', persistentvolumes: 'Name,?Status,#Capacity,%Used,?Access,?Reclaim,Claim,?Storage class,#Age',
  'appprojects.argoproj.io': 'Name,Namespace,#Age',
  storageclasses: 'Name,?Provisioner,?Reclaim,?Binding mode,Default,#Age', nodes: 'Name,?Status,#Taints,%CPU,%Memory,%Disk,?Version,@Internal IP,?Instance type,#Age',
  namespaces: 'Name,?Status,#Age', events: 'Namespace,?Type,?Reason,Object,Message,#Count,#Age',
};
/** Widths a person would leave the columns at, so the long names are read whole. */
const WIDTHS: Record<string, Record<string, number>> = {
  pods: { Name: 300, Namespace: 112, Ready: 82, Status: 172, Restarts: 88, CPU: 88, Memory: 92, Containers: 102, Node: 118, Age: 66 },
  deployments: { Name: 250, Namespace: 130, Ready: 64, 'Up-to-date': 90, Available: 80, Image: 400, Age: 60 },
};
interface Column { key: string; label: string; figure: boolean; filterable: boolean; [rest: string]: unknown }
const columnsOf = (kind: string): Column[] => (COLUMNS[kind] ?? 'Name,Namespace,#Age').split(',').map((text, order) => {
  const marks = /^[#?%@-]*/.exec(text)?.[0] ?? '';
  const label = text.slice(marks.length);
  const figure = marks.includes('#') || marks.includes('%');
  return {
    key: `${label.toLowerCase().replace(/ /g, '-')}-${String(order)}`, label, figure, order, visible: !marks.includes('-'), sortable: true, secondary: marks.includes('-'),
    gauged: marks.includes('%'), copyable: marks.includes('@'), prose: label === 'Message', filterable: marks.includes('?'), ...(figure ? { align: 'end' } : {}), ...(WIDTHS[kind]?.[label] === undefined ? {} : { width: WIDTHS[kind]?.[label] }),
    role: label === 'Name' ? 'name' : label === 'Namespace' ? 'namespace' : label === 'Age' ? 'age' : 'other',
  };
});
const cellOf = (cell: Cell | string | undefined): Cell => (typeof cell === 'string' ? { text: cell } : cell ?? { text: '' });

/* ---- lists -------------------------------------------------------------------------- */

function selected(selector: string, labels: Record<string, string>): boolean {
  return selector.split(',').map((one) => one.trim()).filter(Boolean).every((one) => {
    const differs = /^(.+?)!=(.*)$/.exec(one);
    if (differs) return labels[differs[1] as string] !== differs[2];
    const same = /^(.+?)==?(.*)$/.exec(one);
    return same ? labels[same[1] as string] === same[2] : one.startsWith('!') ? !(one.slice(1) in labels) : one in labels;
  });
}
function searched(needle: string, obj: Obj, columns: Column[]): boolean {
  if (needle === '' || obj.name.toLowerCase().includes(needle)) return true;
  if (columns.some((column, i) => column.label !== 'Namespace' && !column.figure && cellOf(obj.cells[i]).text.toLowerCase().includes(needle))) return true;
  if ((obj.containers ?? []).some((one) => String(one.image).toLowerCase().includes(needle))) return true;
  return Object.entries(obj.labels).some(([key, value]) => value.toLowerCase().includes(needle) || (needle.includes('=') && `${key}=${value}`.toLowerCase().includes(needle)));
}
export function list(kind: string, params: URLSearchParams): unknown {
  const title = titles[kind];
  if (title === undefined) return undefined;
  const columns = columnsOf(kind);
  const within = params.getAll('namespace');
  const needle = (params.get('search') ?? '').trim().toLowerCase();
  const selector = params.get('selector') ?? '';
  const namespaced = columns.some((column) => column.label === 'Namespace');
  const wanted = new Map<number, Set<string>>();
  const filters: Array<{ column: string; value: string }> = [];
  for (const raw of params.getAll('filter')) {
    const cut = raw.indexOf(':');
    const at = columns.findIndex((column) => column.filterable && column.label.toLowerCase() === raw.slice(0, cut).trim().toLowerCase());
    const value = raw.slice(cut + 1).trim();
    if (cut < 0 || at < 0 || value === '') continue;
    wanted.set(at, (wanted.get(at) ?? new Set()).add(value.toLowerCase()));
    filters.push({ column: (columns[at] as Column).key, value });
  }
  const offered = columns.map(() => new Map<string, string>());
  const kept = all(kind).filter((obj) => {
    if (namespaced && within.length > 0 && !within.includes(obj.ns ?? '')) return false;
    if (selector !== '' && !selected(selector, obj.labels)) return false;
    if (!searched(needle, obj, columns)) return false;
    const missed = [...wanted].filter(([at, values]) => !values.has(cellOf(obj.cells[at]).text.toLowerCase())).map(([at]) => at);
    columns.forEach((column, at) => {
      if (!column.filterable || missed.some((one) => one !== at)) return;
      const text = cellOf(obj.cells[at]).text;
      if (text !== '') offered[at]?.set(text.toLowerCase(), text);
    });
    return missed.length === 0;
  });
  if (kind !== 'events') kept.sort((a, b) => (a.ns ?? '').localeCompare(b.ns ?? '') || a.name.localeCompare(b.name));
  const unknown = within.find((name) => !NAMESPACES.includes(name));
  return ok({
    kind, label: title[2], namespaced, count: kept.length, refreshSeconds: 30,
    columns: columns.map(({ figure: _figure, ...column }, at) => (column.filterable ? { ...column, filterValues: [...(offered[at]?.values() ?? [])].sort() } : column)),
    rows: kept.map((obj) => ({
      id: obj.ns === undefined ? obj.name : `${obj.ns}/${obj.name}`, name: obj.name, ...(obj.ns === undefined ? {} : { namespace: obj.ns }),
      cells: Object.fromEntries(columns.map((column, at) => [column.key, cellOf(obj.cells[at])])),
    })),
    ...(within.length === 0 ? {} : { namespaces: within }), ...(unknown === undefined ? {} : { unknownNamespace: unknown }),
    ...(needle === '' ? {} : { search: params.get('search') }), ...(selector === '' ? {} : { selector }), ...(filters.length === 0 ? {} : { filters }),
  });
}

/* ---- one object ------------------------------------------------------------------------ */

const fact = (label: string, value: string, extra: Partial<Fact> = {}): Fact => ({ label, value, pill: false, prose: false, ...extra });
const queryOf = (obj: Obj): string => `?${new URLSearchParams({ kind: obj.kind, ...(obj.ns === undefined ? {} : { namespace: obj.ns }), name: obj.name }).toString()}`;
/** What Argo CD or Helm writes on the objects they carry. */
export function annotationsOf(obj: Obj): Record<string, string> {
  const [title, version] = titles[obj.kind] ?? [obj.kind, 'v1'];
  const group = version.includes('/') ? version.split('/')[0] : '';
  const follows = obj.owner !== undefined || obj.kind === 'pods';
  return {
    ...obj.annotations,
    ...(obj.app !== undefined && !follows ? { 'argocd.argoproj.io/tracking-id': `${obj.app}:${group ?? ''}/${title}:${obj.ns ?? ''}/${obj.name}` } : {}),
    ...(obj.release !== undefined && !follows ? { 'meta.helm.sh/release-name': obj.release, 'meta.helm.sh/release-namespace': RELEASES.find((one) => one.name === obj.release)?.ns ?? '' } : {}),
  };
}
/** An object's own events, and those of what it controls. */
function eventsOf(obj: Obj): unknown[] {
  const under = (one: Obj): Obj[] => {
    const owned = ['replicasets', 'pods', 'jobs'].flatMap(all).filter((each) => each.ns === one.ns && each.owner?.kind === one.kind && each.owner.name === one.name);
    return [one, ...owned.flatMap(under)];
  };
  const about = obj.kind === 'namespaces' ? kinds().filter((kind) => kind !== 'events').flatMap(all).filter((one) => one.ns === obj.name) : under(obj);
  return about.flatMap((one) => one.happenings.map((what) => ({ one, what }))).sort((a, b) => a.what.last - b.what.last)
    .map(({ one, what }) => ({ type: what.type, reason: what.reason, message: what.message, from: what.from, count: what.count, first: iso(what.first), last: iso(what.last),
      ...(one === obj ? {} : { about: { kind: one.kind, title: titles[one.kind]?.[0] ?? one.kind, name: one.name } }) }));
}
const HOLDS_DATA = ['configmaps', 'secrets'];
export function object(obj: Obj): unknown {
  const [title, version] = titles[obj.kind] ?? [obj.kind, 'v1'];
  const query = queryOf(obj);
  const what = obj.kind === 'events' ? obj.body : undefined;
  return ok({
    kind: obj.kind, name: obj.name, ...(obj.ns === undefined ? {} : { namespace: obj.ns }), title,
    tabs: [{ key: 'events', label: 'Events', lazy: false }, { key: 'changes', label: 'Changes', endpoint: `${api}/changes${query}`, lazy: true }, { key: 'manifest', label: 'Manifest', endpoint: `${api}/manifest${query}`, lazy: true }],
    sections: [{ key: 'summary', label: 'Summary', state: 'ok', fields: [
      fact('Kind', title), fact('API version', version), fact('Name', obj.name), ...(obj.ns === undefined ? [] : [fact('Namespace', obj.ns)]), fact('Created', `${iso(obj.min)} (${age(obj.min)} ago)`), ...obj.facts,
    ] }],
    ...(what === undefined ? { events: eventsOf(obj) } : { events: [], event: { message: what.message, reason: what.reason, type: what.type, source: what.reportingComponent, count: what.count, first: what.firstTimestamp, last: what.lastTimestamp, object: `${String(what.involvedObject.kind)}/${String(what.involvedObject.name)}` } }),
    labels: obj.labels, annotations: annotationsOf(obj), relations: obj.relations, actions: [],
    ...(obj.containers === undefined ? {} : { containers: obj.containers }), ...(obj.ports === undefined ? {} : { ports: obj.ports }), ...(obj.urls === undefined ? {} : { urls: obj.urls }),
    ...(obj.usage === undefined ? {} : { metrics: `${api}/metrics${query}` }), ...(HOLDS_DATA.includes(obj.kind) ? { data: `${api}/data${query}` } : {}),
  });
}

/* ---- manifests ----------------------------------------------------------------------------- */

type Token = { text: string; class: string };
const PLAIN = /^[A-Za-z0-9_./@%()•][^:#\n]*$/;
function scalar(value: unknown): Token {
  if (typeof value === 'number') return { text: String(value), class: 'number' };
  if (typeof value === 'boolean' || value === null) return { text: String(value), class: 'boolean' };
  const text = String(value);
  return { text: PLAIN.test(text) && !/^(true|false|null|yes|no|[\d.]+)$/i.test(text) && text.trim() === text ? text : JSON.stringify(text), class: 'string' };
}
export function yaml(value: unknown): Token[][] {
  const lines: Token[][] = [];
  const empty = (one: unknown): Token | undefined => (Array.isArray(one) ? one.length === 0 ? { text: '[]', class: 'punctuation' } : undefined : one !== null && typeof one === 'object' ? Object.keys(one).length === 0 ? { text: '{}', class: 'punctuation' } : undefined : scalar(one));
  const walk = (one: unknown, indent: string, lead: Token[]): void => {
    let first = lead;
    const start = (): Token[] => { const now = first.length > 0 ? first : [{ text: indent, class: 'plain' }]; first = []; return now.filter((token) => token.text !== ''); };
    if (Array.isArray(one)) {
      for (const each of one) {
        const short = empty(each);
        const dash = [...start(), { text: '- ', class: 'punctuation' }];
        if (short !== undefined) lines.push([...dash, short]);
        else walk(each, `${indent}  `, dash);
      }
      return;
    }
    for (const [key, each] of Object.entries(one as object)) {
      if (each === undefined) continue;
      const short = empty(each);
      const head = [...start(), { text: PLAIN.test(key) ? key : JSON.stringify(key), class: 'key' }, { text: ':', class: 'punctuation' }];
      if (short !== undefined) { lines.push([...head, { text: ' ', class: 'plain' }, short]); continue; }
      lines.push(head);
      walk(each, Array.isArray(each) ? indent : `${indent}  `, []);
    }
  };
  walk(value, '', []);
  return lines;
}
const textOf = (lines: Token[][]): string => `${lines.map((line) => line.map((token) => token.text).join('')).join('\n')}\n`;
const panel = (value: unknown) => { const lines = yaml(value); return { lines: lines.map((tokens, i) => ({ number: i + 1, tokens })), raw: textOf(lines) }; };
export function document_(obj: Obj): Record<string, unknown> {
  const [title, version] = titles[obj.kind] ?? [obj.kind, 'v1'];
  const annotations = annotationsOf(obj);
  const uid = hex(`${obj.kind}${obj.ns ?? ''}${obj.name}`, 32);
  return {
    apiVersion: version, kind: title,
    metadata: {
      name: obj.name, namespace: obj.ns, uid: `${uid.slice(0, 8)}-${uid.slice(8, 12)}-4${uid.slice(13, 16)}-a${uid.slice(17, 20)}-${uid.slice(20)}`, creationTimestamp: iso(obj.min), resourceVersion: resourceVersion(obj),
      ...(Object.keys(obj.labels).length === 0 ? {} : { labels: obj.labels }), ...(Object.keys(annotations).length === 0 ? {} : { annotations }),
      ...(obj.owner === undefined ? {} : { ownerReferences: [{ kind: obj.owner.title, name: obj.owner.name, controller: true }] }),
    },
    ...obj.body,
  };
}
const resourceVersion = (obj: Obj): string => String(48_000_000 + between(`${obj.kind}/${obj.name}`, 1, 900_000));
const manifest = (obj: Obj): unknown => ok({ ...panel(document_(obj)), resourceVersion: resourceVersion(obj), editable: false, ...(obj.kind === 'secrets' ? { maskedKeys: Object.keys(obj.data ?? {}) } : {}) });

const data = (obj: Obj): unknown => ok({
  kind: obj.kind, ...(obj.ns === undefined ? {} : { namespace: obj.ns }), name: obj.name, resourceVersion: resourceVersion(obj), editable: false,
  entries: Object.entries(obj.data ?? {}).map(([key, value]) => (obj.kind === 'secrets' ? { key, masked: true, binary: false } : { key, value, masked: false, binary: false })),
});
function changes(obj: Obj): unknown {
  const by = obj.app !== undefined && obj.owner === undefined ? 'argocd-controller' : obj.release !== undefined ? 'helm' : undefined;
  const entries = [
    ...obj.happenings.map((what) => ({ at: iso(what.last), summary: what.message, reason: what.reason, count: what.count, tone: what.type === 'Warning' ? 'warn' : 'normal' })),
    ...(by === undefined ? [] : [{ at: iso(obj.rollouts === undefined ? obj.min : (NOW - Date.parse(obj.rollouts[0].at)) / 60_000), summary: `${by} applied spec`, tone: 'normal' }]),
    { at: iso(obj.min), summary: 'Created', tone: 'normal' },
  ];
  return ok({ entries, entriesState: 'ok', ...(obj.rollouts === undefined ? {} : { rollouts: obj.rollouts, rolloutsState: 'ok' }) });
}

/* ---- measurements ------------------------------------------------------------------------------ */

/** The share of its memory `sessions` held `ago` minutes ago, since its restart 184 minutes ago. */
const climbed = (ago: number): number => 0.36 + 0.64 * Math.sqrt(Math.max(0, 184 - ago) / 184);
const WINDOWS: Record<string, [minutes: number, step: number]> = { '1h': [60, 60], '6h': [360, 300], '24h': [1440, 900], '7d': [10_080, 7200] };
/** A line that ends on what the lists say now: a day's rhythm, a little noise, and the story if there is one. */
export function line(seed: string, now: number, ceiling: number, minutes: number, step: number, story?: Usage['story'], born = Infinity): (number | null)[] {
  const points = Math.round((minutes * 60) / step) + 1;
  const wave = (ago: number) => Math.cos(((ago % 1440) / 1440) * 2 * Math.PI) * 0.12 + Math.sin(ago / 37 + chance(seed) * 6) * 0.03;
  return Array.from({ length: points }, (_, i) => {
    const ago = ((points - 1 - i) * step) / 60;
    if (ago > born) return null;
    const noise = (chance(`${seed}${String(Math.round(ago / (step / 60)))}${String(step)}`) - 0.5) * 0.05;
    if (i === points - 1) return Math.round(now);
    if (story === 'climb') {
      // Fills from its last restart, 184 minutes ago; before that, up to the limit.
      const since = ago <= 184 ? (184 - ago) / 184 : 1 - (((ago - 184) % 1900) / 1900) * 0.7;
      return Math.round(Math.min(ceiling * 0.995, (ago <= 184 ? now * climbed(ago) : ceiling * (0.3 + 0.69 * since)) * (1 + noise / 6)));
    }
    return Math.max(0, Math.round(Math.min(ceiling, now * (1 + wave(ago) - wave(0) + noise))));
  });
}
const mib = (bytes: number): string => bytes >= 1073741824 ? `${(bytes / 1073741824).toFixed(1)} GiB` : `${String(Math.round(bytes / 1048576))} MiB`;
const coresText = (milli: number): string => `${(milli / 1000).toFixed(milli < 1000 ? 2 : 1)} cores`;
const reading = (value: number, text: string) => ({ value, trustworthy: true, text });
function metrics(obj: Obj, params: URLSearchParams): unknown {
  const range = params.get('range') ?? '1h';
  const [minutes, step] = WINDOWS[range] ?? [60, 60];
  const usage = obj.usage;
  if (usage === undefined) return { state: 'absent', reason: { code: 'container_not_started', message: 'No container of this pod is running' } };
  const startedAt = iso(minutes);
  const series = (key: 'cpu' | 'memory', label: string, unit: string) => ({
    key, label, unit, current: reading(usage[key], key === 'cpu' ? coresText(usage.cpu) : mib(usage.memory)),
    data: { startedAt, stepSeconds: step, trustworthy: true, values: line(`${obj.name}${key}`, usage[key], key === 'memory' ? usage.memoryOf : usage.cpuOf * 2, minutes, step, key === 'memory' ? usage.story : undefined, obj.min) },
  });
  return ok({ series: [series('cpu', 'CPU', 'mcores'), series('memory', 'Memory', 'bytes')], zoomable: false, metrics: (['cpu', 'memory'] as const).map((key) => ({ key, label: key === 'cpu' ? 'CPU' : 'Memory', available: true, ...(key === (usage.story === 'climb' ? 'memory' : 'cpu') ? { selected: true } : {}) })), windows: Object.keys(WINDOWS).map((key) => ({ key, label: key, ...(key === range ? { selected: true } : {}) })) });
}

/* ---- logs ------------------------------------------------------------------------------------------ */

const PATHS: Record<string, string[]> = {
  storefront: ['/', '/c/shoes', '/p/trail-runner-3', '/search?q=jacket', '/cart'], 'cart-api': ['/v1/cart', '/v1/cart/items', '/v1/cart/totals'], 'catalog-api': ['/v1/products', '/v1/products/18342', '/v1/categories'],
  'checkout-api': ['/v1/checkout', '/v1/checkout/quote', '/v1/orders'], 'payments-gateway': ['/v1/charges', '/v1/charges/confirm', '/v1/refunds'], 'ledger-api': ['/v1/entries', '/v1/balances', '/v1/statements'],
  'auth-api': ['/oauth/token', '/v1/sessions', '/v1/userinfo'], 'search-api': ['/v1/search', '/v1/suggest'],
};
const INFRA = ['reconciled in {ms}ms', 'cache synced, {n} objects', 'request completed in {ms}ms', 'compaction finished in {ms}ms', 'flushed {n} entries', 'health check ok'];
const KAFKA_SAYS = ['[RaftManager id={id}] Node {id} replicated up to offset {n}', '[SnapshotGenerator id={id}] Creating new KRaft snapshot file snapshot 000000000{n}-0000000004', '[LocalLog partition=__consumer_offsets-{ms}, dir=/var/lib/kafka/data/kafka-log{id}] Rolled new log segment at offset {n} in {ms} ms.', '[GroupCoordinator id={id}] Finished loading of metadata from __consumer_offsets-{ms} in {ms}ms', '[UnifiedLog partition=__consumer_offsets-{ms}, dir=/var/lib/kafka/data/kafka-log{id}] Deleting segments due to log compaction'];
/** What a Redis says around each save, and how full it is. */
const SAVING = ['* {n} changes in 60 seconds. Saving...', '* Background saving started by pid {pid}', '# used_memory {used}M is close to maxmemory 973.00M', '* DB saved on disk', '* Fork CoW for RDB: current {cow} MB, peak {cow} MB, average {cow} MB', '* Background saving terminated with success'];
/** The line of a container `ago` seconds ago; the same line whoever asks. */
function said(obj: Obj, container: string, ago: number): string {
  const stamp = new Date(NOW - ago * 1000).toISOString();
  const seed = `${obj.name}${container}${String(Math.round(ago))}`;
  const ms = between(seed, 3, 96);
  const workload = obj.pod?.workload ?? '';
  const json = (level: string, message: string, more: Record<string, unknown> = {}) => JSON.stringify({ time: stamp, level, msg: message, ...more });
  if (workload === 'sessions') {
    const used = Math.min(972, ((obj.usage?.memory ?? 0) / 1048576) * climbed(ago / 60)).toFixed(2);
    const turn = (((Math.floor((NOW / 1000 - ago) / EVERY) % SAVING.length) + SAVING.length) % SAVING.length);
    const text = (SAVING[turn] as string).replace('{used}', used).replace('{n}', String(between(seed, 10_000, 19_000))).replace('{pid}', String(between(seed, 200, 900))).replaceAll('{cow}', String(between(seed, 9, 38)));
    return `1:M ${stamp} ${text}`;
  }
  if (workload.endsWith('-db')) {
    if (obj.name === 'ledger-db-3') return json(ago % 3 < 1 ? 'warning' : 'info', ago % 3 < 1 ? 'replication lag above the readiness limit' : 'restored WAL file from archive', { logger: 'wal-receiver', instance: obj.name, lag_seconds: Math.round(1284 - ago / 5) });
    return json('info', chance(seed) > 0.5 ? 'checkpoint complete' : 'automatic vacuum of table "app.public.orders"', { logger: 'postgres', instance: obj.name, duration_ms: ms * 9 });
  }
  if (obj.pod?.image.includes('/strimzi/kafka:')) return `${stamp.replace('T', ' ').replace('Z', '')} INFO ${(KAFKA_SAYS[between(seed, 0, KAFKA_SAYS.length - 1)] as string).replaceAll('{n}', String(ms * 21_013)).replaceAll('{ms}', String(ms % 50)).replaceAll('{id}', obj.name.slice(-1))}`;
  if (obj.pod?.image.includes('/redis:')) return `1:M ${stamp} * ${chance(seed) > 0.5 ? 'Background saving terminated with success' : `${String(between(seed, 100, 900))} changes in 300 seconds. Saving...`}`;
  if (workload === 'orders-export' || obj.owner?.kind === 'jobs') return json('info', `processed batch ${String(between(seed, 1, 400))}`, { duration_ms: ms });
  const paths = PATHS[workload];
  if (obj.pod?.image.startsWith('registry.example.com/') && !/csi/.test(workload)) {
    if (/worker|sync|indexer|aggregator/.test(workload)) return json('info', 'message handled', { queue: workload.replace(/-worker$/, ''), attempts: 1, duration_ms: ms * 3 });
    const status = chance(`${seed}s`) > 0.985 ? 503 : chance(`${seed}s`) > 0.95 ? 404 : 200;
    return json(status === 503 ? 'error' : 'info', 'request', { method: chance(`${seed}m`) > 0.7 ? 'POST' : 'GET', path: (paths ?? ['/v1/items', '/v1/status'])[between(`${seed}p`, 0, (paths?.length ?? 2) - 1)], status, duration_ms: ms, trace_id: hex(seed, 16) });
  }
  return `${stamp} INFO ${(INFRA[between(seed, 0, INFRA.length - 1)] as string).replace('{ms}', String(ms)).replace('{n}', String(ms * 13))}`;
}
function crash(obj: Obj, at: number): Array<{ at: string; text: string }> {
  const lines = [
    { level: 'info', msg: 'starting checkout-api', version: obj.pod?.version }, { level: 'info', msg: 'configuration read', source: 'checkout-api-config', keys: 6 },
    { level: 'error', msg: CRASH_LINE, since: '2.42.0' }, { level: 'fatal', msg: 'configuration is not valid, exiting', code: 1 },
  ];
  return lines.map((one, i) => { const when = new Date(NOW - at * 60_000 + i * 140).toISOString(); return { at: when, text: JSON.stringify({ time: when, ...one }) }; });
}
export interface LogLine { at: string; text: string; container: string }
const EVERY = 4;
function podLines(obj: Obj, wanted: string | null, count: number, skip = 0): LogLine[] {
  const names = (obj.containers ?? []).map((one) => one.name as string).filter((name) => wanted === null || wanted === '' || wanted === name);
  return names.flatMap((container) => {
    if (obj.pod?.status === 'CrashLoopBackOff') return skip > 0 ? [] : crash(obj, 3).map((one) => ({ ...one, container }));
    const end = obj.pod?.phase === 'Succeeded' ? obj.min * 60 - 20 : 0;
    const kept = Math.min(count, Math.max(0, Math.floor((obj.min * 60 - end) / EVERY) - skip));
    return Array.from({ length: kept }, (_, i) => { const ago = end + (skip + kept - i) * EVERY; return { at: new Date(NOW - ago * 1000).toISOString(), text: said(obj, container, ago), container }; });
  });
}
/** The pods a log is asked of: a pod, or every pod of what controls them. */
export function podsUnder(obj: Obj): Obj[] {
  if (obj.kind === 'pods') return [obj];
  return ['replicasets', 'pods', 'jobs'].flatMap(all).filter((one) => one.ns === obj.ns && one.owner?.kind === obj.kind && one.owner.name === obj.name).flatMap(podsUnder);
}
export function logs(params: URLSearchParams): { first: LogLine[]; next?: (tick: number) => LogLine } | undefined {
  const obj = get(params.get('kind') ?? 'pods', params.get('namespace') ?? undefined, params.get('name') ?? '');
  if (obj === undefined) return undefined;
  const pods = podsUnder(obj);
  const wanted = params.get('container');
  const tail = Math.min(500, Number(params.get('tailLines') ?? '200') || 200);
  const each = pods.length <= 1 ? tail : Math.ceil(tail / pods.length);
  const first = pods.flatMap((one) => podLines(one, wanted, each)).sort((a, b) => a.at.localeCompare(b.at));
  const live = pods.filter((one) => one.pod?.phase === 'Running' && one.pod.status === 'Running');
  if (params.get('previous') === 'true' || live.length === 0) return { first };
  return {
    first,
    next: (tick) => {
      const one = live[tick % live.length] as Obj;
      const names = (one.containers ?? []).map((each_) => each_.name as string);
      const container = wanted !== null && names.includes(wanted) ? wanted : names[0] as string;
      const at = Date.now();
      return { at: new Date(at).toISOString(), container, text: said(one, container, (NOW - at) / 1000) };
    },
  };
}
function earlier(params: URLSearchParams): unknown {
  const obj = get(params.get('kind') ?? 'pods', params.get('namespace') ?? undefined, params.get('name') ?? '');
  const one = obj === undefined ? undefined : podsUnder(obj)[0];
  if (one === undefined) return undefined;
  const lines = podLines(one, params.get('container'), Number(params.get('page') ?? '200') || 200, Number(params.get('before') ?? '0'));
  return ok({ lines: lines.map((each) => (params.get('timestamps') === 'true' ? `${each.at} ${each.text}` : each.text)), ...(lines.length === 0 ? { stop: 'beginning' } : {}) });
}
function containers(params: URLSearchParams): unknown {
  const obj = get(params.get('kind') ?? 'pods', params.get('namespace') ?? undefined, params.get('name') ?? '');
  const one = obj === undefined ? undefined : podsUnder(obj)[0];
  return one === undefined ? undefined : items((one.containers ?? []).map((each) => ({ name: each.name, init: false, ready: each.status?.ready ?? false, restarts: each.status?.restarts ?? 0 })));
}

/* ---- Helm --------------------------------------------------------------------------------------------- */

const releaseRow = (one: Release) => ({ name: one.name, namespace: one.ns, revision: one.revision, deployedRevision: one.revision, chart: one.chart, chartVersion: one.chartVersion, appVersion: one.appVersion, description: 'Upgrade complete', status: 'deployed', updatedAt: iso(one.min), age: age(one.min), state: 'ok' });
function older(version: string, by: number): string {
  const parts = /^(\D*\d+\.)(\d+)(\..*)$/.exec(version);
  return parts === null ? version : `${parts[1] ?? ''}${String(Math.max(0, Number(parts[2]) - by))}${by === 0 ? parts[3] ?? '' : '.0'}`;
}
function release(one: Release): unknown {
  const kept = Math.min(10, one.revision);
  const apart = Math.min(between(one.name, 11, 29) * 1440, Math.floor((205 * 1440 - one.min) / kept));
  const carried = kinds().filter((kind) => kind !== 'events' && kind !== 'replicasets' && kind !== 'pods').flatMap(all).filter((obj) => obj.release === one.name);
  const documents = carried.flatMap((obj, i) => [...(i === 0 ? [] : [[{ text: '---', class: 'punctuation' }]]), ...yaml({ apiVersion: titles[obj.kind]?.[1], kind: titles[obj.kind]?.[0], metadata: { name: obj.name, namespace: obj.ns, labels: obj.labels }, ...(({ status: _status, ...rest }) => rest)(obj.body) })]);
  return ok({
    release: releaseRow(one), historyMax: 10, valuesSupplied: true, notesRendered: true, manifest: { lines: documents.map((tokens, i) => ({ number: i + 1, tokens })), raw: textOf(documents), editable: false },
    revisions: Array.from({ length: kept }, (_, i) => ({
      revision: one.revision - i, status: i === 0 ? 'deployed' : 'superseded', tone: i === 0 ? 'ok' : 'muted', updatedAt: iso(one.min + i * apart),
      chartVersion: older(one.chartVersion, Math.floor(i / 2)), appVersion: older(one.appVersion, Math.floor(i / 3)), description: i === one.revision - 1 ? 'Install complete' : 'Upgrade complete', ...(i === 0 ? { mark: 'current-and-deployed' } : {}),
    })),
  });
}

/* ---- the overview ----------------------------------------------------------------------------------------- */

const at = (text: string, href: string) => ({ text, href });
const scope = (kind: string, ns: string) => at(ns, `${page(kind)}?namespace=${ns}`);
export function overview(): unknown {
  const pods = all('pods');
  const load = loadOf();
  const machines = NODES.reduce((sum, one) => ({ cores: sum.cores + one.cores, gib: sum.gib + one.gib }), { cores: 0, gib: 0 });
  const GIB = 1073741824;
  const well = (kind: string) => all(kind).filter((obj) => cellOf(obj.cells[2]).tone === 'ok').length;
  const count = (kind: string, judged: boolean) => {
    const total = all(kind).length;
    const healthy = well(kind);
    return { kind, label: titles[kind]?.[2], count: total, ref: at(titles[kind]?.[2] ?? kind, page(kind)), ...(judged ? { healthy, tone: healthy === total ? 'ok' : 'warn', ...(healthy === total ? {} : { note: `${String(total - healthy)} not ready` }) } : {}) };
  };
  // By the status the list shows, so that each count is the filtered list's.
  const phases = (['Running', 'CrashLoopBackOff', 'Completed'] as const).map((status) => ({ phase: status, count: pods.filter((one) => one.pod?.status === status).length, tone: status === 'Running' ? 'ok' : status === 'Completed' ? 'muted' : 'bad' }));
  const top = (key: 'cpu' | 'memory') => pods.filter((one) => one.usage !== undefined).sort((a, b) => (b.usage?.[key] ?? 0) - (a.usage?.[key] ?? 0)).slice(0, 5)
    .map((one) => ({ ref: at(`${one.ns ?? ''}/${one.name}`, pathOf(one)), reading: reading(one.usage?.[key] ?? 0, key === 'cpu' ? coresText(one.usage?.cpu ?? 0) : mib(one.usage?.memory ?? 0)) }));
  const checkout = get('deployments', 'shop', 'checkout-api') as Obj;
  const replica = get('pods', 'payments', 'ledger-db-3') as Obj;
  const restarting = pods.filter((one) => (one.pod?.restarts ?? 0) > 1).sort((a, b) => (b.pod?.restarts ?? 0) - (a.pod?.restarts ?? 0));
  const warnings = all('events').filter((one) => one.body.type === 'Warning');
  const history = (key: 'cpu' | 'memory', label: string, unit: string, now: number, ceiling: number) => ({ key, label, unit, data: { startedAt: iso(360), stepSeconds: 900, trustworthy: true, values: line(`cluster${key}`, now, ceiling, 360, 900).map((one) => (one === null ? null : Math.round(one / 100) / 10)) } });
  return ok({
    cluster: CLUSTER, version: VERSION, collectedAt: new Date().toISOString(), allWell: false, notShown: [],
    nodesSummary: at(`${String(NODES.length)} of ${String(NODES.length)} nodes ready`, page('nodes')), nodesTone: 'ok', workloadsSummary: at(`${String(pods.length)} pods`, page('pods')),
    counts: items([count('deployments', true), count('statefulsets', true), count('daemonsets', true), count('jobs', true), count('cronjobs', false), count('services', false)]), phases: items(phases),
    capacity: items([
      { label: 'CPU', requested: reading(load.cpuAsked / 1000, `${(load.cpuAsked / 1000).toFixed(1)} cores`), capacity: reading(machines.cores, `${String(machines.cores)} cores`), used: reading(load.cpu / 1000, `${(load.cpu / 1000).toFixed(1)} cores`), ref: at('CPU requested', page('nodes')), tone: 'ok' },
      { label: 'Memory', requested: reading(load.memoryAsked / GIB, `${(load.memoryAsked / GIB).toFixed(1)} GiB`), capacity: reading(machines.gib, `${String(machines.gib)} GiB`), used: reading(load.memory / GIB, `${(load.memory / GIB).toFixed(1)} GiB`), ref: at('Memory requested', page('nodes')), tone: 'ok' },
      { label: 'Pods', requested: reading(load.pods, `${String(load.pods)} pods`), capacity: reading(NODES.length * 110, `${String(NODES.length * 110)} pods`), ref: at('Pods scheduled', page('pods')), tone: 'ok' },
    ]),
    history: ok({ caption: '6 hours', zoomable: false, series: [history('cpu', 'CPU used', 'cores', load.cpu, machines.cores * 1000), history('memory', 'Memory used', 'GiB', (load.memory / GIB) * 1000, machines.gib * 1000)] }),
    alerts: items([]),
    trouble: items([
      { kind: at('Deployment', page('deployments')), scope: scope('deployments', 'shop'), object: at('checkout-api', pathOf(checkout)), detail: '5 of 6 replicas available — 3 pods CrashLoopBackOff', since: iso(26), age: '26m', tone: 'bad' },
      { kind: at('Pod', page('pods')), scope: scope('pods', 'payments'), object: at(replica.name, pathOf(replica)), detail: 'Running, not ready — the readiness probe fails', since: iso(74), age: '74m', tone: 'warn' },
    ]),
    restarting: items(restarting.map((one, i) => ({ scope: scope('pods', one.ns ?? ''), object: at(one.name, pathOf(one)), container: one.containers?.[0]?.name, init: false, restarts: one.pod?.restarts,
      ...(one.pod?.workload === 'checkout-api' ? { reason: 'CrashLoopBackOff', lastExitAt: iso(3 + i), age: `${String(3 + i)}m`, tone: 'bad' } : { reason: 'OOMKilled', lastExitAt: iso(184), age: '3h', tone: 'warn' }) }))),
    restartingTotal: restarting.length, top: items([{ label: 'CPU, by pod', entries: top('cpu') }, { label: 'Memory, by pod', entries: top('memory') }]),
    events: items(warnings.map((one) => ({ text: one.body.message, at: one.body.lastTimestamp, age: age(one.min), scope: scope('events', one.ns ?? ''), object: at(`${String(one.body.involvedObject.kind)}/${String(one.body.involvedObject.name)}`, one.about === undefined ? page('events') : pathOf(one.about)), reason: one.body.reason, message: one.body.message, count: one.body.count, tone: 'warn' }))),
    eventsTotal: warnings.length,
  });
}

/* ---- the shell around the pages --------------------------------------------------------------------------------- */

const MENU: Array<[key: string, label: string, slugs: string[]]> = [
  ['workloads', 'Workloads', ['pods', 'deployments', 'statefulsets', 'daemonsets', 'replicasets', 'jobs', 'cronjobs', 'horizontalpodautoscalers']], ['network', 'Network', ['services', 'ingresses', 'ingressclasses']],
  ['config', 'Configuration', ['configmaps', 'secrets', 'serviceaccounts', 'helm']], ['storage', 'Storage', ['persistentvolumeclaims', 'persistentvolumes', 'storageclasses']], ['cluster', 'Cluster', ['nodes', 'namespaces', 'events']],
];
export const nav = (extras: Array<{ text: string; href: string }>): unknown => ok({ groups: [
  ...MENU.map(([key, label, slugs]) => ({ key, label, deferred: false, items: slugs.map((slug) => at(slug === 'helm' ? 'Helm releases' : titles[slug]?.[2] ?? slug, page(slug))) })),
  { key: 'extra', label: 'Extra', deferred: false, items: extras },
] });

/** What the console's own server would answer, or undefined where it knows nothing. */
export function consoleAnswer(path: string, params: URLSearchParams): unknown {
  if (path === '/api/logs/containers') return containers(params);
  if (path === '/api/logs') return earlier(params);
  if (!path.startsWith(`${api}/`)) return undefined;
  const [first, ...rest] = path.slice(api.length + 1).split('/');
  const asked = () => get(params.get('kind') ?? '', params.get('namespace') ?? undefined, params.get('name') ?? '');
  const gone = (kind: string, name: string) => ({ state: 'absent', reason: { code: 'no_such_object', message: `${kind} "${name}" not found` } });
  const about = (answer: (obj: Obj) => unknown): unknown => { const obj = asked(); return obj === undefined ? gone(params.get('kind') ?? '', params.get('name') ?? '') : answer(obj); };
  switch (first) {
    case 'overview': return overview();
    case 'namespaces': return items(NAMESPACES.map((name) => ({ name })));
    case 'manifest': return rest.length === 0 ? about(manifest) : undefined;
    case 'changes': return about(changes);
    case 'data': return rest.length === 0 ? about(data) : undefined;
    case 'metrics': return rest.length === 0 ? about((obj) => metrics(obj, params)) : undefined;
    case 'r': {
      const [kind = '', ...where] = rest;
      if (where.length === 0) return list(kind, params);
      const obj = where.length === 1 ? get(kind, undefined, where[0] as string) : get(kind, where[0], where[1] as string);
      return titles[kind] === undefined ? undefined : obj === undefined ? gone(kind, where.join('/')) : object(obj);
    }
    case 'helm': {
      const within = params.getAll('namespace');
      if (rest.length === 0) return items(RELEASES.filter((one) => within.length === 0 || within.includes(one.ns)).map(releaseRow));
      const one = RELEASES.find((each) => each.ns === rest[0] && each.name === rest[1]);
      if (one === undefined) return gone('release', rest.slice(0, 2).join('/'));
      const revision = Number(params.get('revision') ?? one.revision);
      if (rest[2] === 'values') return ok({ revision, values: textOf(yaml(one.values)) });
      if (rest[2] === 'notes') return ok({ revision, notes: `${one.chart} ${one.chartVersion} is installed in ${one.ns}.\n\n  kubectl -n ${one.ns} get pods -l app.kubernetes.io/part-of=${one.name}\n` });
      return rest.length === 2 ? release(one) : undefined;
    }
    case 'nav': return rest[0] === 'occupancy' ? ok({ kinds: Object.fromEntries(kinds().map((kind) => [kind, { state: 'some' }])) }) : undefined;
    default: return undefined;
  }
}
