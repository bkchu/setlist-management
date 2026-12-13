import { describe, expect, it } from 'vitest';
import { parseSearch, stringifySearch, toSearchString } from './search-params';

function readParam(searchStr: string, paramName: string) {
  const search: Record<string, unknown> = parseSearch(searchStr);

  return toSearchString(search[paramName]);
}

describe('search params', () => {
  it('should keep a join code that looks like a number as the exact string', () => {
    expect(readParam('?code=12E45678', 'code')).toBe('12E45678');
    expect(readParam('?code=007123', 'code')).toBe('007123');
    expect(readParam('?code=123456', 'code')).toBe('123456');
  });

  it('should read plain params the way URLSearchParams.get does', () => {
    expect(readParam('?mode=register', 'mode')).toBe('register');
    expect(readParam('?joined=1', 'joined')).toBe('1');
    expect(readParam('?code=first&code=second', 'code')).toBe('first');
    expect(readParam('', 'code')).toBeUndefined();
  });

  it('should write string values without quoting them', () => {
    expect(stringifySearch({ joined: '1' })).toBe('?joined=1');
    expect(stringifySearch({ code: '123456' })).toBe('?code=123456');
    expect(stringifySearch({ code: undefined })).toBe('');
  });
});
