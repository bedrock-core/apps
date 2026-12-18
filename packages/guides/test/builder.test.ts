import assert from 'node:assert/strict';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { assembleLocale, buildManifest, compileGuidePage } from '../src/builder/build.ts';
import { navigationModule } from '../src/builder/screens.ts';
import { run, setup } from './fixtures.ts';

test('builds a separate sidebar and page chain for each guide edition', () => {
  const report = { error: assert.fail, warn: assert.fail };
  const categories = new Map();
  const prefix = 'test.guides';
  const pages = new Map(['intro', 'recipes', 'trades'].map((pageId, i) => {
    const options = i ? 'editions: [' + pageId + ', both]' : 'home: true';
    const source = ['---', 'title: ' + pageId, 'sidebar_position: ' + i, options, '---', pageId].join('\n');

    return [pageId, compileGuidePage({ pageId, prefix, source, maxCodeLineBytes: 60 })];
  }));
  const build = assembleLocale(pages, categories, prefix, report);
  const manifest = buildManifest({ build, categories, prefix, ns: 'test', defaultLocale: 'en_US', locales: ['en_US'], report });
  const code = navigationModule(manifest, 'test');

  assert.deepEqual(Object.keys(manifest.pages), ['intro']);
  assert.equal(manifest.pages.intro.next, undefined);
  const { both, trades, recipes } = manifest.editions!;

  assert.deepEqual(Object.keys(recipes.pages), ['intro', 'recipes']);
  assert.equal(trades.pages.intro.next, 'trades');
  assert.equal(trades.pages.trades.prev, 'intro');
  assert.deepEqual(trades.tree.map(node => node.t === 'page' && node.id), ['intro', 'trades']);
  assert.equal(both.pages.recipes.next, 'trades');
  assert.equal(both.screens?.trades, 'edition_both_guide_trades');
  assert.ok(code.includes('edition_trades_guideback_page_trades'));
  assert.ok(!code.includes('edition_recipes_guide_trades'));
});

