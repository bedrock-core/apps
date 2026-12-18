import { createDb, type DpValue } from '@bedrock-core/db';
import { registerGuides } from '@bedrock-core/guides/server';
import { navigation, registerNavigation } from '@bedrock-core/navigation/core';
import { Runtime, type AddonManifest, type Declaration } from '@bedrock-core/server-runtime';
import { world } from '@minecraft/server';
import type * as MinecraftServer from '@minecraft/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerConfig } from '../declaration';
import { schemaDefaultsPatch } from '../config/schema';
import { configOf, registerConfig as registerServerConfig } from '../server';

const engine = vi.hoisted(() => ({
  tick: 0,
  next: 0,
  tasks: new Map<number, { at: number; repeat: number; run: () => void }>(),
  listeners: new Set<(event: { id: string; message: string }) => void>(),
  properties: new Map<string, DpValue>(),
  storage: new Map<string, () => void>(),
}));

function schedule(run: () => void, delay = 1, repeat = 0): number {
  const id = ++engine.next;

  engine.tasks.set(id, { at: engine.tick + Math.max(1, delay), repeat, run });

  return id;
}

vi.mock('@minecraft/server', async importOriginal => {
  const original = await importOriginal<typeof MinecraftServer>();

  Object.assign(original.world, {
    getDynamicProperty: (key: string) => engine.properties.get(key),
    setDynamicProperty: (key: string, value: DpValue | undefined): void => {
      if (value === undefined) { engine.properties.delete(key); } else { engine.properties.set(key, value); }
    },
    getDynamicPropertyIds: () => [...engine.properties.keys()],
    getDynamicPropertyTotalByteCount: () => 0,
  });

  return { ...original, system: {
    get currentTick(): number { return engine.tick; },
    run: (run: () => void) => schedule(run),
    runTimeout: (run: () => void, delay: number) => schedule(run, delay),
    runInterval: (run: () => void, period: number) => schedule(run, period, period),
    clearRun: (id: number): void => { engine.tasks.delete(id); },
    sendScriptEvent: (id: string, message: string): void => {
      for (const listener of [...engine.listeners]) { listener({ id, message }); }
    },
    afterEvents: { scriptEventReceive: {
      subscribe: (listener: (event: { id: string; message: string }) => void) => { engine.listeners.add(listener); return listener; },
      unsubscribe: (listener: (event: { id: string; message: string }) => void): void => { engine.listeners.delete(listener); },
    } },
  } };
});

vi.mock('@bedrock-core/db/minecraft', () => ({
  createEngineDb: (namespace: string) => {
    const database = createDb({ namespace, world });
    const stop = vi.fn(() => database.stop());

    engine.storage.set(namespace, stop);

    return { ...database, stop };
  },
}));

const runtimes: Runtime[] = [];

function runtime(namespace: string): Runtime {
  const core = new Runtime();
  const manifest: AddonManifest = { format_version: 3, namespace, header: { name: namespace, version: '1.0.0' }, modules: [{ type: 'script' }] };

  runtimes.push(core);
  core.register({ manifest });

  return core;
}

async function ticks(count = 12): Promise<void> {
  for (let i = 0; i < count; i++) {
    engine.tick++;

    for (const [id, task] of [...engine.tasks]) {
      if (task.at > engine.tick || engine.tasks.get(id) !== task) { continue; }

      if (task.repeat > 0) { task.at += task.repeat; } else { engine.tasks.delete(id); }

      task.run();
    }

    for (let turn = 0; turn < 12; turn++) { await Promise.resolve(); }
  }
}

beforeEach(() => {
  engine.tick = 0;
  engine.next = 0;
  engine.properties.clear();
  engine.storage.clear();
});

afterEach(() => {
  for (const core of runtimes.splice(0).reverse()) { core.stop(); }

  vi.restoreAllMocks();
  expect(engine.listeners.size).toBe(0);
  expect(engine.tasks.size).toBe(0);
});

