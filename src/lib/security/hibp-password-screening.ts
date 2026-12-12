import 'server-only';

import { createHash } from 'node:crypto';

const HIBP_RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const HIBP_TIMEOUT_MS = 5_000;
const MAX_RESPONSE_BYTES = 1_000_000;
const MAX_RESPONSE_ROWS = 10_000;
const SHA1_HEX_LENGTH = 40;
const PREFIX_LENGTH = 5;
const SUFFIX_LENGTH = SHA1_HEX_LENGTH - PREFIX_LENGTH;

export class PasswordScreeningUnavailableError extends Error {
  constructor() {
    super('Password screening is temporarily unavailable.');
    this.name = 'PasswordScreeningUnavailableError';
  }
}

type FetchLike = typeof fetch;

function readSha1(password: string): { prefix: string; suffix: string } {
  const digest = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
  return { prefix: digest.slice(0, PREFIX_LENGTH), suffix: digest.slice(PREFIX_LENGTH) };
}

async function readLimitedBody(response: Response): Promise<string> {
  if (!response.body) throw new PasswordScreeningUnavailableError();

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let result = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new PasswordScreeningUnavailableError();
      }
      result += decoder.decode(value, { stream: true });
    }
    result += decoder.decode();
    return result;
  } catch {
    await reader.cancel().catch(() => undefined);
    throw new PasswordScreeningUnavailableError();
  } finally {
    reader.releaseLock();
  }
}

function containsHashSuffix(body: string, expectedSuffix: string): boolean {
  const rows = body.split(/\r?\n/);
  if (rows.length > MAX_RESPONSE_ROWS) throw new PasswordScreeningUnavailableError();

  const nonEmptyRows = rows.filter((row) => row.length > 0);
  if (nonEmptyRows.length === 0) throw new PasswordScreeningUnavailableError();

  const seen = new Set<string>();
  let found = false;

  for (const row of rows) {
    if (!row) continue;
    const separator = row.indexOf(':');
    if (separator !== SUFFIX_LENGTH || row.indexOf(':', separator + 1) !== -1) {
      throw new PasswordScreeningUnavailableError();
    }

    const suffix = row.slice(0, separator);
    const countText = row.slice(separator + 1);
    if (!/^[0-9A-F]{35}$/.test(suffix) || !/^\d+$/.test(countText)) {
      throw new PasswordScreeningUnavailableError();
    }

    const count = Number(countText);
    if (!Number.isSafeInteger(count) || count < 0 || seen.has(suffix)) {
      throw new PasswordScreeningUnavailableError();
    }
    seen.add(suffix);

    // HIBP's Add-Padding response includes synthetic rows with count 0.
    if (count > 0 && suffix === expectedSuffix) found = true;
  }

  if (rows.length === 0) throw new PasswordScreeningUnavailableError();
  return found;
}

/**
 * Checks a password using HIBP's k-anonymity range API. Only the first five
 * SHA-1 hex characters leave this process; the remaining suffix is compared
 * locally. Never log the input, hash, prefix, suffix or response body.
 *
 * The optional fetch implementation is an injection seam for deterministic
 * tests; production callers use the platform fetch implementation.
 */
export async function isPasswordPwned(
  password: string,
  fetchImpl: FetchLike = fetch,
): Promise<boolean> {
  const { prefix, suffix } = readSha1(password);
  let response: Response;

  try {
    response = await fetchImpl(`${HIBP_RANGE_URL}${prefix}`, {
      method: 'GET',
      headers: {
        'Add-Padding': 'true',
        'User-Agent': 'Dairybuy-Password-Screening',
      },
      signal: AbortSignal.timeout(HIBP_TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch {
    throw new PasswordScreeningUnavailableError();
  }

  if (!response.ok || response.status !== 200) {
    throw new PasswordScreeningUnavailableError();
  }

  const body = await readLimitedBody(response);
  return containsHashSuffix(body, suffix);
}
