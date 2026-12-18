import { describe, expect, it } from 'vitest';
import { flattenSchema, listIssue, validateConfigSchema } from '../../server/schema';
import { normalizeAgainst } from '../../server/document';
import { editableKeys, splitScopedKey } from '../../commands/parse';
import { resolveOptions } from '../sources';
import { validateField } from '../validation';

describe('Config sources', () => {
  it('targets world and player settings by prefix and keeps collection IDs out of command keys', () => {
    const schema = flattenSchema({
      rates: { type: 'collection', source: 'dimensions', label: 'Rates', row: { type: 'number', default: 1, label: 'Rate' } },
      title: { type: 'text', label: 'Title', default: '' },
    });

    expect(editableKeys(schema)).toEqual(['title']);
    expect(splitScopedKey('world.rules.title')).toEqual(['world', 'rules.title']);
    expect(splitScopedKey('player.rules.title')).toEqual(['player', 'rules.title']);
  });

  it('uses stable option names for writes and keeps labels out of commands', () => {
    const schema = flattenSchema({
      note: { type: 'label', text: 'Select a currency' },
      currency: { type: 'select', label: 'Currency', options: ['iron', { name: 'gold', text: 'Gold ingot' }], default: 'iron' },
    });

    expect(editableKeys(schema)).toEqual(['currency']);
    expect(schema.currency).toMatchObject({ options: ['iron', 'gold'], optionLabels: ['iron', 'Gold ingot'] });
    expect(validateField(schema.currency, 1)).toEqual({ value: 'gold' });
    expect(validateField(schema.currency, 'Gold ingot')).toHaveProperty('error');
  });

  it('resolves providers on demand and validates IDs without erasing unavailable options', () => {
    const choices = ['a'];
    const source = { source: 'ranks' };
    const sources = { ranks: (): string[] => choices };

    expect(resolveOptions(source, sources)).toEqual([{ name: 'a', text: 'a' }]);
    choices.push('b');
    expect(resolveOptions(source, sources)).toHaveLength(2);
    choices.push('a');
    expect(() => resolveOptions(source, sources)).toThrow('duplicate');
    expect(() => resolveOptions(source)).toThrow('Unknown');
    const normalize = normalizeAgainst({ ranks: { type: 'multiselect', label: 'Ranks', default: [], options: source } });

    expect(normalize({ ranks: ['missing'] })).toEqual({ ranks: ['missing'] });
  });

  it('validates defaults and list edits', () => {
    expect(listIssue({ minItems: 1 }, [])).toBe('minimum');
    expect(listIssue({ maxItems: 1 }, ['a', 'b'])).toBe('maximum');
    expect(listIssue({ minLength: 2 }, ['a'])).toBe('invalid');
    expect(listIssue({ maxLength: 3 }, ['abcd'])).toBe('invalid');
    expect(listIssue({}, ['a', 'a'])).toBe('duplicate');
    expect(listIssue({ unique: false }, ['a', 'a'])).toBeUndefined();
    expect(() => validateConfigSchema('world', { a: { type: 'list', label: 'A', minItems: 2, default: [] } })).toThrow();
    expect(() => validateConfigSchema('world', { a: { type: 'select', label: 'A', options: ['a'], default: 'b' } })).toThrow();
  });
});
