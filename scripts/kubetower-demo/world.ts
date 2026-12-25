// The one invented cluster every page of the demo is derived from: an online shop, six nodes,
// about three hundred pods. Fixed seed, so two visits see the same names; dates are relative to
// the page's opening. Everything is made up: example.com names, documentation addresses.
//
// Three things are wrong, and every page that could show them does:
//   shop/checkout-api      a release 26 minutes ago lacks a setting: its new pods crash
//   payments/ledger-db-3   a Postgres replica far behind its primary
//   shop/sessions          a Redis close to its memory limit, restarted by it earlier today

import { brokersOf, KAFKA, usersOf } from './kafka';

export const CLUSTER = 'prod-eu-west';
export const VERSION = 'v1.31.4';
export const NOW = Date.now();
const DAY = 1440;

export type Tone = 'normal' | 'muted' | 'ok' | 'warn' | 'bad';
export interface Cell { text: string; sort?: string | number; tone?: Tone; gauge?: { percent: number; tone: Tone }; copy?: string; hint?: string; badge?: string }
export interface Relation { role: string; kind?: string; namespace?: string; name?: string; label: string; detail?: string; mounts?: string[]; selector?: string; linkable: boolean }
export interface Fact { label: string; value: string; tone?: Tone; pill: boolean; prose: boolean; copy?: string }
export interface Happening { type: 'Normal' | 'Warning'; reason: string; message: string; from: string; count: number; first: number; last: number }
export interface Usage { cpu: number; cpuOf: number; memory: number; memoryOf: number; story?: 'leak' | 'climb' }
export interface Obj {
  kind: string; ns?: string; name: string;
  /** Minutes since it was created. */
  min: number;
  labels: Record<string, string>; annotations: Record<string, string>;
  /** What follows `metadata` in its manifest. */
  body: Record<string, any>;
  cells: Array<Cell | string>;
  facts: Fact[]; relations: Relation[]; happenings: Happening[];
  owner?: { kind: string; title: string; name: string };
  containers?: any[]; ports?: any[]; urls?: any[]; usage?: Usage;
  data?: Record<string, string>; rollouts?: any[]; pod?: Pod; about?: Obj;
  /** The Argo CD application that carries it, and the Helm release that installed it. */
  app?: string; release?: string;
}
export interface Pod { workload: string; node: string; status: string; ready: boolean; restarts: number; image: string; version: string; ip: string; phase: string }

export const iso = (minutes: number): string => new Date(NOW - minutes * 60_000).toISOString().replace(/\.\d+Z$/, 'Z');
export function age(minutes: number): string {
  if (minutes < 2) return `${String(Math.max(1, Math.round(minutes * 60)))}s`;
  if (minutes < 120) return `${String(Math.round(minutes))}m`;
  if (minutes < 2 * DAY) return `${String(Math.floor(minutes / 60))}h`;
  return `${String(Math.floor(minutes / DAY))}d`;
}
export function hash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return h >>> 0;
}
/** A number in [0, 1) that is always the same for the same words. */
export const chance = (seed: string): number => hash(seed) / 4294967296;
export const between = (seed: string, from: number, to: number): number => from + Math.floor(chance(seed) * (to - from + 1));
const LETTERS = 'bcdfghjklmnpqrstvwxz2456789';
export function letters(seed: string, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) out += LETTERS[hash(`${seed}:${String(i)}`) % LETTERS.length];
  return out;
}
export const hex = (seed: string, length: number): string => {
  let out = '';
  for (let i = 0; out.length < length; i++) out += hash(`${seed}/${String(i)}`).toString(16).padStart(8, '0');
  return out.slice(0, length);
};

/* ---- cells and facts ------------------------------------------------------- */

const num = (value: number): Cell => ({ text: String(value), sort: value });
const old = (minutes: number): Cell => ({ text: age(minutes), sort: minutes });
const ready = (have: number, want: number): Cell => ({ text: `${String(have)}/${String(want)}`, sort: want === 0 ? 1 : have / want, tone: have === want ? 'ok' : have === 0 ? 'bad' : 'warn' });
const percent = (value: number): Cell => ({ text: `${String(value)}%`, sort: value, gauge: { percent: value, tone: value >= 90 ? 'bad' : value >= 80 ? 'warn' : 'ok' } });
const NONE: Cell = { text: '—' };
export const fact = (label: string, value: string, extra: Partial<Fact> = {}): Fact => ({ label, value, pill: extra.tone !== undefined, prose: false, ...extra });
const link = (role: string, kind: string, namespace: string | undefined, name: string, extra: Partial<Relation> = {}): Relation =>
  ({ role, kind, ...(namespace === undefined ? {} : { namespace }), name, label: name, linkable: true, ...extra });
const event = (type: Happening['type'], reason: string, message: string, from: string, count: number, first: number, last: number): Happening => ({ type, reason, message, from, count, first, last });

const objects = new Map<string, Obj>();
const byKind = new Map<string, Obj[]>();
export const keyOf = (kind: string, ns: string | undefined, name: string): string => `${kind}/${ns ?? ''}/${name}`;
function add(obj: Partial<Obj> & Pick<Obj, 'kind' | 'name' | 'min'>): Obj {
  const whole: Obj = { labels: {}, annotations: {}, body: {}, cells: [], facts: [], relations: [], happenings: [], ...obj };
  const key = keyOf(whole.kind, whole.ns, whole.name);
  if (objects.has(key)) throw new Error(`two objects are named ${key}`);
  objects.set(key, whole);
  byKind.set(whole.kind, [...(byKind.get(whole.kind) ?? []), whole]);
  return whole;
}
export const all = (kind: string): Obj[] => byKind.get(kind) ?? [];
export const get = (kind: string, ns: string | undefined, name: string): Obj | undefined => objects.get(keyOf(kind, ns, name));
export const kinds = (): string[] => [...byKind.keys()];

/* ---- nodes ------------------------------------------------------------------ */

export interface NodeSpec { name: string; cores: number; gib: number; ip: string; min: number; type: string; control: boolean }
export const NODES: NodeSpec[] = [
  { name: 'control-plane-01', cores: 4, gib: 16, ip: '203.0.113.240', min: 211 * DAY, type: 'standard-4', control: true },
  ...[1, 2, 3, 4, 5].map((n) => ({ name: `worker-0${String(n)}`, cores: 24, gib: 96, ip: `203.0.113.${String(240 + n)}`, min: (n < 4 ? 211 : 96) * DAY, type: 'standard-24', control: false })),
];
const WORKERS = NODES.filter((node) => !node.control);

/* ---- workloads ---------------------------------------------------------------- */

type WorkloadKind = 'Deployment' | 'StatefulSet' | 'DaemonSet' | 'Cluster' | 'StrimziPodSet' | 'Static';
export interface Workload {
  ns: string; name: string; kind: WorkloadKind; replicas: number; image: string; version: string;
  /** Requested per pod: millicores and MiB; then how much of each is used, in percent. */
  cpu: number; mem: number; busy: number; full: number;
  days: number; port?: number; portName?: string; side?: string[]; disk?: number;
  config?: Record<string, string>; secret?: string[]; hpa?: [number, number]; release?: string; host?: boolean; app?: string;
  rolled?: number; what?: 'http' | 'worker' | 'redis' | 'postgres' | 'kafka' | 'infra';
  /** The first container's name; ports beside the first; the volumes' use, in percent. */
  main?: string; more?: Array<[string, number]>; used?: number;
}
export const WORKLOADS: Workload[] = [];
const REGISTRY = 'registry.example.com';
type Extra = Partial<Workload>;

/** One of the shop's own services, delivered by Argo CD. */
function own(ns: string, name: string, replicas: number, version: string, cpu: number, mem: number, busy: number, full: number, extra: Extra = {}): void {
  WORKLOADS.push({
    ns, name, kind: 'Deployment', replicas, image: `${REGISTRY}/${ns}/${name}`, version, cpu, mem, busy, full, days: between(name, 40, 205),
    port: 8080, portName: 'http', app: name, what: 'http', rolled: between(`${name}~`, 1, 19) * DAY + between(name, 10, 900),
    config: { LOG_FORMAT: 'json', LOG_LEVEL: 'info', HTTP_ADDR: ':8080', REQUEST_TIMEOUT_MS: '3000' }, ...extra,
  });
}
const worker = (extra: Extra = {}): Extra => ({ port: 9090, portName: 'metrics', what: 'worker', config: { LOG_FORMAT: 'json', LOG_LEVEL: 'info', CONCURRENCY: '16' }, ...extra });
/** A piece of the platform, installed by a Helm release or by the cluster itself. */
function platform(ns: string, name: string, kind: WorkloadKind, replicas: number, image: string, version: string, cpu: number, mem: number, busy: number, full: number, extra: Extra = {}): void {
  WORKLOADS.push({ ns, name, kind, replicas, image, version, cpu, mem, busy, full, days: between(name, 60, 208), what: 'infra', ...extra });
}
function redis(ns: string, name: string, version: string, mem: number, full: number, extra: Extra = {}): void {
  WORKLOADS.push({ ns, name, kind: 'StatefulSet', replicas: 1, image: 'docker.io/library/redis', version, cpu: 250, mem, busy: between(name, 6, 31), full, days: between(name, 50, 200), port: 6379, portName: 'tcp-redis', what: 'redis', app: name, disk: 8, ...extra });
}
function postgres(ns: string, name: string, replicas: number, mem: number, busy: number, full: number, disk: number, extra: Extra = {}): void {
  WORKLOADS.push({ ns, name, kind: 'Cluster', replicas, image: 'ghcr.io/cloudnative-pg/postgresql', version: '17.6', cpu: 1000, mem, busy, full, days: between(name, 90, 205), port: 5432, portName: 'postgresql', what: 'postgres', disk, ...extra });
}