test('builds localized guide navigation and keeps its sources private', async (t) => {
  const root = await setup(t, 'guides');
  const planned = run(root, 'plan');

  assert.equal(planned.status, 0, planned.stderr);
  const packs = JSON.parse(planned.stdout).packs as { id: string; fileRules: { plugin: string }[] }[];

  assert.deepEqual(packs.map(pack => [pack.id, pack.fileRules.map(rule => rule.plugin)]), [
    ['gameplay', []],
    ['resources', ['i18n', 'guides', 'ui']],
  ]);
  const build = () => run(root, 'build');
  const read = (file: string) => readFile(join(root, 'dist', file), 'utf8');
  const rp = join(root, 'packs/RP/manifest.json');
  const manifest = JSON.parse(await readFile(rp, 'utf8'));

  manifest.namespace = 'trail_ui';
  await writeFile(rp, JSON.stringify(manifest));
  const first = build();

  assert.equal(first.status, 0, first.stderr);
  const screens = JSON.parse(await read('resources/ui/_ui_defs.json')).ui_defs as string[];

  assert.ok(screens.includes('ui/core-ui/screens/trail_ui/guide_home.json'));
  assert.ok(screens.includes('ui/core-ui/screens/trail_ui/guide_trail_first_steps.json'));
  const home = await read('resources/ui/core-ui/screens/trail_ui/guide_home.json');
  const document = JSON.parse(home) as Record<string, unknown>;

  const router = JSON.parse(await read('resources/ui/core-ui/screens/trail_ui_forms.json'));
  const mount = JSON.parse(await read('resources/ui/ui_common.json')).base_screen;
  const bridge = mount.modifications.flatMap((mod: { value: unknown[] }) => mod.value)
    .find((item: Record<string, unknown>) => item.trail_ui_transition_bridge).trail_ui_transition_bridge;

  assert.equal(bridge.factory.control_ids.long_form, '@' + router.namespace + '.transition_selector');
  assert.equal(router.trail_ui_title_selector?.factory.control_ids.guide_home, undefined);
  const titles = router.transition_selector.property_bag;
  const title = Object.keys(titles).find(key => key.endsWith('trail_ui_guide_home'))!;

  assert.ok(title);
  for (const size of ['full', 'compact']) {
    for (const action of ['resize', 'up', 'down', 'fade']) {
      const [id] = titles[title + '__window_' + action + '_' + size];

      assert.equal(router.transition_selector.factory.control_ids[id], router.namespace + '.' + id);
      assert.match(JSON.stringify(router['page_' + id]), /window@trail_ui__forms.trail_ui_screen_guide_home/);
    }
  }

  assert.ok(Object.hasOwn(document, 'reading_0_page_0'));
  const withBack = await read('resources/ui/core-ui/screens/trail_ui/guide_home_back.json');

  for (const source of [home, withBack]) {
    const screen = JSON.parse(source);
    const pages = Object.keys(screen).filter(key => /^reading_0_page_\d+$/.test(key));
    const row = screen.list_1_row;
    type Control = { layer?: number; controls: Record<string, Control>[] };
    const children = (node: Control) => node.controls.map(control => Object.values(control)[0]);
    const [selection, button, content] = children(children(children(row)[0])[0]);

    assert.match(JSON.stringify(selection), /background_selected/);
    assert.ok(JSON.stringify(selection).includes("('%.9s' * #form_button_text) = '§r§0§r'"));
    assert.ok((selection.layer ?? 0) <= (button.layer ?? 0));

    assert.ok((content.layer ?? 0) > (button.layer ?? 0) + 1);
    assert.match(JSON.stringify(content), /"type":"label"/);
    assert.match(JSON.stringify(content), /"type":"image"/);
    for (const action of ['up', 'down', 'switch']) {
      assert.ok(JSON.stringify(button).includes('button.trail_ui_exit_' + action));
    }
    assert.ok(!JSON.stringify(button).includes('button.trail_ui_exit_fade'));
    assert.equal(source.split('button.trail_ui_exit_resize').length - 1, pages.length + 1);
  }
  const index = await read('resources/ui/core-ui/screens/trail_ui/guide_index.json');
  assert.match(index, /"factory_variables"/);

  assert.match(home, /trail_ui\.core\.guides\.adm\.tip/);
  assert.match(home, /trail_ui\.guides\.trail\.first_steps\.b1/);
  assert.match(await read('resources/texts/es_ES.lang'), /Primeros pasos/);
  assert.match(await read('resources/texts/en_US.lang'), /trail_ui\.core\.guides\.adm\.tip=.*Tip/);
  assert.match(await read('gameplay/scripts/main.js'), /trail_ui:guide_home/);
  assert.match(await readFile(join(root, '.bedrock-core/generated/guides/resources.d.ts'), 'utf8'), /@bedrock-core\/generated\/guides\/gameplay/);
  assert.ok(!(await readdir(join(root, 'dist/resources'))).includes('guides'));
  const warm = build();

  assert.equal(warm.status, 0, warm.stderr);
  assert.ok(JSON.parse(warm.stdout).compilations.some((job: { id: string; status: string }) =>
    job.id.startsWith('guide:') && job.status === 'cached'));

  const ui = join(root, 'packs/RP/ui');
  await mkdir(ui);
  await writeFile(join(ui, 'other.screen.tsx'), `import { Screen, Text } from '@bedrock-core/ui-runtime';
    export default () => <Screen><Text>Other screen</Text></Screen>;`);
  await writeFile(join(ui, 'other.ui.ts'), 'export default {};');
  await writeFile(join(root, 'packs/BP/scripts/main.ts'), `import '../../RP/ui/other.ui.ts';
    export { default as other } from '../../RP/ui/other.screen.tsx';`);
  const independent = build();
  assert.equal(independent.status, 0, independent.stderr);
  const script = await read('gameplay/scripts/main.js');
  const mixed = JSON.parse(await read('resources/ui/core-ui/screens/trail_ui_forms.json'));
  assert.ok(mixed.trail_ui_title_selector.factory.control_ids.other);
  assert.equal(mixed.transition_selector.factory.control_ids.other, undefined);
  assert.match(script, /trail_ui:other/);
  assert.doesNotMatch(script, /trail_ui:guide_home|Follow the trail to the ranger station/);
  assert.ok(JSON.parse(await read('resources/ui/_ui_defs.json')).ui_defs.includes('ui/core-ui/screens/trail_ui/guide_home.json'));
});

