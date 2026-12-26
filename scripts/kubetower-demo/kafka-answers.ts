// What the Kafka Explorer reads: the clusters of kafka.ts on the pods of world.ts. A message has one
// offset, one time and one content, whichever page asks: a lag is the messages between two offsets.
import type { Broker, Config, Detail, Group, GroupDetail, GroupPartition, Groups, Member, Message, Messages, Overview, Partition, Place, Principal, Rule, Rules, State, Summary, Topic, TopicDetail, User } from '../app/extras/kafka/data';
import { GROUPS, KAFKA, TOPICS, usersOf, type KafkaCluster, type KafkaGroup, type KafkaTopic } from './kafka';
import { all, between, chance, hex, letters, NOW, podsOf, type Obj } from './world';

const DAY = 1440;
const GIB = 1073741824;
const read = { state: 'read', complete: true } as const;
const via = { listener: 'plain', tls: false, verified: false };
const LISTENERS = [{ name: 'plain', port: 9092, type: 'internal', tls: false }, { name: 'tls', port: 9093, type: 'internal', tls: true, auth: 'tls' }];
const podsFor = (k: KafkaCluster): Obj[] => podsOf(k.ns, `${k.name}-main`);
const topicsOf = (k: KafkaCluster): KafkaTopic[] => TOPICS.filter((one) => one.on === k.name);
const topicOf = (k: KafkaCluster, name: unknown): KafkaTopic | undefined => topicsOf(k).find((one) => one.name === name);

/* ---- a partition: its offsets, and when each was written ------------------------ */

interface Log { begin: number; end: number; step: number; last: number }
const logs = new Map<string, Log>();
/** One partition: its first offset kept, the next to be written, the milliseconds between two messages, and the time of the last one. */
function logOf(t: KafkaTopic, partition: number): Log {
  const key = `${t.on}/${t.name}/${String(partition)}`;
  const known = logs.get(key);
  if (known !== undefined) return known;
  const step = 60_000 * t.partitions / t.rate / (0.88 + chance(key) * 0.24);
  const age = (t.days ?? (KAFKA.find((one) => one.name === t.on) as KafkaCluster).days - 1) * DAY * 60_000;
  const quiet = (t.quiet ?? 0) * DAY * 60_000;
  const end = Math.floor((age - quiet) / step);
  const log = { end, begin: Math.max(0, end - Math.floor((t.keep * DAY * 60_000 - quiet) / step)), step, last: NOW - quiet - chance(`${key}last`) * step };
  logs.set(key, log);
  return log;
}
const timeOf = (t: KafkaTopic, partition: number, offset: number): number => {
  const { end, step, last } = logOf(t, partition);
  return Math.round(last - (end - 1 - offset) * step - chance(`${t.name}${String(partition)}@${String(offset)}`) * step * 0.6);
};
/** The first offset written at that time or later. */
function offsetAt(t: KafkaTopic, partition: number, time: number): number {
  const { begin, end, step, last } = logOf(t, partition);
  let at = Math.max(begin, Math.min(end, end - 2 - Math.ceil((last - time) / step)));
  while (at < end && timeOf(t, partition, at) < time) at++;
  return at;
}
const partitionsOf = (t: KafkaTopic): Partition[] => Array.from({ length: t.partitions }, (_, id) => {
  const first = (id + between(t.name, 0, 2)) % 3;
  const replicas = [first, (first + 1) % 3, (first + 2) % 3];
  const { begin, end } = logOf(t, id);
  return { id, leader: first, replicas, inSync: replicas, begin, end, bytes: (end - begin) * t.size };
});
const weightOf = (t: KafkaTopic): number => partitionsOf(t).reduce((sum, one) => sum + (one.bytes ?? 0), 0);

/* ---- a cluster and its brokers ---------------------------------------------------- */

