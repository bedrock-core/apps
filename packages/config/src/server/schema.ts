/**
 * Config schema types and compile-time inference helpers.
 *
 * `type` is a reserved key — do not use it as a group name. So are the accessor tree's own
 * verbs, at any depth — see {@link RESERVED_KEYS} and {@link validateConfigSchema}.
 */

// ─── Value type ────────────────────────────────────────────────────────────────

/** What a leaf holds: a scalar, or the array a `list` / `multiselect` entry is. */
export type ConfigValue = boolean | number | string | readonly string[];

/** Settings shared by a world or owned by an individual player. */
export const CONFIG_SCOPES = ['world', 'player'] as const;
export type ConfigScopeName = typeof CONFIG_SCOPES[number];

// ─── Entry definitions ─────────────────────────────────────────────────────────

export type ToggleEntry = { type: 'toggle' | 'boolean'; default: boolean; label: string; description?: string };
export type BooleanEntry = ToggleEntry;
export type SliderEntry = {
  type: 'slider';
  default: number;
  min: number;
  max: number;
  step?: number;
  label: string;
  description?: string;
};
export type NumberEntry = Omit<SliderEntry, 'type' | 'min' | 'max'> & { type: 'number'; min?: number; max?: number };
export type TextEntry = { type: 'text' | 'string'; default: string; maxLength?: number; label: string; description?: string };
export type StringEntry = TextEntry;
export type LabelEntry = { type: 'label'; text: string; description?: string };

export type NamedOption = { name: string; text: string };
export type Choice = string | NamedOption;
export type OptionSource = { source: string };
export type EntryOptions = readonly Choice[] | Readonly<Record<string, string>> | OptionSource;
type ChoiceName<C> = C extends NamedOption ? C['name'] : C;
export type OptionValue<O extends EntryOptions> = O extends readonly Choice[] ? ChoiceName<O[number]>
  : O extends OptionSource ? string : O[keyof O];
type Choices<O extends EntryOptions> = { options: O; label: string; description?: string };
export type SelectEntry<O extends EntryOptions = EntryOptions> = Choices<O> & { type: 'select'; default: OptionValue<O> };
export type MultiselectEntry<O extends EntryOptions = EntryOptions> = Choices<O> & { type: 'multiselect'; default: readonly OptionValue<O>[] };

export interface ListLimits {
  minItems?: number;
  maxItems?: number;
  unique?: boolean;
  minLength?: number;
  maxLength?: number;
}
export type ListEntry = ListLimits & {
  type: 'list';
  default: readonly string[];
  label: string;
  description?: string;
  suggestions?: EntryOptions;
};

export type FieldEntry = ToggleEntry | SliderEntry | NumberEntry | TextEntry | LabelEntry | SelectEntry | MultiselectEntry;
export type CollectionRow = Exclude<FieldEntry, LabelEntry> | ListEntry | SchemaGroup;
export type CollectionEntry = {
  type: 'collection';
  source: string;
  row: CollectionRow;
  label: string;
  description?: string;
};
export type ConfigEntry = FieldEntry | ListEntry | CollectionEntry;

export function isSource(options: EntryOptions): options is OptionSource {
  return 'source' in options && typeof options.source === 'string' && Object.keys(options).length === 1;
}

export function namedOptions(options: EntryOptions): NamedOption[] {
  if (isSource(options)) { return []; }

  const choices: readonly Choice[] = Array.isArray(options) ? options : Object.values(options);

  return choices.map(choice => typeof choice === 'string' ? { name: choice, text: choice } : choice);
}

export function optionValues(options: EntryOptions): readonly string[] {
  return namedOptions(options).map(option => option.name);
}

/** A setting or a group of them. */
export type SchemaNode = ConfigEntry | SchemaGroup;

/**
 * A group's own display strings, declared alongside its children.
 *
 * The `$` sigil is what keeps them out of the child namespace: a group is otherwise an open
 * record of `SchemaNode`, so any bare name we reserved (`label`, `meta`) would be a name an
 * addon could plausibly want for a setting. `$` cannot start a schema key — `validateConfigSchema`
 * rejects it — so the two spaces never meet.
 */
export type GroupMeta = {
  $label?: string;
  $description?: string;
};

/** Settings and groups under one key, with optional `$label` / `$description` beside them. */
export type SchemaGroup = GroupMeta & { [key: string]: SchemaNode | string | undefined };

/** The `world` scope's settings. */
export type WorldScopeSchema = SchemaGroup;

/** The `player` scope's settings, one document per player. */
export type PlayerScopeSchema = SchemaGroup;

/** What `config(definition)` takes: the world and player scopes, a version and its steps. */
export interface ConfigDefinition {
  world?: WorldScopeSchema;
  player?: PlayerScopeSchema;

