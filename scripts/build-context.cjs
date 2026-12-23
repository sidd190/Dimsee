const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const root = join(__dirname, '..');
const files = ['README.md', 'docs/DEPLOYMENT.md', 'docs/ARCHITECTURE.md', 'MIGRATION.md', 'SECURITY.md', 'CUSTOMIZATION.md'];
const contents = files.map(name => '## ' + name + '\n\n' + readFileSync(join(root, name), 'utf8'));
writeFileSync(join(root, 'dist', 'llms-full.txt'), contents.join('\n\n'));