const summary = (k: KafkaCluster): Summary => ({
  namespace: k.ns, name: k.name, health: 'ready', warnings: [], version: '4.1.0', listeners: LISTENERS, pools: [{ name: 'main', roles: ['broker', 'controller'], replicas: 3 }], brokers: 3, controllers: 3,
});
const kafkaUsers = (k: KafkaCluster): User[] => usersOf(k.name).map((name) => ({ name, auth: 'tls', ready: true, listener: 'tls' }));
const detail = (k: KafkaCluster): Detail => ({
  cluster: summary(k), nodeRead: read, pools: read, listener: LISTENERS[0] ?? null, users: kafkaUsers(k), userRead: read,
  nodes: podsFor(k).map((one, id) => ({ name: one.name, id, pool: 'main', broker: true, controller: true, ready: one.pod?.ready ?? false, node: one.pod?.node ?? '' })),
});
function state(k: KafkaCluster): State {
  const mine = topicsOf(k);
  const every = mine.flatMap(partitionsOf);
  const weight = mine.reduce((sum, one) => sum + weightOf(one), 0);
  const brokers = podsFor(k).map((one, id): Broker => ({
    id, pod: one.name, ready: one.pod?.ready ?? false, registered: true, leaders: every.filter((p) => p.leader === id).length, replicas: every.length,
    disk: { used: weight, total: k.disk * GIB, usable: Math.round(k.disk * GIB * (1 - k.used / 100)) },
  }));
  const topics = mine.map((t): Topic => ({
    name: t.name, internal: t.internal === true, partitions: t.partitions, replicas: 3, under: 0, offline: 0, bytes: weightOf(t), disk: weightOf(t) * 3,
    ...(t.internal === true || t.byHand === true ? {} : { declared: { name: t.name, ready: true } }),
  }));
  return { via, clusterId: letters(`${k.name}id`, 22), controller: between(`${k.name}controller`, 0, 2), brokers, topics, totals: { unread: 0, topics: topics.length, internal: topics.filter((t) => t.internal).length, under: 0, offline: 0 }, hidden: false, declared: read };
}
function topic(t: KafkaTopic): TopicDetail {
  const own: Record<string, string> = { 'cleanup.policy': t.internal ? 'compact' : t.compact ? 'compact,delete' : 'delete', ...(t.internal ? {} : { 'retention.ms': String(t.keep * 86_400_000) }), 'min.insync.replicas': '2' };
  const rest: Record<string, string> = {
    'compression.type': t.internal ? 'uncompressed' : 'producer', 'delete.retention.ms': '86400000', 'file.delete.delay.ms': '60000', 'flush.messages': '9223372036854775807', 'follower.replication.throttled.replicas': '', 'index.interval.bytes': '4096',
    'leader.replication.throttled.replicas': '', 'local.retention.ms': '-2', 'max.compaction.lag.ms': '9223372036854775807', 'max.message.bytes': '1048588', 'message.timestamp.type': 'CreateTime', 'min.cleanable.dirty.ratio': '0.5',
    'remote.storage.enable': 'false', 'retention.bytes': '-1', 'segment.bytes': '1073741824', 'segment.ms': '604800000', 'unclean.leader.election.enable': 'false',
  };
  const config = [...Object.entries(own).map(([name, value]): Config => ({ name, value, own: true, source: 'DYNAMIC_TOPIC_CONFIG', sensitive: false })), ...Object.entries(rest).map(([name, value]): Config => ({ name, value, own: false, source: 'DEFAULT_CONFIG', sensitive: false }))];
  return { via, name: t.name, internal: t.internal === true, partitions: partitionsOf(t), partitionCount: t.partitions, config, configCount: config.length, unread: {} };
}

/* ---- the consumer groups ------------------------------------------------------------ */