describe('Apps with the Runtime installation contract', () => {
  it('retires each Config definition while preserving a prewarmed service for reinstall', async () => {
    const core = runtime('config_prewarmed');
    const service = configOf(core);
    const stopService = vi.spyOn(service, 'stop');
    const declaration = registerConfig({ world: { enabled: { type: 'boolean', default: true, label: 'Enabled' } } }, { commands: false });
    const first = core.install(declaration);
    const firstStop = engine.storage.get(core.id);
    const heard = vi.fn();

    await ticks();
    first.world.enabled.subscribe(heard);
    first.world.enabled.set(false);
    expect(heard).toHaveBeenCalledTimes(1);
    core.uninstall(declaration);
    const second = core.install(declaration);
    const secondStop = engine.storage.get(core.id);

    await ticks();
    expect(configOf(core)).toBe(service);
    expect(stopService).not.toHaveBeenCalled();
    expect(firstStop).toHaveBeenCalledTimes(1);
    expect(secondStop).not.toBe(firstStop);
    expect(second.world.enabled.get()).toBe(false);
    second.world.enabled.set(true);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(() => first.world.enabled.get()).toThrow('stopped');
    expect(() => first.world.enabled.set(false)).toThrow('stopped');
    core.uninstall(declaration);
    expect(service.local).toBeUndefined();
    expect(secondStop).toHaveBeenCalledTimes(1);
    expect(configOf(core)).toBe(service);
  });

  it('cancels a failed prewarmed definition setup and permits an immediate retry', () => {
    const core = runtime('config_prewarmed_setup');
    const service = configOf(core);
    const declaration = registerServerConfig({});
    const tasks = engine.tasks.size;

    vi.spyOn(world.afterEvents.playerLeave, 'subscribe').mockImplementationOnce(() => { throw new Error('definition listener'); });
    expect(() => core.install(declaration)).toThrow('definition listener');
    expect(engine.tasks.size).toBe(tasks);
    expect(service.local).toBeUndefined();
    expect(configOf(core)).toBe(service);
    expect(engine.storage.get(core.id)).toHaveBeenCalledTimes(1);
    expect(() => core.install(declaration)).not.toThrow();
  });

  it('releases a borrowed service definition when its parent installation rolls back', () => {
    const core = runtime('config_prewarmed_parent');
    const service = configOf(core);
    const config = registerServerConfig({});
    const declaration: Declaration<void> = { install(runtime) {
      runtime.install(config);
      throw new Error('parent definition setup');
    } };

    expect(() => core.install(declaration)).toThrow('parent definition setup');
    expect(core.service('core:config')).toBe(service);
    expect(service.local).toBeUndefined();
    expect(engine.storage.get(core.id)).toHaveBeenCalledTimes(1);
    expect(() => core.install(config)).not.toThrow();
  });

  it('keeps an active definition intact when another declaration is rejected', async () => {
    const core = runtime('config_prewarmed_duplicate');
    const service = configOf(core);
    const first = registerServerConfig({ world: { enabled: { type: 'boolean', default: true, label: 'Enabled' } } });
    const second = registerServerConfig({ world: { count: { type: 'number', default: 7, min: 0, max: 10, label: 'Count' } } });
    const active = core.install(first);
    const firstStop = engine.storage.get(core.id);

    expect(() => core.install(second)).toThrow('more than once');
    expect(configOf(core)).toBe(service);
    expect(firstStop).not.toHaveBeenCalled();
    expect(active.world.enabled.get()).toBe(true);
    expect(service.local?.world.get()).toEqual({ enabled: true });
    core.uninstall(first);
    const replacement = core.install(second);

    await ticks();
    expect(replacement.world.count.get()).toBe(7);
    expect(service.local?.world.get()).toEqual({ count: 7 });
  });

  it('closes owned definition storage and permits retry when listener cleanup throws', () => {
    const core = runtime('config_prewarmed_cleanup');
    const service = configOf(core);
    const declaration = registerServerConfig({});
    const unsubscribe = world.afterEvents.playerLeave.unsubscribe.bind(world.afterEvents.playerLeave);

    core.install(declaration);
    const stop = engine.storage.get(core.id);

    vi.spyOn(world.afterEvents.playerLeave, 'unsubscribe').mockImplementationOnce(listener => { unsubscribe(listener); throw new Error('definition cleanup'); });
    expect(() => core.uninstall(declaration)).toThrow(AggregateError);
    expect(stop).toHaveBeenCalledTimes(1);
    expect(core.service('core:config')).toBe(service);
    expect(service.local).toBeUndefined();
    expect(() => core.install(declaration)).not.toThrow();
  });

  it('owns one reusable Config declaration independently in each Runtime', async () => {
    const declaration = registerConfig({ world: { enabled: { type: 'boolean', default: true, label: 'Enabled' } } }, { commands: false });
    const left = runtime('config_left');
    const right = runtime('config_right');
    const first = left.install(declaration);
    const second = right.install(declaration);

    await ticks();
    first.world.enabled.set(false);
    expect(first.world.enabled.get()).toBe(false);
    expect(second.world.enabled.get()).toBe(true);
    expect(navigation(left).screens.find(left.id, 'config')).toBeDefined();
    expect(left.uninstall(declaration)).toBe(true);
    expect(left.uninstall(declaration)).toBe(false);
    expect(left.service('core:config')).toBeUndefined();
    expect(left.service('core:navigation')).toBeUndefined();
    expect(engine.storage.get(left.id)).toHaveBeenCalledTimes(1);
    expect(engine.storage.get(right.id)).not.toHaveBeenCalled();
    expect(configOf(right).local?.world.get()).toEqual({ enabled: true });
    expect(navigation(right).screens.find(right.id, 'config')).toBeDefined();
    right.uninstall(declaration);
    expect(engine.storage.get(right.id)).toHaveBeenCalledTimes(1);
  });

  it('rolls back nested Config storage when a later navigation installation fails', () => {
    const core = runtime('config_rollback');
    const declaration = registerConfig({}, { commands: false });

    const subscribe = world.afterEvents.playerLeave.subscribe.bind(world.afterEvents.playerLeave);

    vi.spyOn(world.afterEvents.playerLeave, 'subscribe').mockImplementationOnce(subscribe)
      .mockImplementationOnce(() => { throw new Error('listener setup'); });
    expect(() => core.install(declaration)).toThrow('listener setup');
    expect(core.service('core:config')).toBeUndefined();
    expect(core.service('core:navigation')).toBeUndefined();
    expect(engine.storage.get(core.id)).toHaveBeenCalledTimes(1);
    expect(core.registry.self?.apis).toEqual([]);
    expect(core.registry.self?.registries).toEqual([]);
    expect(() => core.install(declaration)).not.toThrow();
  });

  it('keeps a preinstalled Navigation service alive when an Apps installation is withdrawn', () => {
    const core = runtime('navigation_owner');
    const navigationDeclaration = registerNavigation();
    const service = core.install(navigationDeclaration);
    const guides = registerGuides({ commands: false });

    core.install(guides);
    core.uninstall(guides);
    expect(core.service('core:navigation')).toBe(service);
    expect(core.registry.self?.apis).toHaveLength(1);
    expect(() => service.register({ key: `${core.id}:alive`, kind: 'custom', parameters: {} })).not.toThrow();
    core.uninstall(navigationDeclaration);
    expect(core.service('core:navigation')).toBeUndefined();
  });

  it('rolls back acquired Apps services when the owning declaration fails', () => {
    const core = runtime('apps_rollback');
    const guides = registerGuides({ commands: false });
    const declaration: Declaration<void> = { install(runtime) {
      runtime.install(guides);
      throw new Error('parent setup');
    } };

    expect(() => core.install(declaration)).toThrow('parent setup');
    expect(core.service('core:guide')).toBeUndefined();
    expect(core.service('core:navigation')).toBeUndefined();
    expect(core.registry.self?.apis).toEqual([]);
    expect(core.registry.self?.registries).toEqual([]);
    expect(() => core.install(guides)).not.toThrow();
  });
});

