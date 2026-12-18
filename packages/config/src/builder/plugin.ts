import type { Artifact, BuildHooks, BuildPlugin, PackInfo, TransformHandler } from '@bedrock-core/builder';

/** Discover the UI declaration in its owning script graph and shape the linked resource pack. */
export function config(): BuildPlugin {
  return {
    name: 'config',
    filter: { kind: 'resource' },
    requires: { after: ['ui'] },
    configResolved(api): BuildHooks {
      const registrations = new Map<string, { file: string; module: string }>();

      function target(owner: PackInfo): PackInfo | undefined {
        const linked = api.selectedPacks.filter(pack => owner.dependencies.includes(pack.id));
        const matches = linked.length > 1 ? linked.filter(pack => pack.namespace === owner.namespace) : linked;

        return matches.length === 1 ? matches[0] : undefined;
      }

      const group = (resource: PackInfo): string => 'ui:screens:' + resource.id + ':config';

      return {
        buildPack: {
          artifacts: resource => ({ producesPrefixes: [group(resource)] }),
          async handler(resource): Promise<Artifact[] | void> {
            const owners = api.packs.filter(pack => pack.kind === 'behavior' && pack.dependencies.includes(resource.id));
            const declarations = [];

            for (const owner of owners) {
              const calls = await this.findCalls({ pack: owner, from: '@bedrock-core/config', imported: 'registerConfig' });

              if (!calls.length) { continue; }

              const selected = target(owner);

              if (!selected) {
                throw new Error('Config screens for ' + owner.id + ' need one linked resource pack. For multiple links, match the behavior pack namespace.');
              }

              if (selected.id === resource.id) {
                for (const call of calls) { declarations.push({ call, owner }); }
              }
            }

            if (!declarations.length) { return; }

            if (declarations.length > 1) {
              const sites = declarations.map(({ owner, call }) => owner.id + '/' + call.file.path + ':' + call.line);

              throw new Error('Declare registerConfig once for ' + resource.id + ': ' + sites.join(', '));
            }

            const [{ owner, call }] = declarations;
            const source = call.file.path + ':' + call.line + ':' + call.column;
            const definition = await call.evaluateArgument(0);

            if (definition === null || typeof definition !== 'object' || Array.isArray(definition)) {
              throw new Error(source + ' requires a static config definition object.');
            }

            const registration = 'virtual:config/registration/' + resource.id;

            registrations.set(owner.id, { file: call.file.absolutePath.replaceAll('\\', '/'), module: registration });

            return [{
              kind: 'intermediate', id: group(resource),
              value: { app: 'config', compiled: '@bedrock-core/config/compiled', definition, source: 'ui/config/' + resource.id, registration },
            }];
          },
        },
        transform: {
          includeLinked: true,
          filter: { kind: 'behavior', target: 'runtime', id: /\.[cm]?[jt]sx?$/ },
          handler(code, id, { pack }): ReturnType<TransformHandler> {
            const registration = registrations.get(pack.id);

            if (!registration || id.replaceAll('\\', '/') !== registration.file) { return null; }

            const output = new api.javascript.RolldownMagicString(code);

            output.append('\nimport ' + JSON.stringify(registration.module) + ';\n');

            return { code: output.toString(), map: output.generateMap({ source: id, includeContent: true }) };
          },
        },
      };
    },
  };
}

export default config;