  /**
   * The version this config is stored at. Absent means 1.
   *
   * Handed straight to db, which stamps each target's document with it and runs the steps below
   * when it reads one written at an older version. There is no separate config migration engine.
   */
  version?: number;

  /**
   * A step per version, keyed by the version it produces.
   *
   * Each takes one target's stored document — nested as the schema is, overrides only — as the
   * previous version wrote it, and the scope it belongs to, and returns the next shape: a renamed
   * key carried across, a dropped one removed. db runs them lazily, per document, so a player who
   * joins two versions late migrates as they load.
   */
  migrate?: Record<number, (stored: Record<string, unknown>, scope: ConfigScopeName) => Record<string, unknown>>;
}

// ─── Structured value inference ────────────────────────────────────────────────

/**
 * The child keys of a schema group — everything except the group's own `$label`/`$description`.
 *
 * Every inference helper below walks this rather than `keyof S`, so a group that names itself
 * does not grow a phantom `$label: string` in its value object or a `$label` dot-path.
 *
 * Those helpers also test a group with `Record<string, unknown>` rather than
 * `Record<string, SchemaNode>`: a named group holds `$label: string` beside its children, which
 * is not a `SchemaNode`, and the stricter test collapsed the whole group — and everything under
 * it — to `never`. The leaf arms are tested first, so "object" is as precise as it needs to be.
 */
export type ChildKeys<S> = {
  [K in keyof S & string]: K extends `$${string}` ? never : S[K] extends LabelEntry ? never : K
}[keyof S & string];

/** Convert a schema tree into its runtime value shape (nested object). */
export type ValueOfNode<N> = N extends { type: 'boolean' | 'toggle' } ? boolean
  : N extends { type: 'number' | 'slider' } ? number
    : N extends { type: 'string' | 'text' } ? string
      : N extends { type: 'select'; options: infer O extends EntryOptions } ? OptionValue<O>
        : N extends { type: 'multiselect'; options: infer O extends EntryOptions } ? OptionValue<O>[]
          : N extends { type: 'list' } ? string[]
            : N extends CollectionEntry ? Record<string, RowOverride<N['row']>>
              : N extends Record<string, unknown> ? SchemaToValue<N>
                : never;

type RowOverride<R> = R extends ConfigEntry ? ValueOfNode<R> : import('@bedrock-core/db').DeepPartial<SchemaToValue<R>>;

export type SchemaToValue<S> = { [K in ChildKeys<S>]: ValueOfNode<S[K]> };

/** A patch for a scope value: db's deep partial, so a group patch names only what changes. */
export type { DeepPartial } from '@bedrock-core/db';

// ─── Flat form ─────────────────────────────────────────────────────────────────

/** One setting as it is flattened: the entry with its default resolved to a value. */
export type SerializedEntry
  = | { type: 'boolean'; default: boolean; label: string; description?: string }
    | NumberEntry
    | { type: 'string'; default: string; maxLength?: number; label: string; description?: string }
    | { type: 'label'; label: string; description?: string; default?: never }
    | { type: 'select'; default: string; label: string; description?: string; options: readonly string[]; optionLabels?: readonly string[]; source?: string }
    | { type: 'multiselect'; default: readonly string[]; label: string; description?: string; options: readonly string[]; optionLabels?: readonly string[]; source?: string }
    | ListEntry
    | (CollectionEntry & { default: Record<string, unknown> });

export type FlatSchema = Record<string, SerializedEntry>;

/** One group's display strings, keyed by the group's dot-path. */
export type SerializedGroup = { label?: string; description?: string };

/** Group metadata, dot-path → strings. Groups that declare none are absent, not empty. */
export type FlatGroups = Record<string, SerializedGroup>;

// ─── Reserved keys ─────────────────────────────────────────────────────────────

/**
 * The verbs the accessor tree hangs on **every** node (`config.world.economy.currency.get()`),
 * plus `for`, which the entity scopes use to select an entity. A schema key with one of these
 * names would shadow the method on its own node, so none of them may be used at any depth.
 */
export const RESERVED_KEYS = ['get', 'set', 'patch', 'subscribe', 'for'] as const;

const RESERVED = new Set<string>(RESERVED_KEYS);

/**
 * Reject schema keys that collide with the accessor tree's own verbs. Runs at registration,
 * before anything is materialized, so a bad schema fails at the declaration instead of
 * silently shadowing `get` or `subscribe` somewhere deep in a tree — a failure that would
 * otherwise surface as a `TypeError` at some unrelated call site much later.
 *
 * `scope` leads the reported path (`world.economy.set`) so the error points straight at the
 * declaration, matching how the schema is addressed everywhere else it is published.
 */
