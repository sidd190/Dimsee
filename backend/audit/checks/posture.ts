import type { Finding, ResolvedConfig } from '../../../types/backend';
type Settings = Omit<Partial<ResolvedConfig>, 'cookieSameSite'> & { cookieSameSite?: string };
type Context = { env?: string; resolved?: boolean };
const HOUR = 3600000;
const MONTH = 30 * 24 * HOUR;
const units: Record<string, number> = { ms: 1, s: 1000, m: 60000, h: HOUR, d: 24 * HOUR, w: 7 * 24 * HOUR };

// jsonwebtoken interprets numbers in seconds and unitless strings in milliseconds.
// Reject ambiguous strings rather than approving an unintended token lifetime.
function duration(value: unknown) {
  if (typeof value === "number" && Number.isSafeInteger(value)) return value * 1000;
  if (typeof value !== 'string' || value.length > 100) return NaN;
  const match = /^(\d+(?:\.\d+)?) *(ms|s|m|h|d|w)$/i.exec(value);
  return match ? Math.floor(Number(match[1]) * units[match[2].toLowerCase()] / 1000) * 1000 : NaN;
}

function checkPosture(config: Settings, { env }: Context) {
  const production = env === 'production';
  const findings: Finding[] = [];
  const issue = (id: string, title: string, message: string, remediation: string, severity: Finding['severity'] = production ? 'error' : 'warn') =>
    findings.push({ id, rule: id, title, message, remediation, severity });

  if (config.preset === 'prototype') {
    issue('prototype-only', 'Prototype preset', 'Prototype settings are for local development.',
      'Select production or scale before deployment.');
  }
  if (config.cookieSecure !== true) {
    issue('cookie-insecure', 'Cookies require Secure', 'Cookies are not restricted to HTTPS.',
      'Set cookieSecure to true and serve over HTTPS.');
  }
  if (!['strict', 'lax', 'none'].includes(config.cookieSameSite || '') ||
      (config.cookieSameSite === 'none' && config.cookieSecure !== true)) {
    issue('cookie-samesite', 'Check SameSite', 'Cookie SameSite policy is missing or invalid.',
      'Use lax or strict. Cross-site cookies require none with Secure.');
  }
  if (config.rateLimitEnabled !== true) {
    issue('rate-limit-disabled', 'Missing rate limit', 'Auth rate limiting is disabled.',
      'Enable rate limiting for sensitive authentication routes.');
  }
  if (config.sessionStore !== 'mongo') {
    issue('session-store', 'Session persistence', 'The session store is not backed by MongoDB.',
      'Use the MongoDB session store for deployments.');
  }
  if (config.refreshRotation !== true) {
    issue('refresh-rotation-disabled', 'Refresh rotation', 'Refresh tokens are not rotated.',
      'Enable rotation on each successful refresh.');
  }
  const access = duration(config.jwtExpiry);
  const refresh = duration(config.jwtRefreshExpiry);
  if (!(access >= 1000 && access <= HOUR)) {
    issue('access-expiry', 'Access token lifetime', 'Access token lifetime is invalid or exceeds one hour.',
      'Use seconds as a number or a duration with units such as 15m.');
  }
  if (!(refresh >= 1000 && refresh <= MONTH) || refresh <= access) {
    issue('refresh-expiry', 'Refresh token lifetime', 'Refresh lifetime must exceed access lifetime and stay within 30 days.',
      'Use a duration such as 7d.');
  }
  if (typeof config.cookieMaxAge !== 'number' || !Number.isSafeInteger(config.cookieMaxAge) || config.cookieMaxAge < 1000 || config.cookieMaxAge > MONTH) {
    issue('session-expiry', 'Session lifetime', 'Session cookie lifetime must be between one second and 30 days.',
      'Set cookieMaxAge in milliseconds, for example 604800000 for one week.');
  }
  for (const [key, label] of [['jwtIssuer', 'issuer'], ['jwtAudience', 'audience']] as const) {
    if (typeof config[key] !== 'string' || !config[key].trim()) {
      issue('jwt-' + label, 'JWT ' + label, 'No explicit token ' + label + ' check is configured.',
        'Configure ' + key + ' for signing and verification.', config.preset && production ? 'error' : 'warn');
    }
  }
  if (config.preset === 'scale') {
    if (config.sharedRateLimit !== true) {
      issue('rate-limit-local', 'Distributed rate limits', 'Rate limits are not shared across instances.',
        'Use a shared rate-limit store.');
    }
    if (typeof config.onEvent !== 'function') {
      issue('events-missing', 'Event handler', 'The scale preset requires an event handler.',
        'Configure an onEvent function.');
    }
  }
  return findings;
}

export { checkPosture };
