const { createHash } = require('node:crypto');

// One fixed-window counter per key, shared across all processes on this database.
// Correctness uses the window number. MongoDB TTL cleanup can run late.
class MongoRateStore {
  constructor(collection) {
    this.collection = collection;
    this.localKeys = false;
  }

  init({ windowMs }) { this.windowMs = windowMs; }

  async increment(key) {
    const window = Math.floor(Date.now() / this.windowMs);
    const resetTime = new Date((window + 1) * this.windowMs);
    const _id = window + ':' + createHash('sha256').update(key).digest('hex');
    const counters = await this.collection;
    const update = { $inc: { hits: 1 }, $setOnInsert: { resetTime } };
    const options = { upsert: true, returnDocument: 'after', includeResultMetadata: false };
    let counter;
    try {
      counter = await counters.findOneAndUpdate({ _id }, update, options);
    } catch (error) {
      if (error.code !== 11000) throw error;
      counter = await counters.findOneAndUpdate({ _id }, update, { ...options, upsert: false });
    }
    return { totalHits: counter.hits, resetTime };
  }

  async decrement() {
    // Every attempt counts, independent of the HTTP response.
    throw new Error('Dimsee does not support skipping rate-limit hits');
  }

  async resetKey(key) {
    const window = Math.floor(Date.now() / this.windowMs);
    const _id = window + ':' + createHash('sha256').update(key).digest('hex');
    await (await this.collection).deleteOne({ _id });
  }
}

module.exports = MongoRateStore;
