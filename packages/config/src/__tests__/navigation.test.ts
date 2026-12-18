import { registryDeclarations } from '../../../../test/mock-registries';
import { installDeclaration, stopInstallations } from '../../../../test/install';
import type { Declaration, Runtime } from '@bedrock-core/server-runtime';
import type { Player } from '@minecraft/server';
import { back, closeUi, navigateAsync } from '@bedrock-core/navigation';
import * as ui from '@bedrock-core/ui-runtime';
import { navigation } from '@bedrock-core/navigation/core';
import * as commands from '../commands/addon';
import * as compiledHost from '../compiled/configHost';
import { currentLocation, hasBackDestination, setNavigator } from '@bedrock-core/navigation/runtime';

import { afterEach, expect, it, vi } from 'vitest';
import { registerConfig } from '../declaration';

vi.mock('@bedrock-core/server-runtime/library', () => registryDeclarations());

vi.mock('../server', () => ({
  registerConfig: () => ({ install: () => ({ value: {} }) }),
  configOf: () => ({ local: {
    world: { schema: { 'pricing.tax': { type: 'number', default: 1, label: 'Tax' } }, get: () => ({ pricing: { tax: 1 } }) },
    player: { schema: { tips: { type: 'boolean', default: true, label: 'Show tips' } } },
    groups: { world: { pricing: { label: 'Pricing' } }, player: {} },
  } }),
}));

const player = { id: 'config-navigation', playerPermissionLevel: 2, sendMessage: vi.fn() } as unknown as Player;
const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) { cleanup(); }

  closeUi(player);
  Object.assign(player, { playerPermissionLevel: 2 });
  setNavigator(undefined);
  vi.restoreAllMocks();
});

