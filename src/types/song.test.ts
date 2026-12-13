import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeSectionOrder } from './song';
import type { SectionOrder } from './song';

describe('normalizeSectionOrder', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should return an empty array for a missing or empty order', () => {
    expect(normalizeSectionOrder(undefined)).toEqual([]);
    expect(normalizeSectionOrder(null)).toEqual([]);
    expect(normalizeSectionOrder([])).toEqual([]);
  });

  it('should keep sections whose ids are already unique', () => {
    const order: SectionOrder = [
      { id: 'one', type: 'verse' },
      { id: 'two', type: 'chorus' },
    ];

    const result = normalizeSectionOrder(order);

    expect(result[0]).toBe(order[0]);
    expect(result[1]).toBe(order[1]);
  });

  it('should give a fresh id to a repeated id and keep the first occurrence', () => {
    const order: SectionOrder = [
      { id: 'verse', type: 'verse' },
      { id: 'verse', type: 'verse', label: 'Verse 2' },
      { id: 'chorus', type: 'chorus' },
    ];

    const result = normalizeSectionOrder(order);
    const ids = result.map((section) => section.id);

    expect(ids[0]).toBe('verse');
    expect(ids[2]).toBe('chorus');
    expect(new Set(ids).size).toBe(3);
    expect(result[1]).toMatchObject({ type: 'verse', label: 'Verse 2' });
  });

  it('should give an id to a section that has none', () => {
    const order = [
      { id: '', type: 'intro' },
      { type: 'outro' },
    ] as unknown as SectionOrder;

    const ids = normalizeSectionOrder(order).map((section) => section.id);

    expect(ids.every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(2);
  });

  it('should not mutate the input order', () => {
    const order: SectionOrder = [
      { id: 'verse', type: 'verse' },
      { id: 'verse', type: 'verse' },
    ];

    normalizeSectionOrder(order);

    expect(order.map((section) => section.id)).toEqual(['verse', 'verse']);
  });

  it('should still assign unique ids when crypto.randomUUID is unavailable', () => {
    vi.stubGlobal('crypto', {});

    const order: SectionOrder = [
      { id: 'verse', type: 'verse' },
      { id: 'verse', type: 'verse' },
      { id: 'verse', type: 'verse' },
    ];

    const ids = normalizeSectionOrder(order).map((section) => section.id);

    expect(ids.every((id) => id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(3);
  });

  it('should still assign ids when the crypto global is missing entirely', () => {
    vi.stubGlobal('crypto', undefined);

    const order: SectionOrder = [
      { id: 'verse', type: 'verse' },
      { id: 'verse', type: 'verse' },
    ];

    const ids = normalizeSectionOrder(order).map((section) => section.id);

    expect(new Set(ids).size).toBe(2);
  });
});
