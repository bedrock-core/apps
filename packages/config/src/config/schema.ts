/**
 * Shaping a flat schema into what a screen renders.
 *
 * Everything here is pure and operates on the schema alone — no values, no world.
 */
import type { EntrySchema, FlatGroupsLike, FlatSchemaLike } from '../types';
import { isEntry, type CollectionRow, type SchemaGroup } from '../server/schema';
import { buildNestedPatch } from './nested';

/** A single field uses one control in the same editor as a group. */
export function rowGroup(row: CollectionRow): SchemaGroup {
  return isEntry(row) ? { value: row } : row;
}

export function rowPath(key: string): string {
  return key + '.item';
}

/** Whether an entry has a native modal control, and so belongs in a form. */
export function isFormField(entry: EntrySchema): boolean {
  return entry.type !== 'list' && entry.type !== 'collection' && !entry.source;
}

/** Split the fields of a compiled modal from entries that need a separate menu. */
export function splitScalarsAndLists(schema: FlatSchemaLike): { scalars: FlatSchemaLike; lists: FlatSchemaLike } {
  const scalars: FlatSchemaLike = {};
  const lists: FlatSchemaLike = {};

  for (const [key, entry] of Object.entries(schema)) {
    if (isFormField(entry)) { scalars[key] = entry; } else { lists[key] = entry; }
  }

  return { scalars, lists };
}

/**
 * A patch that puts every entry in a scope back to the value its addon's code declares.
 *
 * Nested rather than flat because that is what `patchScope` sends, and it deliberately names
 * every key: a `patch` only touches what it carries, so listing all of them is what makes this
 * a reset rather than a partial one.
 */
export function schemaDefaultsPatch(schema: FlatSchemaLike): Record<string, unknown> {
  const flat: Record<string, unknown> = {};

  for (const [key, entry] of Object.entries(schema)) {
    if (entry.type === 'label') { continue; }

    // DB merges objects recursively. A reset must remove the entire ID map.
    flat[key] = entry.type === 'collection' ? undefined : entry.default;
  }

  return buildNestedPatch(flat);
}

/** One level of the section tree: what it is called, what it holds, and what nests under it. */
export interface SectionNode {
  /** Dot-path of this section within the scope. `''` for the scope root. */
  path: string;

  /** Display title. The group's `$label` when it declared one, else derived from the key. */
  label: string;
  description?: string;

  /** Leaf entries sitting directly on this section, keyed by FULL dot-path, in declared order. */
  entries: [string, EntrySchema][];

  /** Sections nested under this one, in the order their first entry was declared. */
  children: SectionNode[];
}

/**
 * The flat schema as the tree it was authored as.
 *
 * Splits on EVERY dot rather than only the first, so depth is unbounded — the old
 * `groupByTopLevel` collapsed `economy.pricing.taxRate` into a group `economy` holding a
 * literal `pricing.taxRate` key, which is why a third level could never render as its own
 * section. Order follows the flat schema, which the runtime emits depth-first in declaration
 * order, so a screen reads in the order the addon wrote it.
 */
export function buildSectionTree(schema: FlatSchemaLike, groups: FlatGroupsLike = {}): SectionNode {
  const root = newSection('', groups);

  for (const [key, entry] of Object.entries(schema)) {
    const parts = key.split('.');
    let node = root;

    // Everything but the last segment names a section; walk it into existence.
    for (let i = 0; i < parts.length - 1; i++) {
      const path = parts.slice(0, i + 1).join('.');
      let child = node.children.find(c => c.path === path);

      if (!child) { child = newSection(path, groups); node.children.push(child); }

      node = child;
    }

    node.entries.push([key, entry]);
  }

  return root;
}

/** A section with its declared strings resolved, or the key-derived title when it declared none. */
function newSection(path: string, groups: FlatGroupsLike): SectionNode {
  const meta = groups[path];
  const leaf = path.slice(path.lastIndexOf('.') + 1);

  return {
    path,
    label: meta?.label ?? `${leaf.charAt(0).toUpperCase()}${leaf.slice(1)}`,
    ...(meta?.description !== undefined ? { description: meta.description } : {}),
    entries: [],
    children: [],
  };
}

/** The entries of a section that need a form — everything except its lists. */
export function formEntries(node: SectionNode): [string, EntrySchema][] {
  return node.entries.filter(([, entry]) => isFormField(entry));
}

/** Destinations include free lists, live choices and collections. */
export function listEntries(node: SectionNode): [string, EntrySchema][] {
  return node.entries.filter(([, entry]) => !isFormField(entry));
}

/** A menu with no General editor of its own. */
export function isPureSection(node: SectionNode): boolean {
  return formEntries(node).length === 0 && (node.children.length > 0 || listEntries(node).length > 0);
}

/** Find a section by dot-path — how a section screen re-locates itself from its route params. */
export function findSection(root: SectionNode, path: string): SectionNode | undefined {
  if (path === '') { return root; }

  let node: SectionNode | undefined = root;

  for (let i = 1; i <= path.split('.').length; i++) {
    const prefix = path.split('.').slice(0, i).join('.');

    node = node?.children.find(c => c.path === prefix);

    if (!node) { return undefined; }
  }

  return node;
}
