// identity.mjs — buyer id (ULID) + update_token derived via HKDF-SHA256.
// update_token is NOT stored in the database: the server re-derives it from MASTER_SECRET.
import { hkdfSync, timingSafeEqual } from 'node:crypto';
import { ulid } from 'ulid';

const INFO = 'equipe-invisivel/update/v1';

export function newProvisioningId() {
  return ulid();
}

export function deriveUpdateToken(masterSecret, provisioningId) {
  if (!masterSecret) throw new Error('masterSecret obrigatorio');
  if (!provisioningId) throw new Error('provisioningId obrigatorio');
  const ab = hkdfSync('sha256', Buffer.from(masterSecret), Buffer.from(provisioningId), Buffer.from(INFO), 32);
  return Buffer.from(ab).toString('base64url');
}

export function verifyUpdateToken(masterSecret, provisioningId, token) {
  if (!token) return false;
  let expected;
  try {
    expected = deriveUpdateToken(masterSecret, provisioningId);
  } catch {
    return false;
  }
  const a = Buffer.from(String(token));
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
