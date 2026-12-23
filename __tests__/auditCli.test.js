const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { run } = require('../backend/audit/cli');

function cli(args) {
  const lines = [];
  const write = message => lines.push(message);
  const status = run(args, { log: write, error: write });
  return { status, output: lines.join('\n') };
}

const config = {
  jwtSecret: 'unique-access-key'.repeat(3),
  jwtRefreshSecret: 'unique-refresh-key'.repeat(3),
  corsOrigin: 'https://app.example.com'
};
const dir = mkdtempSync(join(tmpdir(), 'dimsee-cli-test-'));
const file = join(dir, 'config.json');
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test('JSON file is checked offline against the requested preset', () => {
  writeFileSync(file, JSON.stringify(config));
  const result = cli(['audit', '--config', file, '--preset', 'scale', '--json']);
  expect(result.status).toBe(0);
  expect(JSON.parse(result.output)).toMatchObject({ passed: true, preset: 'scale' });
  expect(result.output).not.toContain(config.jwtSecret);
});

test('nonzero policy status and machine findings for insecure configuration', () => {
  writeFileSync(file, JSON.stringify({ ...config, jwtExpiry: '2h' }));
  const result = cli(['audit', '--json', '--config', file]);
  expect(result.status).toBe(1);
  expect(JSON.parse(result.output).findings).toContainEqual(expect.objectContaining({ id: 'access-expiry' }));
});

test.each([
  ['audit', '--json', '--json'],
  ['audit', '--preset', 'unrecognized'],
  ['audit', '--unknown-option'],
  ['audit', '--config'],
  ['audit', 'file.json'],
  ['help']
])('rejects unsupported CLI inputs', (...args) => {
  expect(cli(args).status).toBe(2);
});

test.each(['{ "secret": "oops-secret"', '{"oops-secret": true}', '["oops-secret"]'])('config errors are redacted', json => {
  writeFileSync(file, json);
  const result = cli(['audit', '--config', file]);
  expect(result.status).toBe(2);
  expect(result.output).not.toContain('oops-secret');
});
