/** @jsxImportSource @bedrock-core/ui-runtime */
import { compileFormScreen } from '@bedrock-core/ui-compiler/compiler';
import { Link, useRoute } from '@bedrock-core/navigation';
import { Button, Text, type JSX } from '@bedrock-core/ui-runtime';
import { setBuildLocales } from '@bedrock-core/ui-runtime/compile';
import { afterEach, describe, expect, it } from 'vitest';
import type { NativePlan, ReadingPlan } from '../../../../../test/navigation-plan';
import type { GuideManifest } from '../../types';
import { guideNavigationScreen } from '../screen';

const manifest: GuideManifest = {
  v: 1, ns: 'compiled_guide', defaultLocale: 'en_US', locales: ['en_US', 'es_ES'], home: 'intro',
  tree: [{ t: 'page', id: 'usage', titleK: 'Usage' }],
  pages: {
    intro: { id: 'intro', titleK: 'Introduction', next: 'usage', blocks: [
      { t: 'p', text: { en_US: 'Read <0>Usage</0>.', es_ES: 'Lee <0>Uso</0>.' }, links: ['usage'] },
      { t: 'cmp', name: 'Body' },
    ] },
    usage: { id: 'usage', titleK: 'Usage', prev: 'intro', blocks: [{ t: 'cmp', name: 'Body' }] },
    hidden: { id: 'hidden', titleK: 'Hidden', blocks: [{ t: 'cmp', name: 'Body' }] },
  },
};
function Body(): JSX.Element {
  const route = useRoute();

  return <><Text>{'Body:' + route.name}</Text><Link action={{ type: 'NAVIGATE', payload: { name: 'page:hidden' } }} testName={'Open hidden'} width={80} height={20} /></>;
}
function compile(source = manifest, audience: 'player' | 'op' = 'player') {
  return compileFormScreen(guideNavigationScreen(source, { audience, back: true, components: { Body } }), {
    namespace: source.ns, name: 'guide', testMetadata: true,
  });
}
function planOf(result: ReturnType<typeof compile>): NativePlan | ReadingPlan {
  return Object.values(result.snapshot.data ?? {})[0] as NativePlan | ReadingPlan;
}
type Definition = ReturnType<typeof compile>['document'][string];
function* controlsIn(node: Definition): Generator<Exclude<Definition, string | { modifications: unknown }>> {
  if (typeof node === 'string' || 'modifications' in node) { return; }
  yield node;
  for (const entry of node.controls ?? []) {
    for (const child of Object.values(entry)) { yield* controlsIn(child); }
  }
}
afterEach(() => setBuildLocales(undefined));

