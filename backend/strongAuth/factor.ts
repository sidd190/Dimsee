import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Secret, TOTP } from 'otpauth';

export interface MfaOptions {
  encryptionKey: Buffer;
  issuer: string;
}

export interface Factor {
  sealed: string;
  lastStep: number;
  recovery: string[];
}

export function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function recoveryCodes() {
  const codes = Array.from({ length: 10 }, () => randomBytes(16).toString('hex'));
  return { codes, recovery: codes.map(digest) };
}

export function enroll({ encryptionKey, issuer }: MfaOptions, owner: string, email: string) {
  const secret = new Secret({ size: 20 });
  const otp = new TOTP({ issuer, label: email, secret });
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
  cipher.setAAD(Buffer.from(owner));
  const body = Buffer.concat([cipher.update(secret.base32, 'ascii'), cipher.final()]);
  const sealed = Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
  return { sealed, uri: otp.toString(), secret: secret.base32 };
}

export function checkStep(
  { encryptionKey }: MfaOptions, owner: string, sealed: string, code: string, timestamp = Date.now()
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const data = Buffer.from(sealed, 'base64url');
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey, data.subarray(0, 12));
  cipher.setAAD(Buffer.from(owner));
  cipher.setAuthTag(data.subarray(12, 28));
  const secret = Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('ascii');
  const otp = new TOTP({ secret });
  const offset = otp.validate({ token: code, timestamp, window: 1 });
  return offset === null ? null : Math.floor(timestamp / 30000) + offset;
}
