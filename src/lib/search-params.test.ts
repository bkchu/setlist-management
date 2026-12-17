import { describe, expect, it } from 'vitest';
import { parseSearch, stringifySearch, toSearchString } from './search-params';

function readParam(searchStr: string, paramName: string) {
  const search: Record<string, unknown> = parseSearch(searchStr);

  return toSearchString(search[paramName]);
}

describe('search params', () => {
  it('should keep a token that looks like a number as the exact string', () => {
    expect(readParam('?token=12E45678', 'token')).toBe('12E45678');
    expect(readParam('?token=007123', 'token')).toBe('007123');
    expect(readParam('?token=123456', 'token')).toBe('123456');
  });

  it('should read plain params the way URLSearchParams.get does', () => {
    expect(readParam('?mode=register', 'mode')).toBe('register');
    expect(readParam('?auto=1', 'auto')).toBe('1');
    expect(readParam('?token=first&token=second', 'token')).toBe('first');
    expect(readParam('', 'token')).toBeUndefined();
  });

  it('should write string values without quoting them', () => {
    expect(stringifySearch({ auto: '1' })).toBe('?auto=1');
    expect(stringifySearch({ token: '123456' })).toBe('?token=123456');
    expect(stringifySearch({ token: undefined })).toBe('');
  });
});