own('shop', 'storefront', 14, '6.18.0', 250, 384, 46, 61, { hpa: [8, 24] });
own('shop', 'cart-api', 9, '3.12.4', 200, 256, 38, 57, { hpa: [6, 16], secret: ['REDIS_URL'] });
own('shop', 'catalog-api', 9, '5.4.1', 250, 512, 52, 63, { hpa: [6, 18], secret: ['DATABASE_URL'] });
own('shop', 'checkout-api', 6, '2.42.0', 250, 384, 41, 55, { rolled: 26, secret: ['DATABASE_URL', 'PAYMENTS_TOKEN'], config: { LOG_FORMAT: 'json', LOG_LEVEL: 'info', HTTP_ADDR: ':8080', CART_URL: 'http://cart-api.shop.svc:8080', PAYMENTS_URL: 'http://payments-gateway.payments.svc:8080' } });
own('shop', 'pricing-api', 6, '1.31.2', 200, 256, 33, 48, { hpa: [6, 12] });
own('shop', 'recommendations', 6, '2.7.0', 500, 1024, 58, 71);
own('shop', 'inventory-api', 6, '4.0.9', 200, 256, 29, 51, { secret: ['DATABASE_URL'] });
own('shop', 'reviews-api', 5, '1.14.3', 150, 256, 18, 44, { secret: ['DATABASE_URL'] });
own('shop', 'media-resizer', 5, '1.9.6', 500, 768, 63, 58);
own('shop', 'order-worker', 9, '3.3.0', 200, 256, 44, 52, worker({ secret: ['DATABASE_URL'] }));
own('shop', 'admin-web', 2, '6.18.0', 100, 192, 7, 38);
redis('shop', 'sessions', '7.4.1', 1024, 94);
redis('shop', 'cart-cache', '7.4.1', 1024, 47);
redis('shop', 'product-cache', '7.4.1', 2048, 58);
postgres('shop', 'orders-db', 3, 8192, 37, 68, 200);
postgres('shop', 'catalog-db', 2, 4096, 24, 61, 100);

own('payments', 'payments-gateway', 7, '4.9.1', 250, 384, 35, 54, { hpa: [6, 14], secret: ['PROVIDER_KEY'] });
own('payments', 'ledger-api', 7, '2.14.0', 250, 512, 49, 66, { secret: ['DATABASE_URL'] });
own('payments', 'fraud-scoring', 5, '1.22.5', 750, 1536, 61, 69);
own('payments', 'invoices-api', 4, '1.8.2', 150, 256, 21, 47, { secret: ['DATABASE_URL'] });
own('payments', 'refunds-worker', 3, '1.5.7', 150, 256, 16, 42, worker());
own('payments', 'webhooks', 4, '2.1.3', 150, 192, 27, 49);
redis('payments', 'idempotency-keys', '7.4.1', 512, 39);
postgres('payments', 'ledger-db', 3, 8192, 55, 72, 200);

own('identity', 'auth-api', 7, '3.6.0', 200, 256, 42, 55, { hpa: [6, 14], secret: ['DATABASE_URL', 'SIGNING_KEY'] });
own('identity', 'accounts-api', 5, '2.11.8', 150, 256, 25, 46, { secret: ['DATABASE_URL'] });
redis('identity', 'token-cache', '7.4.1', 512, 44);
postgres('identity', 'users-db', 3, 4096, 28, 59, 100);

own('search', 'search-api', 7, '4.3.2', 250, 512, 47, 62, { hpa: [6, 16] });
own('search', 'query-parser', 4, '1.6.0', 200, 256, 34, 41);
own('search', 'indexer', 6, '2.20.1', 500, 1024, 66, 73, worker());
platform('search', 'opensearch', 'StatefulSet', 5, 'docker.io/opensearchproject/opensearch', '2.17.1', 2000, 8192, 48, 77, { port: 9200, portName: 'http', disk: 300, release: 'opensearch' });
platform('search', 'opensearch-dashboards', 'Deployment', 1, 'docker.io/opensearchproject/opensearch-dashboards', '2.17.1', 200, 1024, 9, 52, { port: 5601, portName: 'http', release: 'opensearch' });
redis('search', 'query-cache', '7.4.1', 1024, 63);

own('notifications', 'email-worker', 5, '2.2.4', 100, 192, 22, 43, worker({ secret: ['SMTP_URL'] }));
own('notifications', 'push-worker', 5, '2.2.4', 100, 192, 26, 45, worker({ secret: ['PUSH_KEY'] }));
own('notifications', 'sms-worker', 2, '2.2.4', 100, 192, 8, 37, worker());
own('notifications', 'template-api', 3, '1.3.9', 100, 192, 14, 40);
platform('notifications', 'events-bus', 'StatefulSet', 3, 'docker.io/library/nats', '2.10.22', 500, 1024, 32, 48, { port: 4222, portName: 'client', disk: 20, release: 'events-bus' });

own('shipping', 'shipping-api', 5, '3.1.7', 150, 256, 31, 50, { secret: ['DATABASE_URL'] });
own('shipping', 'tracking-api', 5, '2.8.0', 150, 256, 36, 53);
own('shipping', 'labels-worker', 3, '1.4.4', 200, 384, 19, 47, worker());
own('shipping', 'carriers-sync', 2, '1.12.0', 100, 192, 12, 39, worker());
postgres('shipping', 'shipping-db', 2, 4096, 19, 54, 50);

own('analytics', 'events-collector', 7, '1.17.3', 250, 256, 57, 58, { hpa: [4, 12] });
own('analytics', 'aggregator', 4, '1.17.3', 500, 1536, 62, 74, worker());
own('analytics', 'reports-web', 2, '2.0.5', 100, 256, 6, 41);
platform('analytics', 'clickhouse', 'StatefulSet', 3, 'docker.io/clickhouse/clickhouse-server', '24.8.7', 2000, 8192, 43, 69, { port: 8123, portName: 'http', disk: 500, release: 'clickhouse' });

const KPS = { release: 'kube-prometheus-stack' };
platform('observability', 'prometheus', 'StatefulSet', 2, 'quay.io/prometheus/prometheus', 'v3.0.1', 1000, 6144, 51, 74, { port: 9090, portName: 'http-web', side: ['config-reloader'], disk: 200, ...KPS });
platform('observability', 'alertmanager', 'StatefulSet', 3, 'quay.io/prometheus/alertmanager', 'v0.27.0', 50, 128, 6, 34, { port: 9093, portName: 'http-web', side: ['config-reloader'], disk: 5, ...KPS });
platform('observability', 'grafana', 'Deployment', 2, 'docker.io/grafana/grafana', '11.3.1', 200, 512, 14, 46, { port: 3000, portName: 'http-web', ...KPS });
platform('observability', 'kube-state-metrics', 'Deployment', 1, 'registry.k8s.io/kube-state-metrics/kube-state-metrics', 'v2.14.0', 100, 256, 17, 49, { port: 8080, portName: 'http', ...KPS });
platform('observability', 'node-exporter', 'DaemonSet', 6, 'quay.io/prometheus/node-exporter', 'v1.8.2', 50, 64, 9, 41, { port: 9100, portName: 'metrics', host: true, ...KPS });
platform('observability', 'loki', 'StatefulSet', 3, 'docker.io/grafana/loki', '3.2.1', 500, 2048, 39, 64, { port: 3100, portName: 'http', disk: 100, release: 'loki' });
platform('observability', 'log-collector', 'DaemonSet', 6, 'docker.io/grafana/alloy', 'v1.4.3', 100, 256, 33, 52, { port: 12345, portName: 'http', release: 'loki' });
platform('observability', 'otel-collector', 'Deployment', 3, 'docker.io/otel/opentelemetry-collector-contrib', '0.112.0', 200, 512, 36, 47, { port: 4317, portName: 'otlp-grpc', release: 'otel-collector' });
platform('observability', 'tempo', 'StatefulSet', 1, 'docker.io/grafana/tempo', '2.6.1', 500, 2048, 23, 57, { port: 3200, portName: 'http', disk: 50, release: 'tempo' });

