import type { Finding, ResolvedConfig } from '../../../types/backend';
type Settings = Partial<ResolvedConfig>;
type Context = { env?: string; resolved?: boolean };
function checkCorsOrigin(config: Settings = {}, context: Context = {}): Finding[] {
  const origin = !context.resolved && config.corsOrigin === undefined
    ? process.env.CORS_ORIGIN || process.env.FRONTEND_URL
    : config.corsOrigin;
  const production = (context.env || process.env.NODE_ENV) === 'production';
  const report = (id: string, title: string, message: string): Finding[] => [{
    id,
    rule: 'no-wildcard-cors',
    severity: production ? 'error' : 'warn',
    title,
    message,
    remediation: 'Set corsOrigin to the exact HTTPS frontend origin, such as https://app.example.com.'
  }];
  if (!origin) return report('cors-origin-missing', 'Missing origin', 'Set an explicit frontend origin.');
  if (typeof origin === 'string' && origin.includes('*')) {
    return report('cors-origin-wildcard', 'Wildcard origin', 'Credentialed requests require an explicit origin.');
  }
  const url = typeof origin === 'string' && URL.canParse(origin) && new URL(origin);
  if (!url || url.origin !== origin || !['https:', 'http:'].includes(url.protocol)) {
    return report('cors-origin-invalid', 'Invalid origin', 'Use one origin without a path, credentials, or query.');
  }
  if (production && url.protocol !== 'https:') {
    return report('cors-origin-insecure-http', 'Insecure origin', 'Production requires HTTPS.');
  }
  return [];
}

export { checkCorsOrigin };
