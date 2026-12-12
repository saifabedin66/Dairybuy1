import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { isPasswordPwned, PasswordScreeningUnavailableError } from './hibp-password-screening';

const PASSWORD = 'password';
const PREFIX = '5BAA6';
const SUFFIX = '1E4C9B93F3F0682250B6CF8331B7EE68FD8';

function rangeResponse(rows: string[], status = 200): Response {
  return new Response(rows.join('\r\n'), { status });
}

describe('HIBP Pwned Passwords range screening', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('sends only the five-character SHA-1 prefix and requests padding', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(rangeResponse([SUFFIX + ':1', 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:0']));

    await expect(isPasswordPwned(PASSWORD, fetchMock)).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls.at(0);
    expect(call).toBeDefined();
    if (!call) throw new Error('Expected one HIBP request.');
    const [url, init] = call;
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${PREFIX}`);
    expect(url).not.toContain(SUFFIX);
    expect(init?.headers).toEqual({
      'Add-Padding': 'true',
      'User-Agent': 'Dairybuy-Password-Screening',
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.cache).toBe('no-store');
  });

  it('ignores zero-count padding rows and returns false for no positive match', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(rangeResponse([
      'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:0',
      'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB:0',
    ]));

    await expect(isPasswordPwned(PASSWORD, fetchMock)).resolves.toBe(false);
  });

  it('rejects non-200 HTTP responses', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(rangeResponse([], 503));
    await expect(isPasswordPwned(PASSWORD, fetchMock)).rejects.toBeInstanceOf(PasswordScreeningUnavailableError);
  });

  it('fails closed on network errors and timeout-like aborts', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error('network failure'));
    await expect(isPasswordPwned(PASSWORD, fetchMock)).rejects.toBeInstanceOf(PasswordScreeningUnavailableError);
  });

  it.each([
    ['malformed suffix', ['NOT-A-HASH:1']],
    ['malformed count', [SUFFIX + ':many']],
    ['negative count', [SUFFIX + ':-1']],
    ['duplicate suffix', [SUFFIX + ':1', SUFFIX + ':2']],
    ['empty response', ['']],
  ])('fails closed on %s', async (_label, rows) => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(rangeResponse(rows));
    await expect(isPasswordPwned(PASSWORD, fetchMock)).rejects.toBeInstanceOf(PasswordScreeningUnavailableError);
  });

  it('fails closed when the response exceeds the accepted byte limit', async () => {
    const oversized = new Response('A'.repeat(1_000_001), { status: 200 });
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(oversized);
    await expect(isPasswordPwned(PASSWORD, fetchMock)).rejects.toBeInstanceOf(PasswordScreeningUnavailableError);
  });
});