/** The pods of a service that are in its group. A CronJob has none between two runs. */
const readers = (g: KafkaGroup): Obj[] => g.delay === undefined ? [] : all('pods').filter((one) => one.pod?.workload === g.name && one.pod.ready);
const members = (g: KafkaGroup): Member[] => {
  const pods = readers(g);
  const spots = topicsRead(g).reduce((sum, t) => sum + t.partitions, 0);
  return pods.map((one, i) => ({ id: `${one.name}-${hex(one.name, 8)}-${hex(`${one.name}m`, 4)}-4${hex(`${one.name}n`, 3)}-a${hex(`${one.name}o`, 3)}-${hex(`${one.name}p`, 12)}`, client: one.name, host: one.pod?.ip ?? '', partitions: Math.floor(spots / pods.length) + (i < spots % pods.length ? 1 : 0) }));
};
const topicsRead = (g: KafkaGroup): KafkaTopic[] => g.topics.map((name) => TOPICS.find((one) => one.on === g.on && one.name === name) as KafkaTopic);
/** When a CronJob last began: it read what was there then. */
const lastRun = (name: string): number => NOW - Math.min(...all('jobs').filter((one) => one.owner?.name === name).map((one) => one.min)) * 60_000;
function spotsOf(g: KafkaGroup): GroupPartition[] {
  const who = members(g);
  let turn = 0;
  return topicsRead(g).flatMap((t) => Array.from({ length: t.partitions }, (_, partition): GroupPartition => {
    const { end } = logOf(t, partition);
    const seed = `${g.name}/${t.name}/${String(partition)}`;
    const committed = offsetAt(t, partition, g.delay === undefined ? lastRun(g.name) : NOW - g.delay * 1000 * chance(seed));
    const member = who.length === 0 ? undefined : who[turn++ % who.length]?.id;
    return { topic: t.name, partition, committed, end, lag: end - committed, ...(member === undefined ? {} : { member }) };
  }));
}
function group(g: KafkaGroup, only?: string): Group {
  const spots = spotsOf(g).filter((one) => only === undefined || one.topic === only);
  const size = readers(g).length;
  return { id: g.name, broker: between(`${g.name}broker`, 0, 2), state: size === 0 ? 'Empty' : 'Stable', protocol: g.protocol, members: size, topics: g.topics, topicCount: g.topics.length, unseen: [], lag: spots.reduce((sum, one) => sum + (one.lag ?? 0), 0), unknown: 0 };
}
function groups(k: KafkaCluster, only?: string): Groups {
  const list = GROUPS.filter((g) => g.on === k.name && (only === undefined || g.topics.includes(only))).map((g) => group(g, only));
  return { via, groups: list, total: list.length, past: 0, share: 0, complete: true, hidden: false, offline: 0, unplaced: false, unread: {} };
}
function groupDetail(g: KafkaGroup): GroupDetail {
  const partitions = spotsOf(g);
  return { via, group: group(g), members: members(g), partitions, partitionCount: partitions.length, unread: {} };
}

/* ---- the ACLs ------------------------------------------------------------------------- */

function acls(k: KafkaCluster): Rules {
  const rule = (resource: string, name: string, operations: string[], declared = true): Rule => ({ resource, name, pattern: 'literal', host: '*', operations, allow: true, declared });
  const principals: Principal[] = [
    // Whoever comes by the listener that asks for nothing may look, and the console is one of them.
    { name: 'User:ANONYMOUS', rules: [rule('cluster', 'kafka-cluster', ['Describe', 'DescribeConfigs'], false), rule('group', '*', ['Describe'], false), rule('topic', '*', ['Describe', 'DescribeConfigs', 'Read'], false)] },
    ...usersOf(k.name).map((name): Principal => {
      const g = GROUPS.find((one) => one.on === k.name && one.name === name);
      const reads = g?.topics ?? [];
      const writes = topicsOf(k).filter((one) => one.from.includes(name)).map((one) => one.name);
      return { name: `User:CN=${name}`, user: name, rules: [
        ...(g === undefined ? [] : [rule('group', name, ['Read'])]),
        ...[...new Set([...reads, ...writes])].sort().map((one) => rule('topic', one, ['Describe', ...(reads.includes(one) ? ['Read'] : []), ...(writes.includes(one) ? ['Write'] : [])])),
      ] };
    }),
  ];
  return { via, configured: true, authorization: 'simple', superUsers: [], principals, total: principals.flatMap((one) => one.rules).reduce((sum, one) => sum + one.operations.length, 0), past: 0, users: read };
}

/* ---- the messages ----------------------------------------------------------------------- */

