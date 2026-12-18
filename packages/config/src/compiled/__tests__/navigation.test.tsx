/** @jsxImportSource @bedrock-core/ui-runtime */
import { trailText } from '@bedrock-core/ore-styled';
import { compileFormScreen } from '@bedrock-core/ui-compiler/compiler';
import { endRender, registerCompiledScreen, render, type FunctionComponent } from '@bedrock-core/ui-runtime';
import { FORM_FLAG_OFF, FORM_FLAG_ON } from '@bedrock-core/ui-runtime/compile';
import { __lastActionForm, __lastModalForm, __pendingShowCount, __resetFormMocks, __resolveShow, __setDeferredShows } from '@bedrock-core/ui-runtime/test/server-ui';
import type { Player } from '@minecraft/server';
import { describe, expect, it, vi } from 'vitest';
import { ScopePicker, type PickerModel } from '../picker.screen';
import { ChoiceList, MENU_ROWS, MenuList, PlayerRoot, SectionList, type MenuListModel, type PlayerRootModel } from '../menu.screen';
import { configScreens, shapedElement } from '../shaped';
import { ItemsList, LIST_ROWS, type ItemsListModel } from '../items.screen';

function viewer(id: string): Player {
  return { id, inputPermissions: {
    isPermissionCategoryEnabled: () => true, setPermissionCategory: vi.fn(),
  } } as unknown as Player;
}

