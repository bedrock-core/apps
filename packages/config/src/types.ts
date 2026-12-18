import type { CollectionEntry, EntryOptions, ListLimits } from './server/schema';
/**
 * The config vocabulary this package renders and edits.
 *
 * Loose structural mirrors of the flat schema types in `./server`: the screens and commands walk a
 * flat schema generically, one entry at a time, so they read `type` as any string and `default`
 * as any value rather than narrowing the union at every step.
 */

/** One editable setting, as the UI needs it. Fields beyond `type`/`label`/`default` are per-type. */
export type EntrySchema = ListLimits & {
  source?: string;
  row?: CollectionEntry['row'];
  optionLabels?: readonly string[];
  suggestions?: EntryOptions;
  type: string;
  label: string;
  default?: unknown;
  description?: string;
  min?: number;
  max?: number;
  step?: number;
  maxLength?: number;
  options?: readonly string[];
};

/** A flat schema: dot-path → entry. */
export type FlatSchemaLike = Record<string, EntrySchema>;

/** One group's display strings, as the UI needs them. Both optional — a group may name neither. */
export type GroupMetaLike = {
  label?: string;
  description?: string;
};

/**
 * Group display strings, dot-path → strings, keyed exactly as {@link FlatSchemaLike} is.
 *
 * Absent for an addon that names no group and for one on a runtime older than the group key —
 * the screens cannot tell the two apart and do not need to, since both mean "fall back to the
 * key-derived title".
 */
export type FlatGroupsLike = Record<string, GroupMetaLike>;

export { CONFIG_SCOPES } from './server/schema';
export type { ConfigScopeName as ConfigScope } from './server/schema';