platform('ingress-nginx', 'ingress-nginx-controller', 'Deployment', 4, 'registry.k8s.io/ingress-nginx/controller', 'v1.11.3', 500, 512, 44, 51, { port: 443, portName: 'https', release: 'ingress-nginx' });
platform('cert-manager', 'cert-manager', 'Deployment', 2, 'quay.io/jetstack/cert-manager-controller', 'v1.16.1', 50, 128, 8, 43, { port: 9402, portName: 'http-metrics', release: 'cert-manager' });
platform('cert-manager', 'cert-manager-cainjector', 'Deployment', 1, 'quay.io/jetstack/cert-manager-cainjector', 'v1.16.1', 50, 128, 5, 51, { release: 'cert-manager' });
platform('cert-manager', 'cert-manager-webhook', 'Deployment', 2, 'quay.io/jetstack/cert-manager-webhook', 'v1.16.1', 50, 64, 3, 36, { port: 443, portName: 'https', release: 'cert-manager' });
platform('cnpg-system', 'cloudnative-pg', 'Deployment', 1, 'ghcr.io/cloudnative-pg/cloudnative-pg', '1.24.1', 100, 256, 12, 39, { port: 443, portName: 'webhook-server', release: 'cloudnative-pg' });
const ARGO = { release: 'argo-cd' };
platform('argocd', 'argocd-application-controller', 'StatefulSet', 1, 'quay.io/argoproj/argocd', 'v2.13.1', 1000, 2048, 47, 66, { port: 8082, portName: 'metrics', ...ARGO });
platform('argocd', 'argocd-server', 'Deployment', 2, 'quay.io/argoproj/argocd', 'v2.13.1', 100, 256, 11, 44, { port: 443, portName: 'https', ...ARGO });
platform('argocd', 'argocd-repo-server', 'Deployment', 2, 'quay.io/argoproj/argocd', 'v2.13.1', 250, 512, 28, 53, { port: 8081, portName: 'tcp-repo-server', ...ARGO });
platform('argocd', 'argocd-applicationset-controller', 'Deployment', 1, 'quay.io/argoproj/argocd', 'v2.13.1', 100, 256, 6, 31, { port: 7000, portName: 'webhook', ...ARGO });
platform('argocd', 'argocd-notifications-controller', 'Deployment', 1, 'quay.io/argoproj/argocd', 'v2.13.1', 50, 128, 4, 40, { ...ARGO });
platform('argocd', 'argocd-redis', 'Deployment', 1, 'docker.io/library/redis', '7.4.1', 100, 256, 9, 28, { port: 6379, portName: 'tcp-redis', ...ARGO });

platform('kube-system', 'coredns', 'Deployment', 3, 'registry.k8s.io/coredns/coredns', 'v1.11.3', 100, 128, 26, 38, { port: 53, portName: 'dns', days: 211 });
platform('kube-system', 'metrics-server', 'Deployment', 2, 'registry.k8s.io/metrics-server/metrics-server', 'v0.7.2', 100, 256, 13, 45, { port: 443, portName: 'https', release: 'metrics-server' });
platform('kube-system', 'kube-proxy', 'DaemonSet', 6, 'registry.k8s.io/kube-proxy', VERSION, 100, 128, 7, 33, { host: true, days: 211 });
platform('kube-system', 'cilium', 'DaemonSet', 6, 'quay.io/cilium/cilium', 'v1.16.3', 200, 512, 24, 58, { host: true, days: 211, release: 'cilium' });
platform('kube-system', 'cilium-operator', 'Deployment', 2, 'quay.io/cilium/operator-generic', 'v1.16.3', 100, 128, 5, 42, { days: 211, release: 'cilium' });
platform('kube-system', 'csi-node', 'DaemonSet', 6, 'registry.example.com/platform/csi-driver', '2.5.0', 50, 128, 4, 29, { side: ['registrar'], days: 211 });
platform('kube-system', 'csi-controller', 'Deployment', 2, 'registry.example.com/platform/csi-driver', '2.5.0', 50, 128, 6, 35, { side: ['provisioner'], days: 211 });
for (const [name, cpu, mem, busy, full] of [['etcd', 500, 1024, 31, 57], ['kube-apiserver', 1000, 2048, 38, 64], ['kube-controller-manager', 200, 512, 22, 41], ['kube-scheduler', 100, 256, 14, 36]] as const)
  platform('kube-system', name, 'Static', 1, `registry.k8s.io/${name}`, name === 'etcd' ? '3.5.16-0' : VERSION, cpu, mem, busy, full, { host: true, days: 211 });

export const titles: Record<string, [title: string, apiVersion: string, label: string]> = {
  pods: ['Pod', 'v1', 'Pods'], deployments: ['Deployment', 'apps/v1', 'Deployments'], statefulsets: ['StatefulSet', 'apps/v1', 'StatefulSets'],
  daemonsets: ['DaemonSet', 'apps/v1', 'DaemonSets'], replicasets: ['ReplicaSet', 'apps/v1', 'ReplicaSets'], jobs: ['Job', 'batch/v1', 'Jobs'],
  cronjobs: ['CronJob', 'batch/v1', 'CronJobs'], services: ['Service', 'v1', 'Services'], ingresses: ['Ingress', 'networking.k8s.io/v1', 'Ingresses'],
  configmaps: ['ConfigMap', 'v1', 'ConfigMaps'], secrets: ['Secret', 'v1', 'Secrets'], serviceaccounts: ['ServiceAccount', 'v1', 'ServiceAccounts'],
  horizontalpodautoscalers: ['HorizontalPodAutoscaler', 'autoscaling/v2', 'HorizontalPodAutoscalers'],
  persistentvolumeclaims: ['PersistentVolumeClaim', 'v1', 'PersistentVolumeClaims'], persistentvolumes: ['PersistentVolume', 'v1', 'PersistentVolumes'],
  storageclasses: ['StorageClass', 'storage.k8s.io/v1', 'StorageClasses'], ingressclasses: ['IngressClass', 'networking.k8s.io/v1', 'IngressClasses'],
  'appprojects.argoproj.io': ['AppProject', 'argoproj.io/v1alpha1', 'AppProjects'],
  nodes: ['Node', 'v1', 'Nodes'], namespaces: ['Namespace', 'v1', 'Namespaces'], events: ['Event', 'v1', 'Events'],
};
const PLURAL: Partial<Record<WorkloadKind, string>> = { Deployment: 'deployments', StatefulSet: 'statefulsets', DaemonSet: 'daemonsets' };

/* ---- the objects of each workload -------------------------------------------- */

export const NAMESPACES = [...new Set(['default', ...WORKLOADS.map((one) => one.ns)])].sort();
for (const name of NAMESPACES) add({
  kind: 'namespaces', name, min: 211 * DAY - (name === 'default' || name === 'kube-system' ? 0 : between(name, 1, 5)), labels: { 'kubernetes.io/metadata.name': name },
  cells: [name, { text: 'Active', tone: 'ok' }, old(211 * DAY)], facts: [fact('Phase', 'Active', { tone: 'ok' })], body: { spec: { finalizers: ['kubernetes'] }, status: { phase: 'Active' } },
});

let podIndex = 0;
const podIP = (): string => { podIndex++; return podIndex < 250 ? `198.51.100.${String(podIndex)}` : `203.0.113.${String(podIndex - 249)}`; };
let serviceIndex = 0;
const serviceIP = (): string => { serviceIndex++; return `192.0.2.${String(serviceIndex)}`; };
const memory = (mib: number): string => (mib % 1024 === 0 ? `${String(mib / 1024)}Gi` : `${String(mib)}Mi`);
const cores = (milli: number): string => (milli % 1000 === 0 ? String(milli / 1000) : `${String(milli)}m`);

const STRIMZI = '0.48.0';
platform('kafka', 'strimzi-cluster-operator', 'Deployment', 1, 'quay.io/strimzi/operator', STRIMZI, 200, 384, 11, 63, { release: 'strimzi' });
for (const one of KAFKA) {
  platform(one.ns, `${one.name}-main`, 'StrimziPodSet', 3, 'quay.io/strimzi/kafka', `${STRIMZI}-kafka-4.1.0`, one.cpu, one.mem, one.busy, one.full, { what: 'kafka', main: 'kafka', port: 9092, portName: 'plain', more: [['tls', 9093]], disk: one.disk, used: one.used, days: one.days });
  platform(one.ns, `${one.name}-entity-operator`, 'Deployment', 1, 'quay.io/strimzi/operator', STRIMZI, 50, 384, 7, 58, { main: 'topic-operator', side: ['user-operator'], days: one.days });
}
for (const w of WORKLOADS) { const brokers = w.app === undefined ? undefined : brokersOf(w.name); if (brokers !== undefined) w.config = { ...w.config, KAFKA_BROKERS: brokers }; }

/** The Kafka cluster a node pool's workload belongs to. */
const kafkaOf = (w: Workload): string => w.name.replace(/-main$/, '');
export const labelsOf = (w: Workload): Record<string, string> => w.kind === 'Cluster' ? { 'cnpg.io/cluster': w.name }
  : w.kind === 'StrimziPodSet' ? { 'strimzi.io/cluster': kafkaOf(w), 'strimzi.io/kind': 'Kafka', 'strimzi.io/pool-name': 'main' }
  : w.kind === 'Static' ? { component: w.name, tier: 'control-plane' }
    : { 'app.kubernetes.io/name': w.name, 'app.kubernetes.io/part-of': w.release ?? w.ns };
const selectorText = (labels: Record<string, string>): string => Object.entries(labels).map(([k, v]) => `${k}=${v}`).join(',');
const imageOf = (w: Workload, version = w.version): string => `${w.image}:${version}`;

