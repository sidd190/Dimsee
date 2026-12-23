const { sessionFilter } = require('../services/credentials');
const { randomBytes, randomUUID } = require('node:crypto');
const { Passport } = require('passport');
const LocalStrategy = require('passport-local').Strategy;
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const GitHubStrategy = require('passport-github2').Strategy;
const User = require('../models/User');
const bcrypt = require('bcryptjs');
const dummyHash = bcrypt.hashSync(randomBytes(32).toString('hex'), 10);

function createPassport() {
  const passport = new Passport();
  // Local Strategy for username/password
  passport.use(new LocalStrategy(
    { usernameField: 'email' },
    async (email, password, done) => {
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

  passport.serializeUser((user, done) => {
    done(null, { id: user.id, sid: user.$locals?.loginSid || randomUUID() });
  });

  passport.deserializeUser(async (id, done) => {
    try {
      const user = typeof id === 'string'
        ? await User.findById(id) // Pre-upgrade session.
        : await User.findOne(sessionFilter(id.id, id.sid));
      done(null, user);
    } catch (error) {
      done(error, null);
    }
  });
  return passport;
}

const handleOAuthUser = async (profile, provider, done) => {
  try {
    const providerId = `${provider}Id`;
    const linkedUser = await User.findOne({ [providerId]: profile.id });
    if (linkedUser) return done(null, linkedUser);

    const email = profile.emails?.find(item => item.verified === true && item.primary !== false)?.value;
    if (!email || await User.exists({ email })) {
      return done(null, false, { message: 'A verified email and an unlinked account are required.' });
    }

    const base = (profile.username || email.split('@')[0]).replace(/[^a-z0-9_]/gi, '').slice(0, 12);
    const user = await User.create({
      username: `${base}_${randomBytes(3).toString('hex')}`,
      email,
      [providerId]: profile.id,
      authMethod: provider,
      hasPassword: false
    });
    done(null, user);
  } catch (error) {
    if (error.code === 11000) return done(null, false, { message: 'Account already exists.' });
    done(error);
  }
};

function configureOAuthStrategy(passport, provider, config) {
  const Strategy = provider === 'google' ? GoogleStrategy : GitHubStrategy;
  passport.use(new Strategy({
    clientID: config.clientId,
    clientSecret: config.clientSecret,
    callbackURL: config.callbackURL,
    state: true,
    scope: provider === 'google' ? ['profile', 'email'] : ['user:email'],
    allRawEmails: true
  }, (_accessToken, _refreshToken, profile, done) => handleOAuthUser(profile, provider, done)));
}

module.exports = { createPassport, configureOAuthStrategy };