const encoder = new TextEncoder();
const bytes = (text: string): { text: string; size: number } => { const raw = encoder.encode(text); return { text: btoa(String.fromCharCode(...raw)), size: raw.length }; };
/** What a message says: its key and its value, null for a deletion. */
function said(t: KafkaTopic, seed: string, at: string): [key: string, value: Record<string, unknown> | null] {
  const n = (what: string, from: number, to: number) => between(seed + what, from, to);
  const order = `ORD-${String(n('order', 4_100_000, 4_999_999))}`;
  const sku = `SKU-${String(n('sku', 10_000, 48_310))}`;
  const euros = (what: string, to: number) => Number((n(what, 490, to) / 100).toFixed(2));
  const visit = { session: hex(`${seed}visit`, 12), device: ['phone', 'computer', 'tablet'][n('device', 0, 2)], at };
  switch (t.name) {
    case 'cart.updated': { const cart = hex(`${seed}cart`, 8); return [`cart:${cart}`, { cart, action: ['added', 'added', 'removed', 'quantity'][n('did', 0, 3)], sku, quantity: n('q', 1, 4), total: euros('total', 24_000), currency: 'EUR', at }]; }
    case 'catalog.product-changed': return [sku, chance(`${seed}gone`) < 0.04 ? null : { sku, version: n('version', 2, 60), price: euros('price', 18_000), currency: 'EUR', categories: [`c-${String(n('cat', 10, 96))}`], active: true, at }];
    case 'payment.authorized': return [order, { order, payment: `pay_${hex(`${seed}pay`, 14)}`, amount: euros('total', 24_000), currency: 'EUR', method: ['card', 'card', 'wallet', 'transfer'][n('method', 0, 3)], at }];
    case 'payment.refunded': return [order, { order, refund: `ref_${hex(`${seed}ref`, 14)}`, amount: euros('total', 9_000), currency: 'EUR', reason: ['returned', 'damaged', 'cancelled'][n('why', 0, 2)], at }];
    case 'shipment.status-changed': return [order, { order, parcel: hex(`${seed}parcel`, 10), status: ['packed', 'in_transit', 'in_transit', 'out_for_delivery', 'delivered'][n('status', 0, 4)], at }];
    case 'stock.level-changed': return [sku, { sku, warehouse: ['north', 'south', 'east'][n('w', 0, 2)], available: n('stock', 0, 420), reserved: n('kept', 0, 18), at }];
    case 'web.page-viewed': return [visit.session, { path: ['/', '/search', `/p/${sku}`, `/p/${sku}`, '/cart', '/checkout'][n('path', 0, 5)], ...visit }];
    case 'web.product-clicked': return [visit.session, { sku, position: n('position', 1, 48), list: ['search', 'home', 'recommended'][n('list', 0, 2)], ...visit }];
    case 'web.search-performed': return [visit.session, { words: ['desk lamp', 'wool blanket', 'oak shelf', 'tea set', 'garden chair'][n('words', 0, 4)], results: n('results', 0, 240), took_ms: n('took', 9, 140), ...visit }];
    default: return [order, { order, customer: `c-${String(n('customer', 1000, 98_000))}`, lines: Array.from({ length: n('lines', 1, 3) }, (_, i) => ({ sku: `SKU-${String(n(`l${String(i)}`, 10_000, 48_310))}`, quantity: n(`lq${String(i)}`, 1, 4) })), total: euros('total', 24_000), currency: 'EUR', at }];
  }
}
function message(t: KafkaTopic, partition: number, offset: number): { message: Message; text: string } {
  const timestamp = timeOf(t, partition, offset);
  const seed = `${t.name}/${String(partition)}/${String(offset)}`;
  const [key, value] = said(t, seed, new Date(timestamp).toISOString());
  const text = value === null ? '' : JSON.stringify(value);
  const header = (name: string, content: string) => { const k = bytes(name); const v = bytes(content); return { key: k.text, keySize: k.size, value: v.text, size: v.size }; };
  const k = bytes(key);
  const v = bytes(text);
  const headers = [header('trace-id', hex(`${seed}trace`, 16)), ...(t.from[0] === undefined ? [] : [header('source', t.from[0])]), ...(t.name.endsWith('.dead-letter') ? [header('error', 'address could not be read'), header('attempts', '5')] : [])];
  return { text: `${key}\n${text}`.toLowerCase(), message: { partition, offset, timestamp, key: k.text, keySize: k.size, value: value === null ? null : v.text, valueSize: value === null ? 0 : v.size, headers, moreHeaders: 0 } };
}
interface Ask { topic?: string; group?: string; user?: string; partition?: number; from?: 'newest' | 'offset' | 'time'; offset?: number; time?: number; search?: string; at?: Place[] }
const PAGE = 100;
/** How many messages one page looks at when it searches; a real console looks at more. */
const LOOKED = 5000;
function messages(t: KafkaTopic, ask: Ask): Messages {
  const newest = (ask.from ?? 'newest') === 'newest';
  const wanted = (ask.search ?? '').toLowerCase();
  // Where each partition goes on from: the next offset to read, forwards; the one after it, backwards.
  const heads = (ask.at !== undefined && ask.at.length > 0 ? ask.at : Array.from({ length: t.partitions }, (_, partition) => ({ partition, at: -1 })).filter((one) => ask.partition === undefined || one.partition === ask.partition)).map(({ partition, at }) => {
    const { begin, end } = logOf(t, partition);
    const start = at >= 0 ? at : newest ? end : ask.from === 'time' ? offsetAt(t, partition, ask.time ?? 0) : ask.offset ?? 0;
    return { partition, at: Math.max(begin, Math.min(end, start)), begin, end };
  });
  const left = (one: (typeof heads)[number]) => newest ? one.at > one.begin : one.at < one.end;
  const next = (one: (typeof heads)[number]) => newest ? one.at - 1 : one.at;
  const found: Message[] = [];
  let looked = 0;
  while (found.length < PAGE && looked < LOOKED) {
    let best: (typeof heads)[number] | undefined;
    let when = 0;
    for (const one of heads) if (left(one)) { const time = timeOf(t, one.partition, next(one)); if (best === undefined || (newest ? time > when : time < when)) { best = one; when = time; } }
    if (best === undefined) break;
    const { message: one, text } = message(t, best.partition, next(best));
    best.at += newest ? -1 : 1;
    looked++;
    if (wanted === '' || text.includes(wanted)) found.push(one);
  }
  const more = heads.filter(left).map(({ partition, at }) => ({ partition, at }));
  return { via, topic: t.name, messages: found, looked, stopped: found.length < PAGE && more.length > 0 ? 'messages' : '', next: more, skipped: [], unread: {}, partitions: {} };
}

