import { describe, expect, it } from 'vitest';
import en from './en.json';
import or from './or.json';

function keys(obj: unknown, prefix = ''): string[] {
  if (obj === null || typeof obj !== 'object') return [prefix];
  return Object.entries(obj as Record<string, unknown>)
    .filter(([k]) => k !== '_meta')
    .flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe('i18n', () => {
  it('Odia and English have exactly the same keys', () => {
    expect(keys(or).sort()).toEqual(keys(en).sort());
  });
  it('no empty strings', () => {
    const empty = (o: unknown, p = ''): string[] =>
      typeof o === 'string' ? (o.trim() ? [] : [p]) : Object.entries(o as object).flatMap(([k, v]) => empty(v, `${p}.${k}`));
    expect(empty(en)).toEqual([]);
    expect(empty(or)).toEqual([]);
  });
});
