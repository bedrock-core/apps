import { back, closeUi, navigateAsync, type DestinationOptions } from '@bedrock-core/navigation';
import { navigation, presentReference } from '@bedrock-core/navigation/core';
import { hasBackDestination, renderDestination } from '@bedrock-core/navigation/runtime';
import type { Declaration, Installation, Runtime } from '@bedrock-core/server-runtime';
import { screenForKey, waitForTransition } from '@bedrock-core/ui-runtime';
import { system, type Player } from '@minecraft/server';
import { registerGuideCommand } from './command';
import type { GuideSlide, GuideTransition } from '../names';
import { registerSidebar } from '../navigation/sidebar';
import { guideKeyFor } from './keys';
import { guideWindow, savedWindow } from './window';
import type { Guides } from './service';
import type {} from './service';

/** The registered guide entry point in each owning realm. */
export const GUIDE_APP = 'guide';

/** Options for the guide declaration. */
export interface GuidesOptions {
  /** Register the namespaced guide command. The accessor remains available when false. */
  commands?: boolean;
  /** Choose a compiled set of optional pages when the player opens the guide. */
  edition?: (player: Player) => string | undefined;
}

/** Installs compiled guide discovery, navigation and the optional command. */
export interface GuidesDeclaration extends Declaration<Guides> {
  readonly app: typeof GUIDE_APP;
}

/** Declares this addon's guide. Its owner chooses the player's permitted guide entry. */
export function registerGuides(options: GuidesOptions = {}): GuidesDeclaration {
  return {
    app: GUIDE_APP,
    install(core: Runtime, lifetime): Installation<Guides> {
      let active = true;
      let task: number | undefined;
      let release: (() => void) | undefined;

      lifetime.defer(() => {
        active = false;

        if (task !== undefined) { system.clearRun(task); }

        task = undefined;
        release?.();
        release = undefined;
      });
      const realm = navigation(core);

      const open = (player: Player, addonId = core.id, navigationOptions?: DestinationOptions): Promise<void> => {
        const entry = realm.screens.find(addonId, GUIDE_APP);

        if (entry === undefined) {
          console.warn(`[guides] '${addonId}' has no registered guide.`);

          return Promise.resolve();
        }

        return navigateAsync(entry.key, player, navigationOptions).then(() => undefined);
      };

      task = system.run(() => {
        task = undefined;

        if (!active || !core.registered) { return; }

        const home = guideKeyFor(core, core.id);

        if (home === undefined) { return; }

        const namespace = home.slice(0, home.lastIndexOf(':'));
        const transition = (owner: string, slide?: GuideSlide): GuideTransition | undefined => owner === core.id ? 'fade' : slide;

        lifetime.defer(registerSidebar(namespace, {
          ...guideWindow(namespace, () => active && core.registered),
          addons: () => {
            const rows = core.registry.all().flatMap(({ id, manifest }) => {
              const entry = realm.screens.find(id, GUIDE_APP);

              return entry ? [{ id, manifest, acceptsSlide: entry.parameters?.guideSlide?.type === 'string' }] : [];
            }).sort((left, right) => left.id.localeCompare(right.id));
            const current = rows.findIndex(row => row.id === core.id);

            return rows.map(({ id, manifest, acceptsSlide }, index) => {
              const slide: GuideSlide | undefined = !acceptsSlide || current < 0 || current === index
                ? undefined
                : index > current ? 'up' : 'down';
              const translate = manifest.header.name === 'pack.name' ? `${manifest.namespace}.pack.name` : manifest.header.name ?? id;

              return {
                id, selected: id === core.id, slide, icon: `textures/${manifest.namespace}/pack_icon`,
                transition: transition(id, slide) ?? 'switch', name: { translate },
              };
            });
          },
          open: async (player, owner, slide) => {
            if (await waitForTransition(player) && active && core.registered) {
              const guideSlide = transition(owner, slide);

              await open(player, owner, { resetHistory: true, ...guideSlide && { transition: { enter: guideSlide } } });
            }
          },
        }));

        const parameters = { guideSlide: { type: 'string', enum: ['up', 'down', 'fade'], optional: true } } as const;

        release = realm.register({ key: `${core.id}:${GUIDE_APP}`, kind: 'custom', parameters }, (player, hostOptions) => {
          const backAvailable = hasBackDestination(player);
          const key = guideKeyFor(core, core.id, { back: backAvailable, player, edition: options.edition?.(player) });

          if (key === undefined) { return false; }

          const screen = screenForKey(key);

          if (screen !== undefined) {
            const direction = hostOptions.transition?.enter ?? hostOptions.params?.guideSlide;
            const slide = !backAvailable && (direction === 'up' || direction === 'down' || direction === 'fade') ? direction : undefined;

            renderDestination(savedWindow(screen, player, slide), player, hostOptions.location, { debug: hostOptions.debug });

            return true;
          }

          void presentReference(candidate => realm.screens.reference(candidate), key, player).then((ended) => {
            if (ended === 'handed-off') { return; }

            if (ended === 'back' && back(player)) { return; }

            closeUi(player);
          });

          return true;
        });
      });

      if (options.commands !== false) { registerGuideCommand(core, (player) => { void open(player); }); }

      const accessor: Guides = { open };

      core.provideService('core:guide', accessor);

      return { value: accessor };
    },
  };
}
