import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import picomatch from 'picomatch';
import { isBehaviorPack } from '@bedrock-core/builder';
import type { Artifact, BuildPlugin, BuildHooks, FileContext, FileRef, PackInfo } from '@bedrock-core/builder';
import { assembleLocale, buildManifest, compileGuidePage, type LocaleBuild, type Report } from './build.ts';
import { keyPrefix } from './keys.ts';
import { inlineLinkedText, linksByKey } from './linked.ts';
import { reconcileLocale, summarizeKeysByPage } from './locales.ts';
import { readPngSize } from './png.ts';
import type { GuidePageCompilation, GuidesSettings } from './types.ts';
import { navigationModule } from './screens.ts';

export type { GuidesSettings } from './types.ts';

function inside(root: string, name: string): string {
  const absolute = resolve(root, name);
  const local = relative(root, absolute);

  if (!local || isAbsolute(local) || local === '..' || local.startsWith('..' + sep)) {
    throw new Error('Guide path must be inside ' + root + ': ' + name);
  }

  return local.replaceAll('\\', '/');
}

type Locale = { pages: Map<string, FileRef>; categories: Map<string, Record<string, unknown>> };

async function compile(context: FileContext, directory: string, settings: GuidesSettings,
  included: (path: string) => boolean, excluded: (path: string) => boolean): Promise<{ manifest: ReturnType<typeof buildManifest>; tables: Record<string, Record<string, string>> }> {
  const byLocale = new Map<string, Locale>();
  const resource = context.pack;

  for (const file of context.files) {
    const [locale, ...parts] = file.path.slice(directory.length + 1).split('/');
    const name = parts.join('/');

    const category = /(^|\/)_category_\.json(?:c|5)?$/.test(name);

    if (!category && !(/\.mdx?$/i.test(name) && included(name) && !excluded(name))) { continue; }

    const data = byLocale.get(locale) ?? { pages: new Map(), categories: new Map() };

    byLocale.set(locale, data);

    if (category) {
      const value = await context.readJson(file);

      if (!value || Array.isArray(value) || typeof value !== 'object') { throw new Error('Invalid guide category: ' + file.path); }

      const folder = parts.slice(0, -1).join('/');

      if (data.categories.has(folder)) { throw new Error('Duplicate guide category: ' + folder); }

      data.categories.set(folder, value);
    } else {
      const id = name.replace(/\.mdx?$/i, '');

      if (data.pages.has(id)) { throw new Error('More than one guide source defines ' + locale + '/' + id); }

      data.pages.set(id, file);
    }
  }

  const defaultLocale = settings.defaultLocale ?? 'en_US';
  const base = byLocale.get(defaultLocale);

  if (!base?.pages.size) { throw new Error('Guide needs pages under ' + directory + '/' + defaultLocale); }

  const namespace = context.pack.namespace;

  if (!namespace) { throw new Error('Guide resource pack ' + resource.id + ' needs a manifest namespace'); }

  const prefix = keyPrefix(namespace);
  const limit = settings.maxCodeLineBytes ?? 60;
  const errors: string[] = [];
  const report = (locale: string): Report => ({
    warn: (scope, message) => console.warn('[guides:' + context.pack.id + '] ' + locale + '/' + scope + ': ' + message),
    error: (scope, message) => errors.push(locale + '/' + scope + ': ' + message),
  });
  const targets = new Set(base.pages.keys());
  const builds = new Map<string, LocaleBuild>();
  const locales = [...byLocale.keys()].sort();

  for (const locale of locales) {
    const data = byLocale.get(locale)!;
    const compiled = new Map<string, GuidePageCompilation>();

    for (const [pageId, file] of data.pages) {
      const source = await context.readText(file);

      try {
        const page = await context.reuse('guide:' + context.pack.id + ':' + locale + '/' + pageId,
          [prefix, limit, source, resource.root], async (watch) => {
            const textures = new Set<string>();
            const value = compileGuidePage({ source, pageId, prefix, maxCodeLineBytes: limit, imageSize(src) {
              const texture = resolve(resource.root, inside(resource.root, src + '.png'));

              textures.add(texture);

              return existsSync(texture) ? readPngSize(readFileSync(texture)) : undefined;
            } });

            await Promise.all([...textures].map(watch));

            return value;
          });

        compiled.set(pageId, page);
      } catch (error) { report(locale).error(pageId, String(error)); }
    }

    builds.set(locale, assembleLocale(compiled, data.categories, prefix, report(locale), targets));
  }

  const primary = builds.get(defaultLocale)!;
  const manifest = buildManifest({ build: primary, categories: base.categories, prefix, ns: namespace, defaultLocale, locales, report: report(defaultLocale) });
  const language = new Map([[defaultLocale, primary.lang]]);
  const links = new Map([[defaultLocale, linksByKey(primary.pages)]]);

  for (const [locale, translated] of builds) {
    if (locale === defaultLocale) { continue; }

    const { filled, missing, extra } = reconcileLocale(primary.lang, translated.lang);

    for (const [keys, message] of [[missing, 'untranslated keys filled from ' + defaultLocale], [extra, 'keys have no ' + defaultLocale + ' counterpart']] as const) {
      if (keys.length) { report(locale)[settings.strictLocales ? 'error' : 'warn']('parity', message + ': ' + summarizeKeysByPage(keys, prefix).join(', ')); }
    }

    language.set(locale, filled);
    links.set(locale, linksByKey(translated.pages));
  }

  if (errors.length) { throw new Error('Guides compilation failed:\n' + errors.join('\n')); }

  // All editions reference the same compiled blocks. Rewrite each source page just once.
  inlineLinkedText(Object.fromEntries([...primary.pages].map(([id, page]) => [id, page.blocks])), language, links, defaultLocale);

  return { manifest, tables: Object.fromEntries([...language].map(([locale, entries]) => [locale, Object.fromEntries(entries)])) };
}

