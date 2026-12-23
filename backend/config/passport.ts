export {};
type Done = (error: unknown, user?: Express.User | false | null, info?: {message:string}) => void;
const { sessionFilter } = require('../services/credentials');
const { randomBytes, randomUUID } = require('node:crypto');
const { Passport } = require('passport');
const LocalStrategy = require('passport-local').Strategy;
const User = require('../models/User');
const bcrypt = require('bcryptjs');

const hashes = new Map();
function createPassport(cost = 12) {
  if (!hashes.has(cost)) hashes.set(cost, bcrypt.hashSync(randomBytes(32).toString('hex'), cost));
  const dummyHash = hashes.get(cost);
  const passport = new Passport();
  // Local Strategy for username/password
  passport.use(new LocalStrategy(
    { usernameField: 'email' },
    async (email: string, password: string, done: Done) => {
      try {
        const user = await User.findOne({ email });
        if (!user?.hasPassword || !user.password) {
          await bcrypt.compare(password, dummyHash);
          return done(null, false, { message: 'Invalid credentials' });
        }
        if (!await user.comparePassword(password)) {
          return done(null, false, { message: 'Invalid credentials' });
        }
        return done(null, user);
      } catch (error) {
        return done(error);
      }
    }
  ));

  passport.serializeUser((user: Express.User, done: (error: null, data: {id:string;sid:string}) => void) => {
    done(null, { id: user.id, sid: user.$locals?.loginSid || randomUUID() });
  });

  passport.deserializeUser(async (id: string | {id:string;sid:string}, done: Done) => {
    try {
      const user = typeof id === 'string'
        ? await User.findOne({ _id: id, mfaEnabled: { $ne: true } }) // Pre-upgrade session.
        : await User.findOne(sessionFilter(id.id, id.sid));
      done(null, user);
    } catch (error) {
      done(error, null);
    }
  });
  return passport;
}

module.exports = { createPassport };
