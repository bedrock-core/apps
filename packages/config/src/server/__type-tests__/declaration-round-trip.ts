/**
 * Type-level test for the config declaration's round trip through `register()`.
 *
 * The floor's `register()` is generic over the options bag: it sees only that a field holds a
 * `Declaration`, and `infer` carries the accessor type back out under the same key. So the
 * definition an addon writes must survive the trip — a declared leaf reads as its own type, and
 * everything the definition does not name is a compile error.
 *
 * `tsc` failing IS the failure, and `roundTrip` is never called: checking its body is the test.
 * Each `@ts-expect-error` also fails the build the moment the line it guards starts compiling.
 */
import type { Player } from '@minecraft/server';
import type { AddonManifest, Runtime } from '@bedrock-core/server-runtime';
import { registerConfig } from '../declaration';
import type { ConfigService } from '../config-service';

/** Declares the `world` scope only, so player settings carry no keys at all. */
const DEFINITION = {
  world: {
    rates: {
      type: 'collection' as const, label: 'Tax rates', source: 'dimensions',
      row: { type: 'number' as const, default: 0, label: 'Rate' },
    },
    rules: {
      type: 'collection' as const, label: 'Rules', source: 'dimensions',
      row: { enabled: { type: 'toggle' as const, default: true, label: 'Enabled' } },
    },
    economy: {
      $label: 'Economy',
      taxRate: { type: 'number' as const, default: 0.05, min: 0, max: 1, label: 'Tax Rate' },
    },
  },
};

declare const MANIFEST: AddonManifest;
declare const player: Player;

export function roundTrip(core: Runtime): void {
  const registered = core.register({ manifest: MANIFEST, config: registerConfig(DEFINITION) });
  const cfg = registered.config;
  const sameRuntime: Runtime = registered;
  const service: ConfigService | undefined = core.service('core:config');

  void [sameRuntime, service];

  // The declared leaf comes back as its own type, though the runtime never saw the schema.
  const taxRate: number = cfg.world.economy.taxRate.get();

  const rate: number = cfg.world.rates.for('overworld').get();
  const enabled: boolean = cfg.world.rules.for('overworld').enabled.get();

  void [taxRate, rate, enabled];

  // @ts-expect-error a single-field row accepts its value directly
  cfg.world.rates.for('overworld').set({ value: 1 });
  // @ts-expect-error a grouped row requires a typed field
  cfg.world.rules.for('overworld').enabled.set('yes');

  // @ts-expect-error a number leaf takes a number
  cfg.world.economy.taxRate.set('high');

  // @ts-expect-error the player scope was never declared, so it holds no keys
  void cfg.player.for(player).anything;

  // @ts-expect-error the declaration names no such key
  void cfg.world.economy.discount;
}
