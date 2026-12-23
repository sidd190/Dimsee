import type { Finding, ResolvedConfig } from '../../../types/backend';
type Settings = Partial<ResolvedConfig>;
type Context = { env?: string; resolved?: boolean };
function checkJwtSecrets(config: Settings = {}, context: Context = {}): Finding[] {
  const severity = (context.env || process.env.NODE_ENV) === 'production' ? 'error' : 'warn';
  const env: NodeJS.ProcessEnv = context.resolved ? {} : process.env;
  const { jwtSecret = env.JWT_SECRET, jwtRefreshSecret = env.JWT_REFRESH_SECRET,
    sessionSecret = env.SESSION_SECRET } = config;
  const findings: Finding[] = [];

  function checkSecret(name: string, prefix: string, value: string | undefined) {
    if (typeof value === 'string' && Buffer.byteLength(value.trim()) >= 32 &&
        !value.trim().toLowerCase().endsWith('change-in-production')) return;
    findings.push({
      id: prefix + (value ? '-default' : '-missing'),
      rule: 'distinct-jwt-secrets',
      severity,
      title: 'Check ' + name,
      message: 'Insecure default or empty ' + name + '.',
      remediation: 'Generate an independent random secret of at least 32 bytes.'
    });
  }

  checkSecret('jwtSecret', 'jwt-secret', jwtSecret);
  checkSecret('jwtRefreshSecret', 'jwt-refresh-secret', jwtRefreshSecret);
  if (sessionSecret !== undefined || context.resolved) checkSecret('sessionSecret', 'session-secret', sessionSecret);
  if (sessionSecret && (sessionSecret === jwtSecret || sessionSecret === jwtRefreshSecret)) {
    findings.push({
      id: 'session-secret-reused',
      rule: 'distinct-jwt-secrets',
      severity,
      title: 'Separate session and token secrets',
      message: 'The session secret duplicates a token secret.',
      remediation: 'Provide an independent session secret or omit it to use the derived key.'
    });
  }
  if (jwtSecret && jwtSecret === jwtRefreshSecret) {
    findings.push({
      id: 'jwt-secrets-identical',
      rule: 'distinct-jwt-secrets',
      severity,
      title: 'jwtSecret and jwtRefreshSecret must be distinct',
      message: 'jwtSecret and jwtRefreshSecret share the same secret key.',
      remediation: 'Generate independent access and refresh secrets.'
    });
  }
  return findings;
}

export { checkJwtSecrets };