export function validateConfigSchema(scope: string, schema: SchemaGroup, prefix = ''): void {
  for (const [key, node] of Object.entries(schema)) {
    const path = prefix ? `${prefix}.${key}` : key;

    // A group's own display strings, not a child. They are strings rather than nodes, so they
    // are checked here and skipped rather than walked into.
    if (isGroupMetaKey(key)) {
      if (!GROUP_META_KEYS.has(key)) {
        throw new Error(
          `config schema: "${scope}.${path}" is not a group property; $-prefixed keys are ${[...GROUP_META_KEYS].join(', ')}`,
        );
      }

      if (node !== undefined && typeof node !== 'string') {
        throw new Error(`config schema: "${scope}.${path}" must be a string`);
      }

      continue;
    }

    if (!isSafeId(key) || key.includes('#') || key.includes('.') || RESERVED.has(key)) {
      throw new Error(
        `config schema: "${scope}.${path}" uses the reserved key "${key}"; reserved keys are ${RESERVED_KEYS.join(', ')}`,
      );
    }

    if (typeof node !== 'object' || node === null) {
      throw new Error(`config schema: "${scope}.${path}" is neither an entry nor a group`);
    }

    if (isEntry(node)) {
      validateEntry(node, scope + '.' + path);
      continue;
    }

    validateConfigSchema(scope, node, path);
  }
}

export function validateDefinition(definition: ConfigDefinition): void {
  for (const name of Object.keys(definition)) {
    if (name === 'version' || name === 'migrate') { continue; }

    if (name !== 'world' && name !== 'player') { throw new Error('Unknown config scope ' + name + '. Expected world or player.'); }

    const tree = definition[name];

    if (tree === undefined) { continue; }

    if (!tree || typeof tree !== 'object' || Array.isArray(tree) || isEntry(tree)) {
      throw new Error('Config scope ' + name + ' requires a group of settings');
    }

    validateConfigSchema(name, tree);
  }
}

export function isSafeId(id: string): boolean {
  return id.trim() !== '' && !['__proto__', 'prototype', 'constructor'].includes(id);
}

function validateEntry(node: ConfigEntry, path: string): void {
  const fail = (why: string): never => { throw new Error('config schema: ' + path + ' ' + why); };

  if (node.type === 'number' || node.type === 'slider') {
    if (!Number.isFinite(node.default) || node.default < (node.min ?? -Infinity) || node.default > (node.max ?? Infinity)
      || (node.step !== undefined && (!Number.isFinite(node.step) || node.step <= 0))
      || (node.type === 'slider' && (!Number.isFinite(node.min) || !Number.isFinite(node.max) || node.max <= node.min))) {
      fail('has an invalid numeric range, step or default');
    }
  }

  if (node.type === 'list') {
    for (const value of [node.minItems, node.maxItems, node.minLength, node.maxLength]) {
      if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) { fail('has an invalid list limit'); }
    }

    if ((node.minItems ?? 0) > (node.maxItems ?? Infinity) || (node.minLength ?? 1) > (node.maxLength ?? Infinity)
      || listIssue(node, node.default)) { fail('has invalid list limits or defaults'); }
  }

  if (node.type === 'collection') {
    const { row } = node;

    if (!node.source || !row || typeof row !== 'object' || Array.isArray(row)) { fail('requires a source and a row'); }

    if (isEntry(row)) {
      if (['label', 'collection'].includes(row.type)) { fail('requires an editable field or a group'); }

      validateEntry(row, path + '.row');
    } else {
      validateConfigSchema(path + '.row', row);

      if (!Object.values(flattenSchema(row)).some(entry => entry.type !== 'label')) { fail('requires editable row fields'); }
    }
  }

  if (node.type === 'select' || node.type === 'multiselect') {
    if (isSource(node.options)) {
      if (!node.options.source) { fail('has an empty source'); }

      return;
    }

    const ids = optionValues(node.options);
    const labels = namedOptions(node.options).map(option => option.text);

    if (node.type === 'select' && (labels.some(label => !label) || new Set(labels).size !== labels.length)) {
      fail('requires distinct display names');
    }

    const defaults = node.type === 'select' ? [node.default] : node.default;

    if (ids.some(id => !id) || new Set(ids).size !== ids.length || defaults.some(id => !ids.includes(id))) {
      fail('requires unique options and valid defaults');
    }
  }
}

