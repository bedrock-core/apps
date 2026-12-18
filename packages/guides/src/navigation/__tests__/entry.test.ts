import type { Runtime } from '@bedrock-core/server-runtime';
import { compileFormScreen } from '@bedrock-core/ui-compiler/compiler';
import { compiledSnapshotOf, compiledTitleOf, compiledValuesOf, endRender, registerCompiledScreen, type FunctionComponent } from '@bedrock-core/ui-runtime';
import type { ScreenOpenOptions, ScreenOpener } from '@bedrock-core/navigation/core';
import { system, type Player } from '@minecraft/server';
import { buildScreenOnce, formLists } from '@bedrock-core/ui-runtime/compile';
import { navigateAsync } from '@bedrock-core/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerGuides } from '../../server/declaration';
import type { GuideManifest } from '../../types';
import { guideNavigationScreen } from '../screen';
import { guideWindow, savedWindow } from '../../server/window';
import { installDeclaration, stopInstallations } from '../../../../../test/install';

const cleanups: (() => void)[] = [];

const host = vi.hoisted(() => ({ register: vi.fn(), renderDestination: vi.fn(), hasCaller: vi.fn(), reference: vi.fn(), present: vi.fn(),
  find: vi.fn<(owner: string, name: string) => { key: string } | undefined>() }));

vi.mock('@bedrock-core/navigation', async importOriginal => ({
  ...await importOriginal<Record<string, unknown>>(), navigateAsync: vi.fn().mockResolvedValue(true),
}));

vi.mock('@bedrock-core/navigation/core', async importOriginal => ({
  ...await importOriginal<Record<string, unknown>>(),
  presentReference: host.present,
  navigation: () => ({
    register: host.register,
    screens: {
      find: host.find,
      reference: host.reference,
    },
  }),
}));

vi.mock('@bedrock-core/navigation/runtime', async importOriginal => ({
  ...await importOriginal<Record<string, unknown>>(),
  renderDestination: host.renderDestination,
  hasBackDestination: host.hasCaller,
}));

const manifest: GuideManifest = {
  v: 1, ns: 'runtime-host', defaultLocale: 'en_US', locales: ['en_US'],
  tree: [{ t: 'page', id: 'first', titleK: 'First' }, { t: 'page', id: 'second', titleK: 'Second' }],
  pages: {
    first: { id: 'first', titleK: 'First', blocks: [] },
    second: { id: 'second', titleK: 'Second', blocks: [] },
  },
};

function install(owner: string, addons: { id: string; manifest: { namespace: string; header: { name: string } } }[] = [],
  edition?: (player: Player) => string | undefined): ScreenOpener {
  const scheduled: (() => void)[] = [];

  vi.spyOn(system, 'run').mockImplementation((callback) => {
    scheduled.push(callback);

    return 0;
  });
  installDeclaration({ id: owner, registry: { all: () => addons }, registered: true, provideService: vi.fn() } as unknown as Runtime, registerGuides({ commands: false, edition }), cleanups);
  scheduled.forEach(callback => callback());

  expect(host.register).toHaveBeenCalledWith({
    key: `${owner}:guide`, kind: 'custom', parameters: { guideSlide: { type: 'string', enum: ['up', 'down', 'fade'], optional: true } },
  }, expect.any(Function));

  return host.register.mock.calls[0][1] as ScreenOpener;
}

const register = (key: string, screen: FunctionComponent): void => registerCompiledScreen(screen, { key, title: key });
function playerInPack(tags = new Set<string>(), previous?: boolean): Player {
  return {
    id: 'guide-host-player', isValid: true, getDynamicProperty: () => previous,
    hasTag: (tag: string) => tags.has(tag), addTag: (tag: string) => tags.add(tag), removeTag: (tag: string) => tags.delete(tag),
  } as unknown as Player;
}

const player = playerInPack();
const confirmed = { key: 'guide:runtime-host:player', type: 'stack' as const, stale: false as const, index: 1,
  routeNames: ['page:first', 'page:second', 'index'], routes: [{ key: 'first', name: 'page:first' }, { key: 'second', name: 'page:second' }] };
const options: ScreenOpenOptions = { location: { key: 'runtime-host:guide' }, debug: true };

beforeEach(() => {
  vi.spyOn(system, 'waitTicks').mockResolvedValue();
  host.hasCaller.mockReturnValue(true);
  host.find.mockReset().mockImplementation((owner, name) => ({ key: `${owner}:${name}` }));
  host.register.mockReset();
  host.renderDestination.mockReset();
  host.reference.mockReset();
  host.present.mockReset().mockResolvedValue('handed-off');
});