function probesOf(w: Workload): any[] {
  if (w.port === undefined || w.what === 'infra') return [];
  if (w.what === 'kafka') return ['readiness', 'liveness'].map((kind) => ({ kind, state: 'declared', handler: 'exec', target: `/opt/kafka/kafka_${kind}.sh`, initialDelaySeconds: 15, periodSeconds: 10, timeoutSeconds: 5, failureThreshold: 3 }));
  const probe = w.what === 'http' || w.what === 'worker' ? { handler: 'httpGet', target: `/healthz on ${w.portName ?? ''}` } : { handler: 'exec', target: w.what === 'redis' ? 'redis-cli ping' : '/controller/manager instance status' };
  return ['readiness', 'liveness'].map((kind) => ({ kind, state: 'declared', ...probe, periodSeconds: 10, timeoutSeconds: 1, failureThreshold: 3 }));
}
function containerSpecs(w: Workload, version = w.version): any[] {
  const env = [
    ...(w.secret ?? []).map((key) => ({ name: key, valueFrom: { secretKeyRef: { name: `${w.name}-env`, key } } })),
  ];
  const main = {
    name: w.main !== undefined ? w.main : w.what === 'http' || w.what === 'worker' ? w.name.split('-').slice(-1)[0] : w.what === 'postgres' ? 'postgres' : w.what === 'redis' ? 'redis' : w.name,
    image: imageOf(w, version), imagePullPolicy: 'IfNotPresent',
    ...(w.what === 'redis' ? { args: ['redis-server', '--maxmemory', `${String(Math.round(w.mem * 0.95))}mb`, '--maxmemory-policy', 'noeviction'] } : {}),
    ...(w.port === undefined ? {} : { ports: [{ name: w.portName, containerPort: w.port, protocol: w.portName === 'dns' ? 'UDP' : 'TCP' }, ...(w.more ?? []).map(([name, containerPort]) => ({ name, containerPort, protocol: 'TCP' }))] }),
    ...(w.config === undefined ? {} : { envFrom: [{ configMapRef: { name: `${w.name}-config` } }] }),
    ...(env.length === 0 ? {} : { env }),
    resources: { requests: { cpu: cores(w.cpu), memory: memory(w.mem) }, limits: { memory: memory(w.mem) } },
    ...(w.disk === undefined ? {} : { volumeMounts: [{ name: 'data', mountPath: w.what === 'postgres' ? '/var/lib/postgresql/data' : w.what === 'kafka' ? '/var/lib/kafka/data' : '/data' }] }),
  };
  return [main, ...(w.side ?? []).map((name) => ({ name, image: w.main === 'topic-operator' ? imageOf(w, version) : `registry.example.com/platform/${name}:1.4.0`, imagePullPolicy: 'IfNotPresent', resources: { requests: { cpu: '10m', memory: '32Mi' }, limits: { memory: '32Mi' } } }))];
}
/** A container as its card draws it. */
function card(w: Workload, spec: any, status?: any): any {
  const amounts = (of: Record<string, string>) => Object.entries(of).map(([name, value]) => ({ name, value }));
  return {
    name: spec.name, image: spec.image, init: false, pullPolicy: spec.imagePullPolicy, ...(spec.args === undefined ? {} : { args: spec.args }),
    requests: amounts(spec.resources.requests), limits: amounts(spec.resources.limits),
    env: (spec.env ?? []).map((one: any) => ({ name: one.name, secret: true, held: true, clipped: false, from: `secret ${one.valueFrom.secretKeyRef.name}`, source: { kind: 'secrets', ...one.valueFrom.secretKeyRef, optional: false } })),
    imported: spec.envFrom === undefined ? [] : Object.entries(w.config ?? {}).map(([name, value]) => ({ name, value, secret: false, held: false, clipped: false, from: `configmap ${w.name}-config`, source: { kind: 'configmaps', name: `${w.name}-config`, key: name, optional: false } })),
    probes: spec.name === containerSpecs(w)[0].name ? probesOf(w) : [], ...(status === undefined ? {} : { status }),
  };
}
const portsOf = (w: Workload): any[] => w.port === undefined ? [] : [{ name: w.portName, port: w.port, protocol: w.portName === 'dns' ? 'UDP' : 'TCP', container: containerSpecs(w)[0].name, forwardable: false }, ...(w.more ?? []).map(([name, port]) => ({ name, port, protocol: 'TCP', container: containerSpecs(w)[0].name, forwardable: false }))];

/** What a workload's pods lean on, as relations. */
function leaning(w: Workload): Relation[] {
  return [
    ...(w.config === undefined ? [] : [link('Config', 'configmaps', w.ns, `${w.name}-config`, { detail: 'envFrom' })]),
    ...(w.secret === undefined ? [] : [link('Secret', 'secrets', w.ns, `${w.name}-env`, { detail: `env ${w.secret.join(', ')}` })]),
    ...(w.what === 'postgres' ? [link('Secret', 'secrets', w.ns, `${w.name}-app`, { detail: 'the application user' })] : []),
  ];
}
const MISSING_SETTING = 'PAYMENTS_TIMEOUT_MS';
export const CRASH_LINE = `missing required setting ${MISSING_SETTING}`;

const asked = new Map<string, number>();
const placed = new Map<string, number>();
/** As the scheduler does: a workload's pods apart from one another, then the emptiest node. */
function schedule(w: Workload): string {
  const mine = (node: NodeSpec) => placed.get(`${w.ns}/${w.name}@${node.name}`) ?? 0;
  const best = [...WORKERS].sort((a, b) => mine(a) - mine(b) || (asked.get(a.name) ?? 0) - (asked.get(b.name) ?? 0))[0] as NodeSpec;
  placed.set(`${w.ns}/${w.name}@${best.name}`, mine(best) + 1);
  return best.name;
}
interface Where { name: string; owner?: Obj['owner']; revision?: string; version?: string; min: number; node?: string; at: number }
function pod(w: Workload, where: Where): Obj {
  const { name, at } = where;
  const version = where.version ?? w.version;
  const crashing = w.name === 'checkout-api' && version === w.version;
  const behind = name === 'ledger-db-3';
  const squeezed = w.name === 'sessions';
  const status = crashing ? 'CrashLoopBackOff' : 'Running';
  const node = where.node ?? schedule(w);
  asked.set(node, (asked.get(node) ?? 0) + w.cpu / 1000 / 24 + w.mem / 1024 / 96);
  const specs = containerSpecs(w, version);
  const restarts = crashing ? 9 + (at % 2) : squeezed ? 2 : chance(`${name}r`) > 0.93 && w.days > 30 ? 1 : 0;
  const isReady = !crashing && !behind;
  const spread = (value: number, by: string) => Math.max(1, Math.min(89, Math.round(value * (0.82 + chance(name + by) * 0.36))));
  const busy = spread(w.busy, 'cpu');
  const full = squeezed ? w.full : spread(w.full, 'memory');
  const usage: Usage | undefined = crashing ? undefined : { cpu: Math.round(w.cpu * busy / 100), cpuOf: w.cpu, memory: Math.round(w.mem * full / 100) * 1048576, memoryOf: w.mem * 1048576, ...(squeezed ? { story: 'climb' as const } : {}) };
  const ip = w.host ? (NODES.find((one) => one.name === node) as NodeSpec).ip : podIP();
  const labels = { ...labelsOf(w), ...(where.revision === undefined ? {} : { 'pod-template-hash': where.revision }), ...(w.kind === 'Cluster' ? { 'cnpg.io/instanceName': name, 'cnpg.io/instanceRole': at === 0 ? 'primary' : 'replica' } : {}), ...(w.kind === 'StatefulSet' ? { 'apps.kubernetes.io/pod-index': String(at) } : {}) };
  const statuses = specs.map((spec, i) => crashing
    ? { state: 'waiting', ready: false, reason: 'CrashLoopBackOff', message: `back-off 5m0s restarting failed container=${String(spec.name)} pod=${name}`, restarts, lastTermination: { exitCode: 1, reason: 'Error', startedAt: iso(3 + at), finishedAt: iso(3 + at) } }
    : { state: 'running', ready: i === 0 ? isReady : true, restarts: i === 0 ? restarts : 0, ...(squeezed && i === 0 ? { lastTermination: { exitCode: 137, reason: 'OOMKilled', startedAt: iso(9 * 60), finishedAt: iso(184) } } : {}) });
  const claim = w.disk === undefined ? undefined : w.kind === 'Cluster' ? name : `data-${name}`;
  const have = statuses.filter((one) => one.ready).length;
  const qos = w.kind === 'Cluster' ? 'Guaranteed' : 'Burstable';
  const glyphs = `${statuses.map((one) => (one.ready ? '●' : crashing ? '✕' : '○')).join('')} ${String(have)}/${String(specs.length)}`;
  const obj = add({
    kind: 'pods', ns: w.ns, name, min: where.min, labels, ...(where.owner === undefined ? {} : { owner: where.owner }), ...(usage === undefined ? {} : { usage }),
    cells: [name, w.ns, ready(have, specs.length), { text: status, tone: crashing ? 'bad' : 'ok' }, { ...num(restarts), ...(restarts > 5 ? { tone: 'bad' as const } : restarts > 1 ? { tone: 'warn' as const } : {}) },
      usage === undefined ? NONE : percent(busy), usage === undefined ? NONE : percent(full), { text: glyphs, sort: have / specs.length, tone: crashing ? 'bad' : isReady ? 'ok' : 'warn' },
      where.owner === undefined ? '' : `${where.owner.title}/${where.owner.name}`, { text: ip, copy: ip, ...(w.host ? { badge: 'host' } : {}) }, node, qos, old(where.min)],
    facts: [
      fact('Phase', 'Running', { tone: crashing ? 'warn' : 'ok' }), ...(crashing ? [fact('Status', status, { tone: 'bad' })] : []), fact('Ready', `${String(have)}/${String(specs.length)}`, { tone: isReady ? 'ok' : crashing ? 'bad' : 'warn' }),
      fact('Node', node), fact('Pod IP', ip, { copy: ip }), fact('QoS class', qos), ...(where.owner === undefined ? [] : [fact('Controlled by', `${where.owner.title}/${where.owner.name}`)]),
    ],
    relations: [
      ...(where.owner === undefined ? [] : [{ ...link('Controlled by', where.owner.kind, w.ns, where.owner.name, { label: `${where.owner.title}/${where.owner.name}` }), linkable: PLURAL[where.owner.title as WorkloadKind] !== undefined || where.owner.title === 'ReplicaSet' }]),
      link('Node', 'nodes', undefined, node), link('Service account', 'serviceaccounts', w.ns, w.kind === 'Static' ? 'default' : w.name), ...leaning(w),
      ...(claim === undefined ? [] : [link('Volume claim', 'persistentvolumeclaims', w.ns, claim, { detail: 'volume data', mounts: [specs[0].volumeMounts[0].mountPath] })]),
    ],
    containers: specs.map((spec, i) => card(w, spec, statuses[i])), ports: portsOf(w),
    pod: { workload: w.name, node, status, ready: isReady, restarts, image: imageOf(w, version), version, ip, phase: 'Running' },
    body: {
      spec: { ...(w.host ? { hostNetwork: true } : {}), nodeName: node, restartPolicy: 'Always', serviceAccountName: w.name, containers: specs, ...(claim === undefined ? {} : { volumes: [{ name: 'data', persistentVolumeClaim: { claimName: claim } }] }) },
      status: { phase: 'Running', podIP: ip, qosClass: qos, conditions: [{ type: 'Ready', status: isReady ? 'True' : 'False' }],
        containerStatuses: specs.map((spec, i) => ({ name: spec.name, image: spec.image, ready: statuses[i]?.ready, restartCount: statuses[i]?.restarts })) },
    },
  });
  if (w.app !== undefined) obj.app = w.app;
  if (crashing) obj.happenings.push(
    event('Warning', 'BackOff', `Back-off restarting failed container ${String(specs[0].name)} in pod ${name}_${w.ns}`, 'kubelet', 96 + at * 7, 25, 0.4 + at * 0.3),
    event('Normal', 'Pulled', `Container image "${imageOf(w)}" already present on machine`, 'kubelet', restarts, 26, 3 + at),
    event('Normal', 'Scheduled', `Successfully assigned ${w.ns}/${name} to ${node}`, 'default-scheduler', 1, 26, 26));
  if (behind) obj.happenings.push(event('Warning', 'Unhealthy', 'Readiness probe failed: HTTP probe failed with statuscode: 500', 'kubelet', 412, 74, 0.2));
  if (squeezed) obj.happenings.push(event('Normal', 'Pulled', `Container image "${imageOf(w)}" already present on machine`, 'kubelet', 3, w.days * DAY, 184));
  return obj;
}

