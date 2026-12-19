import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { run, setupProject } from '@bedrock-core/builder/testing';

async function project(t: TestContext) {
  const workspace = fileURLToPath(new URL('../../../', import.meta.url));
  const fixture = join(workspace, 'packages/test-fixtures/standalone');
  const root = await setupProject(t, fileURLToPath(new URL('./fixture', import.meta.url)), {
    '@bedrock-core/builder': join(workspace, 'node_modules/@bedrock-core/builder'),
    '@bedrock-core/config': join(workspace, 'packages/config'),
    '@bedrock-core/i18n': join(workspace, 'node_modules/@bedrock-core/i18n'),
    '@bedrock-core/navigation': join(workspace, 'node_modules/@bedrock-core/navigation'),
    '@bedrock-core/ore-styled': join(workspace, 'node_modules/@bedrock-core/ore-styled'),
    '@bedrock-core/server-runtime': join(workspace, 'node_modules/@bedrock-core/server-runtime'),
    '@bedrock-core/ui-compiler': join(workspace, 'node_modules/@bedrock-core/ui-compiler'),
    '@bedrock-core/ui-runtime': join(workspace, 'node_modules/@bedrock-core/ui-runtime'),
    '@minecraft': join(workspace, 'node_modules/@minecraft'),
  });

  await copyFile(join(fixture, 'tsconfig.json'), join(root, 'tsconfig.json'));
  for (const dir of ['BP/scripts', 'RP', 'shared']) { await mkdir(join(root, 'packs', dir), { recursive: true }); }

  const manifest = async (dir: string) => JSON.parse(await readFile(join(fixture, 'packs', dir, 'manifest.json'), 'utf8'));
  const bp = await manifest('BP');
  const rp = await manifest('RP');
  const save = (path: string, value: string) => writeFile(join(root, 'packs', path), value);

  bp.dependencies.push({ namespace: 'shared' });
  await save('BP/manifest.json', JSON.stringify(bp));
  await save('RP/manifest.json', JSON.stringify(rp));
  rp.namespace = 'shared';
  rp.header.uuid = randomUUID();
  rp.modules[0].uuid = randomUUID();
  await save('shared/manifest.json', JSON.stringify(rp));

  return { root, save, read: (path: string) => readFile(join(root, 'dist', path), 'utf8') };
}

test('shapes only the matching resource pack and registers the screens in the calling script', async (t) => {
  const { root, save, read } = await project(t);
  const schema = (section: string) => 'export const settings = { world: { ' + section +
    ': { enabled: { type: "boolean", label: "Enabled", default: true } } } } as const;';

  await save('BP/scripts/main.ts', `
    import { registerConfig as install } from '@bedrock-core/config';
    import { settings } from './settings';
    export const config = install(settings, { commands: false });
    throw new Error('behavior scripts must not execute during discovery');
  `);
  await save('BP/scripts/unreachable.ts', "import { registerConfig } from '@bedrock-core/config'; registerConfig({});");

  for (const section of ['pricing', 'general']) {
    await save('BP/scripts/settings.ts', schema(section));
    const build = run(root, 'build');

    assert.equal(build.status, 0, build.stderr);
    const defs = await read('resources/ui/_ui_defs.json');
    const key = 'config_world_' + section;

    for (const screen of ['scope_picker', 'player_root', 'section_list', 'menu_list', key]) {
      assert.ok(defs.includes('apps_standalone_fixture/' + screen + '.json'));
    }
    const picker = await read('resources/ui/core-ui/screens/apps_standalone_fixture/scope_picker.json');
    const sections = await read('resources/ui/core-ui/screens/apps_standalone_fixture/section_list.json');

    assert.ok(picker.includes('scope.world.label') && picker.includes('scope.player.label'));
    assert.ok(sections.includes('exit_forward') && sections.includes('exit_back'));
    const editor = await read('resources/ui/core-ui/screens/apps_standalone_fixture/' + key + '.json');

    const faces = JSON.parse(await read('resources/ui/core-ui/screens/apps_standalone_fixture/faces.json'));
    const hover = Object.keys(faces).find(id => JSON.stringify(faces[id]).includes('button/back/background_hover'));

    assert.ok(editor.includes("(#custom_text = 't')"));
    assert.ok(!editor.includes("(not (#entry_value = 'f'))"));
    assert.ok(hover && editor.includes('_faces.' + hover));
    assert.ok(editor.includes('exit_back'));
    assert.ok(editor.includes('textures/ui/White') && editor.includes('MinecraftTen'));
    const forms = JSON.parse(await read('resources/ui/core-ui/screens/apps_standalone_fixture_forms.json'));
    const pickerStage = Object.keys(forms).find(id => id.endsWith('_leave_up') && id.replace(/_up$/, '_forward') in forms);

    assert.ok(pickerStage);
    const stage = pickerStage.slice(0, -'leave_up'.length);

    assert.deepEqual(forms[stage + 'leave_forward'].to, ['-25%', 0]);
    assert.deepEqual(forms[stage + 'leave_back'].to, ['25%', 0]);
    assert.deepEqual(forms[stage + 'arrive_back'].from, ['-25%', 0]);
    assert.deepEqual(forms[stage + 'leave_up'].to, [0, '-25%']);
    assert.deepEqual(forms[stage + 'arrive_up'].from, [0, '25%']);
    assert.deepEqual(forms[stage + 'leave_down'].to, [0, '25%']);
    assert.deepEqual(forms[stage + 'arrive_down'].from, [0, '-25%']);
    assert.equal(defs.includes('config_world_pricing'), section === 'pricing');
    assert.ok((await read('gameplay/scripts/main.js')).includes('apps_standalone_fixture:' + key));
    await assert.rejects(read('shared/ui/_ui_defs.json'), { code: 'ENOENT' });
  }

  await save('BP/scripts/main.ts', "import { registerConfig } from '@bedrock-core/config/server'; export const config = registerConfig({});");
  const server = run(root, 'build');

  assert.equal(server.status, 0, server.stderr);
  await assert.rejects(read('resources/ui/_ui_defs.json'), { code: 'ENOENT' });
  assert.ok(!(await read('gameplay/scripts/main.js')).includes('apps_standalone_fixture:scope_picker'));
});

