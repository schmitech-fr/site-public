// One table of answers for the whole demo: the console served in a cluster, one cluster, one
// person signed in. Everything is invented; nothing here was recorded from a cluster.
import { IN_CLUSTER_ANSWERS, OVERVIEW_CLUSTER } from '../measure/overview.fixture';
import { ARGOCD_ANSWERS, CNPG_ANSWERS, EXTRA_CLUSTER, REDIS_ANSWERS, REDIS_INSTANCE_ANSWERS } from '../measure/extras.fixture';
import { SETTINGS_EXTRA_ITEMS } from '../measure/settings.fixture';
import { shellReads } from '../measure/site.fixture';
import type { ApplicationDetail, Resource } from '../app/extras/argocd/application';
import type { Application } from '../app/extras/argocd/data';
import { extras } from './extras';
import { lists, NAMESPACE_NAMES } from './data';

export const CLUSTER = OVERVIEW_CLUSTER;

type Table = Record<string, unknown>;
interface ListAnswer { data: { rows: Array<{ cells: Record<string, { text: string }> }>; columns: Array<{ key: string; label: string }> } }

const api = (path: string): string => `/api/c/${CLUSTER}${path}`;

const listed = lists(CLUSTER);
const rows = (kind: string) => (listed[api(`/r/${kind}`)] as ListAnswer | undefined)?.data.rows ?? [];

/** The fixtures' instant, moved to the page's opening: the ages stay the ones that are written. */
const WRITTEN = Date.parse('2026-09-18T09:14:20Z');
const OPENED = Date.now();
const today = <T,>(value: T): T =>
  JSON.parse(JSON.stringify(value).replace(/"(2026-09-1[78]T[\d:.]+Z)"/g, (_, at: string) =>
    JSON.stringify(new Date(OPENED - WRITTEN + Date.parse(at)).toISOString()))) as T;

/** The extras' answers, written for another cluster's name. */
const here = (table: Readonly<Table>): Table =>
  JSON.parse(JSON.stringify(table).replaceAll(`/${EXTRA_CLUSTER}/`, `/${CLUSTER}/`)) as Table;

/** The overview's totals, counted on the demo's own lists. */
function overview(): unknown {
  const answer = IN_CLUSTER_ANSWERS[api('/overview')] as { data: Record<string, any> };
  const { data } = answer;
  const pods = rows('pods');
  const running = pods.filter((row) => Object.values(row.cells).some((cell) => cell.text === 'Running')).length;
  const ready = (kind: string) => rows(kind).filter((row) => {
    const cell = Object.values(row.cells).map((one) => /^(\d+)\/(\d+)$/.exec(one.text)).find(Boolean);
    return !cell || cell[1] === cell[2];
  }).length;
  const count = (item: Record<string, unknown>) => {
    const kind = item.kind as string;
    const total = rows(kind).length;
    const { note: _note, ...rest } = item;
    if (item.healthy === undefined) return { ...rest, count: total };
    const healthy = ready(kind);
    return { ...rest, count: total, healthy, tone: healthy === total ? 'ok' : 'warn', ...(healthy === total ? {} : { note: `${String(total - healthy)} not ready` }) };
  };
  return {
    ...answer,
    data: {
      ...data,
      workloadsSummary: { ...data.workloadsSummary, text: `${String(pods.length)} pods` },
      counts: { ...data.counts, items: data.counts.items.map(count) },
      phases: { ...data.phases, items: [
        { ...data.phases.items[0], count: running },
        { ...data.phases.items[1], count: pods.length - running },
      ].filter((one) => one.count > 0) },
      capacity: { ...data.capacity, items: data.capacity.items.map((item: Record<string, any>) => item.label !== 'Pods' ? item
        : { ...item, requested: { ...item.requested, value: pods.length, text: `${String(pods.length)} pods` } }) },
    },
  };
}

const extrasHere = here({ ...ARGOCD_ANSWERS, ...CNPG_ANSWERS, ...REDIS_ANSWERS, ...REDIS_INSTANCE_ANSWERS });
const argo = `/x/${CLUSTER}/argocd/`;

