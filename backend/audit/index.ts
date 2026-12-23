import type { AuthConfig, AuditOptions, AuditReport, Finding, ResolvedConfig } from '../../types/backend';
import { resolvePreset, lockedControls } from '../presets';
import { checkPosture } from './checks/posture';
import { checkJwtSecrets } from './checks/jwtSecrets';
import { checkCorsOrigin } from './checks/corsOrigin';
import { formatHumanReport } from './reporters/human';
import { formatJsonReport } from './reporters/json';

/**
 * Registry of available audit checks.
 */
const CHECKS = Object.freeze([checkJwtSecrets, checkCorsOrigin, checkPosture]);

/**
 * Runs security audit on a Dimsee configuration or running app instance.
 * @param {Object} input - Dimsee configuration object or Express app with app.locals.authConfig
 * @param {Object} [options] - Audit options
 * @param {string} [options.format] - Output format: 'raw' (default), 'human', or 'json'
 * @returns {Object|string} Audit report object or formatted string
 */
type Input = AuthConfig & Partial<ResolvedConfig> & { locals?: { authConfig?: ResolvedConfig } };
type Options = AuditOptions & { resolved?: boolean };
function audit(input?: Input, options?: Options & {format?: 'raw'}): AuditReport;
function audit(input: Input, options: Options & {format: 'json' | 'human'}): string;
function audit(input: Input = {}, options: Options = {}): AuditReport | string {
  const running = input?.locals && Object.hasOwn(input.locals, 'authConfig');
  const supplied = running ? input.locals!.authConfig! : input;
  const resolved = running || options.resolved;
  const preset = supplied?.preset === undefined && !resolved ? process.env.DIMSEE_PRESET : supplied?.preset;
  const known = preset === undefined || ['prototype', 'production', 'scale'].includes(preset);
  const target = options.env || process.env.NODE_ENV || 'development';
  const env = (resolved && supplied?.production === true) || preset === 'production' || preset === 'scale'
    ? 'production' : target;
  const findings: Finding[] = [];
  let config;
  if (known && supplied && typeof supplied === 'object' && !Array.isArray(supplied)) {
    if (resolved) {
      // Never backfill a missing runtime setting from defaults or process.env.
      config = supplied;
    } else {
      try {
        config = resolvePreset(supplied, { ...process.env, NODE_ENV: env });
      } catch {
        // Resolver errors can contain input values. Keep CI reports free of config data.
      }
    }
  }
  if (!config) {
    findings.push({
      id: known ? 'invalid-config' : 'invalid-preset',
      rule: 'configuration',
      severity: 'error',
      title: 'Invalid Dimsee configuration',
      message: 'The settings could not be resolved for this environment.',
      remediation: 'Check the preset, deployment environment and configuration types.'
    });
  } else {
    if (!resolved) {
      for (const key of lockedControls) {
        if (Object.hasOwn(supplied, key) && supplied[key] !== config[key]) {
          findings.push({
            id: 'preset-override-' + key,
            rule: 'preset-overrides',
            severity: 'error',
            title: 'Unsupported override for ' + key,
            message: 'The requested setting conflicts with a fixed preset control.',
            remediation: 'Remove the conflicting setting or choose the appropriate preset.'
          });
        }
      }
    }
    for (const check of CHECKS) findings.push(...check(config, { env, resolved: true }));
  }

  const passed = findings.every(f => f.severity !== 'error');
  const counts = {
    error: findings.filter(f => f.severity === 'error').length,
    warn: findings.filter(f => f.severity === 'warn').length,
    info: findings.filter(f => f.severity === 'info').length
  };

  const rawReport: AuditReport = {
    preset: known ? config?.preset || 'legacy' : 'unknown',
    passed,
    counts,
    findings,
    timestamp: new Date().toISOString()
  };

  if (options.format === 'human') {
    return formatHumanReport(rawReport, options);
  }

  if (options.format === 'json') {
    return formatJsonReport(rawReport, options);
  }

  return rawReport;
}

export {
  audit,
  CHECKS,
  checkPosture,
  checkJwtSecrets,
  checkCorsOrigin,
  formatHumanReport,
  formatJsonReport
};