test('builds Guides content independently and rolls back a failed locale or link', async (t) => {
  const root = await setup(t, 'guides');
  const config = join(root, 'config.mts');
  const source = await readFile(config, 'utf8');

  await writeFile(config, source.replace('i18n(), guides(), ui()', `guides({ compileScreens: false, strictLocales: true, manifestPath: 'data/guide.json' })`));
  await writeFile(join(root, 'packs/BP/scripts/main.ts'), 'export { default } from \'@bedrock-core/generated/guides/gameplay\';');
  const ready = run(root, 'build');

  assert.equal(ready.status, 0, ready.stderr);
  const saved = await readFile(join(root, 'dist/resources/data/guide.json'), 'utf8');
  const guide = JSON.parse(saved);

  assert.equal(guide.home, 'trail/first-steps');
  assert.deepEqual(guide.locales, ['en_US', 'es_ES']);
  assert.equal(guide.screens, undefined);
  const addedPage = join(root, 'packs/RP/guides/en_US/trail/secret.md');

  await writeFile(addedPage, '---\ntitle: Secret trail\naccess: op\n---\n# Secret trail\n');
  await writeFile(join(root, 'packs/RP/guides/es_ES/trail/secret.md'), '---\ntitle: Ruta secreta\naccess: op\n---\n# Ruta secreta\n');
  const expanded = run(root, 'build');

  assert.equal(expanded.status, 0, expanded.stderr);
  const updated = JSON.parse(await readFile(join(root, 'dist/resources/data/guide.json'), 'utf8'));

  assert.equal(updated.pages['trail/secret'].a, 'op');
  assert.ok(JSON.parse(expanded.stdout).compilations.some((job: { id: string; status: string }) =>
    job.id === 'guide:resources:en_US/trail/first-steps' && job.status === 'cached'));
  await rm(addedPage);
  await rm(join(root, 'packs/RP/guides/es_ES/trail/secret.md'));
  assert.equal(run(root, 'build').status, 0);
  const category = join(root, 'packs/RP/guides/es_ES/trail');
  const spanish = join(category, 'first-steps.mdx');
  const translation = await readFile(spanish, 'utf8');

  await rm(spanish);
  const failure = run(root, 'build');

  assert.notEqual(failure.status, 0);
  assert.match(failure.stderr, /untranslated keys/);
  await writeFile(spanish, translation);
  const english = join(root, 'packs/RP/guides/en_US/trail/first-steps.mdx');

  await writeFile(english, await readFile(english, 'utf8') + '\n[Missing page](./missing-page)\n');
  const broken = run(root, 'build');

  assert.notEqual(broken.status, 0);
  assert.match(broken.stderr, /missing-page/);
  assert.equal(await readFile(join(root, 'dist/resources/data/guide.json'), 'utf8'), saved);
});