describe('Config screen presentations', { timeout: 45000 }, () => {
  it('carries picker visibility separately from the available scopes', async () => {
    let model: PickerModel | undefined;
    const Screen: FunctionComponent = () => <ScopePicker model={model} />;
    const compiled = compileFormScreen(Screen, { namespace: 'config_scopes', name: 'picker' });
    const back = compiled.entries.find(entry => entry.carrier === 'bool' && entry.element.props.testName === 'Back');

    expect(back).toBeDefined();
    registerCompiledScreen(Screen, { key: 'config_scopes:picker', title: compiled.title, snapshot: compiled.snapshot });
    for (const canGoBack of [false, true]) {
      const player = viewer('config-picker-' + String(canGoBack));

      model = { trail: 'Config', scopes: canGoBack ? ['world'] : ['world', 'player'], canGoBack };
      __resetFormMocks();
      __setDeferredShows(true);
      try {
        render(<Screen />, player, { debug: true });
        await vi.waitFor(() => expect(__lastActionForm()?.buttons).toHaveLength(compiled.entries.length));
        expect(__lastActionForm()?.buttons[back!.entry]).toBe(canGoBack ? FORM_FLAG_ON : FORM_FLAG_OFF);
        expect(__lastActionForm()?.buttons).toContain('Config');
      } finally {
        endRender(player);
        __resetFormMocks();
      }
    }
  });

  it.each([['roster', MenuList], ['section', SectionList]] as const)('carries live %s labels and resizes the active menu', async (name, Menu) => {
    const onResize = vi.fn();
    const model: MenuListModel = {
      trail: 'Shop', rows: [{ title: 'Alex', subtitle: 'A new label' }], empty: '', page: 1, pages: 1,
    };
    const Screen: FunctionComponent = props => <Menu transitionSize={props.transitionSize} model={model} onResize={onResize} />;
    const compiled = compileFormScreen(Menu, { namespace: 'config_resize', name });
    const resize = compiled.entries.find(entry => entry.role === 'button' && entry.element.props.testName === 'Resize config');
    const player = viewer('config-' + name);

    expect(compiled.snapshot.transitions?.arrivals).toContain('back');
    expect(compiled.snapshot.transitions?.actions).toContain('forward');
    registerCompiledScreen(Screen, { key: 'config_resize:' + name, title: compiled.title, snapshot: compiled.snapshot });
    for (const size of ['full', 'compact']) {
      __resetFormMocks();
      __setDeferredShows(true);
      try {
        render(<Screen />, player, { transition: { size, enter: 'back' }, debug: true });
        await vi.waitFor(() => expect(__lastActionForm()?.buttons).toHaveLength(compiled.entries.length));
        expect(__lastActionForm()?.buttons).toContain('Alex');
        if (name === 'section') { expect(__lastActionForm()?.buttons).toContain('A new label'); }
        __resolveShow({ canceled: false, selection: resize!.entry });
        await vi.waitFor(() => expect(onResize).toHaveBeenLastCalledWith(size === 'full'));
      } finally {
        endRender(player);
        __resetFormMocks();
      }
    }
  });

  it('switches indicators on a shared choice screen and locks only the active radio', async () => {
    const compiled = compileFormScreen(ChoiceList, { namespace: 'config_choices', name: 'options' });
    const presses = compiled.entries.filter(entry => entry.role === 'button' && entry.element.props.__transition === 'fade');

    expect(presses).toHaveLength(MENU_ROWS);
    expect(compiled.snapshot.transitions?.arrivals).toContain('fade');
    expect(JSON.stringify(compiled.document)).toContain('dropdown/option/background_selected');
    registerCompiledScreen(ChoiceList, { key: 'config_choices:options', title: compiled.title, snapshot: compiled.snapshot });

    for (const choice of ['single', 'multiple'] as const) {
      const player = viewer('config-' + choice);
      const onRow = vi.fn();
      const model: MenuListModel = {
        trail: 'Options', rows: [{ title: 'Admin', selected: true }, { title: 'Member', selected: false }],
        empty: '', page: 1, pages: 1, choice, onRow,
      };

      __resetFormMocks();
      __setDeferredShows(true);
      try {
        render(<ChoiceList model={model} />, player, { transition: { enter: 'fade' }, debug: true });
        const icons = choice === 'single' ? ['radio/selected', 'radio/unselected'] : ['checkbox/checked', 'checkbox/unchecked'];

        await vi.waitFor(() => expect(__lastActionForm()?.buttons).toHaveLength(compiled.entries.length));
        const buttons = __lastActionForm()!.buttons;

        expect(buttons).toEqual(expect.arrayContaining(['Admin', 'Member', ...icons.map(icon => 'textures/ui/ore-styled/' + icon)]));
        expect(buttons[presses[1].entry]).not.toBe(FORM_FLAG_OFF);
        expect(buttons[presses[0].entry] === FORM_FLAG_OFF).toBe(choice === 'single');
        const index = choice === 'single' ? 1 : 0;

        __resolveShow({ canceled: false, selection: presses[index].entry });
        await vi.waitFor(() => expect(onRow).toHaveBeenCalledWith(index, expect.objectContaining({ player })));
      } finally {
        endRender(player);
        __resetFormMocks();
      }
    }
  });

  it('routes each item action in Edit, Delete, Up, Down order', async () => {
    const compiled = compileFormScreen(ItemsList, { namespace: 'config_items', name: 'order' });
    const presses = compiled.entries.filter(entry => entry.role === 'button');
    const start = presses.findIndex(entry => entry.element.props.__transition === 'forward');
    const action = vi.fn();
    const model: ItemsListModel = {
      trail: 'Ranks', rows: [{ title: 'A' }, { title: 'B' }, { title: 'C' }], empty: '', canAdd: true, page: 1, pages: 1,
      onEdit: index => action('edit', index), onRemove: index => action('delete', index),
      onMove: (index, direction) => action(direction < 0 ? 'up' : 'down', index),
    };
    const Screen: FunctionComponent = () => <ItemsList model={model} />;

    const faces = JSON.stringify(compiled.faces);

    expect(faces).toContain('textures/ui/up_arrow');
    expect(faces).toContain('textures/ui/down_arrow');
    expect(faces).toContain('button/contrast/background');
    expect(start).toBeGreaterThanOrEqual(0);
    registerCompiledScreen(Screen, { key: 'config_items:order', title: compiled.title, snapshot: compiled.snapshot });
    for (const [offset, expected] of ['edit', 'delete', 'up', 'down'].entries()) {
      const player = viewer('order-' + expected);

      __resetFormMocks();
      __setDeferredShows(true);
      try {
        render(<Screen />, player, { debug: true });
        await vi.waitFor(() => expect(__lastActionForm()?.buttons).toHaveLength(compiled.entries.length));
        const values = __lastActionForm()!.buttons;

        expect(values[presses[start + 2].entry]).toBe(FORM_FLAG_OFF);
        expect(values[presses[start + 11].entry]).toBe(FORM_FLAG_OFF);
        __resolveShow({ canceled: false, selection: presses[start + 4 + offset].entry });
        await vi.waitFor(() => expect(action).toHaveBeenLastCalledWith(expected, 1));
      } finally {
        endRender(player);
        __resetFormMocks();
      }
    }
  });

  it('reserves the available row width for item IDs even when the baked list is empty', async () => {
    const compiled = compileFormScreen(ItemsList, { namespace: 'config_items', name: 'items' });
    const list = compiled.document.list_1;
    const player = viewer('config-list');
    const model: ItemsListModel = {
      trail: 'Banned Items', rows: [{ title: 'minecraft:iron_ingot' }], empty: 'Empty', canAdd: true, page: 1, pages: 1,
    };

    const slots: number[] = [];
    function checkLabels(node: typeof list): void {
      if (typeof node !== 'object' || !('controls' in node)) { return; }
      for (const entry of node.controls ?? []) {
        for (const [name, child] of Object.entries(entry)) {
          if (name.includes('.text_carrier_') && typeof child.collection_index === 'number') {
            expect(node).toMatchObject({ collection_name: 'form_buttons', size: ['100% - 6px', 10] });
            slots.push(child.collection_index);
          }
          checkLabels(child);
        }
      }
    }

    checkLabels(list);
    expect(slots).toHaveLength(LIST_ROWS);
    const [slot] = slots;

    registerCompiledScreen(ItemsList, { key: 'config_items:items', title: compiled.title, snapshot: compiled.snapshot });
    __resetFormMocks();
    __setDeferredShows(true);
    try {
      render(<ItemsList model={model} />, player, { debug: true });
      await vi.waitFor(() => expect(__lastActionForm()?.buttons[slot]).toBe('minecraft:iron_ingot'));
    } finally {
      endRender(player);
      __resetFormMocks();
    }
  });

  it('compiles named choices and one reusable editor for each collection', async () => {
    const screens = configScreens({ world: {
      intro: { type: 'label', text: 'About currencies' },
      coin: { type: 'select', label: 'Coin', options: ['iron', 'copper', 'silver', { name: 'gold', text: 'Gold ingot' }], default: 'gold' },
      rules: { type: 'collection', label: 'Rules', source: 'dimensions',
        row: { allowed: { type: 'toggle', default: true, label: 'Allowed' } } },
    } });
    const Screen = screens.config_world;
    const player = viewer('config-named');
    const compiled = compileFormScreen(Screen, { namespace: 'config_choices', name: 'with_label' });

    expect(Object.keys(screens)).toEqual(['config_world', 'config_world_rules_item']);
    expect(JSON.stringify(compiled)).toContain('Gold ingot');
    registerCompiledScreen(Screen, { key: 'config_choices:with_label', title: compiled.title, snapshot: compiled.snapshot });
    __resetFormMocks();
    __setDeferredShows(true);
    try {
      render(shapedElement(Screen, { trail: 'World', values: { coin: 'gold' } }), player);
      await vi.waitFor(() => expect(__lastModalForm()?.rows.some(row => row.kind === 'dropdown')).toBe(true));
    } finally {
      endRender(player);
      __resetFormMocks();
    }
  });

  it('sends the player breadcrumb to the native editor at the selected size', async () => {
    const Screen = configScreens({ player: { tips: { type: 'boolean', label: 'Show tips', default: true } } }).config_player;
    const compiled = compileFormScreen(Screen, { namespace: 'config_editor', name: 'player' });
    const player = viewer('config-editor');

    registerCompiledScreen(Screen, { key: 'config_editor:player', title: compiled.title, snapshot: compiled.snapshot });
    __resetFormMocks();
    __setDeferredShows(true);
    try {
      render(shapedElement(Screen, { trail: trailText(['Showcase', 'Player', 'Alex'], undefined), values: { tips: true } }), player, { transition: { size: 'compact' }, debug: true });
      await vi.waitFor(() => expect(__lastModalForm()?.titleText).toContain('__window_compact'));
      expect(JSON.stringify(__lastModalForm()?.rows)).toContain('Alex');
    } finally {
      endRender(player);
      __resetFormMocks();
    }
  });

  it.each([false, true])('sends an explicit visibility flag for the editor message (error = %s)', async invalid => {
    const Screen = configScreens({ world: { name: { type: 'string', label: 'Name', default: '', maxLength: 3 } } }).config_world;
    const compiled = compileFormScreen(Screen, { namespace: 'config_validation', name: 'world' });
    const player = viewer('config-validation-' + String(invalid));

    registerCompiledScreen(Screen, { key: 'config_validation:world', title: compiled.title, snapshot: compiled.snapshot });
    __resetFormMocks();
    __setDeferredShows(true);
    try {
      render(shapedElement(Screen, {
        trail: 'World', values: { name: invalid ? 'Alex' : 'Sam' },
        errors: invalid ? { name: 'Too long' } : {},
      }), player, { debug: true });
      await vi.waitFor(() => expect(__lastModalForm()?.rows[2]).toMatchObject({
        kind: 'label', label: invalid ? FORM_FLAG_ON : FORM_FLAG_OFF,
      }));
      if (invalid) { expect(__lastModalForm()?.rows[3].label).toContain('Too long'); }
    } finally {
      endRender(player);
      __resetFormMocks();
    }
  });

  it.each(['Cancel', 'Save'])('keeps the editor closed during asynchronous %s navigation', async action => {
    const Screen = configScreens({ world: { welcome: { type: 'boolean', label: 'Welcome', default: true } } }).config_world;
    const compiled = compileFormScreen(Screen, { namespace: 'config_editor', name: 'world' });
    const player = viewer('config-editor-' + action);
    let finish!: () => void;
    const exit = new Promise<void>(resolve => { finish = resolve; });
    const back = vi.fn(() => exit);

    registerCompiledScreen(Screen, { key: 'config_editor:world', title: compiled.title, snapshot: compiled.snapshot });
    __resetFormMocks();
    __setDeferredShows(true);
    try {
      render(shapedElement(Screen, { trail: 'World', values: { welcome: true }, onSubmit: back, onCancel: back }), player);
      await vi.waitFor(() => expect(__pendingShowCount()).toBe(1));
      __resolveShow(action === 'Cancel' ? { canceled: true } : { canceled: false, formValues: [true] });
      await vi.waitFor(() => expect(back).toHaveBeenCalledOnce());
      expect(__pendingShowCount()).toBe(0);
    } finally {
      endRender(player);
      finish();
      __resetFormMocks();
    }
  });

  it('dispatches the personal menu and sidebar independently', async () => {
    const onAddon = vi.fn();
    const onRow = vi.fn();
    const model: PlayerRootModel = {
      trail: 'Config', rows: [{ title: 'My settings' }], empty: '', page: 1, pages: 1, canGoBack: false, onRow, onAddon,
      addons: [{ id: 'shop', name: 'Shop', selected: false, icon: 'textures/shop', transition: 'up' }],
    };
    const Screen: FunctionComponent = () => <PlayerRoot model={model} />;
    const compiled = compileFormScreen(PlayerRoot, { namespace: 'personal', name: 'root' });
    const row = compiled.entries.find(entry => entry.role === 'button' && entry.element.props.__transition === 'forward');

    expect(row).toBeDefined();
    registerCompiledScreen(Screen, { key: 'personal:root', title: compiled.title, snapshot: compiled.snapshot });
    for (const selection of [row!.entry, compiled.entries.length]) {
      const player = viewer('personal-' + selection);

      __resetFormMocks();
      __setDeferredShows(true);
      try {
        render(<Screen />, player, { debug: true });
        await vi.waitFor(() => expect(__lastActionForm()?.buttons).toHaveLength(compiled.entries.length + 1));
        expect(__lastActionForm()?.buttons).toContain('My settings');
        __resolveShow({ canceled: false, selection });
        if (selection === row!.entry) {
          await vi.waitFor(() => expect(onRow).toHaveBeenCalledWith(0, expect.objectContaining({ player })));
        } else {
          await vi.waitFor(() => expect(onAddon).toHaveBeenCalledWith('shop', expect.objectContaining({ player })));
        }
      } finally {
        endRender(player);
        __resetFormMocks();
      }
    }
  });

  it('appends addon buttons after the fixed picker actions and dispatches their owner ids', async () => {
    const onAddon = vi.fn();
    const addons = Array.from({ length: 14 }, (_, i) => ({
      id: 'addon' + i, selected: i === 0, name: 'Pack ' + i, icon: 'textures/pack_' + i, transition: i === 0 ? 'fade' as const : 'up' as const,
    }));
    const model: PickerModel = { trail: 'Config', scopes: ['world'], addons, onAddon };
    const Screen: FunctionComponent = () => <ScopePicker model={model} />;
    const compiled = compileFormScreen(ScopePicker, { namespace: 'config_sidebar', name: 'menus' });
    const player = viewer('config-addons');

    expect(compiled.snapshot.transitions?.arrivals).toEqual(expect.arrayContaining(['up', 'down', 'fade']));
    expect(compiled.snapshot.lists).toHaveLength(1);
    registerCompiledScreen(Screen, { key: 'config_sidebar:menus', title: compiled.title, snapshot: compiled.snapshot });
    __resetFormMocks();
    __setDeferredShows(true);
    try {
      render(<Screen />, player, { debug: true });
      const first = compiled.entries.length;
      await vi.waitFor(() => expect(__lastActionForm()?.buttons).toHaveLength(first + addons.length));
      expect(__lastActionForm()?.icons.slice(first)).toEqual(addons.map(item => item.icon));
      expect(__lastActionForm()?.buttons.slice(first, first + 2)).toEqual([expect.stringMatching(/^§r§0§r/), expect.stringMatching(/^§0§r/)]);
      __resolveShow({ canceled: false, selection: first + 13 });
      await vi.waitFor(() => expect(onAddon).toHaveBeenCalledWith('addon13', expect.objectContaining({ player })));
    } finally {
      endRender(player);
      __resetFormMocks();
    }
  });
});
