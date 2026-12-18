import { DimensionTypes, ItemTypes, world } from '@minecraft/server';
import { isSafeId, isSource, namedOptions, type Choice, type EntryOptions, type NamedOption } from '../server/schema';

/** Providers run in the owning behavior pack when an editor needs its current rows. */
export type ConfigSources = Readonly<Record<string, () => readonly Choice[]>>;

const builtins: ConfigSources = {
  dimensions: () => DimensionTypes.getAll().map(dimension => dimension.typeId),
  players: () => world.getAllPlayers().map(player => ({ name: player.id, text: player.name })),
  items: () => ItemTypes.getAll().map(item => item.id),
};

export function resolveOptions(options: EntryOptions, sources: ConfigSources = {}): NamedOption[] {
  if (!isSource(options)) { return namedOptions(options); }

  const { source } = options;
  const provider = Object.hasOwn(sources, source) ? sources[source] : Object.hasOwn(builtins, source) ? builtins[source] : undefined;

  if (!provider) { throw new Error('Unknown Config source ' + source); }

  const rows = namedOptions(provider());
  const ids = new Set<string>();

  for (const row of rows) {
    if (!isSafeId(row.name) || ids.has(row.name)) {
      throw new Error('Invalid or duplicate ID in Config source ' + source + ': ' + row.name);
    }

    ids.add(row.name);
  }

  return rows;
}