/** One application's page, from its line on Delivery Center. */
function application(one: Application): ApplicationDetail {
  const namespace = one.destination?.namespace ?? 'default';
  const resource = (group: string, version: string, kind: string, at: number): Resource => {
    const drifted = at < (one.outOfSyncCount ?? 0);
    return {
      ...(group === '' ? {} : { group }), version, kind, namespace, name: one.name, requiresPruning: false,
      status: drifted ? 'OutOfSync' : 'Synced',
      ...(kind === 'ConfigMap' ? {} : { health: kind === 'Deployment' ? one.health : 'Healthy' }),
    };
  };
  const { lastSync, revision, outOfSyncCount: _count, ...line } = one;
  return {
    ...line,
    projectNamespace: one.namespace,
    ...(revision === undefined ? {} : { syncRevision: revision }),
    reconciledAt: new Date(OPENED - 2 * 60_000).toISOString(),
    ...(lastSync === undefined ? {} : { operation: { ...lastSync, automated: one.automatedSync, revision, results: [] } as ApplicationDetail['operation'] }),
    history: [3, 2, 1].map((id) => ({
      id, source: one.source, revision: `${String(id)}${(revision ?? '').slice(1)}`,
      deployedAt: new Date(OPENED - (4 - id) * 26 * 3_600_000).toISOString(),
    })),
    conditions: [],
    resources: [resource('apps', 'v1', 'Deployment', 0), resource('', 'v1', 'ConfigMap', 1), resource('', 'v1', 'Service', 2)],
    events: [],
  } as ApplicationDetail;
}
const applications = Object.fromEntries(
  (extrasHere[argo] as { applications: Application[] }).applications.map((one) => [`${argo}applications/${one.namespace}/${one.name}`, application(one)]),
);

const nav = IN_CLUSTER_ANSWERS[api('/nav')] as { data: { groups: unknown[] } };
const clusters = IN_CLUSTER_ANSWERS['/api/clusters'] as { items: Table[] };

export const ANSWERS: Readonly<Table> = {
  ...today({
    ...IN_CLUSTER_ANSWERS,
    ...shellReads([CLUSTER]),
    [api('/overview')]: overview(),
  } as Table),
  '/api/session': { ...(IN_CLUSTER_ANSWERS['/api/session'] as Table), identity: 'demo' },
  '/api/capabilities': { ...(IN_CLUSTER_ANSWERS['/api/capabilities'] as Table), assistant: false, podExec: false, nodeShell: false, localShell: false, portForward: false },
  '/api/clusters': { ...clusters, items: clusters.items.map((one) => ({ ...one, readOnly: true })) },
  [api('/metrics/source')]: { source: '', editable: false, kind: 'prometheus', engine: 'prometheus', address: 'observability/prometheus:9090', transport: 'proxy', detail: 'service observability/prometheus:9090' },
  [api('/settings/apps')]: { enabled: false, writable: false },
  ...listed,
  [api('/namespaces')]: { state: 'ok', items: NAMESPACE_NAMES.map((name) => ({ name })) },
  [api('/nav')]: { ...nav, data: { ...nav.data, groups: [...nav.data.groups, {
    key: 'extra', label: 'Extra', deferred: false,
    items: extras.flatMap(({ nav: one }) => one ? [{ text: one.label, href: `/c/${CLUSTER}/${one.path}` }] : []),
  }] } },
  [api('/extensions')]: { state: 'ok', items: SETTINGS_EXTRA_ITEMS.filter((one) => extras.some((extra) => extra.key === one.key)).map((one) => ({ ...one, enabled: true })) },
  ...extrasHere,
  ...applications,
  // The objects of the lists are not Argo CD's: no Argo CD tab says otherwise.
  [`${argo}resource`]: { kind: '', name: '', managed: false, copied: false },
};

// Never answered, even if a fixture exists: writes are refused anyway; these reveal or reach out.
export const REFUSED: readonly RegExp[] = [
  /\/ws\//, /^\/api\/forwards\/./, /^\/api\/(update|desktop|terminal|mcp|kubeconfig)/,
  /\/r\/secrets\/./, /reveal/i, /credential/i, /password/i, /\/statement$/i, /redis\/.*\/(value|key)/i,
];