it('keeps named choices typed by ID in a section with a list', async () => {
  const core = runtime('settings_choices');
  const settings = core.install(registerConfig({
    world: {
      pricing: {
        currency: { type: 'select', label: 'Currency', default: 'gold', options: [{ name: 'gold', text: 'Gold ingot' }, 'iron'] },
        exclusions: { type: 'list', label: 'Exclusions', default: [] },
      },
    },
  }, { commands: false }));

  await ticks();
  const currency: 'gold' | 'iron' = settings.world.pricing.currency.get();

  expect(currency).toBe('gold');
  settings.world.pricing.currency.set('iron');
  expect(settings.world.pricing.get()).toEqual({ currency: 'iron', exclusions: [] });
});

it('persists sparse collection overrides by ID and restores row defaults on reset', async () => {
  const core = runtime('row_settings');
  const definition = registerConfig({
    world: {
      intro: { type: 'label', text: 'About the world' },
      enabled: { type: 'toggle', default: true, label: 'Enabled' },
      modes: {
        type: 'collection', label: 'Modes', source: 'modes',
        row: {
          active: { type: 'toggle', label: 'Active', default: false },
          amount: { type: 'slider', label: 'Amount', min: 1, max: 10, default: 3 },
          title: { type: 'text', label: 'Title', default: 'abc' },
        },
      },
    },
  }, { commands: false, sources: { modes: () => ['addon:a.b', 'addon:b'] } });
  const first = core.install(definition);
  const a = first.world.modes.for('addon:a.b');
  const changes = vi.fn();

  await ticks();
  expect(first.world).not.toHaveProperty('intro');
  expect(first.world.get()).not.toHaveProperty('intro');
  expect(a.get()).toEqual({ active: false, amount: 3, title: 'abc' });
  a.active.subscribe(changes);
  a.active.set(true);
  a.amount.set(44);
  expect(a.amount.get()).toBe(10);
  expect(changes).toHaveBeenCalledTimes(1);
  first.world.modes.for('addon:b').title.set('B');
  expect(a.title.get()).toBe('abc');
  expect(first.world.get().modes).toEqual({ 'addon:a.b': { active: true, amount: 10 }, 'addon:b': { title: 'B' } });
  core.uninstall(definition);

  const second = core.install(definition);

  await ticks();
  expect(second.world.modes.for('addon:a.b').active.get()).toBe(true);
  expect(second.world.modes.for('addon:b').title.get()).toBe('B');
  const local = configOf(core).local!;

  local.world.patch(schemaDefaultsPatch(local.world.schema));
  expect(second.world.get()).toEqual({ enabled: true, modes: {} });
  expect(second.world.modes.for('addon:a.b').active.get()).toBe(false);
  expect(() => second.world.modes.for('__proto__')).toThrow('Invalid collection ID');
});