export const OLD_CHECKOUT = '2.41.3';
export const versionsOf = (w: Workload): string[] => {
  if (w.name === 'checkout-api') return [w.version, OLD_CHECKOUT, '2.41.2', '2.40.0'];
  const parts = /^(v?)(\d+)\.(\d+)\.(.+)$/.exec(w.version);
  if (parts === null) return [w.version];
  const minor = Number(parts[3]);
  return [w.version, ...[1, 2, 3].filter((n) => minor - n >= 0).map((n) => `${parts[1] ?? ''}${parts[2] ?? ''}.${String(minor - n)}.0`)];
};

for (const w of WORKLOADS) {
  const labels = labelsOf(w);
  const min = w.days * DAY;
  const shared = { labels: { ...labels, ...(w.release === undefined ? {} : { 'app.kubernetes.io/managed-by': 'Helm' }) }, ...(w.app === undefined ? {} : { app: w.app }), ...(w.release === undefined ? {} : { release: w.release }) };
  const failing = w.name === 'checkout-api';
  const specs = containerSpecs(w);
  if (w.kind !== 'Static') add({ ...shared, kind: 'serviceaccounts', ns: w.ns, name: w.name, min, cells: [w.name, w.ns, num(0), '', old(min)], body: { automountServiceAccountToken: w.what === 'infra' } });
  if (w.config !== undefined) add({ ...shared, kind: 'configmaps', ns: w.ns, name: `${w.name}-config`, min, data: w.config, cells: [`${w.name}-config`, w.ns, num(Object.keys(w.config).length), Object.keys(w.config).join(', '), old(min)], body: { data: w.config } });
  if (w.secret !== undefined) secret(w.ns, `${w.name}-env`, 'Opaque', w.secret, min, shared);

  const pods: Obj[] = [];
  if (w.kind === 'Static') {
    pods.push(pod(w, { name: `${w.name}-control-plane-01`, min, node: 'control-plane-01', at: 0 }));
  } else if (w.kind === 'Deployment') {
    const rolled = Math.min(min, w.rolled ?? between(`${w.name}!`, 2, 30) * DAY);
    const versions = versionsOf(w);
    versions.forEach((version, i) => {
      const revision = letters(`${w.ns}/${w.name}@${version}`, 10);
      const want = failing ? [3, 5, 0, 0][i] ?? 0 : i === 0 ? w.replicas : 0;
      const made = i === 0 ? rolled : rolled + i * between(`${w.name}${version}`, 3, 11) * DAY;
      const have = failing && i === 0 ? 0 : want;
      const set = `${w.name}-${revision}`;
      const pure = { ...labels, 'pod-template-hash': revision };
      add({ ...shared, labels: pure, kind: 'replicasets', ns: w.ns, name: set, min: made, owner: { kind: 'deployments', title: 'Deployment', name: w.name },
        cells: [set, w.ns, ready(have, want), num(want), imageOf(w, version), `Deployment/${w.name}`, old(made)],
        facts: [fact('Ready', `${String(have)}/${String(want)}`, { tone: have === want ? 'ok' : 'bad' }), fact('Image', imageOf(w, version), { copy: imageOf(w, version) })],
        relations: [link('Controlled by', 'deployments', w.ns, w.name, { label: `Deployment/${w.name}` }), { role: 'Selects', kind: 'pods', namespace: w.ns, label: selectorText(pure), selector: selectorText(pure), detail: 'the pods this controls', linkable: false }],
        containers: containerSpecs(w, version).map((spec) => card(w, spec)),
        body: { spec: { replicas: want, selector: { matchLabels: pure }, template: { metadata: { labels: pure }, spec: { serviceAccountName: w.name, containers: containerSpecs(w, version) } } }, status: { replicas: want, readyReplicas: have } } });
      for (let n = 0; n < want; n++) {
        const young = i === 0 && !failing && w.hpa !== undefined && n >= (w.hpa[0]) ? between(`${w.name}${String(n)}`, 60, 600) : made - n * 0.4;
        pods.push(pod(w, { name: `${set}-${letters(`${set}${String(n)}`, 5)}`, owner: { kind: 'replicasets', title: 'ReplicaSet', name: set }, revision, version, min: Math.min(made, young), at: n + i * 3 }));
      }
    });
  } else {
    for (let n = 0; n < w.replicas; n++) {
      const plural = PLURAL[w.kind];
      const name = w.kind === 'Cluster' ? `${w.name}-${String(n + 1)}` : w.kind === 'StatefulSet' || w.kind === 'StrimziPodSet' ? `${w.name}-${String(n)}` : `${w.name}-${letters(`${w.ns}${w.name}${String(n)}`, 5)}`;
      const started = Math.min(min, between(`${name}s`, 4, 60) * DAY);
      pods.push(pod(w, { name, at: n, min: started, owner: { kind: plural ?? (w.kind === 'StrimziPodSet' ? 'strimzipodsets.core.strimzi.io' : 'clusters.postgresql.cnpg.io'), title: w.kind, name: w.name }, ...(w.kind === 'DaemonSet' ? { node: (NODES[n] as NodeSpec).name } : {}) }));
    }
  }

  if (w.disk !== undefined) for (const one of pods) {
    const claim = w.kind === 'Cluster' ? one.name : `data-${one.name}`;
    const volume = `pvc-${hex(claim + w.ns, 8)}-${hex(claim, 4)}-4${hex(`${claim}b`, 3)}-a${hex(`${claim}c`, 3)}-${hex(`${claim}d`, 12)}`;
    const used = w.used !== undefined ? w.used : one.name === 'ledger-db-3' ? 78 : between(`${w.name}disk`, 22, 66) + between(claim, 0, 3);
    const klass = w.disk >= 100 ? 'fast-ssd' : 'standard';
    add({ kind: 'persistentvolumeclaims', ns: w.ns, name: claim, min, labels,
      cells: [claim, w.ns, { text: 'Bound', tone: 'ok' }, { text: `${String(w.disk)}Gi`, sort: w.disk }, percent(used), 'ReadWriteOnce', volume, klass, old(min)],
      facts: [fact('Status', 'Bound', { tone: 'ok' }), fact('Capacity', `${String(w.disk)}Gi`), fact('Used', `${String(used)}%`), fact('Storage class', klass)],
      relations: [link('Used by', 'pods', w.ns, one.name), link('Persistent volume', 'persistentvolumes', undefined, volume), link('Storage class', 'storageclasses', undefined, klass)],
      body: { spec: { accessModes: ['ReadWriteOnce'], resources: { requests: { storage: `${String(w.disk)}Gi` } }, storageClassName: klass, volumeName: volume }, status: { phase: 'Bound', capacity: { storage: `${String(w.disk)}Gi` } } } });
    add({ kind: 'persistentvolumes', name: volume, min,
      cells: [volume, { text: 'Bound', tone: 'ok' }, { text: `${String(w.disk)}Gi`, sort: w.disk }, percent(used), 'ReadWriteOnce', 'Delete', `${w.ns}/${claim}`, klass, old(min)],
      facts: [fact('Status', 'Bound', { tone: 'ok' }), fact('Capacity', `${String(w.disk)}Gi`), fact('Reclaim policy', 'Delete')],
      relations: [link('Volume claim', 'persistentvolumeclaims', w.ns, claim), link('Storage class', 'storageclasses', undefined, klass)],
      body: { spec: { accessModes: ['ReadWriteOnce'], capacity: { storage: `${String(w.disk)}Gi` }, claimRef: { kind: 'PersistentVolumeClaim', namespace: w.ns, name: claim }, persistentVolumeReclaimPolicy: 'Delete', storageClassName: klass }, status: { phase: 'Bound' } } });
  }

  const plural = PLURAL[w.kind];
  if (plural !== undefined) {
    const have = pods.filter((one) => one.pod?.ready).length;
    const fresh = failing ? 3 : w.replicas;
    const usage = pods.reduce<Usage>((sum, one) => one.usage === undefined ? sum : { cpu: sum.cpu + one.usage.cpu, cpuOf: sum.cpuOf + one.usage.cpuOf, memory: sum.memory + one.usage.memory, memoryOf: sum.memoryOf + one.usage.memoryOf }, { cpu: 0, cpuOf: 0, memory: 0, memoryOf: 0 });
    const cells: Array<Cell | string> = [w.name, w.ns, ready(have, w.replicas), num(fresh), ...(w.kind === 'StatefulSet' ? [] : [num(have)]), imageOf(w), old(min)];
    const rolled = pods[0]?.min ?? min;
    const obj = add({
      ...shared, kind: plural, ns: w.ns, name: w.name, min, cells, usage: w.name === 'sessions' ? { ...usage, story: 'climb' } : usage,
      facts: [
        fact('Ready', `${String(have)}/${String(w.replicas)}`, { tone: have === w.replicas ? 'ok' : 'warn' }), fact('Image', imageOf(w), { copy: imageOf(w) }),
        ...(w.kind === 'Deployment' ? [fact('Strategy', 'RollingUpdate (max surge 25%, max unavailable 25%)')] : []),
        ...(failing ? [fact('Available', `True — MinimumReplicasAvailable: Deployment has minimum availability. · since ${iso(min)}`, { prose: true }),
          fact('Progressing', `False — ProgressDeadlineExceeded: ReplicaSet "${pods[0]?.owner?.name ?? ''}" has timed out progressing. · since ${iso(16)}`, { prose: true, tone: 'bad', pill: false })] : []),
      ],
      relations: [{ role: 'Selects', kind: 'pods', namespace: w.ns, label: selectorText(labels), selector: selectorText(labels), detail: 'the pods this controls', linkable: false }, link('Service account', 'serviceaccounts', w.ns, w.name), ...leaning(w)],
      containers: specs.map((spec) => card(w, spec)),
      body: { spec: { ...(w.kind === 'DaemonSet' ? {} : { replicas: w.replicas }), selector: { matchLabels: labels }, ...(w.kind === 'StatefulSet' ? { serviceName: w.name } : {}), template: { metadata: { labels }, spec: { serviceAccountName: w.name, containers: specs } },
        ...(w.disk === undefined ? {} : { volumeClaimTemplates: [{ metadata: { name: 'data' }, spec: { accessModes: ['ReadWriteOnce'], resources: { requests: { storage: `${String(w.disk)}Gi` } } } }] }) },
        status: { replicas: pods.length, readyReplicas: have, updatedReplicas: fresh } },
    });
    if (w.kind === 'Deployment') obj.rollouts = versionsOf(w).map((version, i, every) => {
      const set = `${w.name}-${letters(`${w.ns}/${w.name}@${version}`, 10)}`;
      return { revision: String(every.length - i + 12), at: iso(get('replicasets', w.ns, set)?.min ?? rolled), name: set, replicas: failing ? [3, 5, 0, 0][i] : i === 0 ? w.replicas : 0, image: imageOf(w, version), current: i === 0 };
    });
    if (failing) obj.happenings.push(event('Normal', 'ScalingReplicaSet', `Scaled up replica set ${pods[0]?.owner?.name ?? ''} from 2 to 3`, 'deployment-controller', 1, 26, 26));
    if (w.hpa !== undefined) {
      const [low, high] = w.hpa;
      const used = Math.round((usage.cpu / Math.max(1, usage.cpuOf)) * 100);
      add({ ...shared, kind: 'horizontalpodautoscalers', ns: w.ns, name: w.name, min,
        cells: [w.name, w.ns, `Deployment/${w.name}`, num(w.replicas), num(low), num(high), `cpu ${String(used)}%/50%`, { text: 'Active', tone: 'ok' }, old(min)],
        facts: [fact('Reference', `Deployment/${w.name}`), fact('Replicas', `${String(w.replicas)} (${String(low)} to ${String(high)})`), fact('CPU', `${String(used)}% of 50%`)],
        relations: [link('Owned by', 'deployments', w.ns, w.name, { role: 'Used by' })],
        happenings: w.replicas > low ? [event('Normal', 'SuccessfulRescale', `New size: ${String(w.replicas)}; reason: cpu resource utilization (percentage of request) above target`, 'horizontal-pod-autoscaler', 1, 60, 60)] : [],
        body: { spec: { scaleTargetRef: { apiVersion: 'apps/v1', kind: 'Deployment', name: w.name }, minReplicas: low, maxReplicas: high, metrics: [{ type: 'Resource', resource: { name: 'cpu', target: { type: 'Utilization', averageUtilization: 50 } } }] }, status: { currentReplicas: w.replicas, desiredReplicas: w.replicas } } });
    }
  }

  if (w.port !== undefined) {
    const public_ = w.name === 'ingress-nginx-controller';
    const names: Array<[string, Record<string, string>, Obj[]]> = w.kind === 'Cluster'
      ? [[`${w.name}-rw`, { ...labels, 'cnpg.io/instanceRole': 'primary' }, pods.slice(0, 1)], [`${w.name}-ro`, { ...labels, 'cnpg.io/instanceRole': 'replica' }, pods.slice(1)], [`${w.name}-r`, labels, pods]]
      : w.kind === 'StrimziPodSet' ? ['bootstrap', 'brokers'].map((one) => [`${kafkaOf(w)}-kafka-${one}`, labels, pods])
      : [[w.name === 'coredns' ? 'kube-dns' : w.name, labels, pods]];
    for (const [name, selects, behind] of names) {
      const ip = name.endsWith('-kafka-brokers') ? 'None' : serviceIP();
      const served = [[w.portName ?? '', w.port], ...(w.more ?? [])] as Array<[string, number]>;
      const type = public_ ? 'LoadBalancer' : 'ClusterIP';
      add({ ...shared, kind: 'services', ns: w.ns, name, min,
        cells: [name, w.ns, type, ip === 'None' ? ip : { text: ip, copy: ip }, public_ ? { text: '203.0.113.200', copy: '203.0.113.200' } : '', served.map(([one, port]) => `${one} ${String(port)}/TCP`).join(', '), old(min)],
        facts: [fact('Type', type), fact('Cluster IP', ip, ip === 'None' ? {} : { copy: ip }), ...(public_ ? [fact('External', '203.0.113.200')] : []), fact('Endpoints', `${String(behind.filter((one) => one.pod?.ready).length)} ready of ${String(behind.length)}`)],
        relations: [{ role: 'Selects', kind: 'pods', namespace: w.ns, label: selectorText(selects), selector: selectorText(selects), detail: `${String(behind.length)} pods`, linkable: false }, ...behind.slice(0, 12).map((one) => link('Pod', 'pods', w.ns, one.name, { detail: one.pod?.ready ? 'ready' : 'not ready' }))],
        ports: served.map(([one, port]) => ({ name: one, port, targetPort: one, protocol: 'TCP', forwardable: false })),
        body: { spec: { type, clusterIP: ip, selector: selects, ports: served.map(([one, port]) => ({ name: one, port, targetPort: one, protocol: 'TCP' })) } } });
    }
  }
  if (w.kind === 'Cluster') secret(w.ns, `${w.name}-app`, 'kubernetes.io/basic-auth', ['dbname', 'host', 'password', 'port', 'uri', 'username'], min, { labels });
}