test('builds resource-only guides and isolates the definitions of linked packs by namespace', async (t) => {
  const root = await setup(t, 'guides');
  const gameplay = { input: 'packs/BP', output: 'dist/gameplay' };
  const resources = { input: 'packs/RP', output: 'dist/resources', scripts: { tsconfig: 'tsconfig.json' } };
  const save = (packs: Record<string, typeof gameplay>) => writeFile(join(root, 'config.mts'), `
    import { defineConfig } from '@bedrock-core/builder';
    import { guides } from '@bedrock-core/guides/builder';
    import { i18n } from '@bedrock-core/i18n/builder';
    import { ui } from '@bedrock-core/ui-compiler';

    defineConfig({ profiles: { default: { packs: ${JSON.stringify(packs)}, plugins: [i18n(), guides(), ui()] } } });
  `);
  await save({ resources });
  const resourcesOnly = run(root, 'build');
  assert.equal(resourcesOnly.status, 0, resourcesOnly.stderr);
  assert.match(await readFile(join(root, 'dist/resources/ui/_ui_defs.json'), 'utf8'), /trail\/guide_home\.json/);

  const rp = join(root, 'packs/RP');
  const extra = join(root, 'packs/extra');
  for (const locale of ['en_US', 'es_ES']) {
    const page = join(rp, 'guides', locale, 'trail/first-steps.mdx');

    await writeFile(page, await readFile(page, 'utf8') + '\n<Badge />\n');
  }
  await cp(rp, extra, { recursive: true });
  const definition = (title: string) => `import type { GuideDefinition } from '@bedrock-core/guides';
    import { Badge } from './badge';
    export default { title: '${title}', components: { Badge } } satisfies GuideDefinition;`;
  const badge = (icon: string) => `import { Image } from '@bedrock-core/ui-runtime';
    export function Badge() { return <Image width={16} height={16} texture="textures/${icon}" />; }`;

  await writeFile(join(rp, 'guides/guide.ts'), definition('Forest walks'));
  await writeFile(join(rp, 'guides/badge.tsx'), badge('forest_badge'));
  await writeFile(join(extra, 'guides/guide.tsx'), definition('River walks'));
  await writeFile(join(extra, 'guides/badge.tsx'), badge('river_badge'));
  const other = JSON.parse(await readFile(join(extra, 'manifest.json'), 'utf8'));
  other.namespace = 'other_trail';
  other.header.uuid = '09460c74-1b50-4a56-bcd2-ff2ab37b3ddb';
  other.modules[0].uuid = '5919d2ac-2494-43db-aea2-0fc0e2443568';
  await writeFile(join(extra, 'manifest.json'), JSON.stringify(other));
  const bp = join(root, 'packs/BP/manifest.json');
  const behavior = JSON.parse(await readFile(bp, 'utf8'));
  behavior.dependencies.unshift({ uuid: other.header.uuid, version: other.header.version });
  await writeFile(bp, JSON.stringify(behavior));
  const second = join(root, 'packs/second');
  await cp(join(root, 'packs/BP'), second, { recursive: true });
  const peer = structuredClone(behavior);
  peer.namespace = other.namespace;
  peer.header.uuid = '1230ffbe-761f-43ee-b80a-4136ccd2eb62';
  peer.modules[0].uuid = '66e55e51-3587-4e8d-a5a2-fd436d55f80e';
  await writeFile(join(second, 'manifest.json'), JSON.stringify(peer));
  await save({
    gameplay, resources,
    second: { ...gameplay, input: 'packs/second', output: 'dist/second' },
    extra: { ...resources, input: 'packs/extra', output: 'dist/extra' },
  });
  const both = run(root, 'build');
  assert.equal(both.status, 0, both.stderr);
  const read = (file: string) => readFile(join(root, 'dist', file), 'utf8');
  const script = await read('gameplay/scripts/main.js');
  const peerScript = await read('second/scripts/main.js');
  assert.match(script, /trail:guide_home/);
  assert.match(script, /Forest walks/);
  assert.doesNotMatch(script, /other_trail:guide_home|River walks|river_badge/);
  assert.match(peerScript, /other_trail:guide_home/);
  assert.match(peerScript, /River walks/);
  assert.doesNotMatch(peerScript, /Forest walks|forest_badge/);
  const forest = 'resources/ui/core-ui/screens/trail/guide_home.json';
  const river = 'extra/ui/core-ui/screens/other_trail/guide_home.json';
  assert.match(await read(forest), /forest_badge/);
  assert.doesNotMatch(await read(forest), /river_badge/);
  assert.match(await read(river), /river_badge/);
  assert.doesNotMatch(await read(river), /forest_badge/);
  assert.ok(!(await readdir(join(root, 'dist/extra'))).includes('guides'));

  await writeFile(join(extra, 'guides/guide.tsx'), definition('River paths'));
  await writeFile(join(extra, 'guides/badge.tsx'), badge('water_badge'));
  const edited = run(root, 'build');
  assert.equal(edited.status, 0, edited.stderr);
  assert.match(await read('second/scripts/main.js'), /River paths/);
  assert.match(await read(river), /water_badge/);
  assert.equal(await read('gameplay/scripts/main.js'), script);
  assert.match(await read(forest), /forest_badge/);

  behavior.namespace = 'third_trail';
  await writeFile(bp, JSON.stringify(behavior));
  const ambiguous = run(root, 'build');
  assert.notEqual(ambiguous.status, 0);
  assert.match(ambiguous.stderr, /Cannot choose a guide for gameplay/);
});
