// Invented workloads for the demo's lists, in the shape the console's list endpoint answers
// (`/api/c/{cluster}/r/{kind}`). Generic names, documentation addresses, nothing real.

type Cell = { text: string; tone?: string; gauge?: { percent: number; tone: string } };
type Column = Record<string, unknown>;

const END = { align: 'end' };
function column(label: string, order: number, extra: Record<string, unknown> = {}): Column {
  return {
    key: `${label.toLowerCase().replace(/ /g, '-')}-${String(order)}`, label, visible: true, order, sortable: true,
    secondary: false, gauged: false, copyable: false, prose: false, filterable: false,
    role: order === 0 ? 'name' : order === 1 ? 'namespace' : 'other', ...extra,
  };
}

const NODES = ['worker-01', 'worker-02', 'worker-03'];
export const NAMESPACE_NAMES = ['argocd', 'cert-manager', 'ingress-nginx', 'kube-system', 'observability', 'payments', 'shop-prod', 'shop-staging'];

interface App { name: string; ns: string; kind: 'Deployment' | 'StatefulSet' | 'DaemonSet'; replicas: number; image: string; cpu: number; mem: number; age: string; trouble?: string }
const APPS: App[] = [
  { name: 'storefront-web', ns: 'shop-prod', kind: 'Deployment', replicas: 3, image: 'ghcr.io/example/storefront:4.2.0', cpu: 24, mem: 58, age: '6h' },
  { name: 'cart-api', ns: 'shop-prod', kind: 'Deployment', replicas: 2, image: 'ghcr.io/example/cart-api:2.8.1', cpu: 18, mem: 44, age: '2d' },
  { name: 'catalog-search', ns: 'shop-prod', kind: 'Deployment', replicas: 2, image: 'ghcr.io/example/catalog-search:1.3.0', cpu: 41, mem: 83, age: '9d' },
  { name: 'storefront-web', ns: 'shop-staging', kind: 'Deployment', replicas: 1, image: 'ghcr.io/example/storefront:4.3.0-rc.1', cpu: 9, mem: 31, age: '40m', trouble: 'CrashLoopBackOff' },
  { name: 'ledger-api', ns: 'payments', kind: 'Deployment', replicas: 2, image: 'ghcr.io/example/ledger-api:1.14.2', cpu: 12, mem: 40, age: '3d' },
  { name: 'payments-db', ns: 'payments', kind: 'StatefulSet', replicas: 3, image: 'ghcr.io/cloudnative-pg/postgresql:17.2', cpu: 35, mem: 71, age: '58d' },
  { name: 'argocd-server', ns: 'argocd', kind: 'Deployment', replicas: 1, image: 'quay.io/argoproj/argocd:v3.2.1', cpu: 8, mem: 22, age: '41d' },
  { name: 'argocd-application-controller', ns: 'argocd', kind: 'StatefulSet', replicas: 1, image: 'quay.io/argoproj/argocd:v3.2.1', cpu: 64, mem: 86, age: '41d' },
  { name: 'cert-manager', ns: 'cert-manager', kind: 'Deployment', replicas: 1, image: 'quay.io/jetstack/cert-manager-controller:v1.19.0', cpu: 3, mem: 15, age: '88d' },
  { name: 'ingress-nginx-controller', ns: 'ingress-nginx', kind: 'DaemonSet', replicas: 3, image: 'registry.k8s.io/ingress-nginx/controller:v1.14.0', cpu: 15, mem: 33, age: '88d' },
  { name: 'prometheus', ns: 'observability', kind: 'StatefulSet', replicas: 1, image: 'quay.io/prometheus/prometheus:v3.7.0', cpu: 31, mem: 72, age: '12d' },
  { name: 'grafana', ns: 'observability', kind: 'Deployment', replicas: 1, image: 'docker.io/grafana/grafana:12.2.0', cpu: 6, mem: 27, age: '12d' },
  { name: 'node-exporter', ns: 'observability', kind: 'DaemonSet', replicas: 3, image: 'quay.io/prometheus/node-exporter:v1.10.0', cpu: 2, mem: 8, age: '130d' },
  { name: 'coredns', ns: 'kube-system', kind: 'Deployment', replicas: 2, image: 'registry.k8s.io/coredns/coredns:v1.12.1', cpu: 4, mem: 12, age: '130d' },
];

