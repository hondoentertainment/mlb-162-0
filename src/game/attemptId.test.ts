import { afterEach, describe, expect, it, vi } from 'vitest';
import { getOrCreateAttemptId } from './attemptId';

afterEach(() => vi.restoreAllMocks());

describe('getOrCreateAttemptId', () => {
  it('keeps one id per key', () => {
    expect(getOrCreateAttemptId('k1', 'd')).toBe(getOrCreateAttemptId('k1', 'd'));
    expect(getOrCreateAttemptId('k1', 'd')).not.toBe(getOrCreateAttemptId('k2', 'd'));
  });

  it('still makes a random, steady id when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked');
    });
    const id = getOrCreateAttemptId('k3', 'd_2026-05-02');
    expect(id).toMatch(/^d_2026-05-02_[a-z0-9]{4,}$/);
    expect(getOrCreateAttemptId('k3', 'd_2026-05-02')).toBe(id);
  });

  it('generates high-entropy ids via crypto.randomUUID', () => {
    const spy = vi
      .spyOn(crypto, 'randomUUID')
      .mockReturnValue('12345678-9abc-4def-8123-456789abcdef');
    const id = getOrCreateAttemptId('k4', 'c_TESTCODE');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(id).toBe('c_TESTCODE_123456789abc4def8123456789abcdef');
  });
});