it('stores one scalar per source ID and restores typed defaults independently', async () => {
  const core = runtime('scalar_rows');
  const definition = registerServerConfig({
    world: {
      rates: {
        type: 'collection', label: 'Tax rates', source: 'dimensions',
        row: { type: 'slider', label: 'Rate', min: 0, max: 10, default: 3 },
      },
    },
  });
  const settings = core.install(definition);
  const a = settings.world.rates.for('addon:a.b');
  const changed = vi.fn();

  await ticks();
  expect(a.get()).toBe(3);
  a.subscribe(changed);
  settings.world.rates.for('other').set(2);
  a.set(400);
  expect(changed).toHaveBeenCalledExactlyOnceWith(10, 3);
  a.set(0);
  expect(settings.world.get()).toEqual({ rates: { 'addon:a.b': 0, other: 2 } });
  core.uninstall(definition);

  const reopened = core.install(definition);

  await ticks();
  expect(reopened.world.rates.for('addon:a.b').get()).toBe(0);
  reopened.world.rates.for('addon:a.b').set(3);
  expect(reopened.world.get()).toEqual({ rates: { other: 2 } });
});

it('merges nested group defaults and keeps list overrides local to the row', async () => {
  const core = runtime('nested_rows');
  const { world } = core.install(registerServerConfig({
    world: {
      trading: {
        type: 'collection', label: 'Trading', source: 'dimensions',
        row: {
          general: {
            currency: { type: 'select', label: 'Currency', options: ['iron', 'gold'], default: 'gold' },
            enabled: { type: 'toggle', label: 'Enabled', default: true },
          },
          blocked: { type: 'list', label: 'Blocked', default: [] },
        },
      },
    },
  }));

  await ticks();
  const row = world.trading.for('minecraft:nether');

  row.general.currency.set('iron');
  row.blocked.set(['stone', 'stone']);
  expect(row.get()).toEqual({ general: { currency: 'iron', enabled: true }, blocked: ['stone'] });
  expect(world.get().trading).toEqual({ 'minecraft:nether': { general: { currency: 'iron' }, blocked: ['stone'] } });
  expect(world.trading.for('minecraft:overworld').general.currency.get()).toBe('gold');
  row.patch({ general: { currency: 'gold' }, blocked: [] });
  expect(world.get().trading).toEqual({});
});
