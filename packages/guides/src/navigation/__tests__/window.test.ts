import { currentLocation, renderDestination } from '@bedrock-core/navigation/runtime';
import { compileFormScreen } from '@bedrock-core/ui-compiler/compiler';
import { endRender, registerCompiledScreen } from '@bedrock-core/ui-runtime';
import { FORM_LOOK_PREFIX } from '@bedrock-core/ui-runtime/compile';
import { __lastActionForm, __resetFormMocks, __resolveShow, __setDeferredShows } from '@bedrock-core/ui-runtime/test/server-ui';
import { system, type Player } from '@minecraft/server';
import { expect, it, vi } from 'vitest';
import type { ReadingPlan } from '../../../../../test/navigation-plan';
import { guideWindow, savedWindow } from '../../server/window';
import type { GuideManifest } from '../../types';
import { guideNavigationScreen } from '../screen';
import { registerSidebar } from '../sidebar';

it('presents the article with the resize title, then opens with its saved size and no transition', async () => {
  const namespace = 'window_forms';
  const manifest: GuideManifest = {
    v: 1, ns: namespace, defaultLocale: 'en_US', locales: ['en_US'], home: 'start',
    tree: [{ t: 'page', id: 'start', titleK: 'Start' }, { t: 'page', id: 'next', titleK: 'Next' }],
    pages: { start: { id: 'start', titleK: 'Start', next: 'next', blocks: [] },
      next: { id: 'next', titleK: 'Next', prev: 'start', blocks: [] } },
  };
  const build = (name: string, entry: 'home' | 'index' | { page: string }) => {
    const screen = guideNavigationScreen(manifest, { entry });
    const { title, snapshot, entries } = compileFormScreen(screen, { namespace, name });
    const key = namespace + ':' + name;

    registerCompiledScreen(screen, { key, title, snapshot });

    const plan = Object.values(snapshot.data ?? {})[0] as ReadingPlan;
    const buttons = entries.filter(entry => entry.role === 'button' && entry.element.props.testName === 'Resize guide');

    expect(buttons).toHaveLength(plan.bodies.length);
    return { screen, title, key, entries, buttons, initial: plan.initial };
  };
  const home = build('guide_home', 'home');
  const next = build('guide_next', { page: 'next' });
  const index = build('guide_index', 'index');
  const expectResizeIcons = (entries: typeof home.entries, iconName: 'minimize' | 'maximize') => {
    const icons = entries.filter(entry => entry.carrier === 'enum' && entry.element.props.testName === 'Resize guide');
    const look = FORM_LOOK_PREFIX + (iconName === 'minimize' ? '0' : '1');

    expect(icons).toHaveLength(3);
    for (const icon of icons) {
      expect(__lastActionForm()?.buttons[icon.entry]).toBe(look);
    }
  };
  const tags = new Set<string>();
  const player = { id: 'window_reader', isValid: true, getDynamicProperty: () => undefined,
    hasTag: (tag: string) => tags.has(tag), addTag: (tag: string) => tags.add(tag), removeTag: (tag: string) => tags.delete(tag) } as unknown as Player;
  const release = registerSidebar(namespace, { ...guideWindow(namespace, () => true), addons: () => [], open: async () => {} });
  const wait = vi.spyOn(system, 'waitTicks').mockResolvedValue();

  __setDeferredShows(true);
  try {
    await renderDestination(savedWindow(home.screen, player), player, { key: namespace + ':guide' });
    expect(__lastActionForm()?.titleText).toBe(home.title);
    expectResizeIcons(home.entries, 'minimize');
    __resolveShow({ canceled: false, selection: home.buttons[1].entry });
    await vi.waitFor(() => expect(__lastActionForm()?.titleText).toBe(next.title + '__window_resize_compact'));
    expect(currentLocation(player)?.key).toBe(next.key);
    expect(tags.has('bedrock_core:guide_compact')).toBe(true);
    expect(__lastActionForm()?.buttons).toHaveLength(next.entries.length);
    expectResizeIcons(next.entries, 'maximize');

    const selection = next.buttons[next.initial].entry;

    __resolveShow({ canceled: false, selection });
    await vi.waitFor(() => expect(__lastActionForm()?.titleText).toBe(next.title + '__window_resize_full'));
    expect(tags.has('bedrock_core:guide_compact')).toBe(false);
    expectResizeIcons(next.entries, 'minimize');
    __resolveShow({ canceled: false, selection });
    await vi.waitFor(() => expect(__lastActionForm()?.titleText).toBe(next.title + '__window_resize_compact'));
    expect(tags.has('bedrock_core:guide_compact')).toBe(true);
    expectResizeIcons(next.entries, 'maximize');

    __resolveShow({ canceled: true });
    await vi.waitFor(() => expect(currentLocation(player)).toBeUndefined());
    await renderDestination(savedWindow(home.screen, player), player, { key: namespace + ':guide' });
    expect(__lastActionForm()?.titleText).toBe(home.title + '__window_compact');
    expectResizeIcons(home.entries, 'maximize');
    __resolveShow({ canceled: false, selection: home.buttons.at(-1)!.entry });
    await vi.waitFor(() => expect(__lastActionForm()?.titleText).toBe(index.title + '__window_resize_full'));
    expect(currentLocation(player)?.key).toBe(index.key);
    expectResizeIcons(index.entries, 'minimize');
    expect(tags.has('bedrock_core:guide_compact')).toBe(false);
    expect(wait.mock.calls).toEqual([[8], [8], [8], [8]]);
  } finally {
    endRender(player, { close: false });
    release();
    wait.mockRestore();
    __resetFormMocks();
  }
});
