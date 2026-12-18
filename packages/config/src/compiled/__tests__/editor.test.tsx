/** @jsxImportSource @bedrock-core/ui-runtime */
import { world, type Player } from '@minecraft/server';
import type { Runtime } from '@bedrock-core/server-runtime';
import type { JSX } from '@bedrock-core/ui-runtime';
import { navigateAsync } from '@bedrock-core/navigation';
import type { ScreenLocation } from '@bedrock-core/navigation/runtime';
import type { ConfigWindowProps } from '../layout';
import type { ItemsListModel } from '../items.screen';
import type { MenuListModel, PlayerRootModel } from '../menu.screen';
import type { PickerModel } from '../picker.screen';
import type { ConfirmModel } from '../confirm.screen';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configScreens, registerConfigScreens, type LeafModel } from '../shaped';
import { presentListEditor, presentPlayerRoot, presentScopePicker, presentSectionList, presentEntityRoster, presentShapedEditor, trailOf } from '../configHost';

const fixture = vi.hoisted(() => ({ playerFields: {} as Record<string, unknown>, rank: 'addon:a.b', choices: [] as string[], ids: ['addon:a.b', 'addon:b'], items: [] as string[], render: vi.fn(), patch: vi.fn(), renderDestination: vi.fn(), backAvailable: false, location: undefined as ScreenLocation | undefined }));
vi.mock('@bedrock-core/navigation/core', () => ({
  navigation: () => ({ screens: { find: (id: string, app: string) => app === 'config' && id !== 'server-only' ? { key: id + ':config' } : undefined } }),
}));
vi.mock('@bedrock-core/navigation', async original => ({
  ...await original<object>(),
  navigateAsync: vi.fn(),
}));
vi.mock('@bedrock-core/navigation/runtime', async (original) => ({
  ...await original<object>(),
  currentLocation: () => fixture.location,
  hasBackDestination: () => fixture.backAvailable,
  renderDestination: (root: JSX.Element, player: Player, location: ScreenLocation, options?: unknown) => {
    fixture.renderDestination(root, player, location);
    fixture.render(root, player, options);
  },
}));
vi.mock('@bedrock-core/ui-runtime', async (original) => ({
  ...await original<object>(),
  render: fixture.render,
  waitForTransition: async () => true,
  compiledTitleOf: () => 'compiled-config-test',
}));
const collections = {
  rates: { type: 'collection', label: 'Rates', source: 'rows', row: { type: 'number', label: 'Tax', default: 3 } },
  trading: {
    type: 'collection', label: 'Trading', source: 'rows',
    row: {
      fees: { tax: { type: 'number', label: 'Tax', default: 3 } },
      exclusions: { type: 'list', label: 'Exclusions', default: ['stone'] },
      currency: { type: 'select', label: 'Currency', options: { source: 'rows' }, default: 'addon:a.b' },
    },
  },
} as const;

vi.mock('../../server', async (original) => ({
  ...await original<object>(),
  configOf: () => ({ local: {
    sources: { rows: () => fixture.ids },
    world: { schema: {
      ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['section' + i + '.enabled', { type: 'boolean', default: true, label: 'Enabled' }])),
      'group.rates': collections.rates,
      'group.trading': collections.trading,
      'group.rules': { type: 'collection', label: 'Rules', source: 'rows', row: { enabled: { type: 'toggle', default: true, label: 'Enabled' } } },
      'group.rank': { type: 'select', label: 'Starting rank', source: 'rows', default: 'addon:a.b' },
      'group.choices': { type: 'multiselect', label: 'Choices', source: 'rows', default: [] },
      'group.name': { type: 'string', default: '', label: 'Name', maxLength: 3 },
      'group.enabled': { type: 'boolean', default: true, label: 'Enabled' },
      'group.items': { type: 'list', default: [], label: 'Banned Items', suggestions: { source: 'rows' } },
    }, get: () => ({ group: { name: 'old', enabled: true, items: fixture.items, rank: fixture.rank, choices: fixture.choices } }), patch: fixture.patch },
    player: { schema: fixture.playerFields, get: () => ({ tips: true }) }, groups: { world: {}, player: {} },
  } }),
}));