const suffix = (seed: string, n: number): string => {
  let h = 0; for (const c of seed + n) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h.toString(36).slice(-5).padStart(5, 'x');
};

function rowOf(name: string, namespace: string | undefined, columns: Column[], texts: Array<string | Cell>) {
  const cells: Record<string, Cell> = {};
  [name, ...(namespace === undefined ? [] : [namespace]), ...texts].forEach((t, at) => {
    cells[columns[at]?.key as string] = typeof t === 'string' ? { text: t } : t;
  });
  return { id: namespace === undefined ? name : `${namespace}/${name}`, name, ...(namespace === undefined ? {} : { namespace }), cells };
}

const page = (kind: string, label: string, namespaced: boolean, columns: Column[], rows: unknown[]) =>
  ({ state: 'ok', data: { kind, label, namespaced, columns, rows } });

const gauge = (text: string, percent: number): Cell => ({ text, gauge: { percent, tone: percent > 80 ? 'warn' : 'ok' } });

function pods() {
  const cols = [column('Name', 0), column('Namespace', 1), column('Ready', 2, END),
    column('Status', 3, { filterable: true, filterValues: ['CrashLoopBackOff', 'Running'] }), column('Restarts', 4, END),
    column('CPU', 5, { ...END, gauged: true }), column('Memory', 6, { ...END, gauged: true }), column('Controlled by', 7, { secondary: true }),
    column('Node', 8, { filterable: true, filterValues: NODES }), column('Age', 9, END)];
  const rows = APPS.flatMap((a) => Array.from({ length: a.replicas }, (_, i) => {
    const name = a.kind === 'StatefulSet' ? `${a.name}-${i}` : a.kind === 'DaemonSet' ? `${a.name}-${suffix(a.name, i)}` : `${a.name}-7d9f8b6c4-${suffix(a.name + a.ns, i)}`;
    const bad = a.trouble !== undefined;
    return rowOf(name, a.ns, cols, [bad ? '0/1' : '1/1', { text: a.trouble ?? 'Running', tone: bad ? 'warn' : 'ok' }, bad ? '14' : String(i % 3 === 2 ? 1 : 0),
      gauge(`${Math.round(a.cpu * 4.2)}m`, a.cpu), gauge(`${Math.round(a.mem * 9)} MiB`, a.mem),
      `${a.kind === 'Deployment' ? 'ReplicaSet' : a.kind}/${a.name}`, NODES[(i + a.name.length) % 3]!, a.age]);
  }));
  return page('pods', 'Pods', true, cols, rows);
}

function controllers(kind: App['kind'], plural: string, label: string) {
  const cols = [column('Name', 0), column('Namespace', 1), column('Ready', 2, END), column('Image', 3), column('Age', 4, END)];
  return page(plural, label, true, cols, APPS.filter((a) => a.kind === kind).map((a) =>
    rowOf(a.name, a.ns, cols, [{ text: `${a.trouble ? 0 : a.replicas}/${a.replicas}`, tone: a.trouble ? 'warn' : 'ok' }, a.image, a.age])));
}

function simple(plural: string, label: string, namespaced: boolean, headers: string[], rows: Array<[string, string | undefined, ...string[]]>) {
  const cols = [column('Name', 0), ...(namespaced ? [column('Namespace', 1)] : []), ...headers.map((h, i) => column(h, i + (namespaced ? 2 : 1)))];
  return page(plural, label, namespaced, cols, rows.map(([n, ns, ...t]) => rowOf(n, ns, cols, t)));
}

