import { installDeclaration, stopInstallations } from '../../../../../test/install';
import { createI18n } from '@bedrock-core/i18n';
import type { Declaration, Runtime } from '@bedrock-core/server-runtime';
import { compiledTitleOf, registerCompiledScreen, type FunctionComponent } from '@bedrock-core/ui-runtime';
import { back, closeUi, navigateAsync } from '@bedrock-core/navigation';
import { checkpoint, currentLocation, hasBackDestination, setNavigator } from '@bedrock-core/navigation/runtime';

import { navigation } from '@bedrock-core/navigation/core';
import type { CustomCommand, CustomCommandOrigin, CustomCommandResult, Player } from '@minecraft/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerGuides } from '../../server/declaration';
import type { GuideManifest } from '../../types';
import { guideNavigationScreen } from '../screen';
import { sidebarFor } from '../sidebar';

vi.mock('@bedrock-core/server-runtime/library', async () => (await import('../../../../../test/mock-registries')).registryDeclarations());

type CommandCallback = (origin: CustomCommandOrigin) => CustomCommandResult | undefined;
const host = vi.hoisted(() => ({
  scheduled: [] as (() => void)[],
  startup: [] as ((event: unknown) => void)[],
  renderDestination: vi.fn(),
  waitTicks: vi.fn<(ticks: number) => Promise<void>>(),
}));

vi.mock('@minecraft/server', async (importOriginal) => {
  const original = await importOriginal<typeof import('@minecraft/server')>();

  return { ...original,
    CommandPermissionLevel: { Any: 0 },
    system: { ...original.system,
      waitTicks: host.waitTicks,
      run: (callback: () => void): number => host.scheduled.push(callback),
      beforeEvents: { startup: { subscribe: (callback: (event: unknown) => void): void => { host.startup.push(callback); } } },
    },
  };
});

vi.mock('@bedrock-core/server-runtime', async importOriginal => ({
  ...await importOriginal<Record<string, unknown>>(),
  isOperator: (player: { op?: boolean }): boolean => player.op === true,
}));

vi.mock('@bedrock-core/navigation/runtime', async importOriginal => ({
  ...await importOriginal<Record<string, unknown>>(),
  renderDestination: host.renderDestination,
}));

const manifest: GuideManifest = {
  v: 1, ns: 'command-guide', defaultLocale: 'en_US', locales: ['en_US'], gated: true, home: 'intro',
  tree: [{ t: 'page', id: 'intro', titleK: 'Introduction' }, { t: 'page', id: 'admin', titleK: 'Admin', a: 'op' }],
  pages: {
    intro: { id: 'intro', titleK: 'Introduction', blocks: [] },
    admin: { id: 'admin', titleK: 'Admin', blocks: [], a: 'op' },
  },
};

const register = (key: string, screen: FunctionComponent): void => registerCompiledScreen(screen, { key, title: key });
const player = { id: 'command-guide-player', typeId: 'minecraft:player', isValid: true, op: false,
  hasTag: (tag: string) => tag === 'bedrock_core:guide_full' } as unknown as Player;
const cleanups: (() => void)[] = [];

function install(commands = true) {
  const id = 'command-owner';
  createI18n({ en_US: { pack: { name: 'Example Pack' } } }, { namespace: id });
  const services = new Map<string, unknown>();
  const installations: (() => void)[] = [];
  const core: Runtime = { id, registered: true,
    manifest: { namespace: id, header: { name: 'pack.name' } },
    registryFixture: { write: (): void => {}, read: (): undefined => undefined },
    service: (key: string) => services.get(key),
    provideService: (key: string, value: unknown) => services.set(key, value),
    install: (declaration: Declaration<unknown>) => {
      return installDeclaration(core, declaration, installations);
    },
    registry: { all: () => [], get: () => undefined },
    api: {
      provideModule: () => () => {},
      createModule: () => ({ screens: { get: () => undefined } }),
    },
  } as unknown as Runtime;

  cleanups.push(() => {
    stopInstallations(installations);
  });
  const entry = guideNavigationScreen({ ...manifest, ns: id }, { back: true });
  const operatorEntry = guideNavigationScreen({ ...manifest, ns: id }, { back: true, audience: 'op' });

  const home = guideNavigationScreen({ ...manifest, ns: id });
  const operatorHome = guideNavigationScreen({ ...manifest, ns: id }, { audience: 'op' });
  register(`${id}:guide_home`, home);
  register(`${id}:guideop_home`, operatorHome);
  register(`${id}:guide_home_back`, entry);
  register(`${id}:guideop_home_back`, operatorEntry);
  const accessor = core.install(registerGuides({ commands }));
  const registry = vi.fn<(command: CustomCommand, callback: CommandCallback) => void>();

  host.startup.forEach(callback => callback({ customCommandRegistry: { registerCommand: registry } }));

  while (host.scheduled.length > 0) { host.scheduled.shift()!(); }

  return { id, core, home, operatorHome, entry, operatorEntry, accessor, registry };
}

