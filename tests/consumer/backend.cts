import dimsee = require('dimsee');
import api = require('dimsee/backend');
import ui = require('dimsee/frontend');
const middleware: typeof api.authMiddleware = dimsee.authMiddleware;
const auth = api.createAuthBackend({preset: 'prototype'});
const check: boolean = auth.audit().passed;
const state = ui.useAuth<typeof auth>();
// @ts-expect-error Applications without a projection have no .custom property.
state.user?.custom;
