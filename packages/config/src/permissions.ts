/**
 * Config scope authorization in the owning realm.
 *
 * Every config opener clamps public route parameters before rendering. A
 * non-operator can reach only their own player scope, including when another
 * realm requests a world scope or a different player's settings.
 */
import { isOperator } from '@bedrock-core/server-runtime';
import type { Player } from '@minecraft/server';
import { CONFIG_SCOPES, type ConfigScope } from './types';
import type { ConfigTarget } from './target';

export { isOperator };

/** The config scopes this player may open. Non-operators get their own settings, nothing else. */
export function allowedScopes(player: Player): readonly ConfigScope[] {
  return isOperator(player) ? CONFIG_SCOPES : ['player'];
}

/** Recheck authorization when a menu action or native editor response reaches the server. */
export function canEditScope(player: Player, scope: ConfigScope, entityId?: string): boolean {
  return isOperator(player) || (scope === 'player' && entityId === player.id);
}

/** Keep the addon root accessible. Bind every personal editor to its viewer. */
export function clampTarget(target: ConfigTarget, player: Player): ConfigTarget {
  if (isOperator(player)) { return target; }

  if (target.scope !== 'player') { return { kind: target.kind, addonId: target.addonId }; }

  return { ...target, scopeId: player.id };
}