registerConfigScreens(configScreens({ player: { tips: { type: 'toggle', default: true, label: 'Show tips' } }, world: { group: {
  ...collections,
  items: { type: 'list', default: [], label: 'Banned Items', suggestions: { source: 'rows' } },
  rules: { type: 'collection', label: 'Rules', source: 'rows', row: { enabled: { type: 'toggle', default: true, label: 'Enabled' } } },
  name: { type: 'string', default: '', label: 'Name', maxLength: 3 },
  enabled: { type: 'boolean', default: true, label: 'Enabled' },
} } }));
const configOwner = (id: string): Runtime => ({ id, registry: { get: () => undefined, all: () => ['shop', 'server-only', 'config-test'].map(id => ({ id, manifest: { namespace: id } })) } } as unknown as Runtime);
const core = configOwner('config-test');
const target = { addonId: 'config-test', scope: 'world' as const, path: 'group', trail: ['Config'] };
const player = { id: 'viewer', playerPermissionLevel: 2, hasTag: () => false } as unknown as Player;
const shown = (): LeafModel => (fixture.render.mock.lastCall![0] as JSX.Element).props.model as LeafModel;

beforeEach(() => {
  fixture.ids = ['addon:a.b', 'addon:b'];
  fixture.items = [];
  fixture.playerFields = { tips: { type: 'boolean', default: true, label: 'Show tips' } };
  fixture.rank = 'addon:a.b';
  fixture.choices = [];
  fixture.render.mockClear();
  fixture.patch.mockClear();
  fixture.renderDestination.mockClear();
  fixture.backAvailable = false;
  fixture.location = undefined;
  Object.assign(player, { playerPermissionLevel: 2 });
});

describe('Personal Config root', () => {
  const root = (): PlayerRootModel => (fixture.render.mock.lastCall![0] as JSX.Element).props.model as PlayerRootModel;

  it('keeps the sidebar and opens flat settings with one button', async () => {
    Object.assign(player, { playerPermissionLevel: 1 });
    const level = vi.fn();

    presentPlayerRoot(core, player, { level, list: vi.fn(), back: vi.fn() });
    expect(root().addons?.map(item => item.id)).toEqual(['config-test', 'shop']);
    expect(root().canGoBack).toBe(false);
    expect(root().rows.map(row => row.title)).toEqual([{ translate: expect.stringMatching(/mySettings$/) }]);
    await root().onRow?.(0, { player });
    await shown().onCancel?.();
    expect(level).toHaveBeenCalledWith(expect.objectContaining({ scope: 'player', entityId: player.id, path: '' }), '$fields');
  });

  it('shows groups, lists and General on the first page and keeps the sidebar on later pages', async () => {
    Object.assign(player, { playerPermissionLevel: 1 });
    fixture.backAvailable = true;
    Object.assign(fixture.playerFields, {
      'alerts.enabled': { type: 'boolean', default: true, label: 'Enabled' },
      ...Object.fromEntries(Array.from({ length: 11 }, (_, i) => ['list' + i, { type: 'list', label: 'List ' + i, default: [] }])),
    });
    const level = vi.fn();
    const list = vi.fn();

    presentPlayerRoot(core, player, { level, list, back: vi.fn() });
    expect(root().canGoBack).toBe(true);
    expect(root().rows.slice(0, 3).map(row => row.title)).toEqual([
      { translate: expect.stringMatching(/general$/) }, { translate: 'Alerts' }, { translate: 'List 0' },
    ]);
    await root().onRow?.(1, { player });
    expect(level).toHaveBeenCalledWith(expect.objectContaining({ scope: 'player', entityId: player.id, path: 'alerts' }));
    await root().onPage?.(2, { player });
    expect(root().addons).toHaveLength(2);
    expect(root().page).toBe(2);
    await root().onRow?.(0, { player });
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ scope: 'player', entityId: player.id, key: 'list10' }));
  });

  it('keeps other addons reachable when there are no personal settings', () => {
    fixture.playerFields = {};
    presentPlayerRoot(core, player, { level: vi.fn(), list: vi.fn(), back: vi.fn() });
    expect(root().rows).toEqual([]);
    expect(root().addons).toHaveLength(2);
  });
});

