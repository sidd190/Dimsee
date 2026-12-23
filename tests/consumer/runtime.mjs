import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { authMiddleware, createAuthBackend } from 'dimsee';
import { audit } from 'dimsee/backend';
import { AuthForm, AuthProvider, useAuth } from 'dimsee/frontend';

const require = createRequire(import.meta.url);
assert.equal(require('dimsee/backend').audit, audit);
assert.equal(require('dimsee').authMiddleware, authMiddleware);
assert.equal(require('dimsee/backend').createAuthBackend, createAuthBackend);
assert.equal(require('dimsee/frontend').useAuth, useAuth);
assert.match(renderToStaticMarkup(createElement(AuthProvider, null, createElement(AuthForm))), /Sign in/);