test('rejects duplicate declarations, ambiguous resource links and invalid schemas', async (t) => {
  const { root, save } = await project(t);

  await save('BP/scripts/main.ts', "import { registerConfig } from '@bedrock-core/config'; registerConfig({}); registerConfig({});");
  const duplicate = run(root, 'build');

  assert.notEqual(duplicate.status, 0);
  assert.match(duplicate.stderr, /Declare registerConfig once.*scripts\/main.ts/);

  await save('BP/scripts/main.ts', "import { registerConfig } from '@bedrock-core/config'; registerConfig(null);");
  const invalid = run(root, 'build');

  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /scripts\/main.ts:1:\d+ requires a static config definition object/);

  const bp = JSON.parse(await readFile(join(root, 'packs/BP/manifest.json'), 'utf8'));

  bp.namespace = 'other_owner';
  await save('BP/manifest.json', JSON.stringify(bp));
  await save('BP/scripts/main.ts', "import { registerConfig } from '@bedrock-core/config'; registerConfig({});");
  const ambiguous = run(root, 'build');

  assert.notEqual(ambiguous.status, 0);
  assert.match(ambiguous.stderr, /match the behavior pack namespace/);
});

test('evaluates an exported Config declaration with computed settings and typed translation selectors', async (t) => {
  const { root, save, read } = await project(t);

  await mkdir(join(root, 'packs/RP/texts'), { recursive: true });
  await save('RP/texts/index.ts', `
    import { createI18n } from '@bedrock-core/i18n';
    import en_US from './en_US';
    import es_ES from './es_ES';
    export const i18n = createI18n({ en_US, es_ES });
  `);
  await save('RP/texts/en_US.ts', "export default { config: { enabled: 'Enabled' } } as const;");
  await save('RP/texts/es_ES.ts', "export default { config: { enabled: 'Activado' } } as const;");
  await save('BP/scripts/main.ts', `
    import config from './config';
    export { config };
    throw new Error('behavior scripts must not execute to read the definition');
  `);
  await save('BP/scripts/config.ts', `
    import { registerConfig } from '@bedrock-core/config';
    import { GameMode } from '@minecraft/server';
    import { i18n } from '../../RP/texts';
    function settings() {
      return { world: { [GameMode.Creative.toLowerCase()]: {
        enabled: { type: 'boolean', default: true, label: i18n.key($ => $.config.enabled) },
      } } } as const;
    }
    export default registerConfig(settings(), { commands: false });
  `);

  const build = run(root, 'build');

  assert.equal(build.status, 0, build.stderr);
  const defs = await read('resources/ui/_ui_defs.json');

  assert.ok(defs.includes('config_world_creative.json'));
  assert.match(await read('resources/texts/en_US.lang'), /apps_standalone_fixture\.config\.enabled=Enabled/);
  assert.match(await read('resources/texts/es_ES.lang'), /apps_standalone_fixture\.config\.enabled=Activado/);
  assert.match(await read('gameplay/scripts/main.js'), /apps_standalone_fixture\.config\.enabled/);

  const declaration = join(root, 'packs/BP/scripts/config.ts');
  const code = await readFile(declaration, 'utf8');

  await writeFile(declaration, code.replace('GameMode.Creative', 'GameMode.Survival'));
  const rebuilt = run(root, 'build');

  assert.equal(rebuilt.status, 0, rebuilt.stderr);
  const newDefs = await read('resources/ui/_ui_defs.json');

  assert.ok(newDefs.includes('config_world_survival.json'));
  assert.ok(!newDefs.includes('config_world_creative.json'));

  await writeFile(declaration, code.replace('label: i18n.key($ => $.config.enabled)', 'label: () => "Invalid"'));
  const invalid = run(root, 'build');

  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /non-JSON config value at definition\.world\.creative\.enabled\.label/);
});
