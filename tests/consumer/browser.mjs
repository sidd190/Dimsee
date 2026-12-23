import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
const require = createRequire(import.meta.url);
for (const specifier of ['dimsee', 'dimsee/frontend']) {
  const esm = new URL(import.meta.resolve(specifier));
  const cjs = require.resolve(specifier);
  assert.match(esm.pathname, /dist\/frontend\/index.js$/);
  assert.match(cjs, /dist[/\\]frontend-cjs[/\\]index.js$/);
  assert(existsSync(esm) && existsSync(cjs));
}