beforeEach(() => {
  host.scheduled.length = 0;
  host.startup.length = 0;
  host.renderDestination.mockReset();
  host.waitTicks.mockReset().mockResolvedValue();
});

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) { cleanup(); }

  closeUi(player);
  setNavigator(undefined);
});

describe('Guide command and navigation entry', () => {
  it('starts fresh at the guide home when its sidebar row is selected from an article', async () => {
    const { id, core, accessor } = install();
    const caller = `${id}:menu`;
    navigation(core).register({ key: caller, kind: 'custom' }, () => true);
    await navigateAsync(caller, player);
    await accessor.open(player);
    checkpoint(player, { navigatorStates: {
      reader: { type: 'stack', key: 'reader', stale: false, index: 1, routeNames: ['home', 'article'],
        routes: [{ key: 'home', name: 'home' }, { key: 'article', name: 'article' }] },
    } });
    expect(hasBackDestination(player)).toBe(true);

    expect(host.waitTicks).not.toHaveBeenCalled();
    const pending = sidebarFor(id)!.open(player, id);

    expect(host.waitTicks).toHaveBeenCalledWith(8);
    expect(hasBackDestination(player)).toBe(true);
    await pending;

    const location = { key: `${id}:guide` };

    expect(host.renderDestination).toHaveBeenLastCalledWith(expect.any(Function), player, location, { debug: undefined });
    expect(compiledTitleOf(host.renderDestination.mock.lastCall![0])).toBe(id + ':guide_home__window_fade_full');
    expect(currentLocation(player)).toEqual(location);
    expect(back(player)).toBe(false);
  });

  it('does not open a replacement if the guide is released during the slide', async () => {
    const { id } = install();
    const pending = sidebarFor(id)!.open(player, id);

    cleanups.pop()!();
    await pending;
    expect(host.renderDestination).not.toHaveBeenCalled();
  });

  it('defers the command and exposes the same destination to navigation', async () => {
    const { id, core, home, entry, registry } = install();
    const [command, callback] = registry.mock.calls[0];

    expect(registry.mock.calls.map(([registered]) => registered.name)).toEqual([`${id}:guide`]);
    expect(command.description).toBe('Open the guide for Example Pack.');
    expect(command.cheatsRequired).toBe(false);
    expect(callback({ sourceEntity: player } as unknown as CustomCommandOrigin)).toEqual({ status: 0 });
    expect(host.renderDestination).not.toHaveBeenCalled();
    expect(host.scheduled).toHaveLength(1);
    host.scheduled.shift()!();
    await Promise.resolve();

    expect(host.renderDestination).toHaveBeenCalledWith(home, player, { key: `${id}:guide` }, { debug: undefined });
    expect(currentLocation(player)).toEqual({ key: `${id}:guide` });

    host.renderDestination.mockClear();
    const guideEntry = navigation(core).screens.find(id, 'guide');

    expect(guideEntry?.key).toBe(`${id}:guide`);
    navigation(core).register({ key: `${id}:source`, kind: 'custom', parameters: { addonId: { type: 'string' } } }, () => true);
    expect(await navigateAsync(`${id}:source`, player, { params: { addonId: id } })).toBe(true);
    expect(await navigateAsync(guideEntry!.key, player)).toBe(true);
    expect(host.renderDestination).toHaveBeenCalledWith(entry, player, { key: `${id}:guide` }, { debug: undefined });
  });

  it('chooses the same operator variant for the command and accessor', async () => {
    const { id, operatorHome, operatorEntry, accessor, registry } = install();
    const operator = { ...player, op: true } as unknown as Player;

    registry.mock.calls[0][1]({ sourceEntity: operator } as unknown as CustomCommandOrigin);
    host.scheduled.shift()!();
    await Promise.resolve();
    expect(host.renderDestination).toHaveBeenCalledWith(operatorHome, operator, { key: `${id}:guide` }, { debug: undefined });

    host.renderDestination.mockClear();
    await accessor.open(operator);
    expect(host.renderDestination).toHaveBeenCalledWith(operatorEntry, operator, { key: `${id}:guide` }, { debug: undefined });
  });

  it('rejects non-player command origins without scheduling a form', () => {
    const { registry } = install();
    const callback = registry.mock.calls[0][1];

    expect(callback({} as CustomCommandOrigin)).toEqual({ status: 1, message: 'Must be run by a player' });
    expect(callback({ sourceEntity: { typeId: 'minecraft:pig' } } as CustomCommandOrigin)).toEqual({ status: 1, message: 'Must be run by a player' });
    expect(host.scheduled).toEqual([]);
    expect(host.renderDestination).not.toHaveBeenCalled();
  });

  it('serves the guide through its accessor with command registration disabled', async () => {
    const { accessor, home, registry } = install(false);

    expect(registry).not.toHaveBeenCalled();
    await accessor.open(player);
    expect(host.renderDestination.mock.calls[0][0]).toBe(home);
  });
});
