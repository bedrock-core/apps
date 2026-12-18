import { renderDestination } from '@bedrock-core/navigation/runtime';
import { isOperator } from '@bedrock-core/server-runtime';
import { screenForKey, transitionScreen, waitForTransition, type FunctionComponent } from '@bedrock-core/ui-runtime';
import type { Player } from '@minecraft/server';
import { guideRouteName, guideScreenNames, type GuideTransition } from '../names';
import type { GuideSidebarSource } from '../navigation/sidebar';

// Player tags are shared across packs. Dynamic properties belong to one pack UUID.
const compactTag = 'bedrock_core:guide_compact';
const fullTag = 'bedrock_core:guide_full';

function saveSize(player: Player, compact: boolean): void {
  player.addTag(compact ? compactTag : fullTag);
  player.removeTag(compact ? fullTag : compactTag);
}

function isCompact(player: Player): boolean {
  if (player.hasTag(compactTag)) { return true; }

  if (player.hasTag(fullTag)) { return false; }

  const compact = player.getDynamicProperty(compactTag) === true;

  saveSize(player, compact);

  return compact;
}

export function savedWindow(screen: FunctionComponent, player: Player, slide?: GuideTransition): FunctionComponent {
  const size = isCompact(player) ? 'compact' : 'full';

  return transitionScreen(screen, { size, enter: slide });
}

export function guideWindow(namespace: string, active: () => boolean): Pick<GuideSidebarSource, 'resize'> {
  return {
    async resize(player, { audience, back, page, edition }, compact): Promise<void> {
      saveSize(player, compact);

      if (!await waitForTransition(player) || !active()) { return; }

      const ordinary = guideScreenNames('player', edition);
      const name = audience === 'op' && !isOperator(player)
        ? back ? ordinary.homeBack : ordinary.home
        : guideRouteName(audience, back, page, edition);
      const key = namespace + ':' + name;
      const screen = screenForKey(key);

      if (!screen) { throw new Error('Missing guide destination ' + key); }

      // Replace the displayed root without pushing it or restoring its navigation checkpoint.
      await renderDestination(transitionScreen(screen, { size: compact ? 'compact' : 'full', enter: 'resize' }), player, { key });
    },
  };
}