describe('Config scope picker', () => {
  it('remembers the window size across owners and resizes on the selected section', async () => {
    const tags = new Set<string>();
    const viewer = {
      ...player, hasTag: (key: string) => tags.has(key), addTag: (key: string) => tags.add(key), removeTag: (key: string) => tags.delete(key),
    } as unknown as Player;
    const show = (owner: Runtime): void => presentScopePicker(owner, viewer, owner.id, { scope: vi.fn(), back: vi.fn() });
    const resize = (): ConfigWindowProps['onResize'] => (fixture.render.mock.lastCall![0] as JSX.Element).props.onResize as ConfigWindowProps['onResize'];
    fixture.location = { key: 'config-test:config', params: { scope: 'world', path: '' } };
    presentSectionList(core, viewer, { ...target, path: '' }, { level: vi.fn(), list: vi.fn(), back: vi.fn() }, { location: fixture.location });
    const section = fixture.render.mock.lastCall![0] as JSX.Element;

    expect(fixture.render.mock.lastCall?.[2]).toEqual({ transition: { size: 'full' } });
    await resize()?.(true);
    expect(fixture.renderDestination.mock.lastCall?.[2]).toEqual(fixture.location);
    expect(fixture.render.mock.lastCall?.[0]).toBe(section);
    expect(fixture.render.mock.lastCall?.[2]).toEqual({ transition: { size: 'compact', enter: 'resize' } });
    show(configOwner('shop'));
    expect(fixture.render.mock.lastCall?.[2]).toEqual({ transition: { size: 'compact' } });
    fixture.location = undefined;
    await resize()?.(false);
    expect(fixture.render.mock.lastCall?.[2]).toEqual({ transition: { size: 'full', enter: 'resize' } });
    show(core);
    expect(fixture.render.mock.lastCall?.[2]).toEqual({ transition: { size: 'full' } });
  });

  it('opens the selected player by ID and uses the name on the roster and editor trail', async () => {
    const targetPlayer = { id: 'target', name: 'Alex' } as Player;
    const online = vi.spyOn(world, 'getAllPlayers').mockReturnValue([targetPlayer]);
    const entity = vi.fn();

    try {
      presentEntityRoster(core, player, { addonId: core.id, scope: 'player' }, { entity, back: vi.fn() });
      const roster = (fixture.render.mock.lastCall![0] as JSX.Element).props.model as MenuListModel;

      expect(roster.rows[0].title).toBe('Alex');
      await roster.onRow?.(0, { player });
      expect(entity).toHaveBeenCalledWith(core.id, 'player', 'target');
      expect(trailOf(core, { addonId: core.id, scope: 'player', entityId: 'target' }).at(-1)).toBe('Alex');
    } finally {
      online.mockRestore();
    }
  });

  it('restores the parent page containing the previous section', () => {
    const level = vi.fn();

    presentSectionList(core, player, { ...target, path: '' }, { level, list: vi.fn(), back: vi.fn() }, { focus: 'group', enter: 'back' });
    const model = (fixture.render.mock.lastCall![0] as JSX.Element).props.model as MenuListModel;

    expect(model.page).toBe(2);
    model.onRow?.(0, { player });
    expect(level).toHaveBeenCalledWith(expect.objectContaining({ path: 'group' }));
  });

  it('uses the standard picker and filters inaccessible scopes', async () => {
    const scope = vi.fn();
    const picker = (): PickerModel => fixture.render.mock.lastCall![0].props.model;

    presentScopePicker(core, player, core.id, { scope, back: vi.fn() });
    expect(picker().scopes).toEqual(['world', 'player']);
    await picker().onScope?.('world', { player });
    expect(scope).toHaveBeenLastCalledWith(core.id, 'world');

    Object.assign(player, { playerPermissionLevel: 0 });
    presentScopePicker(core, player, core.id, { scope, back: vi.fn() });
    expect(picker().scopes).toEqual(['player']);
  });

  it('offers Back on the picker when another screen opened Config', () => {
    const leave = vi.fn();

    fixture.backAvailable = true;
    presentScopePicker(core, player, core.id, { scope: vi.fn(), back: leave });
    const picker = (fixture.render.mock.lastCall![0] as JSX.Element).props.model as PickerModel;

    expect(picker.canGoBack).toBe(true);
    picker.onBack?.({ player });
    expect(leave).toHaveBeenCalledOnce();
  });

  it('lists only Config screens and opens a different addon at its root', async () => {
    presentScopePicker(core, player, core.id, { scope: vi.fn(), back: vi.fn() });
    const picker = (fixture.render.mock.lastCall![0] as JSX.Element).props.model as PickerModel;

    expect(picker.canGoBack).toBe(false);
    expect(picker.addons?.map(({ id, icon }) => [id, icon])).toEqual([
      ['config-test', 'textures/config-test/pack_icon'],
      ['shop', 'textures/shop/pack_icon'],
    ]);
    await picker.onAddon?.('shop', { player });
    expect(navigateAsync).toHaveBeenCalledWith('shop:config', player, { resetHistory: true, transition: { enter: 'up' } });
    expect(picker.addons?.map(row => row.transition)).toEqual(['fade', 'up']);
    expect(picker.addons?.map(row => row.selected)).toEqual([true, false]);
    const shop = configOwner('shop');

    presentScopePicker(shop, player, shop.id, { scope: vi.fn(), back: vi.fn() });
    const second = (fixture.render.mock.lastCall![0] as JSX.Element).props.model as PickerModel;

    expect(second.addons?.map(row => row.transition)).toEqual(['down', 'fade']);
    expect(second.addons?.map(row => row.selected)).toEqual([false, true]);
    await picker.onAddon?.('server-only', { player });
    expect(navigateAsync).toHaveBeenCalledTimes(1);
  });
});