const TITLES: Record<string, [string, string]> = {
  pods: ['Pod', 'v1'], deployments: ['Deployment', 'apps/v1'], statefulsets: ['StatefulSet', 'apps/v1'], daemonsets: ['DaemonSet', 'apps/v1'],
  jobs: ['Job', 'batch/v1'], cronjobs: ['CronJob', 'batch/v1'], services: ['Service', 'v1'], ingresses: ['Ingress', 'networking.k8s.io/v1'],
  configmaps: ['ConfigMap', 'v1'], secrets: ['Secret', 'v1'], events: ['Event', 'v1'], nodes: ['Node', 'v1'], namespaces: ['Namespace', 'v1'],
};
const fact = (label: string, value: string, tone?: string) => ({ label, value, prose: false, pill: tone !== undefined, ...(tone ? { tone } : {}) });

/** Each listed object's drawer: its summary and its row, read-only (no tabs, no actions). */
function details(base: string, kind: string, listing: ReturnType<typeof page>): Record<string, unknown> {
  const [title, apiVersion] = TITLES[kind] ?? [kind, 'v1'];
  const cols = listing.data.columns;
  const out: Record<string, unknown> = {};
  for (const row of listing.data.rows as Array<{ name: string; namespace?: string; cells: Record<string, Cell> }>) {
    const own = cols.slice(row.namespace === undefined ? 1 : 2).map((c) => {
      const cell = row.cells[c.key as string];
      return fact(c.label as string, cell?.text ?? '—', cell?.tone);
    });
    if (kind === 'secrets') own.push(fact('Data', 'Not in the demo'));
    const path = row.namespace === undefined ? `${base}/${row.name}` : `${base}/${row.namespace}/${row.name}`;
    out[path] = { state: 'ok', data: { kind, name: row.name, ...(row.namespace === undefined ? {} : { namespace: row.namespace }), title, tabs: [],
      sections: [
        { key: 'summary', label: 'Summary', state: 'ok', fields: [fact('Kind', title), fact('API version', apiVersion), fact('Name', row.name),
          ...(row.namespace === undefined ? [] : [fact('Namespace', row.namespace)])] },
        { key: 'own', label: title, state: 'ok', fields: own },
      ], actions: [] } };
  }
  return out;
}

export function lists(cluster: string): Record<string, unknown> {
  const r = (k: string) => `/api/c/${cluster}/r/${k}`;
  const pages = listPages(r);
  const all: Record<string, unknown> = { ...pages };
  for (const [path, listing] of Object.entries(pages)) Object.assign(all, details(path, path.split('/').pop()!, listing as ReturnType<typeof page>));
  return all;
}

