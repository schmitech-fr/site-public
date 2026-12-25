// Every answer of the demo: the console served in a cluster, one cluster, one person signed in.
// The world is world.ts; nothing here was recorded from a cluster.
import { IN_CLUSTER_ANSWERS, OVERVIEW_CLUSTER } from '../measure/overview.fixture';
import { SETTINGS_EXTRA_ITEMS } from '../measure/settings.fixture';
import { shellReads } from '../measure/site.fixture';
import { consoleAnswer, nav } from './console';
import { extraAnswer } from './extra-answers';
import { extras } from './extras';
import { CLUSTER } from './world';

type Table = Record<string, unknown>;
const api = (path: string): string => `/api/c/${CLUSTER}${path}`;
if (OVERVIEW_CLUSTER !== CLUSTER) throw new Error(`the fixtures are written for ${OVERVIEW_CLUSTER}`);

const shell = { ...IN_CLUSTER_ANSWERS, ...shellReads([CLUSTER]) } as Table;
const clusters = shell['/api/clusters'] as { items: Table[] };

/** The fixtures' list was written before this extra. */
const KAFKA_EXTRA = {
  key: 'kafka', label: 'Kafka Explorer', summary: 'See every Kafka cluster Strimzi runs: brokers, topics, partitions, replicas in sync, sizes and configuration, consumer groups and their lag, ACLs, and messages where a setting allows them. Read-only.', enabled: true, pinned: false, writable: true,
  settings: [{ key: 'messages', label: 'Messages', kind: 'choice', perCluster: true, value: false, default: false, placeholder: 'off', text: 'on', options: [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }] }],
} satisfies (typeof SETTINGS_EXTRA_ITEMS)[number];

/** What does not depend on the world: the session, the settings, the menu. */
const FIXED: Readonly<Table> = {
  '/api/session': { ...(shell['/api/session'] as Table), identity: 'demo' },
  '/api/auth/methods': shell['/api/auth/methods'],
  '/api/capabilities': { ...(shell['/api/capabilities'] as Table), assistant: false, podExec: false, nodeShell: false, localShell: false, portForward: false },
  '/api/clusters': { ...clusters, items: clusters.items.map((one) => ({ ...one, readOnly: true })) },
  '/api/preferences': shell['/api/preferences'], '/api/forwards': shell['/api/forwards'], '/api/settings': shell['/api/settings'],
  '/api/audit': { state: 'kept', acts: [], truncated: false },
  '/api/health': { state: 'ok', data: { checks: [] } },
  [api('/metrics/source')]: { source: '', editable: false, kind: 'prometheus', engine: 'prometheus', address: 'observability/prometheus:9090', transport: 'proxy', detail: 'service observability/prometheus:9090' },
  [api('/settings/apps')]: { enabled: false, writable: false },
  [api('/nav')]: nav(extras.flatMap(({ nav: one }) => (one ? [{ text: one.label, href: `/c/${CLUSTER}/${one.path}` }] : []))),
  [api('/extensions')]: { state: 'ok', items: [...SETTINGS_EXTRA_ITEMS, KAFKA_EXTRA].filter((one) => extras.some((extra) => extra.key === one.key)).map((one) => ({ ...one, enabled: true })) },
  [api('/extensions/suggestions')]: { state: 'empty', items: [] },
};

// Refused whatever is known: they reach out, or reveal what a real console would guard.
const REFUSED: readonly RegExp[] = [/\/ws\//, /^\/api\/forwards\/./, /^\/api\/(update|desktop|terminal|mcp|kubeconfig)/, /reveal/i, /^\/api\/c\/[^/]+\/env$/];

/** The answer to a read; `undefined` is a route the demo forgot. */
export function answer(path: string, params: URLSearchParams, body: unknown): unknown {
  if (REFUSED.some((one) => one.test(path))) return { problem: 403, code: 'forbidden', message: 'Not in the demo' };
  return FIXED[path] ?? (path.startsWith('/x/') ? extraAnswer(path, params, body) : consoleAnswer(path, params));
}
export { CLUSTER };