describe('Config editor submission', () => {
  it('keeps list-setting trails so Back retains the parent scope and section', () => {
    const parent = trailOf(core, { addonId: core.id, scope: 'world', path: 'group' });
    const list = trailOf(core, { addonId: core.id, scope: 'world', path: 'group.items' });

    expect(list).toEqual([...parent, { translate: 'Banned Items' }]);
    expect(list.slice(0, -1)).toEqual(parent);
  });

  it('keeps all edits and reports the affected field without partially saving a rejected form', () => {
    const back = vi.fn();

    expect(presentShapedEditor(core, player, target, { group: { name: 'old', enabled: true } }, back)).toBe(true);
    shown().onSubmit?.({ 'group.name': 'too long', 'group.enabled': false });

    expect(fixture.patch).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
    expect(shown().values).toEqual({ group: { name: 'too long', enabled: false } });
    expect(shown().errors?.['group.name']).toBe('Use at most 3 characters.');
    shown().onSubmit?.({ 'group.name': 'new', 'group.enabled': false });
    expect(fixture.patch).toHaveBeenCalledExactlyOnceWith({ group: { name: 'new', enabled: false } });
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('returns the pending parent navigation from both editor actions', () => {
    const parent = Promise.resolve();
    const back = vi.fn(() => parent);

    presentShapedEditor(core, player, target, { group: { name: 'old', enabled: true } }, back);
    expect(shown().onCancel?.()).toBe(parent);
    expect(shown().onSubmit?.({ 'group.name': 'new', 'group.enabled': true })).toBe(parent);
  });

  it('restores the confirmed menu location across a reset confirmation', async () => {
    const opening: ScreenLocation = { key: 'config-test:config', params: { scope: 'world', path: '' } };
    const confirmed: ScreenLocation = { key: 'config-test:config', params: { scope: 'world', path: '' }, navigatorStates: {} };

    fixture.location = confirmed;
    presentScopePicker(core, player, core.id, { scope: vi.fn(), back: vi.fn() }, { location: opening });
    const picker = (fixture.render.mock.lastCall![0] as JSX.Element).props.model as PickerModel;

    await picker.onReset?.({ player });
    const confirmation = (fixture.render.mock.lastCall![0] as JSX.Element).props.model as ConfirmModel;

    fixture.location = { key: 'config-test:confirm_reset' };
    await confirmation.onCancel?.();
    expect(fixture.renderDestination.mock.lastCall?.[2]).toEqual(confirmed);
  });

  it('refuses a response submitted after the viewer loses operator permission', () => {
    const back = vi.fn();

    presentShapedEditor(core, player, target, { group: { name: 'old', enabled: true } }, back);
    Object.assign(player, { playerPermissionLevel: 0 });
    shown().onSubmit?.({ 'group.name': 'new', 'group.enabled': false });
    expect(fixture.patch).not.toHaveBeenCalled();
    expect(back).toHaveBeenCalledTimes(1);
  });
});

describe('Live entries', () => {
  const viewer = { ...player, sendMessage: vi.fn() } as unknown as Player;
  beforeEach(() => { vi.mocked(viewer.sendMessage).mockClear(); });

  const open = (key: string): MenuListModel => {
    presentListEditor(core, viewer, { ...target, key }, { group: { items: fixture.items } },
      { level: vi.fn(), back: vi.fn(), list: vi.fn() });
    return fixture.render.mock.lastCall![0].props.model;
  };

  it('edits a single field without adding a field name to the stored row', async () => {
    await open('group.rates').onRow?.(0, { player: viewer });
    expect(shown().values).toEqual({ value: 3 });
    await shown().onSubmit?.({ value: 7 });
    expect(fixture.patch).toHaveBeenCalledWith({ group: { rates: { 'addon:a.b': 7 } } });
  });

  it('opens nested sections and edits lists and runtime choices for the selected ID', async () => {
    const menu = (): MenuListModel => fixture.render.mock.lastCall![0].props.model;

    await open('group.trading').onRow?.(0, { player: viewer });
    expect(menu().rows).toHaveLength(3);
    await menu().onRow?.(0, { player: viewer });
    await shown().onSubmit?.({ 'fees.tax': 4 });
    expect(fixture.patch).toHaveBeenCalledWith({ group: { trading: { 'addon:a.b': { fees: { tax: 4 } } } } });
    await menu().onRow?.(1, { player: viewer });
    const list: ItemsListModel = fixture.render.mock.lastCall![0].props.model;

    await list.onRemove?.(0, { player: viewer });
    expect(fixture.patch).toHaveBeenCalledWith({ group: { trading: { 'addon:a.b': { exclusions: [] } } } });
    await list.onBack?.({ player: viewer });
    await menu().onRow?.(2, { player: viewer });
    await menu().onRow?.(1, { player: viewer });
    expect(fixture.patch).toHaveBeenCalledWith({ group: { trading: { 'addon:a.b': { currency: 'addon:b' } } } });
  });

  it('saves the original row ID and excludes fields outside the template', async () => {
    const menu = open('group.rules');

    fixture.ids.reverse();
    await menu.onRow?.(0, { player: viewer });
    expect(shown().values).toEqual({ enabled: true });
    await shown().onSubmit?.({ enabled: false, other: true });
    expect(fixture.patch).toHaveBeenCalledWith({ group: { rules: { 'addon:a.b': { enabled: false } } } });
  });

  it('rechecks source membership on Save', async () => {
    await open('group.rules').onRow?.(0, { player: viewer });
    fixture.ids.shift();
    await shown().onSubmit?.({ enabled: false });
    expect(fixture.patch).not.toHaveBeenCalled();
    expect(viewer.sendMessage).toHaveBeenCalled();
  });

  it('keeps the single choice open and moves the lock and highlight to the saved ID', async () => {
    const menu = open('group.rank');

    expect(menu.choice).toBe('single');
    expect(menu.rows.map(row => row.selected)).toEqual([true, false]);
    await menu.onRow?.(0, { player: viewer });
    expect(fixture.patch).not.toHaveBeenCalled();
    fixture.patch.mockImplementationOnce(({ group }: { group: { rank: string } }) => {
      fixture.rank = group.rank;
    });
    await menu.onRow?.(1, { player: viewer });
    expect(fixture.rank).toBe('addon:b');
    const refreshed: MenuListModel = fixture.render.mock.lastCall![0].props.model;

    expect(refreshed.rows.map(row => row.selected)).toEqual([false, true]);
    await refreshed.onRow?.(1, { player: viewer });
    expect(fixture.patch).toHaveBeenCalledOnce();
  });

  it('allows every multiselect option to be checked and individually unchecked', async () => {
    fixture.choices = ['addon:a.b'];
    fixture.patch.mockImplementation(({ group }: { group: { choices: string[] } }) => {
      fixture.choices = group.choices;
    });
    try {
      const menu = open('group.choices');

      expect(menu.choice).toBe('multiple');
      await menu.onRow?.(1, { player: viewer });
      const refreshed: MenuListModel = fixture.render.mock.lastCall![0].props.model;

      expect(refreshed.rows.map(row => row.selected)).toEqual([true, true]);
      await refreshed.onRow?.(0, { player: viewer });
      expect(fixture.choices).toEqual(['addon:b']);
    } finally {
      fixture.patch.mockReset();
    }
  });

  it('writes generated choices by ID', async () => {
    const menu = open('group.choices');

    fixture.ids.reverse();
    await menu.onRow?.(1, { player: viewer });
    expect(fixture.patch).toHaveBeenCalledWith({ group: { choices: ['addon:b'] } });
  });

  it('offers unused suggestions and accepts a manually entered ID outside the source', async () => {
    fixture.items = ['addon:a.b'];
    const suggestions = async (): Promise<MenuListModel> => {
      open('group.items');
      const list: ItemsListModel = fixture.render.mock.lastCall![0].props.model;

      await list.onAdd?.({ player: viewer });

      return fixture.render.mock.lastCall![0].props.model;
    };

    const menu = await suggestions();

    expect(menu.rows.slice(1).map(row => row.title)).toEqual(['addon:b']);
    await menu.onRow?.(1, { player: viewer });
    expect(fixture.patch).toHaveBeenLastCalledWith({ group: { items: ['addon:a.b', 'addon:b'] } });
    await (await suggestions()).onRow?.(0, { player: viewer });
    await shown().onSubmit?.({ item: 'custom:ore' });
    expect(fixture.patch).toHaveBeenLastCalledWith({ group: { items: ['addon:a.b', 'custom:ore'] } });
  });

  it('rejects a stale list edit when the stored order changes', async () => {
    fixture.items = ['A', 'B'];
    open('group.items');
    const list: ItemsListModel = fixture.render.mock.lastCall![0].props.model;

    fixture.items = ['B', 'A'];
    await list.onRemove?.(0, { player: viewer });
    expect(fixture.patch).not.toHaveBeenCalled();
    expect(viewer.sendMessage).toHaveBeenCalled();
  });

  it('moves an entry across a page boundary and follows it', async () => {
    fixture.items = Array.from({ length: 13 }, (_, i) => String(i + 1));
    open('group.items');
    const list = (): ItemsListModel => (fixture.render.mock.lastCall![0] as JSX.Element).props.model as ItemsListModel;

    await list().onMove?.(11, 1);
    expect(fixture.patch).toHaveBeenCalledWith({ group: { items: [...fixture.items.slice(0, 11), '13', '12'] } });
    expect(list().page).toBe(2);
  });
});