function secret(ns: string, name: string, type: string, keys: string[], min: number, extra: Partial<Obj> = {}): Obj {
  return add({ ...extra, kind: 'secrets', ns, name, min, cells: [name, ns, type, num(keys.length), keys.join(', '), old(min)], facts: [fact('Type', type), fact('Keys', String(keys.length))],
    data: Object.fromEntries(keys.map((key) => [key, ''])), body: { type, data: Object.fromEntries(keys.map((key) => [key, '••••••••'])) } });
}
// The certificates of each Kafka cluster, and of the services that use it.
for (const one of KAFKA) {
  const labels = { 'strimzi.io/cluster': one.name };
  secret(one.ns, `${one.name}-cluster-ca-cert`, 'Opaque', ['ca.crt', 'ca.p12', 'ca.password'], one.days * DAY, { labels });
  for (const user of usersOf(one.name)) secret(one.ns, user, 'Opaque', ['ca.crt', 'user.crt', 'user.key', 'user.p12', 'user.password'], between(`${user}kafka`, 20, one.days) * DAY, { labels: { ...labels, 'strimzi.io/kind': 'KafkaUser' } });
}
export const podsOf = (ns: string, workload: string): Obj[] => all('pods').filter((one) => one.ns === ns && one.pod?.workload === workload);

