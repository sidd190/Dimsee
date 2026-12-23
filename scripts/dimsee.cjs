#!/usr/bin/env node
const { audit, formatHumanReport, formatJsonReport } = require('../dist/backend/audit');

const [, , command, ...options] = process.argv;
if (command === '--help') {
  console.log('Usage: dimsee audit [--json]\nChecks exported production settings without connecting to MongoDB.');
} else if (command !== 'audit' || options.some(option => option !== '--json')) {
  console.error('Usage: dimsee audit [--json]');
  process.exitCode = 2;
} else {
  const report = audit({}, { env: 'production' });
  console.log(options.includes('--json') ? formatJsonReport(report) : formatHumanReport(report));
  process.exitCode = report.passed ? 0 : 1;
}
