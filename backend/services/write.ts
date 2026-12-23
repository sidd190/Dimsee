import type { ClientSession } from 'mongoose';
import mongoose from 'mongoose';

// Detect topology once per connection. Never retry an ambiguous commit outside
// its transaction. The standalone path must consist of one atomic document write.
const topologies = new WeakMap<object, Promise<boolean>>();
export async function write<T>(action: (session?: ClientSession) => Promise<T>): Promise<T> {
  const db = mongoose.connection.db;
  if (!db) return action(); // Mongoose buffering or injected test model
  let supports = topologies.get(db);
  if (!supports) {
    supports = db.admin().command({ hello: 1 }).then(info =>
      Boolean(info.logicalSessionTimeoutMinutes && (info.setName || info.msg === 'isdbgrid'))
    );
    topologies.set(db, supports);
    supports.catch(() => topologies.delete(db));
  }
  if (!await supports) return action();
  return mongoose.connection.transaction(session => action(session));
}
