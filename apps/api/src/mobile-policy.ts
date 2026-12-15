import { createHash } from 'node:crypto';
import { closeSync, fstatSync, openSync, readFileSync } from 'node:fs';

export interface MobilePolicy {
  version: string;
  digest: string;
  effectiveDate: string;
  operatorName: string;
  contact: string;
  terms: string;
  privacy: string;
}

/** Only a reviewed, explicitly approved operator-provided document may open mobile auth.
 * The digest commits exact text and metadata; consent never accepts a client document.
 */
export function validateMobilePolicy(value: unknown, now = new Date()): MobilePolicy {
  const invalid = () => new Error('Invalid or unapproved mobile policy configuration');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  const raw = value as Record<string, unknown>;
  if (
    Object.keys(raw).some(
      (key) =>
        ![
          'approved',
          'version',
          'effectiveDate',
          'operatorName',
          'contact',
          'terms',
          'privacy',
        ].includes(key),
    ) ||
    raw.approved !== true
  )
    throw invalid();
  const read = (key: string, min: number, max: number) => {
    const v = raw[key];
    if (
      typeof v !== 'string' ||
      v !== v.trim() ||
      v.length < min ||
      v.length > max ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v) ||
      /待确认|待补充|占位|TODO|PLACEHOLDER|example\.(test|invalid)/i.test(v)
    )
      throw invalid();
    return v;
  };
  const version = read('version', 1, 80);
  if (!/^[A-Za-z0-9._-]+$/.test(version)) throw invalid();
  const effectiveDate = read('effectiveDate', 10, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) throw invalid();
  const date = new Date(`${effectiveDate}T00:00:00+08:00`);
  const canonicalDate = new Date(date.getTime() + 8 * 3600 * 1000);
  if (
    !Number.isFinite(date.getTime()) ||
    canonicalDate.toISOString().slice(0, 10) !== effectiveDate ||
    date > now
  )
    throw invalid();
  const operatorName = read('operatorName', 2, 200);
  const contact = read('contact', 3, 300);
  const terms = read('terms', 100, 60000);
  const privacy = read('privacy', 100, 60000);
  if (terms === privacy) throw invalid();
  const body = { version, effectiveDate, operatorName, contact, terms, privacy };
  return { ...body, digest: createHash('sha256').update(JSON.stringify(body)).digest('hex') };
}

export function readMobilePolicy(): MobilePolicy | null {
  const file = process.env.MOBILE_AUTH_POLICY_FILE;
  if (!file) return null;
  let fd: number | undefined;
  try {
    fd = openSync(file, 'r');
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size < 1 || stat.size > 400000) throw new Error();
    return validateMobilePolicy(JSON.parse(readFileSync(fd, 'utf8')));
  } catch {
    // Avoid surfacing filesystem paths, malformed contents or personal contact details.
    throw new Error('Invalid or unapproved mobile policy configuration');
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
