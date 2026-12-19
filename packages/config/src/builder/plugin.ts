import { readFile } from 'node:fs/promises';
import type { Artifact, BuildHooks, BuildPlugin, PackInfo, TransformHandler } from '@bedrock-core/builder';

type JsonValue = Extract<Artifact, { kind: 'intermediate' }>['value'];

function jsonDefinition(value: unknown, source: string): JsonValue {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(source + ' requires a config definition object.');
  }

  const ancestors = new Set<object>();

  function json(entry: unknown, path: string): JsonValue {
    if (entry === null || typeof entry === 'string' || typeof entry === 'boolean' || (typeof entry === 'number' && Number.isFinite(entry))) {
      return entry;
    }

    if (typeof entry !== 'object' || ancestors.has(entry)) {
      throw new Error(source + ' has a non-JSON config value at ' + path);
    }

    ancestors.add(entry);

    try {
      if (Array.isArray(entry)) {
        return Array.from(entry, (item, index) => json(item, path + '[' + index + ']'));
      }

      const prototype: unknown = Object.getPrototypeOf(entry);

      if (prototype !== Object.prototype && prototype !== null) {
        throw new Error(source + ' has a non-JSON config value at ' + path);
      }

      return Object.fromEntries(Object.entries(entry).map(([key, item]) => [key, json(item, path + '.' + key)]));
    } finally {
      ancestors.delete(entry);
    }
  }

  return json(value, 'definition');
}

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
          artifacts: resource => ({ producesPrefixes: [group(resource)], importPrefixes: ['i18n:' + resource.id + ':'] }),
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
            const authored = await readFile(call.file.absolutePath, 'utf8');
            const module = api.javascript.parseSync(call.file.absolutePath, authored).program;
            const declaration = module.body.find((statement) => {
              if (statement.type !== 'ExportDefaultDeclaration' || statement.declaration.type !== 'CallExpression') { return false; }

              const lines = authored.slice(0, statement.declaration.start).split('\n');

              return lines.length === call.line && lines[lines.length - 1].length + 1 === call.column;
            });
            let definition: JsonValue;

            if (declaration) {
              const { value } = await this.evaluateModule(call.file, { pack: owner, minecraft: true });

              if (!value || typeof value !== 'object' || !('app' in value) || value.app !== 'config' || !('definition' in value)) {
                throw new Error(source + ' must export a Config declaration.');
              }

              definition = jsonDefinition(value.definition, source);
            } else {
              // Existing inline registrations with literal schemas need no module execution.
              try {
                definition = await call.evaluateArgument(0);
              } catch (error) {
                throw new Error(source + ' could not read the Config definition. Export registerConfig(...) as the default of a declaration module for computed schemas.', { cause: error });
              }

              if (definition === null || typeof definition !== 'object' || Array.isArray(definition)) {
                throw new Error(source + ' requires a static config definition object.');
              }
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
