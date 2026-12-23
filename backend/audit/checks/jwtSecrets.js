function checkJwtSecrets(config = {}, context = {}) {
  const severity = (context.env || process.env.NODE_ENV) === 'production' ? 'error' : 'warn';
  const { jwtSecret = process.env.JWT_SECRET, jwtRefreshSecret = process.env.JWT_REFRESH_SECRET,
    sessionSecret = process.env.SESSION_SECRET || jwtSecret } = config;
  const findings = [];

  function checkSecret(name, prefix, value) {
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
  if (sessionSecret !== jwtSecret) checkSecret('sessionSecret', 'session-secret', sessionSecret);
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

module.exports = { checkJwtSecrets };
