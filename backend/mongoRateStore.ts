import { createHash } from 'node:crypto';
import type { Collection } from 'mongodb';

interface Counter { _id: string; hits: number; resetTime: Date }

// One fixed-window counter per key, shared across all processes on this database.
// Correctness uses the window number. MongoDB TTL cleanup can run late.
class MongoRateStore {
  readonly localKeys = false;
  private readonly collection: Promise<Collection<Counter>>;
  private windowMs = 60000;

  constructor(collection: Promise<Collection<Counter>>) {
    this.collection = collection;
  }

  init({ windowMs }: { windowMs: number }) { this.windowMs = windowMs; }

  async increment(key: string) {
    const window = Math.floor(Date.now() / this.windowMs);
    const resetTime = new Date((window + 1) * this.windowMs);
    const _id = window + ':' + createHash('sha256').update(key).digest('hex');
    const counters = await this.collection;
    const update = { $inc: { hits: 1 }, $setOnInsert: { resetTime } };
    const options = { upsert: true, returnDocument: 'after', includeResultMetadata: false } as const;
    let counter;
    try {
      counter = await counters.findOneAndUpdate({ _id }, update, options);
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error) || error.code !== 11000) throw error;
      counter = await counters.findOneAndUpdate({ _id }, update, { ...options, upsert: false });
    }
    if (!counter) throw new Error('Dimsee: counter write failed');
    return { totalHits: counter.hits, resetTime };
  }

  async decrement() {
    // Every attempt counts, independent of the HTTP response.
    throw new Error('Dimsee does not support skipping rate-limit hits');
  }

  async resetKey(key: string) {
    const window = Math.floor(Date.now() / this.windowMs);
    const _id = window + ':' + createHash('sha256').update(key).digest('hex');
    await (await this.collection).deleteOne({ _id });
  }
}

module.exports = MongoRateStore;
