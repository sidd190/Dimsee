#!/usr/bin/env node
const { run } = require('../dist/backend/audit/cli');
process.exitCode = run(process.argv.slice(2));