describe('Guide static stack integration', { timeout: 30000 }, () => {
  it('keeps article links local with page-specific resize buttons and expands the addon list on Home and Index', () => {
    const result = compileFormScreen(guideNavigationScreen(manifest, { components: { Body } }), {
      namespace: manifest.ns, name: 'guide', testMetadata: true,
    });
    const plan = planOf(result);

    expect(plan.v).toBe(4);
    expect(result.document.screen).toMatchObject({ size: ['100%', '100%'] });
    const rootControls = [...controlsIn(result.document.screen)];
    const gutters = rootControls.filter(control => control.size?.[0] === '50% - 160px' || control.size?.[1] === '50% - 105px');
    expect(gutters).toHaveLength(0);
    expect(result.entries[0].role).toBe('button');
    expect(JSON.stringify(result.document.screen)).toContain('textures/ui/guides/frame');
    expect(JSON.stringify(result.document.screen)).not.toContain('/card/raised/background');
    expect(JSON.stringify(result.faces)).toContain('/button/maximize/background_hover');
    expect(JSON.stringify(result.faces)).toContain('/button/minimize/background_hover');
    const resize = result.entries.filter(entry => entry.element.props.testName === 'Resize guide');
    expect(resize.filter(entry => entry.role === 'button' && typeof entry.element.props.onPress === 'function')).toHaveLength(plan.bodies.length);
    expect(resize.filter(entry => entry.carrier === 'bool')).toHaveLength(0);
    expect(resize.filter(entry => entry.carrier === 'enum' && entry.looks?.combinations.length === 2)).toHaveLength(plan.bodies.length);
    expect(result.testMetadata?.controls.filter(control => control.name?.value === 'Close' && control.paths.length === 1)).toHaveLength(1);

    const sources = new Map(rootControls.flatMap(control => (control.controls ?? []).flatMap(entry => Object.entries(entry))));
    const overlay = [...controlsIn(result.document.reading_0_overlay)];
    expect(rootControls.some(control => control.bindings?.some(binding => binding.source_control_name === '$reading_0_value'))).toBe(false);
    expect(overlay.some(control => control.bindings?.some(binding => binding.source_control_name === '$reading_0_value'))).toBe(true);
    for (const [index, body] of plan.bodies.entries()) {
      const page = result.document['reading_0_page_' + index];
      const frame = JSON.stringify(page);
      const expanded = body.name === 'page:intro' || body.name === 'index';
      expect(frame).not.toContain('$read_child');
      const controls = [...controlsIn(page)];
      const owner = controls.find(control => control.$reading_0_value)?.$reading_0_value;
      expect(sources.get(String(owner))?.property_bag).toMatchObject({ '#id': Number(expanded), '#is_1': expanded });
      const front = controls.flatMap(control => control.controls ?? []).find(entry => entry.front)?.front;
      expect(front?.controls).toContainEqual({ ['overlay@' + result.document.namespace + '.reading_0_overlay']: {} });
      expect(controls.some(control => control.factory?.control_ids?.show)).toBe(false);
      const backdrop = controls.find(control => control.texture === 'textures/ui/ore-styled/card/default/background');
      expect(backdrop).toMatchObject({
        texture: 'textures/ui/ore-styled/card/default/background',
        offset: [-1, 0], size: [expanded ? 87 : 26, '100% + 1px'],
      });
      const translucent = controls.filter(control => control.alpha === 0.8);
      expect(translucent).toEqual([expect.objectContaining({
        type: 'image', texture: 'textures/ui/White', color: [0.06, 0.06, 0.07], size: ['100%', '100%'],
      })]);
      expect(translucent[0]).not.toHaveProperty('controls');
      const reader = controls.find(control => Object.values(control.controls?.[0] ?? {}).includes(translucent[0]));
      expect(Object.values(reader?.controls?.[1] ?? {})).toMatchObject([{ type: 'panel', layer: 1 }]);
      expect(frame).not.toContain('.live_image');

      expect(frame).not.toContain("(not ($read_parent = ''))");
    }
    expect(overlay).toContainEqual(expect.objectContaining({ size: [85, '100% - 24px'], offset: [0, 24] }));
    const surface = overlay.find(control => control.clips_children && control.size?.[0] === 'fill');
    const inset = Object.values(surface!.controls![0])[0];
    expect(inset).toMatchObject({ size: ['100%', '100% - 1px'], offset: [0, 1] });
    const [scrollName, scroll] = Object.entries(inset.controls![0])[0];
    expect(scrollName).toContain('@core_ui_shapes.scroll_overlay');
    expect(scroll.size).toEqual(['100%', '100%']);
    const stackName = String(scroll?.$scrolling_content).slice(result.document.namespace.length + 1);
    const rowName = stackName + '_row';
    expect(result.document[stackName]).toMatchObject({
      type: 'stack_panel', collection_name: 'form_buttons',
      size: ['100%', '100%c'], min_size: ['100%', '100%'],
      factory: { name: 'buttons', control_ids: { button: result.document.namespace + '.' + rowName } },
      bindings: [{ binding_name: '#form_button_contents', binding_name_override: '#collection_length' }],
    });
    const row = [...controlsIn(result.document[rowName])];
    expect(row[0].size).toEqual(['100%', 26]);
    expect(row[1].size).toEqual(['100%', 26]);
    expect(JSON.stringify(row)).not.toContain('$reading_0_value');
    const icons = row.filter(control => control.bindings?.some(binding => binding.binding_name === '#form_button_texture'));
    expect(icons).toMatchObject([{ size: [16, 16], offset: [2, 2] }]);
    const items = row.filter(control => control.controls?.some(entry => Object.keys(entry).some(k => /^button_\d+$/.test(k))));
    expect(items).toMatchObject([{ size: ['100% - 4px', 20], offset: [2, 2] }]);
    const marker = row.find(control => control.controls?.some(entry =>
      entry.bg?.texture === 'textures/ui/ore-styled/dropdown/option/background_selected'));
    expect(marker).toMatchObject({
      size: ['100%', 20], visible: '#visible', property_bag: { '#visible': false },
      bindings: expect.arrayContaining([expect.objectContaining({
        binding_type: 'collection', binding_condition: 'always', binding_name_override: '#visible',
        binding_name: "(('%.9s' * #form_button_text) = '§r§0§r')",
      })]),
    });
    const divider = row.find(control => control.controls?.some(entry =>
      entry.bg?.texture === 'textures/ui/ore-styled/divider/horizontal/default'));
    expect(divider).toMatchObject({ size: ['100%', 2], offset: [0, 24] });
    const names = row.filter(control => control.controls?.some(entry => Object.values(entry).some(child => child.type === 'label')));
    expect(names).toMatchObject([{ size: ['100% - 20px', 16], offset: [18, 2] }]);
    const labels = row.filter(control => control.type === 'label');
    expect(labels).toMatchObject([{ text: '#text', font_scale_factor: 1.5 }]);
    const labelLeft = [items[0], names[0], labels[0]].reduce((left, control) => left + Number(control.offset?.[0]), 0);
    expect(labelLeft).toBeGreaterThanOrEqual(25);
    const spacers = overlay.filter(control => control.size?.[0] === '100% - 24px' && control.bindings?.some(binding =>
      binding.source_control_name === '$reading_0_value' && binding.source_property_name === '(not #is_1)'));
    expect(spacers).toHaveLength(1);
  });

  it('starts on a directly opened article and follows visible route bodies when an article has a server callback', () => {
    const options = { namespace: manifest.ns, name: 'direct' };
    const entry = { page: 'usage' };
    const direct = compileFormScreen(guideNavigationScreen(manifest, { entry, components: { Body } }), options);
    const mountedDirect = [...controlsIn(direct.document.screen)];
    const plan = planOf(direct);
    expect(plan.v).toBe(4);
    if (plan.v === 4) {
      expect(plan.bodies[plan.initial].name).toBe('page:usage');
      const frame = [...controlsIn(direct.document['reading_0_page_' + plan.initial])];
      const front = frame.flatMap(control => control.controls ?? []).find(entry => entry.front)?.front;
      expect(front?.controls).toContainEqual({ ['overlay@' + direct.document.namespace + '.reading_0_overlay']: {} });
      expect(frame.some(control => control.factory?.control_ids?.show)).toBe(false);
      const source = String(frame.find(control => control.$reading_0_value)?.$reading_0_value);
      const state = mountedDirect.flatMap(control => control.controls ?? []).find(entry => entry[source])?.[source];
      expect(state?.property_bag).toMatchObject({ '#id': 0, '#is_1': false });
    }
    const withCallback = compileFormScreen(guideNavigationScreen(manifest, { entry, components: {
      Body: () => <Button onPress={() => {}} width={12} height={12} />,
    } }), options);
    expect(planOf(withCallback).v).toBe(3);
    const mounted = [...controlsIn(withCallback.document.screen)];
    const owner = mounted.find(control => control.bindings?.some(binding => binding.target_property_name === '#active_0'))!;
    const sources = owner.bindings!.filter(binding => binding.source_property_name === '#visible');
    expect(sources.length).toBe(planOf(withCallback).bodies.length);
    for (const source of sources) {
      expect(mounted.some(node => node.controls?.some(entry => source.source_control_name! in entry))).toBe(true);
    }
  });

  it('renders the index as text links while retaining local page destinations', () => {
    const category = { t: 'cat' as const, id: 'help', labelK: 'Help', icon: 'textures/test/category',
      children: [{ t: 'page' as const, id: 'usage', titleK: 'Usage', icon: 'textures/test/page' }] };
    const result = compile({ ...manifest, tree: [category] });
    const serialized = JSON.stringify([result.document, result.faces]);

    expect(serialized).toContain('/button/transparent/background');
    expect(serialized).toContain('0.5,0.78,1');
    expect(serialized).toContain('textures/test/page');
    expect(serialized).not.toContain('textures/test/category');
    const definitions = Object.entries(result.document);
    for (const [state, direction] of [['on', 'down'], ['off', 'right']] as const) {
      const arrow = 'textures/ui/white_pixel_chevron_' + direction;
      const section = definitions.find(([key, value]) => key.endsWith('_' + state) && JSON.stringify(value).includes(arrow));
      expect(section).toBeDefined();
      const resting = JSON.stringify(section![1]);
      const hover = JSON.stringify(result.document[section![0] + 'Hover']);
      expect(resting).not.toContain('/option/background_hover');
      expect(resting).toContain('/divider/horizontal/light');
      expect(hover).toContain('/option/background_hover');
      expect(hover).not.toContain('/divider/horizontal/light');
      for (const face of [resting, hover]) {
        expect(face).toContain(arrow);
      }
    }
    expect(result.testMetadata?.controls.some(control => JSON.stringify(control.name ?? null).includes('Guide index: usage')
      && control.interaction === 'local-toggle')).toBe(true);
    expect(planOf(result).bodies.some(body => body.name === 'page:usage')).toBe(true);
    expect(result.snapshot.lists).toHaveLength(1);
    expect(result.entries.filter(entry => String(entry.element.props.testName).startsWith('Guide addon '))).toHaveLength(0);
    expect(result.entries.filter(entry => entry.carrier === 'text' && entry.element.props.__textDynamic === true)).toHaveLength(0);
    expect(result.entries.filter(entry => entry.carrier === 'texture')).toHaveLength(0);
  });

  it('shares page bodies across native navigation and keeps custom MDX links local', () => {
    const result = compile();
    const plan = planOf(result);

    if (plan.v === 4) {
      expect(Object.keys(result.document).filter(key => /^reading_0_page_\d+$/.test(key))).toHaveLength(4);
      expect(plan).not.toHaveProperty('contexts');
    } else { expect(plan.contexts.length).toBeLessThanOrEqual(64); }
    expect(plan.bodies.map(body => body.name)).toEqual(['page:intro', 'page:usage', 'page:hidden', 'index']);
    const serialized = JSON.stringify(result.document);

    for (const name of ['page:intro', 'page:usage', 'page:hidden']) {
      expect(serialized.split('Body:' + name)).toHaveLength(2);
    }

    expect(result.testMetadata?.controls.some(control => control.interaction === 'local-toggle' && control.name?.kind === 'declared' && control.name.value === 'Open hidden')).toBe(true);
    expect(result.table).toBeUndefined();
  });

  it('compiles translated inline controls with the same shared navigator', () => {
    setBuildLocales({ defaultLocale: 'en_US', tables: { en_US: {}, es_ES: {} } });
    const result = compile();

    expect(Object.values(result.lang.en_US ?? {})).toContain('Usage');
    expect(Object.values(result.lang.es_ES ?? {})).toContain('Uso');
    expect(result.testMetadata?.controls.filter(control => control.interaction === 'local-toggle').length).toBeGreaterThan(2);
  });

  it('keeps a small linked guide within a modest native input budget', () => {
    setBuildLocales({ defaultLocale: 'en_US', tables: { en_US: {} } });
    const source: GuideManifest = { ...manifest, ns: 'small_guide', tree: [
      { t: 'page', id: 'intro', titleK: 'Introduction' }, { t: 'page', id: 'usage', titleK: 'Usage' },
    ], pages: {
      intro: { id: 'intro', titleK: 'Introduction', next: 'usage', blocks: [
        { t: 'p', text: { en_US: '<0>Usage</0>' }, links: ['usage'] },
      ] },
      usage: { id: 'usage', titleK: 'Usage', prev: 'intro', blocks: [
        { t: 'p', text: { en_US: '<0>Introduction</0>' }, links: ['intro'] },
      ] },
    } };
    const result = compile(source);

    expect(result.entries.length, 'small guide form input count').toBeLessThanOrEqual(128);
    expect(JSON.stringify(result.document).length, 'small guide native layout size').toBeLessThan(1_000_000);
  });

  it('keeps pagination-only guides within a compact native plan', () => {
    const pages = Object.fromEntries(Array.from({ length: 25 }, (_, index) => [String(index), {
      id: String(index), titleK: 'Page ' + index, next: String((index + 1) % 25),
      blocks: [{ t: 'p' as const, k: 'Payload ' + index }],
    }]));
    const source: GuideManifest = { ...manifest, ns: 'large_guide', home: '0', pages,
      tree: Object.keys(pages).map(id => ({ t: 'page' as const, id, titleK: 'Page ' + id })) };
    const result = compile(source);
    const plan = planOf(result);

    expect(result.entries.length, 'large guide native fixture entry budget').toBeLessThanOrEqual(1024);
    expect(new TextEncoder().encode(JSON.stringify(result.document)).byteLength, 'large guide native fixture size budget').toBeLessThanOrEqual(8 * 1024 * 1024);
    expect(plan.bodies).toHaveLength(26);
    if (plan.v === 4) {
      expect(Object.keys(result.document).filter(key => /^reading_0_page_\d+$/.test(key))).toHaveLength(26);
    } else { expect(plan.contexts.length).toBeLessThanOrEqual(64); }
    const serialized = JSON.stringify(result.document);

    for (let index = 0; index < 25; index++) {
      expect(serialized.split('"Payload ' + index + '"')).toHaveLength(2);
    }
  }, 45000);
});
