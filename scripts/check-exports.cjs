const { execFileSync } = require('node:child_process');
const { cpSync, mkdtempSync, mkdirSync, readdirSync, rmSync } = require('node:fs');
const path = require('node:path');

// A staging directory under the checkout lets the fixture resolve the CI
// installation's peers, but the package itself must come from npm pack.
const root = path.resolve(__dirname, '..');
const temp = mkdtempSync(path.join(root, '.consumer-'));
const run = (file, ...args) => execFileSync(file, args, { cwd: temp, stdio: 'inherit' });
try {
  execFileSync('npm', ['pack', '--ignore-scripts', '--silent', '--pack-destination', temp], { cwd: root });
  // Some npm versions include prepare output even in JSON mode.
  const archives = readdirSync(temp).filter(name => name.endsWith('.tgz'));
  if (archives.length !== 1) throw new Error('Expected exactly one npm package archive');
  const [filename] = archives;
  const destination = path.join(temp, 'node_modules/dimsee');
  mkdirSync(destination, { recursive: true });
  run('tar', '-xf', filename, '-C', destination, '--strip-components=1');
  cpSync(path.join(root, 'tests/consumer'), temp, { recursive: true });
  run(process.execPath, 'runtime.mjs');
  run(process.execPath, '--conditions=browser', 'browser.mjs');
  run(path.join(root, 'node_modules/.bin/tsc'), '--project', 'tsconfig.json');
  console.log('Packed ESM, CommonJS, SSR, browser conditions and TypeScript consumers passed.');
} finally {
  rmSync(temp, { recursive: true, force: true });
}
