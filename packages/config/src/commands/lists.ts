/** List mutations shared by the player and operator commands. */
import { listIssue, type ListLimits } from '../server/schema';
import { getNestedValue } from '../config/nested';
import type { CoreT } from '../i18n';
import type { EntrySchema } from '../types';

/** The items a verb produced, or why it produced none. */
export type ListResult = { ok: true; items: string[] } | { ok: false; message: string };

/** What separates items in a `set` argument, and in what `get` prints back. */
const SEPARATOR = ',';

/**
 * The items currently at a dot-path, from the effective values a scope read returns.
 *
 * An array is what a scope read returns; a JSON string is accepted too, so a value that took some
 * other route here is not reported as an empty list.
 */
export function readList(values: Record<string, unknown>, path: string): string[] {
  const value = getNestedValue(values, path);

  if (Array.isArray(value)) { return value.map(String); }

  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);

      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch { return []; }
  }

  return [];
}

/**
 * A list for chat: `[tnt, lava_bucket] (2/50)`.
 *
 * The count rides along only when the schema caps the list, since `(2/∞)` says nothing. An empty
 * list gets a word rather than an empty bracket pair — `[]` reads as much like a screen that
 * failed to render as like a setting with nothing in it.
 */
export function describeList(entry: EntrySchema, items: string[], t: CoreT): string {
  const value = items.length === 0 ? t($ => $.command.list.empty) : `[${items.join(`${SEPARATOR} `)}]`;

  if (entry.maxItems === undefined) { return value; }

  return `${value} ${t($ => $.command.list.count, { count: items.length, max: entry.maxItems })}`;
}

/** `set` — the whole list, from one comma-separated argument. */
export function setList(entry: EntrySchema, raw: string, t: CoreT): ListResult {
  const items: string[] = [];

  for (const part of raw.split(SEPARATOR)) {
    const item = part.trim();

    // An empty segment is a stray or trailing comma, not an item. It is also what an empty
    // argument splits into, which is what makes `set <key> ""` the way to clear a list rather
    // than a list holding one empty string.
    if (item === '') { continue; }

    // `add` refuses a duplicate, so `set` accepting one would make the same list legal or not
    // depending on how it was typed.
    if (entry.unique !== false && items.includes(item)) { return { ok: false, message: t($ => $.command.list.repeated, { item }) }; }

    items.push(item);
  }

  if (entry.maxItems !== undefined && items.length > entry.maxItems) {
    return { ok: false, message: t($ => $.command.list.tooMany, { count: items.length, max: entry.maxItems }) };
  }

  return checked(entry, items, t);
}

/** `add` — one item appended, refusing a duplicate and refusing to pass `maxItems`. */
export function addToList(entry: EntrySchema, current: string[], raw: string, t: CoreT): ListResult {
  const item = raw.trim();

  // Checked before the cap: on a full list holding the item already, "it is in there" is the
  // answer that tells the player what to do next.
  if (entry.unique !== false && current.includes(item)) { return { ok: false, message: t($ => $.command.list.duplicate, { item }) }; }

  if (entry.maxItems !== undefined && current.length >= entry.maxItems) {
    return { ok: false, message: t($ => $.command.list.full, { max: entry.maxItems }) };
  }

  return checked(entry, [...current, item], t);
}

/**
 * `remove` — one item taken back out.
 *
 * An item that is not there is refused rather than quietly accepted: a no-op reported as success
 * reads exactly like a typo that landed, and the list is not shown again afterwards to contradict
 * it.
 */
export function removeFromList(current: string[], raw: string, t: CoreT, entry: ListLimits = {}): ListResult {
  const item = raw.trim();
  const at = current.indexOf(item);
  const items = current.filter((_, index) => index !== at);

  if (items.length === current.length) { return { ok: false, message: t($ => $.command.list.absent, { item }) }; }

  return checked(entry, items, t);
}

function checked(entry: ListLimits, items: string[], t: CoreT): ListResult {
  const issue = listIssue(entry, items);

  if (issue) { return { ok: false, message: t($ => $.list.errors[issue]) }; }

  return { ok: true, items };
}
