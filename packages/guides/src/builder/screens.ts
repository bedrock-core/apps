import { guideRouteName, guideScreenNames } from '../names.ts';
import type { CompiledBlock, GuideManifest } from './types.ts';

/** Prepare one navigation module for both Rolldown targets. */
export function navigationModule(root: GuideManifest<CompiledBlock>, id: string, definition?: string): string {
  const members: string[] = [];
  const claimed = new Set<string>();

  const register = (manifest: GuideManifest<CompiledBlock>, source: string): void => {
    const { edition } = manifest;

    for (const audience of manifest.gated ? ['player', 'op'] as const : ['player'] as const) {
      const names = guideScreenNames(audience, edition);
      const pages = Object.keys(manifest.pages).filter(page => audience === 'op' || !manifest.pages[page].a).sort();
      const table = Object.fromEntries(pages.map(page => [page, names.page(page)]));

      if (audience === 'op') { manifest.opScreens = table; } else { manifest.screens = table; }

      function add(name: string, entry: 'home' | 'index' | { page: string }, back = false): void {
        if (claimed.has(name)) { throw new Error('Guide entries both compile to the screen ' + name); }

        claimed.add(name);
        const options = JSON.stringify({ entry, audience, back });

        members.push(JSON.stringify(name) + ': guideNavigationScreen(' + source + ', '
          + (definition ? '{ ...' + options + ', title, components }' : options) + ')');
      }

      add(names.home, 'home');
      add(names.homeBack, 'home', true);
      add(names.index, 'index');
      add(guideRouteName(audience, true, undefined, edition), 'index', true);

      for (const page of pages) {
        add(table[page], { page });
        add(guideRouteName(audience, true, page, edition), { page }, true);
      }
    }
  };

  register(root, 'manifest');

  for (const [edition, guide] of Object.entries(root.editions ?? {})) {
    register(guide, 'manifest.editions[' + JSON.stringify(edition) + ']');
  }

  return [
    'import { guideNavigationScreen } from \'@bedrock-core/guides/screens\';',
    'import manifest from ' + JSON.stringify('virtual:artifact/' + id) + ';',
    ...(definition ? ['import guide from ' + JSON.stringify(definition) + ';', 'const { title, components } = guide;'] : []),
    'export function shape() { return {' + members.join(',\n') + '}; }',
  ].join('\n');
}
