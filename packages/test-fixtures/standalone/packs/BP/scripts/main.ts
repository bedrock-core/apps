import { core, Runtime } from '@bedrock-core/server-runtime';
import { registerConfig } from '@bedrock-core/config';
import manifest from '../manifest.json';
import { registerGuides } from '@bedrock-core/guides';
import { navigation } from '@bedrock-core/navigation/core';
import { screenMetadata } from '@bedrock-core/ui-runtime';
import { engineLifecycle } from '@bedrock-core/db/minecraft';
import { Entity, GameMode } from '@minecraft/server';
import { register, type Test } from '@minecraft/server-gametest';

const { config, guides } = core.register({
  manifest,
  config: registerConfig({ world: { enabled: { type: 'boolean', default: true, label: 'Enabled' } } }, { commands: false }),
  guides: registerGuides({ commands: false }),
});

function gametest(name: string, run: (test: Test) => void): void {
  register('apps', name, run).structureName('config_fixture:empty').tag('apps').maxTicks(160);
}

gametest('standalone_registration', (test) => {
  test.startSequence().thenIdle(3).thenExecute(() => {
    const realm = navigation(core);
    const names = screenMetadata().map(screen => screen.key.split(':').at(-1));

    test.assert(core.service('core:config') !== undefined && core.service('core:guide') === guides, 'Config and Guides are installed');
    test.assert(typeof config.open === 'function' && typeof guides.open === 'function', 'application accessors are available');
    test.assert(realm.screens.find(core.id, 'config') !== undefined && realm.screens.find(core.id, 'guide') !== undefined, 'applications publish navigation entries');
    test.assert(['guide_home', 'scope_picker', 'section_list', 'menu_list', 'config_world'].every(name => names.includes(name)), 'compiled guide and config screens exist');
  }).thenSucceed();
});

gametest('guide_stop_before_registration', (test) => {
  const owner = new Runtime();

  owner.register({ manifest: { ...manifest, namespace: 'apps_stopped_guide' }, guides: registerGuides({ commands: false }) });
  owner.stop();
  test.startSequence().thenIdle(3).thenExecute(() => {
    test.assert(!owner.registered && owner.service('core:navigation') === undefined, 'owner releases its runtime services');
  }).thenSucceed();
});

gametest('player_spawn_recovery', (test) => {
  const loaded: string[] = [];
  const detach = engineLifecycle.attach({ loaded: (target) => { if (target instanceof Entity) { loaded.push(target.id); } }, leaving: () => {} });
  const player = test.spawnSimulatedPlayer({ x: 1, y: 2, z: 1 }, 'apps_spawn', GameMode.Creative);
  let before = 0;

  test.runOnFinish(detach);
  test.startSequence().thenIdle(3).thenExecute(() => {
    test.assert(loaded.includes(player.id), 'a ready player reaches database recovery');
    before = loaded.length;
    detach();
    test.spawnSimulatedPlayer({ x: 2, y: 2, z: 1 }, 'apps_detached', GameMode.Creative);
  }).thenIdle(3).thenExecute(() => {
    test.assert(loaded.length === before, 'disposed lifecycle ignores subsequent player spawns');
  }).thenSucceed();
});