function listPages(r: (k: string) => string): Record<string, ReturnType<typeof page>> {
  return {
    [r('pods')]: pods(),
    [r('deployments')]: controllers('Deployment', 'deployments', 'Deployments'),
    [r('statefulsets')]: controllers('StatefulSet', 'statefulsets', 'StatefulSets'),
    [r('daemonsets')]: controllers('DaemonSet', 'daemonsets', 'DaemonSets'),
    [r('jobs')]: simple('jobs', 'Jobs', true, ['Completions', 'Duration', 'Age'], [
      ['nightly-report-29411280', 'payments', '1/1', '2m 14s', '9h'], ['catalog-reindex-29411940', 'shop-prod', '1/1', '6m 02s', '3h'],
      ['db-backup-29411520', 'payments', '0/1', '—', '5h']]),
    [r('cronjobs')]: simple('cronjobs', 'CronJobs', true, ['Schedule', 'Last run', 'Age'], [
      ['nightly-report', 'payments', '0 2 * * *', '9h', '60d'], ['catalog-reindex', 'shop-prod', '0 */6 * * *', '3h', '22d'],
      ['db-backup', 'payments', '30 1 * * *', '5h', '58d']]),
    [r('services')]: simple('services', 'Services', true, ['Type', 'Cluster IP', 'Ports', 'Age'], [
      ['storefront-web', 'shop-prod', 'ClusterIP', '198.51.100.21', '80/TCP', '88d'], ['cart-api', 'shop-prod', 'ClusterIP', '198.51.100.22', '8080/TCP', '88d'],
      ['ledger-api', 'payments', 'ClusterIP', '198.51.100.31', '8080/TCP', '60d'], ['payments-db-rw', 'payments', 'ClusterIP', '198.51.100.32', '5432/TCP', '58d'],
      ['ingress-nginx-controller', 'ingress-nginx', 'LoadBalancer', '198.51.100.10', '80/TCP, 443/TCP', '88d'], ['grafana', 'observability', 'ClusterIP', '198.51.100.41', '3000/TCP', '12d']]),
    [r('ingresses')]: simple('ingresses', 'Ingresses', true, ['Class', 'Hosts', 'Age'], [
      ['storefront', 'shop-prod', 'nginx', 'shop.example.com', '88d'], ['storefront', 'shop-staging', 'nginx', 'staging.shop.example.com', '22d'],
      ['grafana', 'observability', 'nginx', 'grafana.example.com', '12d'], ['argocd', 'argocd', 'nginx', 'argocd.example.com', '41d']]),
    [r('configmaps')]: simple('configmaps', 'ConfigMaps', true, ['Keys', 'Age'], [
      ['storefront-config', 'shop-prod', '6', '6h'], ['cart-api-config', 'shop-prod', '4', '2d'], ['ledger-api-config', 'payments', '5', '3d'],
      ['argocd-cm', 'argocd', '9', '41d'], ['coredns', 'kube-system', '1', '130d'], ['grafana-dashboards', 'observability', '14', '12d']]),
    [r('secrets')]: simple('secrets', 'Secrets', true, ['Type', 'Keys', 'Age'], [
      ['storefront-tls', 'shop-prod', 'kubernetes.io/tls', '2', '60d'], ['cart-api-env', 'shop-prod', 'Opaque', '3', '2d'],
      ['payments-db-app', 'payments', 'kubernetes.io/basic-auth', '2', '58d'], ['argocd-secret', 'argocd', 'Opaque', '5', '41d']]),
    [r('events')]: simple('events', 'Events', true, ['Type', 'Reason', 'Object', 'Message', 'Last seen'], [
      ['storefront-web.18a2f', 'shop-staging', 'Warning', 'BackOff', 'Pod/storefront-web-7d9f8b6c4-k2x9a', 'Back-off restarting failed container web', '1m'],
      ['worker-03.18a2e', 'default', 'Warning', 'NodeHasInsufficientMemory', 'Node/worker-03', 'Node worker-03 status is now: MemoryPressure', '12m'],
      ['catalog-reindex.18a1c', 'shop-prod', 'Normal', 'Completed', 'Job/catalog-reindex-29411940', 'Job completed', '3h'],
      ['storefront-web.18a1b', 'shop-prod', 'Normal', 'ScalingReplicaSet', 'Deployment/storefront-web', 'Scaled up replica set storefront-web-7d9f8b6c4 to 3', '6h'],
      ['storefront.18a10', 'shop-prod', 'Normal', 'Issuing', 'Certificate/storefront-tls', 'The certificate has been successfully issued', '6h']]),
    [r('nodes')]: simple('nodes', 'Nodes', false, ['Status', 'Roles', 'Version', 'Age'],
      NODES.map((n, i) => [n, undefined, i === 2 ? 'Ready, MemoryPressure' : 'Ready', i === 0 ? 'control-plane' : 'worker', 'v1.31.4', '130d'])),
    [r('namespaces')]: simple('namespaces', 'Namespaces', false, ['Status', 'Age'], NAMESPACE_NAMES.map((n) => [n, undefined, 'Active', '130d'])),
  };
}
