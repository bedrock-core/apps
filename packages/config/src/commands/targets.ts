/**
 * Where a scoped command reads from and writes to.
 *
 * Only player settings take an optional player name or ID.
 *
 * These reach the addon's own config through `configOf(core).local`: the command is registered by
 * the realm that owns the data.
 */
import { Player, world } from '@minecraft/server';
import type { Runtime } from '@bedrock-core/server-runtime';
import { configOf } from '../server';
import type { ConfigScope } from '../types';
import { asRecord, getNestedValue } from '../config/nested';

/** Where a scoped read or write lands, or why it could not be resolved. */
export type Target
  = | { ok: true; scope: 'world' }
    | { ok: true; scope: 'player'; player: Player }
    | { ok: false; message: string };

/** A resolved target — the shape the read and write helpers accept. */
export type ResolvedTarget = Extract<Target, { ok: true }>;

/** Player commands use the runner when no target is supplied. */
export function resolveTarget(
  scope: ConfigScope,
  targetId: string | undefined,
  runner: Player | undefined,
): Target {
  if (scope === 'world') { return { ok: true, scope: 'world' }; }

  if (targetId === undefined) {
    if (!runner) { return { ok: false, message: `A ${scope} must be named when no player is running the command` }; }

    return { ok: true, scope: 'player', player: runner };
  }

  const match = world.getAllPlayers().find(candidate => candidate.name === targetId || candidate.id === targetId);

  return match
    ? { ok: true, scope: 'player', player: match }
    : { ok: false, message: `No player named '${targetId}' is online` };
}

/** Effective values for a resolved target, as the nested object the dot-paths index into. */
export function read(core: Runtime, target: ResolvedTarget): Record<string, unknown> {
  const local = configOf(core).local;

  if (!local) { return {}; }

  if (target.scope === 'world') { return asRecord(local.world.get()); }

  return asRecord(local.player.get(target.player));
}

export function write(core: Runtime, target: ResolvedTarget, patch: Record<string, unknown>): void {
  const local = configOf(core).local;

  if (!local) { return; }

  if (target.scope === 'world') {
    local.world.patch(patch);
  } else {
    local.player.patch(target.player, patch);
  }
}

/** Render one value for chat, distinguishing "not set" from a value that is literally empty. */
export function describe(values: Record<string, unknown>, path: string): string {
  const value = getNestedValue(values, path);

  return value === undefined ? '(unset)' : String(value);
}