afterEach(() => { endRender(player, { close: false }); stopInstallations(cleanups); vi.restoreAllMocks(); });

describe('guide runtime entry', () => {
  it('keeps the caller boundary and does not reopen a gated page after an operator loses access', async () => {
    const window = guideWindow('window_test', () => true);
    const reader = {
      id: 'one', isValid: true, playerPermissionLevel: 2,
      addTag: vi.fn(), removeTag: vi.fn(),
    };
    const current = reader as unknown as Player;
    const location = { audience: 'op' as const, back: true, page: 'blocks/First-Page' };

    const key = 'window_test:guideopback_page_blocks_first_page';
    const ordinary = 'window_test:guide_home_back';

    register(key, guideNavigationScreen(manifest));
    register(ordinary, guideNavigationScreen(manifest));
    await window.resize(current, location, true);
    expect(host.renderDestination).toHaveBeenLastCalledWith(expect.any(Function), current, { key });
    expect(compiledTitleOf(host.renderDestination.mock.calls[0][0])).toBe(key + '__window_resize_compact');
    reader.playerPermissionLevel = 1;
    await window.resize(current, location, false);
    expect(host.renderDestination).toHaveBeenLastCalledWith(expect.any(Function), current, { key: ordinary });
    reader.isValid = false;
    await window.resize(current, location, false);
    expect(host.renderDestination).toHaveBeenCalledTimes(2);
  });

  it('saves before the exit animation, replaces the current article and consumes the arrival once', async () => {
    const namespace = 'resize_ui';
    const tags = new Set<string>();
    const reader = playerInPack(tags);
    const owner = { kind: 'player' as const, id: reader.id, player: reader };
    const build = (name: string, entry: 'home' | 'index' | { page: string }) => {
      const screen = guideNavigationScreen(manifest, { entry });
      const { title, snapshot } = compileFormScreen(screen, { namespace, name });

      registerCompiledScreen(screen, { key: namespace + ':' + name, title, snapshot });

      return screen;
    };
    const home = build('guide_home', 'home');
    const second = build('guide_second', { page: 'second' });
    const index = build('guide_index', 'index');

    const open = install(namespace);
    const values = (screen: FunctionComponent) => compiledValuesOf(buildScreenOnce(screen, owner), compiledSnapshotOf(screen));
    const pause = vi.mocked(system.waitTicks);
    const opened = values(home);

    expect(savedWindow(home, reader)).toBe(home);
    const press = opened.entries.filter(entry => entry.role === 'button' && entry.element.props.testName === 'Resize guide')[1];
    const minimize = press.element.props.onPress;

    expect(press.element.props.background).toContain('/button/minimize/background');
    expect(press.element.props.backgroundHover).toContain('/button/minimize/background_hover');
    if (typeof minimize !== 'function') { throw new Error('Missing resize callback'); }

    const pending = minimize({ player: reader });

    expect([...tags]).toEqual(['bedrock_core:guide_compact']);
    expect(pause).toHaveBeenCalledWith(8);
    expect(host.renderDestination).not.toHaveBeenCalled();
    await pending;
    const arriving = host.renderDestination.mock.calls[0][0] as FunctionComponent;

    expect(host.renderDestination).toHaveBeenCalledWith(arriving, reader, { key: 'resize_ui:guide_second' });
    expect(compiledTitleOf(arriving)).toBe(compiledTitleOf(second) + '__window_resize_compact');
    expect(compiledSnapshotOf(arriving)).toBe(compiledSnapshotOf(second));
    host.hasCaller.mockReturnValue(false);
    expect(open(reader, { location: { key: namespace + ':guide' } })).toBe(true);
    expect(compiledTitleOf(host.renderDestination.mock.calls[1][0])).toBe(compiledTitleOf(home) + '__window_compact');
    expect(savedWindow(home, player)).toBe(home);
    const resized = values(arriving);
    const expand = resized.entries.filter(entry => entry.role === 'button' && entry.element.props.testName === 'Resize guide').at(-1)!.element;

    expect(expand.props.background).toContain('/button/maximize/background');
    expect(expand.props.backgroundHover).toContain('/button/maximize/background_hover');
    if (typeof expand.props.onPress !== 'function') { throw new Error('Missing resize callback'); }

    await expand.props.onPress({ player: reader });
    expect(host.renderDestination).toHaveBeenLastCalledWith(expect.any(Function), reader, { key: 'resize_ui:guide_index' });
    expect(compiledTitleOf(host.renderDestination.mock.calls[2][0])).toBe(compiledTitleOf(index) + '__window_resize_full');
    expect(savedWindow(home, reader)).toBe(home);
  });

  it('shares one player size across addons, even when their local preferences disagree', async () => {
    const tags = new Set(['other:tag']);
    const first = playerInPack(tags, true);
    const second = playerInPack(tags, false);
    const a = guideNavigationScreen(manifest);
    const b = guideNavigationScreen(manifest);

    register('first:guide_home', a);
    register('second:guide_home', b);
    register('first:guide_index', guideNavigationScreen(manifest));
    register('second:guide_index', guideNavigationScreen(manifest));
    expect(compiledTitleOf(savedWindow(a, first))).toBe('first:guide_home__window_compact');
    expect(compiledTitleOf(savedWindow(b, second, 'up'))).toBe('second:guide_home__window_up_compact');
    const index = { audience: 'player' as const, back: false };

    await guideWindow('second', () => true).resize(second, index, false);
    expect(savedWindow(a, first)).toBe(a);
    expect([...tags]).toEqual(['other:tag', 'bedrock_core:guide_full']);
    await guideWindow('first', () => true).resize(first, index, true);
    expect(compiledTitleOf(savedWindow(b, playerInPack(tags, false)))).toBe('second:guide_home__window_compact');
    expect([...tags]).toEqual(['other:tag', 'bedrock_core:guide_compact']);
    expect(savedWindow(b, playerInPack())).toBe(b);
  });

  it('presents the entire guide registry in one list and dispatches the last addon', async () => {
    const addons = Array.from({ length: 31 }, (_, index) => {
      const id = 'addon_' + String(index).padStart(2, '0');

      return { id, manifest: { namespace: id, header: { name: 'pack.name' } } };
    });
    const owner = addons[0].id;
    const home = guideNavigationScreen(manifest);
    const { title, snapshot } = compileFormScreen(home, { namespace: owner, name: 'guide_home' });

    registerCompiledScreen(home, { key: owner + ':guide_home', title, snapshot });
    install(owner, addons);
    const tree = buildScreenOnce(home, { kind: 'player', id: player.id, player });
    const [list] = formLists(tree);
    const { entries } = compiledValuesOf(tree, snapshot);

    expect(list.rows).toHaveLength(addons.length);
    expect(entries.slice(-addons.length).map(entry => entry.texture)).toEqual(addons.map(({ id }) => 'textures/' + id + '/pack_icon'));
    const last = entries.at(-1)!;
    expect(last.element).toBe(list.rows.at(-1)!.press);
    const press = last.element.props.onPress;
    expect(typeof press).toBe('function');
    if (typeof press === 'function') { await press({ player }); }
    expect(navigateAsync).toHaveBeenCalledWith('addon_30:guide', player, { resetHistory: true });
  });

  it('renders only guide owners and delegates the selected row to the registered guide', async () => {
    const owner = 'z_owner';
    const home = guideNavigationScreen({ ...manifest, ns: 'content_ns' });

    register('resource_ns:guide_home', home);
    host.find.mockImplementation((id, name) => id === 'no_guide' ? undefined
      : { key: `${id === owner ? 'resource_ns' : 'peer_ui'}:${name}` });
    const addon = (id: string, namespace: string, name: string) => ({ id, manifest: { namespace, header: { name } } });

    install(owner, [addon(owner, 'content_ns', 'Showcase'), addon('no_guide', 'other', 'Other'), addon('a_peer', 'peer', 'pack.name')]);
    const tree = buildScreenOnce(home, { kind: 'player', id: player.id, player });
    const [list] = formLists(tree);
    const { entries, values } = compiledValuesOf(tree);

    expect(list.rows).toHaveLength(2);
    expect(entries.slice(-2).map(entry => entry.texture)).toEqual(['textures/peer/pack_icon', 'textures/content_ns/pack_icon']);
    expect(values.slice(-2)).toEqual([
      { rawtext: [{ text: list.tag + '§3§r' }, { translate: 'peer.pack.name' }] },
      { rawtext: [{ text: '§r' + list.tag + '§4§r' }, { translate: 'Showcase' }] },
    ]);
    expect(list.rows[0].label?.props.fontScaleFactor).toBe(1.5);
    const button = list.rows[0].press;
    const clear = 'textures/ui/ore-styled/button/transparent/background';
    expect(button?.props).toMatchObject({
      background: clear, backgroundHover: 'textures/ui/ore-styled/dropdown/option/background_hover',
      backgroundPressed: 'textures/ui/ore-styled/dropdown/option/background_selected', backgroundLocked: clear,
    });
    const press = button?.props.onPress;
    expect(typeof press).toBe('function');
    if (typeof press === 'function') { await press({ player }); }
    expect(navigateAsync).toHaveBeenCalledWith('peer_ui:guide', player, { resetHistory: true });
  });

  it('uses the displayed order for both the client exit and the destination, preserving the saved size', async () => {
    const owner = 'middle';
    const home = guideNavigationScreen(manifest);
    const addons = ['zulu', owner, 'alpha'].map(id => ({ id, manifest: { namespace: id, header: { name: id } } }));

    register(owner + ':guide_home', home);
    host.find.mockImplementation((id, name) => ({ key: id + ':' + name, parameters: { guideSlide: { type: 'string' } } }));
    host.hasCaller.mockReturnValue(false);
    const open = install(owner, addons);
    const tree = buildScreenOnce(home, { kind: 'player', id: player.id, player });
    const [list] = formLists(tree);
    const { values } = compiledValuesOf(tree);

    expect(values.slice(-3)).toEqual(['§2§r', '§4§r', '§1§r'].map((text, index) => ({
      rawtext: [{ text: (index === 1 ? '§r' : '') + list.tag + text }, { translate: ['alpha', 'middle', 'zulu'][index] }],
    })));
    for (const [index, guideSlide, id] of [[0, 'down', 'alpha'], [1, 'fade', owner], [2, 'up', 'zulu']] as const) {
      const callback = list.rows[index].press?.props.onPress;

      if (typeof callback !== 'function') { throw new Error('Missing sidebar callback'); }

      await callback({ player });
      const transition = { enter: guideSlide };

      expect(navigateAsync).toHaveBeenLastCalledWith(id + ':guide', player, { resetHistory: true, transition });

      for (const compact of [false, true]) {
        const reader = playerInPack(new Set(), compact);

        open(reader, { location: { key: owner + ':guide' }, transition });
        const title = compiledTitleOf(host.renderDestination.mock.lastCall![0]);
        const size = compact ? 'compact' : 'full';

        expect(title).toBe(owner + ':guide_home__window_' + guideSlide + '_' + size);
      }
    }
    open(player, { location: { key: owner + ':guide' } });
    expect(host.renderDestination.mock.lastCall![0]).toBe(home);
  });

  it('keeps deferred registration and cleanup local to each installation of a declaration', () => {
    const scheduled: (() => void)[] = [];
    const firstCleanup: (() => void)[] = [];
    const secondCleanup: (() => void)[] = [];
    const firstRelease = vi.fn();
    const secondRelease = vi.fn();
    const declaration = registerGuides({ commands: false });

    host.register.mockReturnValueOnce(firstRelease).mockReturnValueOnce(secondRelease);
    host.reference.mockImplementation(key => ({ key, title: 'Guide', values: [], targets: [] }));
    vi.spyOn(system, 'run').mockImplementation(run => { scheduled.push(run); return scheduled.length; });
    installDeclaration({ id: 'first_owner', registered: true, provideService: vi.fn() } as unknown as Runtime, declaration, firstCleanup);
    installDeclaration({ id: 'second_owner', registered: true, provideService: vi.fn() } as unknown as Runtime, declaration, secondCleanup);
    scheduled.forEach(run => run());
    expect(host.register.mock.calls.map(([screen]) => screen.key)).toEqual(['first_owner:guide', 'second_owner:guide']);
    stopInstallations(firstCleanup);
    stopInstallations(firstCleanup);
    expect(firstRelease).toHaveBeenCalledTimes(1);
    expect(secondRelease).not.toHaveBeenCalled();
    stopInstallations(secondCleanup);
    expect(secondRelease).toHaveBeenCalledTimes(1);
  });

  it('cancels deferred registration and ignores a retained callback after stop', () => {
    let callback: (() => void) | undefined;

    vi.spyOn(system, 'run').mockImplementation((run) => {
      callback = run;

      return 42;
    });
    const clear = vi.spyOn(system, 'clearRun');
    const declaration = registerGuides({ commands: false });

    installDeclaration({ id: 'stopped-owner', registered: true, provideService: vi.fn() } as unknown as Runtime, declaration, cleanups);
    stopInstallations(cleanups);
    callback?.();
    expect(clear).toHaveBeenCalledWith(42);
    expect(host.register).not.toHaveBeenCalled();
  });

  it('withdraws a registered entry exactly once when stopped', () => {
    const release = vi.fn();
    const scheduled: (() => void)[] = [];

    host.register.mockReturnValue(release);
    host.reference.mockReturnValue({ key: 'withdrawn:guide_home', title: 'Guide', values: [], targets: [] });
    vi.spyOn(system, 'run').mockImplementation((run) => {
      scheduled.push(run);

      return 43;
    });
    const declaration = registerGuides({ commands: false });

    installDeclaration({ id: 'withdrawn', registered: true, provideService: vi.fn() } as unknown as Runtime, declaration, cleanups);
    scheduled.forEach(run => run());
    stopInstallations(cleanups);
    stopInstallations(cleanups);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('selects optional pages at open time and falls back to the shared entry', async () => {
    const shared = guideNavigationScreen(manifest, { back: true });
    const tricks = { ...manifest, edition: 'tricks' };
    const custom = guideNavigationScreen(tricks, { back: true });
    const resized = 'guide_set:edition_tricks_guideback_page_first';

    register('guide_set:guide_home', guideNavigationScreen(manifest));
    register('guide_set:guide_home_back', shared);
    register('guide_set:edition_tricks_guide_home_back', custom);
    register(resized, guideNavigationScreen(tricks, { back: true, entry: { page: 'first' } }));
    const edition = vi.fn().mockReturnValueOnce('tricks').mockReturnValueOnce('missing');
    const open = install('guide_set', [], edition);

    expect(edition).not.toHaveBeenCalled();
    expect(open(player, options)).toBe(true);
    expect(edition).toHaveBeenCalledWith(player);
    expect(host.renderDestination).toHaveBeenLastCalledWith(custom, player, options.location, { debug: true });
    await guideWindow('guide_set', () => true).resize(player, { audience: 'player', back: true, page: 'first', edition: 'tricks' }, false);
    expect(host.renderDestination).toHaveBeenLastCalledWith(expect.any(Function), player, { key: resized });
    expect(open(player, options)).toBe(true);
    expect(host.renderDestination).toHaveBeenLastCalledWith(shared, player, options.location, { debug: true });
  });

  it('renders a resident component under its logical guide location', () => {
    const entry = guideNavigationScreen(manifest, { back: true });

    register('runtime-host:guide_home_back', entry);
    register('runtime-host:guide_home', guideNavigationScreen(manifest));
    const open = install('runtime-host');

    expect(open(player, options)).toBe(true);
    expect(host.renderDestination).toHaveBeenCalledWith(entry, player, options.location, { debug: true });
    expect(host.present).not.toHaveBeenCalled();
  });

  it('restores the confirmed navigator through the same compiled entry', () => {
    const selected = guideNavigationScreen(manifest, { back: true, entry: { page: 'second' } });

    register('runtime-host:guide_home', guideNavigationScreen(manifest));
    const entry = guideNavigationScreen(manifest, { back: true });

    register('runtime-host:guide_home_back', entry);
    register('runtime-host:guide_second', selected);
    const open = install('runtime-host');
    const location = { key: 'runtime-host:guide', navigatorStates: { [confirmed.key]: confirmed } };

    expect(open(player, { location })).toBe(true);
    expect(host.renderDestination).toHaveBeenCalledWith(entry, player, location, { debug: undefined });
  });

  it('keeps the static-reference entry available for packs using page screens', () => {
    host.reference.mockImplementation(key => ['reference-host:guide_home', 'reference-host:guide_home_back'].includes(key) ? { key, title: key, values: [], targets: [] } : undefined);
    const open = install('reference-host');

    expect(open(player, { location: { key: 'reference-host:guide' } })).toBe(true);
    expect(host.present).toHaveBeenCalledWith(expect.any(Function), 'reference-host:guide_home_back', player);
    expect(host.renderDestination).not.toHaveBeenCalled();
  });

  it('preserves route history and public parameters when returning to the host', () => {
    const selected = guideNavigationScreen(manifest, { back: true, entry: { page: 'second' } });

    register('runtime-host:guide_home', guideNavigationScreen(manifest));
    const entry = guideNavigationScreen(manifest, { back: true });

    register('runtime-host:guide_home_back', entry);
    register('runtime-host:guide_second', selected);
    const open = install('runtime-host');
    const location = { key: 'runtime-host:guide', params: { source: 'menu' }, navigatorStates: { [confirmed.key]: confirmed } };

    expect(open(player, { location })).toBe(true);
    expect(host.renderDestination).toHaveBeenCalledWith(entry, player, location, { debug: undefined });
    expect(location.navigatorStates[confirmed.key].routes.map(route => route.name)).toEqual(['page:first', 'page:second']);
  });
});
