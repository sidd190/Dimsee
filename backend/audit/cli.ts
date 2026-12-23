import type { AuthConfig } from '../../types/backend';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { lockedControls } from '../presets';
import { audit, formatHumanReport, formatJsonReport } from './index';

const usage = [
  'Usage: dimsee audit [--config file.json] [--preset production|scale] [--json]',
  'Checks production settings without executing app code or connecting to MongoDB.',
  'JSON settings override environment variables. Omit secrets from files stored in source control.',
  'Exit codes: 0 passed, 1 policy failure, 2 invalid input.'
].join('\n');

function loadSettings(filename: string): AuthConfig {
  const config = JSON.parse(readFileSync(filename, 'utf8'));
  const supported = new Set([
    'preset', 'jwtSecret', 'jwtRefreshSecret', 'sessionSecret', 'corsOrigin', 'jwtIssuer',
    'jwtAudience', 'bcryptCost', 'jwtExpiry', 'jwtRefreshExpiry', 'cookieMaxAge', 'mongoUri', ...lockedControls
  ]);
  if (!config || typeof config !== 'object' || Array.isArray(config) ||
      Object.keys(config).some(key => !supported.has(key))) {
    throw new TypeError('Invalid settings');
  }
  return config;
}

function run(args: string[], io: Pick<Console, "log"|"error"> = console) {
  if (args.length === 1 && args[0] === '--help') {
    io.log(usage);
    return 0;
  }
  try {
    if (args[0] !== 'audit') throw new TypeError('Unknown command');
    const { values, tokens } = parseArgs({
      args: args.slice(1),
      options: {
        help: { type: 'boolean' }, json: { type: 'boolean' },
        config: { type: 'string' }, preset: { type: 'string' }
      },
      tokens: true
    });
    if (tokens.length !== Object.keys(values).length) throw new TypeError('Repeated option');
    if (values.help) {
      io.log(usage);
      return 0;
    }
    const config: AuthConfig = values.config === undefined ? {} : loadSettings(values.config);
    if (values.preset !== undefined) {
      if (!['production', 'scale'].includes(values.preset) ||
          (config.preset !== undefined && config.preset !== values.preset)) {
        throw new TypeError('Invalid or conflicting preset');
      }
      config.preset = values.preset as 'production' | 'scale';
    }
    const report = audit(config, { env: 'production' });
    io.log(values.json ? formatJsonReport(report) : formatHumanReport(report));
    return report.passed ? 0 : 1;
  } catch {
    // Node argument and JSON errors can include raw configuration values.
    io.error('Invalid arguments or unsupported JSON settings.\n' + usage);
    return 2;
  }
}

export { run };