export function listIssue(limits: ListLimits, items: readonly string[]): 'minimum' | 'maximum' | 'duplicate' | 'invalid' | undefined {
  if (items.length < (limits.minItems ?? 0)) { return 'minimum'; }

  if (items.length > (limits.maxItems ?? Infinity)) { return 'maximum'; }

  if (limits.unique !== false && new Set(items).size !== items.length) { return 'duplicate'; }

  if (items.some(item => !item.trim() || item.length < (limits.minLength ?? 1) || item.length > (limits.maxLength ?? Infinity))) { return 'invalid'; }

  return undefined;
}

const GROUP_META_KEYS = new Set<string>(['$label', '$description']);

/** Whether a schema key is a group's display string rather than a child. */
export function isGroupMetaKey(key: string): boolean {
  return key.startsWith('$');
}

/**
 * A group's children — its `$`-prefixed display strings dropped, and the rest narrowed back to
 * `SchemaNode`.
 *
 * Every walk over a schema tree goes through this. The alternative was for each of them to
 * re-derive the same skip, and a walker that forgot would grow a phantom `$label` node in the
 * accessor tree or a phantom `$label` key in a value object — a defect that only shows up at the
 * far end, in the shape a caller reads back.
 */
export function childEntries(group: SchemaGroup): [string, SchemaNode][] {
  const out: [string, SchemaNode][] = [];

  for (const [key, node] of Object.entries(group)) {
    if (isGroupMetaKey(key) || typeof node !== 'object' || node === null) { continue; }

    out.push([key, node]);
  }

  return out;
}

/** A group's child node by key, or `undefined` for a missing key or a `$` display string. */
export function childNode(group: SchemaGroup, key: string): SchemaNode | undefined {
  if (isGroupMetaKey(key)) { return undefined; }

  const node = group[key];

  // The index signature already says `SchemaNode | string | undefined`, so ruling out the two
  // non-node cases IS the narrowing — no assertion needed.
  return typeof node === 'object' && node !== null ? node : undefined;
}

/** Every setting of a group, keyed by dot-path, in the flat form. */
export function flattenSchema(schema: SchemaGroup, prefix = ''): FlatSchema {
  const result: FlatSchema = {};

  for (const [key, node] of childEntries(schema)) {
    const path = prefix ? `${prefix}.${key}` : key;

    if (isEntry(node)) {
      result[path] = serializeEntry(node);
    } else {
      Object.assign(result, flattenSchema(node, path));
    }
  }

  return result;
}

/**
 * The group half of {@link flattenSchema}: every group that declares a display string, keyed by
 * the same dot-path its children are keyed under.
 *
 * Kept separate from the entry map rather than folded in as a pseudo-entry, because the two are
 * read by different things — `buildNestedObject` and the accessor tree walk entries and would
 * have to learn to skip a node that is not a value. A group with nothing to say is omitted
 * entirely, so a schema that declares no metadata flattens to `{}`.
 */
export function flattenGroups(schema: SchemaGroup, prefix = ''): FlatGroups {
  const result: FlatGroups = {};
  const label = schema.$label;
  const description = schema.$description;

  if (prefix !== '' && (typeof label === 'string' || typeof description === 'string')) {
    result[prefix] = {
      ...(typeof label === 'string' ? { label } : {}),
      ...(typeof description === 'string' ? { description } : {}),
    };
  }

  for (const [key, node] of childEntries(schema)) {
    if (isEntry(node)) { continue; }

    const path = prefix ? `${prefix}.${key}` : key;

    Object.assign(result, flattenGroups(node, path));
  }

  return result;
}

/** Whether a schema node is a setting rather than a group. */
export function isEntry(node: unknown): node is ConfigEntry {
  if (typeof node !== 'object' || node === null) { return false; }

  const t = (node as { type?: unknown }).type;

  return t === 'toggle' || t === 'slider' || t === 'text' || t === 'collection' || t === 'label' || t === 'boolean' || t === 'number' || t === 'string' || t === 'select' || t === 'multiselect' || t === 'list';
}

function serializeEntry(entry: ConfigEntry): SerializedEntry {
  switch (entry.type) {
    case 'label': return { type: 'label', label: entry.text, description: entry.description };
    case 'toggle':
    case 'boolean': return { ...entry, type: 'boolean' };
    case 'slider':
    case 'number': return { ...entry, type: 'number' };
    case 'text':
    case 'string': return { ...entry, type: 'string' };
    case 'collection': return { ...entry, default: {} };
    case 'list': return entry;
    default: return serializeChoices(entry);
  }
}

function serializeChoices(entry: SelectEntry | MultiselectEntry): SerializedEntry {
  const options = namedOptions(entry.options);

  return {
    ...entry,
    options: options.map(option => option.name),
    ...(options.some(o => o.name !== o.text) ? { optionLabels: options.map(option => option.text) } : {}),
    ...(isSource(entry.options) ? { source: entry.options.source } : {}),
  };
}