/* ---- what stands beside the workloads ---------------------------------------- */

for (const [name, provisioner, standard] of [['fast-ssd', 'csi.example.com', true], ['standard', 'csi.example.com', false]] as const) add({
  kind: 'storageclasses', name, min: 211 * DAY, cells: [name, provisioner, 'Delete', 'WaitForFirstConsumer', standard ? 'yes' : '', old(211 * DAY)],
  facts: [fact('Provisioner', provisioner), fact('Reclaim policy', 'Delete')], body: { provisioner, reclaimPolicy: 'Delete', volumeBindingMode: 'WaitForFirstConsumer', allowVolumeExpansion: true },
});
add({ kind: 'ingressclasses', name: 'nginx', min: 208 * DAY, cells: ['nginx', 'k8s.io/ingress-nginx', 'yes', old(208 * DAY)], facts: [fact('Controller', 'k8s.io/ingress-nginx')], body: { spec: { controller: 'k8s.io/ingress-nginx' } } });
add({ kind: 'serviceaccounts', ns: 'kube-system', name: 'default', min: 211 * DAY, cells: ['default', 'kube-system', num(0), '', old(211 * DAY)] });

for (const [ns, name, host, service] of [
  ['shop', 'storefront', 'shop.example.com', 'storefront'], ['shop', 'admin-web', 'admin.example.com', 'admin-web'], ['shop', 'checkout-api', 'checkout.example.com', 'checkout-api'], ['shop', 'catalog-api', 'api.example.com', 'catalog-api'],
  ['payments', 'webhooks', 'hooks.example.com', 'webhooks'], ['identity', 'auth-api', 'login.example.com', 'auth-api'], ['search', 'search-api', 'search.example.com', 'search-api'], ['shipping', 'tracking-api', 'track.example.com', 'tracking-api'],
  ['analytics', 'reports-web', 'reports.example.com', 'reports-web'], ['observability', 'grafana', 'grafana.example.com', 'grafana'], ['argocd', 'argocd-server', 'argocd.example.com', 'argocd-server'],
] as const) {
  const target = get('services', ns, service) as Obj;
  const min = target.min;
  const port = target.ports?.[0]?.port as number;
  secret(ns, `${name}-tls`, 'kubernetes.io/tls', ['tls.crt', 'tls.key'], min, { annotations: { 'cert-manager.io/certificate-name': `${name}-tls` } });
  add({ kind: 'ingresses', ns, name, min, labels: target.labels, ...(target.app === undefined ? {} : { app: target.app }), ...(target.release === undefined ? {} : { release: target.release }),
    cells: [name, ns, 'nginx', { text: host, copy: host }, '203.0.113.200', old(min)], facts: [fact('Class', 'nginx'), fact('Address', '203.0.113.200')],
    relations: [link('Backend', 'services', ns, service, { detail: `port ${String(port)}` }), link('Ingress class', 'ingressclasses', undefined, 'nginx'), link('TLS certificate', 'secrets', ns, `${name}-tls`)],
    urls: [{ role: 'Ingress', address: `https://${host}/`, host, path: '/', tls: true, service }],
    body: { spec: { ingressClassName: 'nginx', tls: [{ hosts: [host], secretName: `${name}-tls` }], rules: [{ host, http: { paths: [{ path: '/', pathType: 'Prefix', backend: { service: { name: service, port: { number: port } } } }] } }] } } });
}

/** The minutes, counted from 1970 in UTC, at which a schedule of minutes and hours falls: `count` of them from `from`, going `step` by `step`. */
export function falls(schedule: string, from: number, step: 1 | -1, count: number): number[] {
  const [minute = '*', hour = '*'] = schedule.split(' ');
  const on = (field: string, value: number) => field === '*' || (field.startsWith('*/') ? value % Number(field.slice(2)) === 0 : Number(field) === value);
  const found: number[] = [];
  for (let at = from; found.length < count; at += step) if (on(minute, at % 60) && on(hour, Math.floor(at / 60) % 24)) found.push(at);
  return found;
}
const NOW_MINUTE = NOW / 60_000;
// Name, namespace, schedule, seconds a run takes.
for (const [name, ns, schedule, takes] of [
  ['orders-export', 'shop', '15 * * * *', 94], ['abandoned-carts', 'shop', '*/30 * * * *', 41], ['price-refresh', 'shop', '0 */6 * * *', 262],
  ['ledger-reconcile', 'payments', '0 3 * * *', 731], ['session-cleanup', 'identity', '20 * * * *', 18], ['reindex-delta', 'search', '*/20 * * * *', 77],
  ['carrier-rates', 'shipping', '0 5 * * *', 53], ['daily-rollup', 'analytics', '0 1 * * *', 1187],
] as const) {
  const min = between(name, 45, 190) * DAY;
  const image = `${REGISTRY}/${ns}/${name}:1.${String(between(name, 2, 19))}.0`;
  const labels = { 'app.kubernetes.io/name': name, 'app.kubernetes.io/part-of': ns };
  const spec = { restartPolicy: 'Never', containers: [{ name: 'job', image, resources: { requests: { cpu: '100m', memory: '128Mi' } } }] };
  // The last two runs that have had the time to finish.
  const starts = falls(schedule, Math.floor(NOW_MINUTE - takes / 60 - 1), -1, 2);
  const runs = starts.map((at) => NOW_MINUTE - at);
  const last = runs[0] as number;
  const next = (falls(schedule, Math.floor(NOW_MINUTE) + 1, 1, 1)[0] as number) - NOW_MINUTE;
  add({ kind: 'cronjobs', ns, name, min, labels, cells: [name, ns, schedule, { text: 'Active', tone: 'ok' }, num(0), old(last), { text: 'Succeeded', tone: 'ok' }, { text: age(next), sort: next }, old(min)],
    facts: [fact('Schedule', schedule), fact('Last run', iso(last)), fact('Last result', 'Succeeded', { tone: 'ok' }), fact('Concurrency', 'Forbid')],
    relations: starts.map((at) => link('Owned by', 'jobs', ns, `${name}-${String(at)}`, { role: 'Used by', detail: 'a run' })),
    happenings: [event('Normal', 'SawCompletedJob', `Saw completed job: ${name}-${String(starts[0])}, condition: Complete`, 'cronjob-controller', 1, last - takes / 60, last - takes / 60)],
    body: { spec: { schedule, concurrencyPolicy: 'Forbid', successfulJobsHistoryLimit: 2, jobTemplate: { spec: { backoffLimit: 3, template: { spec } } } }, status: { lastScheduleTime: iso(last), lastSuccessfulTime: iso(last - takes / 60) } } });
  for (const [n, start] of starts.entries()) {
    const run = NOW_MINUTE - start;
    const job = `${name}-${String(start)}`;
    const owned = { ...labels, 'batch.kubernetes.io/job-name': job };
    const seconds = takes + between(job, -4, 9);
    const took = seconds < 120 ? `${String(seconds)}s` : `${String(Math.floor(seconds / 60))}m${String(seconds % 60)}s`;
    const podName = `${job}-${letters(job, 5)}`;
    const node = (WORKERS[hash(name + String(n)) % WORKERS.length] as NodeSpec).name;
    const ran = { state: 'terminated', ready: false, reason: 'Completed', exitCode: 0, restarts: 0 };
    add({ kind: 'jobs', ns, name: job, min: run, labels: owned, owner: { kind: 'cronjobs', title: 'CronJob', name }, cells: [job, ns, { text: 'Complete', tone: 'ok' }, ready(1, 1), { text: took, sort: seconds }, `CronJob/${name}`, old(run)],
      facts: [fact('Status', 'Complete', { tone: 'ok' }), fact('Completions', '1/1'), fact('Duration', took)], relations: [link('Controlled by', 'cronjobs', ns, name, { label: `CronJob/${name}` }), link('Pod', 'pods', ns, podName)],
      happenings: [event('Normal', 'Completed', 'Job completed', 'job-controller', 1, run - seconds / 60, run - seconds / 60)],
      body: { spec: { backoffLimit: 3, completions: 1, parallelism: 1, template: { metadata: { labels: owned }, spec } }, status: { succeeded: 1, startTime: iso(run), completionTime: iso(run - seconds / 60) } } });
    add({ kind: 'pods', ns, name: podName, min: run, labels: owned, owner: { kind: 'jobs', title: 'Job', name: job },
      cells: [podName, ns, { text: '0/1', sort: 0, tone: 'muted' }, { text: 'Completed', tone: 'muted' }, num(0), NONE, NONE, { text: '✓ 0/1', sort: 0, tone: 'ok' }, `Job/${job}`, { text: '', hint: 'Finished: its IP was released' }, node, 'Burstable', old(run)],
      facts: [fact('Phase', 'Succeeded', { tone: 'muted' }), fact('Node', node), fact('QoS class', 'Burstable'), fact('Controlled by', `Job/${job}`)], relations: [link('Controlled by', 'jobs', ns, job, { label: `Job/${job}` }), link('Node', 'nodes', undefined, node)],
      containers: [{ name: 'job', image, init: false, requests: [{ name: 'cpu', value: '100m' }, { name: 'memory', value: '128Mi' }], env: [], probes: [], status: ran }],
      pod: { workload: name, node, status: 'Completed', ready: false, restarts: 0, image, version: '', ip: '', phase: 'Succeeded' },
      body: { spec: { nodeName: node, ...spec }, status: { phase: 'Succeeded' } } });
  }
}

