// The two Kafka clusters of the invented shop: their topics, who writes and who reads them.
// The services named here are those of world.ts; the answers are written in kafka-answers.ts.

export interface KafkaCluster { ns: string; name: string; cpu: number; mem: number; busy: number; full: number; disk: number; used: number; days: number }
/** `used` is each broker's volume, in percent: the topics below weigh about that. */
export const KAFKA: KafkaCluster[] = [
  { ns: 'kafka', name: 'events', cpu: 1000, mem: 4096, busy: 34, full: 71, disk: 50, used: 29, days: 184 },
  { ns: 'analytics', name: 'clickstream', cpu: 2000, mem: 8192, busy: 46, full: 74, disk: 200, used: 50, days: 142 },
];
export interface KafkaTopic {
  on: string; name: string; partitions: number;
  /** Messages a minute, and the bytes one takes on disk. */
  rate: number; size: number;
  /** Days a message is kept. */
  keep: number;
  /** The workloads that write it. */
  from: string[];
  compact?: boolean; internal?: boolean;
  /** Days since it was made, where not the cluster's; days since its last message. */
  days?: number; quiet?: number;
  /** Made by hand: no KafkaTopic declares it. */
  byHand?: boolean;
}
export const TOPICS: KafkaTopic[] = [
  { on: 'events', name: '__consumer_offsets', partitions: 50, rate: 640, size: 60, keep: 1, from: [], compact: true, internal: true },
  { on: 'events', name: 'cart.updated', partitions: 12, rate: 1400, size: 420, keep: 7, from: ['cart-api'] },
  { on: 'events', name: 'catalog.product-changed', partitions: 6, rate: 85, size: 760, keep: 30, from: ['catalog-api'], compact: true },
  { on: 'events', name: 'order.placed', partitions: 12, rate: 96, size: 690, keep: 14, from: ['checkout-api'] },
  { on: 'events', name: 'order.placed.dead-letter', partitions: 1, rate: 0.002, size: 910, keep: 30, from: ['order-worker'] },
  { on: 'events', name: 'payment.authorized', partitions: 12, rate: 91, size: 380, keep: 30, from: ['payments-gateway'] },
  { on: 'events', name: 'payment.refunded', partitions: 3, rate: 4, size: 340, keep: 30, from: ['refunds-worker'] },
  { on: 'events', name: 'shipment.status-changed', partitions: 6, rate: 260, size: 290, keep: 14, from: ['tracking-api'] },
  { on: 'events', name: 'stock.level-changed', partitions: 12, rate: 820, size: 210, keep: 7, from: ['inventory-api'] },
  { on: 'events', name: 'tmp-replay-orders', partitions: 1, rate: 6, size: 690, keep: 30, from: [], days: 13, quiet: 11, byHand: true },
  { on: 'clickstream', name: '__consumer_offsets', partitions: 50, rate: 210, size: 60, keep: 1, from: [], compact: true, internal: true },
  { on: 'clickstream', name: 'web.page-viewed', partitions: 24, rate: 41_000, size: 480, keep: 3, from: ['events-collector'] },
  { on: 'clickstream', name: 'web.product-clicked', partitions: 12, rate: 9_200, size: 340, keep: 3, from: ['events-collector'] },
  { on: 'clickstream', name: 'web.search-performed', partitions: 12, rate: 3_100, size: 310, keep: 3, from: ['events-collector'] },
];
export interface KafkaGroup {
  on: string; name: string; topics: string[];
  /** How far behind it runs, in seconds at most. None for a CronJob: what came since its last run waits for it. */
  delay?: number;
  protocol: 'classic' | 'consumer';
}
export const GROUPS: KafkaGroup[] = [
  { on: 'events', name: 'catalog-api', topics: ['stock.level-changed'], delay: 2, protocol: 'classic' },
  { on: 'events', name: 'email-worker', topics: ['order.placed', 'shipment.status-changed'], delay: 9, protocol: 'classic' },
  { on: 'events', name: 'fraud-scoring', topics: ['order.placed'], delay: 3, protocol: 'consumer' },
  { on: 'events', name: 'indexer', topics: ['catalog.product-changed', 'stock.level-changed'], delay: 214, protocol: 'consumer' },
  { on: 'events', name: 'invoices-api', topics: ['payment.authorized'], delay: 8, protocol: 'classic' },
  { on: 'events', name: 'ledger-api', topics: ['payment.authorized', 'payment.refunded'], delay: 5, protocol: 'classic' },
  { on: 'events', name: 'order-worker', topics: ['order.placed', 'payment.authorized'], delay: 6, protocol: 'consumer' },
  { on: 'events', name: 'pricing-api', topics: ['catalog.product-changed'], delay: 2, protocol: 'classic' },
  { on: 'events', name: 'push-worker', topics: ['shipment.status-changed'], delay: 12, protocol: 'classic' },
  { on: 'events', name: 'shipping-api', topics: ['payment.authorized'], delay: 7, protocol: 'classic' },
  { on: 'clickstream', name: 'aggregator', topics: ['web.page-viewed', 'web.product-clicked', 'web.search-performed'], delay: 4, protocol: 'consumer' },
  { on: 'clickstream', name: 'daily-rollup', topics: ['web.page-viewed'], protocol: 'classic' },
  { on: 'clickstream', name: 'recommendations', topics: ['web.product-clicked'], delay: 11, protocol: 'classic' },
];
/** The services that write or read a cluster: each has its KafkaUser. */
export const usersOf = (cluster: string): string[] =>
  [...new Set([...TOPICS.filter((one) => one.on === cluster).flatMap((one) => one.from), ...GROUPS.filter((one) => one.on === cluster).map((one) => one.name)])].sort();
/** Where a service finds its brokers, for its settings; nothing for one that uses no Kafka. */
export const brokersOf = (service: string): string | undefined => {
  const used = KAFKA.filter((one) => usersOf(one.name).includes(service));
  return used.length === 0 ? undefined : used.map((one) => `${one.name}-kafka-bootstrap.${one.ns}.svc:9093`).join(' ');
};