/* ---- the routes ---------------------------------------------------------------------------- */

const missing = (code: string, text: string) => ({ problem: 404, code, message: text });
export function kafka(rest: string[], body: unknown): unknown {
  if (rest.length === 0) return { complete: true, pools: read, clusters: [...KAFKA].sort((a, b) => (`${a.ns}/${a.name}` < `${b.ns}/${b.name}` ? -1 : 1)).map(summary) } satisfies Overview;
  const k = rest[0] === 'clusters' ? KAFKA.find((one) => one.ns === rest[1] && one.name === rest[2]) : undefined;
  if (k === undefined) return missing('not_found', `There is no Kafka cluster ${rest[1] ?? ''}/${rest[2] ?? ''} you may read.`);
  if (rest[3] === undefined) return detail(k);
  const ask = (body ?? {}) as Ask;
  // A service's certificate is in a Secret, and the demo opens none.
  if (ask.user !== undefined && ask.user !== '') return { problem: 403, code: 'secret_denied', message: `You may not read the Secret ${k.ns}/${ask.user} of the KafkaUser ${ask.user}.` };
  const t = topicOf(k, ask.topic);
  const absent = missing('no_such_topic', `There is no topic ${ask.topic ?? ''}, or you may not see it.`);
  switch (rest[3]) {
    case 'brokers': return state(k);
    case 'topic': return t === undefined ? absent : topic(t);
    case 'groups': return groups(k, ask.topic);
    case 'group': { const g = GROUPS.find((one) => one.on === k.name && one.name === ask.group); return g === undefined ? missing('no_such_group', `There is no consumer group ${ask.group ?? ''}, or you may not see it.`) : groupDetail(g); }
    case 'acls': return acls(k);
    case 'messages': return t === undefined ? absent : t.internal === true ? { problem: 403, code: 'internal_topic', message: `${t.name} is a topic Kafka keeps for itself.` } : messages(t, ask);
    default: return undefined;
  }
}