/* ---- nodes, once their pods are known ------------------------------------------ */

export interface Load { pods: number; cpu: number; memory: number; cpuAsked: number; memoryAsked: number }
export function loadOf(node?: string): Load {
  const here = all('pods').filter((one) => one.pod !== undefined && one.pod.phase === 'Running' && (node === undefined || one.pod.node === node));
  const sum = (pick: (of: Obj) => number) => here.reduce((total, one) => total + pick(one), 0);
  const asked = (one: Obj, which: 'cpu' | 'mem') => WORKLOADS.find((w) => w.ns === one.ns && w.name === one.pod?.workload)?.[which] ?? 0;
  const machines = NODES.filter((one) => node === undefined || one.name === node);
  return {
    pods: here.length, cpuAsked: sum((one) => asked(one, 'cpu')), memoryAsked: sum((one) => asked(one, 'mem') * 1048576),
    // The kubelet, the runtime and the kernel take their part of each machine.
    cpu: sum((one) => one.usage?.cpu ?? 0) + machines.reduce((t, one) => t + one.cores * 25, 0), memory: sum((one) => one.usage?.memory ?? 0) + machines.reduce((t, one) => t + one.gib * 40 * 1048576, 0),
  };
}
for (const node of NODES) {
  const load = loadOf(node.name);
  const cpu = Math.round(load.cpu / (node.cores * 10));
  const mem = Math.round((load.memory / (node.gib * 1073741824)) * 100);
  const taints = node.control ? [{ key: 'node-role.kubernetes.io/control-plane', effect: 'NoSchedule' }] : [];
  add({ kind: 'nodes', name: node.name, min: node.min, labels: { 'kubernetes.io/hostname': node.name, 'kubernetes.io/arch': 'amd64', 'node.kubernetes.io/instance-type': node.type, ...(node.control ? { 'node-role.kubernetes.io/control-plane': '' } : {}) },
    cells: [node.name, { text: 'Ready', tone: 'ok' }, num(taints.length), percent(cpu), percent(mem), percent(between(node.name, 27, 52)), VERSION, { text: node.ip, copy: node.ip }, node.type, old(node.min)],
    facts: [fact('Ready', 'True', { tone: 'ok' }), fact('Kubelet', VERSION), fact('Container runtime', 'containerd://1.7.23'), fact('Architecture', 'amd64'), fact('CPU', `${String(node.cores)} cores`), fact('Memory', `${String(node.gib)} GiB`), fact('Pods', `${String(load.pods)} of 110`)],
    relations: [], usage: { cpu: load.cpu, cpuOf: node.cores * 1000, memory: load.memory, memoryOf: node.gib * 1073741824 },
    body: { spec: taints.length === 0 ? {} : { taints }, status: { addresses: [{ type: 'InternalIP', address: node.ip }], capacity: { cpu: String(node.cores), memory: `${String(node.gib)}Gi`, pods: '110' }, conditions: [{ type: 'Ready', status: 'True', reason: 'KubeletReady' }], nodeInfo: { kubeletVersion: VERSION, containerRuntimeVersion: 'containerd://1.7.23' } } } });
}

/** Argo CD's projects: one for each namespace it delivers to. */
for (const name of [...new Set(WORKLOADS.filter((one) => one.app !== undefined).map((one) => one.ns))].sort()) add({
  kind: 'appprojects.argoproj.io', ns: 'argocd', name, min: 200 * DAY, cells: [name, 'argocd', old(200 * DAY)],
  body: { spec: { sourceRepos: ['https://git.example.com/platform/deploy.git'], destinations: [{ namespace: name, server: 'https://kubernetes.default.svc' }] } },
});

/* ---- the Postgres clusters and the Redis servers, for their extras --------------- */

export const POSTGRES = WORKLOADS.filter((one) => one.what === 'postgres');
export const REDIS = WORKLOADS.filter((one) => one.image.endsWith('/redis'));
/** How far the lagging replica is behind, in seconds and in bytes. */
export const LAG = { cluster: 'ledger-db', instance: 'ledger-db-3', seconds: 1284.6, bytes: 9_814_376_448, since: 74 };

/* ---- the Helm releases -------------------------------------------------------------- */

export interface Release { name: string; ns: string; chart: string; chartVersion: string; appVersion: string; revision: number; min: number; values: Record<string, unknown> }
const RELEASES_RAW: Array<[string, string, string, string, string, number, Record<string, unknown>]> = [
  ['argo-cd', 'argocd', 'argo-cd', '7.7.5', 'v2.13.1', 11, { server: { replicas: 2, ingress: { enabled: true, hostname: 'argocd.example.com' } }, repoServer: { replicas: 2 } }],
  ['cert-manager', 'cert-manager', 'cert-manager', 'v1.16.1', 'v1.16.1', 6, { replicaCount: 2, crds: { enabled: true }, webhook: { replicaCount: 2 } }],
  ['cilium', 'kube-system', 'cilium', '1.16.3', '1.16.3', 9, { kubeProxyReplacement: false, hubble: { enabled: false }, operator: { replicas: 2 } }],
  ['clickhouse', 'analytics', 'clickhouse', '7.0.0', '24.8.7', 4, { replicaCount: 3, persistence: { size: '500Gi', storageClass: 'fast-ssd' } }],
  ['cloudnative-pg', 'cnpg-system', 'cloudnative-pg', '0.22.1', '1.24.1', 5, { monitoring: { podMonitorEnabled: true } }],
  ['events-bus', 'notifications', 'nats', '1.2.6', '2.10.22', 3, { config: { cluster: { enabled: true, replicas: 3 }, jetstream: { enabled: true } } }],
  ['ingress-nginx', 'ingress-nginx', 'ingress-nginx', '4.11.3', '1.11.3', 14, { controller: { replicaCount: 4, service: { externalTrafficPolicy: 'Local' }, metrics: { enabled: true } } }],
  ['kube-prometheus-stack', 'observability', 'kube-prometheus-stack', '66.2.1', 'v0.78.2', 23, { prometheus: { prometheusSpec: { replicas: 2, retention: '15d' } }, grafana: { replicas: 2, ingress: { enabled: true, hosts: ['grafana.example.com'] } } }],
  ['loki', 'observability', 'loki', '6.19.0', '3.2.1', 8, { deploymentMode: 'SingleBinary', singleBinary: { replicas: 3 } }],
  ['metrics-server', 'kube-system', 'metrics-server', '3.12.2', '0.7.2', 3, { replicas: 2 }],
  ['opensearch', 'search', 'opensearch', '2.27.1', '2.17.1', 7, { replicas: 5, persistence: { size: '300Gi' } }],
  ['otel-collector', 'observability', 'opentelemetry-collector', '0.110.3', '0.112.0', 6, { mode: 'deployment', replicaCount: 3 }],
  ['strimzi', 'kafka', 'strimzi-kafka-operator', STRIMZI, STRIMZI, 4, { watchAnyNamespace: true, replicas: 1 }],
  ['tempo', 'observability', 'tempo', '1.14.0', '2.6.1', 2, { persistence: { enabled: true, size: '50Gi' } }],
];
export const RELEASES: Release[] = RELEASES_RAW.map(([name, ns, chart, chartVersion, appVersion, revision, values]) => ({ name, ns, chart, chartVersion, appVersion, revision, values, min: between(`${name}up`, 3, 55) * DAY }));
for (const one of RELEASES) secret(one.ns, `sh.helm.release.v1.${one.name}.v${String(one.revision)}`, 'helm.sh/release.v1', ['release'], one.min, { labels: { owner: 'helm', name: one.name, status: 'deployed', version: String(one.revision) } });

/* ---- events: every happening, on its own page and in the list ---------------------- */

for (const one of all('ingresses').slice(0, 3)) one.happenings.push(event('Normal', 'Sync', 'Scheduled for sync', 'nginx-ingress-controller', 2, 340, 41));
const said = kinds().flatMap((kind) => all(kind)).flatMap((obj) => obj.happenings.map((what) => ({ obj, what })));
said.sort((a, b) => a.what.last - b.what.last);
said.forEach(({ obj, what }, i) => {
  const title = titles[obj.kind]?.[0] ?? obj.kind;
  add({ kind: 'events', ns: obj.ns ?? 'default', name: `${obj.name}.${hex(`${obj.name}${what.reason}`, 16)}`, min: what.last, about: obj, happenings: [],
    cells: [obj.ns ?? 'default', { text: what.type, tone: what.type === 'Warning' ? 'warn' : 'normal' }, what.reason, `${title}/${obj.name}`, what.message, num(what.count), { text: age(what.last), sort: what.last + i / 1e6 }],
    relations: [link('Owned by', obj.kind, obj.ns, obj.name, { role: 'Used by', label: `${title}/${obj.name}` })],
    body: { type: what.type, reason: what.reason, message: what.message, count: what.count, firstTimestamp: iso(what.first), lastTimestamp: iso(what.last), reportingComponent: what.from, involvedObject: { kind: title, ...(obj.ns === undefined ? {} : { namespace: obj.ns }), name: obj.name } } });
});
