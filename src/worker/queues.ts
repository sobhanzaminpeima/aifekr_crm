/**
 * Each queue has its own places, so a slow report or campaign cannot delay a login code or a
 * message (docs/SECURITY.md, section 6). The numbers are for one worker process.
 *
 * `places`: how many events or jobs run at the same time. The slow queues together take fewer
 * places than the database pool has connections (10), so some always stay free for urgent work.
 * `limitSeconds`: after this time a run counts as failed.
 */
export const QUEUES = {
  'login-codes': { places: 4, limitSeconds: 20 },
  messages: { places: 4, limitSeconds: 60 },
  /** An order whose time is over keeps goods from the next buyer. */
  /** Programs of our customers may be slow or away. They hold no connection of the database. */
  webhooks: { places: 4, limitSeconds: 30 },
  orders: { places: 2, limitSeconds: 60 },
  agents: { places: 4, limitSeconds: 300 },
  campaigns: { places: 1, limitSeconds: 300 },
  reports: { places: 1, limitSeconds: 900 },
  /** One large file must not hold back the morning reports of everybody else. */
  imports: { places: 1, limitSeconds: 900 },
  copies: { places: 1, limitSeconds: 900 },
  maintenance: { places: 1, limitSeconds: 300 },
  /** Alone, because it must also run while the others hang. */
  watch: { places: 1, limitSeconds: 50 },
} as const;

export type QueueName = keyof typeof QUEUES;