/** Compile each resource pack's guide and expose its registration to linked scripts. */
export function guides(settings: GuidesSettings = {}): BuildPlugin {
  const screens = settings.compileScreens !== false;
  const includes = picomatch(settings.include ?? ['**/*.md', '**/*.mdx']);
  const excludes = picomatch(settings.exclude ?? []);
  const limit = settings.maxCodeLineBytes ?? 60;

  if (!Number.isInteger(limit) || limit < 4 || limit > 80) { throw new Error('maxCodeLineBytes must be an integer between 4 and 80'); }

  return {
    name: 'guides',
    filter: { kind: 'resource' },
    when(pack): boolean {
      const folder = inside(pack.root, settings.sourceDir ?? 'guides');

      return pack.files.some((file) => {
        if (!file.path.startsWith(folder + '/') || !/\.mdx?$/i.test(file.path)) { return false; }

        const [, ...parts] = file.path.slice(folder.length + 1).split('/');
        const page = parts.join('/');

        return parts.length > 0 && includes(page) && !excludes(page);
      });
    },
    requires: screens ? { after: ['ui'] } : undefined,
    configResolved(api): BuildHooks {
      const folder = inside(api.root, settings.sourceDir ?? 'guides');

      const resources = api.selectedPacks;
      const linked = (consumer: PackInfo): PackInfo[] => resources.filter(pack => consumer.dependencies.includes(pack.id));

      const defaultGuide = (consumer: PackInfo): PackInfo | undefined => {
        const guides = linked(consumer);
        const choices = guides.length > 1 ? guides.filter(pack => pack.namespace === consumer.namespace) : guides;

        return choices.length === 1 ? choices[0] : undefined;
      };

      const resolveId: BuildHooks['resolveId'] = screens
        ? (['build-time', 'runtime'] as const).map(target => ({
            filter: { target }, includeLinked: true,
            handler(source): ReturnType<typeof this.resolve> | null {
              if (source !== '@bedrock-core/ore-styled' && source !== '@bedrock-core/navigation'
                && !source.startsWith('@bedrock-core/navigation/') && source !== '@bedrock-core/server-runtime'
                && !source.startsWith('@bedrock-core/server-runtime/')) { return null; }

              return this.resolve(source, join(api.root, 'package.json'), { skipSelf: true });
            },
          }))
        : [];

      const group = (pack: PackInfo): string => 'ui:screens:' + pack.id + ':guides';
      const registration = (pack: PackInfo) => `virtual:guides/registration/${pack.id}` as const;
      const manifestId = (id: string): string => 'guides:' + id + ':manifest';

      const buildPack: BuildHooks['buildPack'] = {
        filter: { id: folder + '/**/*' },
        artifacts: pack => ({ produces: [manifestId(pack.id), ...screens ? [group(pack)] : []] }),
        async handler(resource) {
          this.consume(this.files.map(file => file.absolutePath));
          const { manifest, tables } = await compile(this, folder, settings, includes, excludes);
          const consumers = api.packs.filter(pack => isBehaviorPack(pack) && pack.dependencies.includes(resource.id));
          const id = manifestId(resource.id);
          const outputs: Artifact[] = [];

          if (screens) {
            const path = inside(resource.root, settings.screensDir ?? 'ui/guides');

            if (!path.startsWith('ui/') && path !== 'ui') { throw new Error('Guide screensDir must be under resource pack ui/'); }

            const definitions = this.files.filter(file => file.path === folder + '/guide.ts' || file.path === folder + '/guide.tsx');

            if (definitions.length > 1) { throw new Error('Guide resource pack ' + resource.id + ' must use only one of guide.ts and guide.tsx in ' + folder); }

            const code = navigationModule(manifest, id, definitions[0]?.absolutePath);
            const compiled = `virtual:guides/screens/${resource.id}` as const;

            for (const pack of [resource, ...consumers]) { outputs.push({ kind: 'module', pack: pack.id, id: compiled, code }); }

            outputs.push({ kind: 'intermediate', id: group(resource), value: { compiled, app: 'guides_' + resource.id,
              source: path + '/' + resource.id, registration: registration(resource), defaultLocale: manifest.defaultLocale, languages: tables } });
          }

          // The manifest contains only the JSON data produced by the Markdown compiler.
          const value = JSON.parse(JSON.stringify(manifest));

          if (settings.manifestPath) {
            const path = inside(resource.root, settings.manifestPath);

            if (path === folder || path.startsWith(folder + '/') || !path.endsWith('.json')) { throw new Error('Guide manifestPath must be JSON outside the guide source directory'); }

            outputs.push({ kind: 'json', pack: resource.id, path, value, id, pretty: settings.pretty ?? this.pretty });
          } else { outputs.push({ kind: 'intermediate', id, value }); }

          const base = '@bedrock-core/generated/guides';
          const scoped = base + '/' + resource.id;
          const moduleNames = new Set([scoped]);

          if (resource.id === resources[0].id) { moduleNames.add(base); }

          for (const consumer of [resource, ...consumers]) {
            const imports = [scoped];

            if (consumer === resource || defaultGuide(consumer)?.id === resource.id) {
              imports.push(base);

              if (consumer !== resource) {
                const behaviorAlias = base + '/' + consumer.id;

                imports.push(behaviorAlias);
                moduleNames.add(behaviorAlias);
              }
            }

            outputs.push({ kind: 'module', pack: consumer.id, id: `virtual:guides/manifest/${resource.id}`, imports,
              code: 'export { default } from ' + JSON.stringify('virtual:artifact/' + id) + ';' });
          }

          for (const [locale, entries] of Object.entries(tables)) { outputs.push({ kind: 'lang', pack: resource.id, locale, entries }); }

          outputs.push({ kind: 'declaration', path: 'guides/' + resource.id + '.d.ts', content: [...moduleNames].map(name =>
            'declare module ' + JSON.stringify(name) + ' { const manifest: import(\'@bedrock-core/guides\').GuideManifest; export default manifest; }\n').join('') });

          return outputs;
        },
      };

      const declaration = fileURLToPath(new URL('../../src/server/declaration.ts', import.meta.url)).replaceAll('\\', '/');

      return {
        resolveId, buildPack,
        transform: screens
          ? {
              filter: { kind: 'behavior', id: '**/src/server/declaration.ts' },
              includeLinked: true,
              handler(code, id, { pack }): string | null {
                if (id.replaceAll('\\', '/') !== declaration) { return null; }

                const resource = defaultGuide(pack);

                if (!resource) {
                  const ids = linked(pack).map(rp => rp.id).join(', ');

                  throw new Error('Cannot choose a guide for ' + pack.id + ' from ' + ids + '. Give its guide resource pack the behavior pack namespace.');
                }

                return code + '\nimport ' + JSON.stringify(registration(resource)) + ';\n';
              },
            }
          : undefined,
      };
    },
  };
}

export default guides;
