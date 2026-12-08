// One table of answers for the whole demo, assembled from the console's own invented
// test fixtures (web/measure/*.fixture.ts). Nothing here was recorded from a cluster.
import { OVERVIEW_CLUSTER } from '../measure/overview.fixture';
import { listsAnswers, drawerAnswers } from '../measure/pods.fixture';
import { EVENTS_ANSWERS } from '../measure/events.fixture';
import { columnsAnswers } from '../measure/columns.fixture';
import { lists, NAMESPACE_NAMES } from './data';

export const CLUSTER = OVERVIEW_CLUSTER;

const merged: Record<string, unknown> = {
  ...drawerAnswers(),
  ...columnsAnswers(),
  ...EVENTS_ANSWERS(CLUSTER),
  ...listsAnswers(),
  ...lists(OVERVIEW_CLUSTER),
};
merged[`/api/c/${OVERVIEW_CLUSTER}/namespaces`] = { state: 'ok', items: NAMESPACE_NAMES.map((name) => ({ name })) };
// The rail draws the tiles of the active bar: put every cluster on bar 1.
const clusters = merged['/api/clusters'] as { items: Array<Record<string, unknown>> } | undefined;
if (clusters) merged['/api/clusters'] = { ...clusters, items: clusters.items.filter((c) => c.name === OVERVIEW_CLUSTER).map((c) => ({ ...c, bar: 1 })) };

export const ANSWERS: Readonly<Record<string, unknown>> = merged;

// Never answered, even if a fixture exists: writes are refused anyway; these reveal or reach out.
export const REFUSED: readonly RegExp[] = [
  /\/ws\//, /^\/api\/forwards/, /^\/api\/(update|desktop|terminal|mcp|kubeconfig)/,
  /\/r\/secrets\/./, /reveal/i, /credential/i, /password/i, /\/sql\b/i, /redis\/.*\/(value|key)/i,
];