function runtime(): Runtime {
  const services = new Map<string, unknown>();
  const installations: (() => void)[] = [];
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- the fixture implements the app's Core lifecycle and peer operations
  const core: Runtime = {
    id: 'config-owner', registered: true,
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

  return core;
}

it('returns to the caller or closes when Config has no previous destination', async () => {
  const core = runtime();
  vi.spyOn(compiledHost, 'canPresentScopePicker').mockReturnValue(true);
  const present = vi.spyOn(compiledHost, 'presentScopePicker').mockImplementation(() => {});
  const accessor = core.install(registerConfig({}, { commands: false }));
  const realm = navigation(core);

  realm.register({ key: 'standalone:home', kind: 'custom', parameters: {} }, () => true);
  await navigateAsync('standalone:home', player);
  await accessor.open(player);
  expect(currentLocation(player)).toEqual({ key: 'config-owner:config', params: {} });
  expect(present).toHaveBeenCalledWith(core, player, core.id, expect.objectContaining({ back: expect.any(Function) }), expect.objectContaining({ location: currentLocation(player) }));
  await present.mock.calls.at(-1)![3].back(core.id);
  expect(currentLocation(player)).toEqual({ key: 'standalone:home' });
  closeUi(player);
  await accessor.open(player);
  await present.mock.calls.at(-1)![3].back(core.id);
  expect(currentLocation(player)).toBeUndefined();
});

it('opens the Config command at a fresh root even with a caller in history', async () => {
  const core = runtime();
  const register = vi.spyOn(commands, 'registerAddonCommands').mockImplementation(() => {});
  vi.spyOn(compiledHost, 'canPresentScopePicker').mockReturnValue(true);
  const present = vi.spyOn(compiledHost, 'presentScopePicker').mockImplementation(() => {});
  const accessor = core.install(registerConfig({}));

  navigation(core).register({ key: 'standalone:home', kind: 'custom', parameters: {} }, () => true);
  await navigateAsync('standalone:home', player);
  await accessor.open(player);
  expect(hasBackDestination(player)).toBe(true);
  register.mock.calls[0][1](player, {});
  await vi.waitFor(() => expect(present).toHaveBeenCalledTimes(2));
  expect(hasBackDestination(player)).toBe(false);
  await present.mock.calls.at(-1)![3].back(core.id);
  expect(currentLocation(player)).toBeUndefined();
});

it('opens the personal root for a non-operator and restores it from the first level', async () => {
  const core = runtime();

  Object.assign(player, { playerPermissionLevel: 1 });
  vi.spyOn(ui, 'waitForTransition').mockResolvedValue(true);
  vi.spyOn(compiledHost, 'canPresentPlayerRoot').mockReturnValue(true);
  vi.spyOn(compiledHost, 'canPresentScopePicker').mockReturnValue(true);
  vi.spyOn(compiledHost, 'canPresentMenuList').mockReturnValue(true);
  const register = vi.spyOn(commands, 'registerAddonCommands').mockImplementation(() => {});
  const root = vi.spyOn(compiledHost, 'presentPlayerRoot').mockImplementation(() => {});
  const picker = vi.spyOn(compiledHost, 'presentScopePicker').mockImplementation(() => {});
  const roster = vi.spyOn(compiledHost, 'presentEntityRoster').mockImplementation(() => {});
  const editor = vi.spyOn(compiledHost, 'presentShapedEditor').mockReturnValue(true);
  const accessor = core.install(registerConfig({}));

  register.mock.calls[0][1](player, {});
  await vi.waitFor(() => expect(root).toHaveBeenCalledOnce());
  expect(editor).not.toHaveBeenCalled();

  const level = { addonId: core.id, scope: 'player' as const, entityId: player.id, path: '', trail: ['Config'] };

  await root.mock.calls[0][2].level(level, '$fields');
  expect(root.mock.calls[1][3]).toMatchObject({ enter: 'back', focus: '$fields' });
  await accessor.open(player, { scope: 'world', path: 'pricing' });
  expect(root).toHaveBeenCalledTimes(3);
  await accessor.open(player, { scope: 'player', scopeId: 'other' });
  expect(editor.mock.calls[0][2]).toMatchObject({ scope: 'player', entityId: player.id });
  await editor.mock.calls[0][4]?.();
  expect(root).toHaveBeenCalledTimes(4);
  expect(picker).not.toHaveBeenCalled();
  expect(roster).not.toHaveBeenCalled();
});

it('returns from Pricing to World and then to the scope picker', async () => {
  const core = runtime();

  vi.spyOn(ui, 'waitForTransition').mockResolvedValue(true);
  vi.spyOn(compiledHost, 'canPresentScopePicker').mockReturnValue(true);
  vi.spyOn(compiledHost, 'canPresentMenuList').mockReturnValue(true);
  const picker = vi.spyOn(compiledHost, 'presentScopePicker').mockImplementation(() => {});
  const menu = vi.spyOn(compiledHost, 'presentSectionList').mockImplementation(() => {});
  const editor = vi.spyOn(compiledHost, 'presentShapedEditor').mockReturnValue(true);
  const accessor = core.install(registerConfig({}, { commands: false }));

  await accessor.open(player);
  await picker.mock.calls[0][3].scope(core.id, 'world');
  const [, , root, actions] = menu.mock.calls[0];

  await actions.level({ ...root, path: 'pricing', trail: [...root.trail, 'Pricing'] });
  expect(editor.mock.calls[0][2].path).toBe('pricing');
  await editor.mock.calls[0][4]?.();
  expect(picker).toHaveBeenCalledOnce();
  expect(menu.mock.calls[1][2]).toEqual(root);
  expect(menu.mock.calls[1][4]).toMatchObject({ enter: 'back', focus: 'pricing' });
  await menu.mock.calls[1][3].back(root);
  expect(picker).toHaveBeenCalledTimes(2);
  expect(picker.mock.calls[1][4]).toMatchObject({ enter: 'back' });
  expect(hasBackDestination(player)).toBe(false);
});

it('returns from a player editor to the roster with the same player in view', async () => {
  const core = runtime();

  vi.spyOn(ui, 'waitForTransition').mockResolvedValue(true);
  vi.spyOn(compiledHost, 'canPresentMenuList').mockReturnValue(true);
  const roster = vi.spyOn(compiledHost, 'presentEntityRoster').mockImplementation(() => {});
  const editor = vi.spyOn(compiledHost, 'presentShapedEditor').mockReturnValue(true);
  const accessor = core.install(registerConfig({}, { commands: false }));

  await accessor.open(player, { scope: 'player' });
  await roster.mock.calls[0][3].entity(core.id, 'player', 'selected-player');
  expect(editor.mock.calls[0][2]).toMatchObject({ scope: 'player', entityId: 'selected-player', path: '' });
  await editor.mock.calls[0][4]?.();
  expect(roster.mock.calls[1][2]).toEqual({ addonId: core.id, scope: 'player' });
  expect(roster.mock.calls[1][4]).toMatchObject({ enter: 'back', focus: 'selected-player' });
  expect(hasBackDestination(player)).toBe(false);
});

it('retains the previous destination when the owner has no compiled config host', async () => {
  const core = runtime();

  setNavigator(() => true);
  expect(await navigateAsync('source:root', player)).toBe(true);
  expect(await navigateAsync('source:detail', player, { params: { id: 7 } })).toBe(true);
  const before = currentLocation(player);

  core.install(registerConfig({}, { commands: false }));

  vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(await navigateAsync('config-owner:config', player)).toBe(false);
  expect(currentLocation(player)).toEqual(before);
  expect(currentLocation(player)?.params).toEqual({ id: 7 });
  expect(player.sendMessage).toHaveBeenCalledTimes(1);

  setNavigator(() => true);
  expect(back(player)).toBe(true);
  expect(currentLocation(player)).toEqual({ key: 'source:root' });
});
