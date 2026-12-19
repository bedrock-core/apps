import { join, relative } from 'node:path';
import ts from 'typescript';
import type { FileContext, FileRef, ImportedCall, PackInfo } from '@bedrock-core/builder';

export type ConfigCall = Pick<ImportedCall, 'file' | 'line' | 'column'> & Partial<Pick<ImportedCall, 'evaluateArgument'>>;

const options: ts.CompilerOptions = {
  target: ts.ScriptTarget.Latest, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowJs: true, noLib: true, types: [],
};

function entries(owner: PackInfo): FileRef[] {
  const { modules } = owner.manifest;

  if (!Array.isArray(modules)) { return []; }

  const paths = new Set(modules.flatMap(item => item && typeof item === 'object' && !Array.isArray(item)
    && item.type === 'script' && typeof item.entry === 'string'
    ? [item.entry]
    : []));

  return owner.files.filter(file => paths.has(file.path));
}

/** Follow the same value imports and re-exports as the script entry graph. */
function runtimeImport(node: ts.Node): boolean {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    const bindings = clause?.namedBindings;

    if (clause?.isTypeOnly) { return false; }

    return !!clause?.name || !bindings || !ts.isNamedImports(bindings)
      || !bindings.elements.length || bindings.elements.some(item => !item.isTypeOnly);
  }

  if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
    const bindings = node.exportClause;

    return !bindings || !ts.isNamedExports(bindings) || bindings.elements.some(item => !item.isTypeOnly);
  }

  return false;
}

/** Builder indexes direct imports. Follow local re-exports back to the same API symbol. */
export function indirectCalls(owner: PackInfo): ConfigCall[] {
  const roots = entries(owner).map(file => file.absolutePath);

  if (!roots.length) { return []; }

  const config = ts.findConfigFile(owner.root, ts.sys.fileExists);
  const project = config
    ? ts.getParsedCommandLineOfConfigFile(config, {}, {
        ...ts.sys,
        readDirectory: () => [],
        onUnRecoverableConfigFileDiagnostic(diagnostic) {
          throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
        },
      })
    : undefined;
  const settings = { ...project?.options, ...options };
  const host = ts.createCompilerHost(settings, true);
  const read = host.getSourceFile;
  const marker = ts.createSourceFile(join(owner.root, '__config_api.d.ts'),
    'declare module "@bedrock-core/config" { export function registerConfig(...args: unknown[]): unknown; }', ts.ScriptTarget.Latest);

  // Only walk authored code. Neither packages nor similarly named user functions own the marker.
  host.getSourceFile = (name, ...args): ts.SourceFile | undefined => {
    if (ts.sys.resolvePath(name) === ts.sys.resolvePath(marker.fileName)) { return marker; }

    return /[/\\]node_modules[/\\]/.test(name) ? undefined : read(name, ...args);
  };

  host.resolveModuleNameLiterals = (imports, file): ts.ResolvedModuleWithFailedLookupLocations[] =>
    imports.map(specifier => runtimeImport(specifier.parent)
      ? ts.resolveModuleName(specifier.text, file, settings, host)
      : { resolvedModule: undefined });

  const program = ts.createProgram([...roots, marker.fileName], settings, host);
  const checker = program.getTypeChecker();
  const calls: ConfigCall[] = [];

  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node) && checker.getResolvedSignature(node)?.declaration?.getSourceFile() === marker) {
      const file = node.getSourceFile();
      const { line, character } = file.getLineAndCharacterOfPosition(node.getStart());

      calls.push({
        file: { path: relative(owner.root, file.fileName).replaceAll('\\', '/'), absolutePath: file.fileName },
        line: line + 1, column: character + 1,
      });
    }

    ts.forEachChild(node, visit);
  }

  for (const file of program.getSourceFiles()) {
    if (!file.isDeclarationFile) { visit(file); }
  }

  return calls;
}

export async function computedDefinition(context: FileContext, owner: PackInfo, call: ConfigCall): Promise<unknown> {
  const file = call.file.absolutePath;
  const anchor = owner.files.find(input => input.path === call.file.path) ?? entries(owner)[0];

  if (!anchor) { throw new Error('Missing behavior script entry'); }

  const { value } = await context.evaluateModule(anchor, {
    pack: owner, minecraft: true,
    entryCode: 'export { default } from ' + JSON.stringify(file) + ';',
    sourceOverrides: { [file]: definitionModule(call) },
  });

  return value;
}

/**
 * Keep the first argument and its lexical dependencies. Builder resolves imports
 * from the original file, so aliases, resource transforms and watch inputs stay intact.
 */
function definitionModule(call: ConfigCall): string {
  const path = call.file.absolutePath;
  const program = ts.createProgram([path], { ...options, noResolve: true });
  const checker = program.getTypeChecker();
  const file = program.getSourceFile(path);

  if (!file) { throw new Error('Could not read ' + path); }

  const offset = file.getPositionOfLineAndCharacter(call.line - 1, call.column - 1);

  function locate(node: ts.Node): ts.CallExpression | undefined {
    if (node.end <= offset || node.pos > offset) { return; }

    if (ts.isCallExpression(node) && node.getStart(file) === offset) { return node; }

    return ts.forEachChild(node, locate);
  }

  const argument = locate(file)?.arguments[0];

  if (!argument || ts.isSpreadElement(argument)) { throw new Error('Expected a config definition as the first argument'); }

  const selected = new Set<ts.Node>();

  function collect(root: ts.Node): void {
    function visit(node: ts.Node): void {
      if (ts.isTypeNode(node)) { return; }

      if (ts.isIdentifier(node)) {
        const symbol = ts.isShorthandPropertyAssignment(node.parent)
          ? checker.getShorthandAssignmentValueSymbol(node.parent)
          : checker.getSymbolAtLocation(node);

        for (const declaration of symbol?.declarations ?? []) {
          if (root.pos <= declaration.pos && declaration.end <= root.end) { continue; }

          include(declaration);
        }
      }

      ts.forEachChild(node, visit);
    }

    visit(root);
  }

  function include(declaration: ts.Declaration): void {
    if (ts.isImportSpecifier(declaration) || ts.isNamespaceImport(declaration) || ts.isImportClause(declaration)) {
      const statement = ts.findAncestor(declaration, ts.isImportDeclaration);

      if (statement) { selected.add(statement); }

      return;
    }

    if (ts.isBindingElement(declaration)) {
      const binding = ts.findAncestor(declaration, node => ts.isVariableDeclaration(node) || ts.isParameter(node));

      if (binding) { include(binding); }

      return;
    }

    if (ts.isParameter(declaration)) {
      throw new Error('Config depends on runtime parameter ' + declaration.name.getText(file));
    }

    if (selected.has(declaration)) { return; }

    if (ts.isVariableDeclaration(declaration) || ts.isFunctionDeclaration(declaration)
      || ts.isClassDeclaration(declaration) || ts.isEnumDeclaration(declaration)) {
      selected.add(declaration);
      collect(declaration);
    }
  }

  collect(argument);

  // Recreate only the blocks that supply settings, preserving lexical shadowing.
  let expression = argument.getText(file);

  for (let scope: ts.Node | undefined = argument.parent; scope; scope = scope.parent) {
    if (!ts.isBlock(scope) && !ts.isSourceFile(scope)) { continue; }

    const statements: string[] = [];

    for (const node of scope.statements) {
      if (ts.isVariableStatement(node)) {
        for (const binding of node.declarationList.declarations) {
          if (selected.has(binding)) { statements.push('const ' + binding.getText(file) + ';'); }
        }
      } else if (selected.has(node)) {
        const prefix = ts.canHaveModifiers(node) && ts.getModifiers(node)?.find(modifier => modifier.kind === ts.SyntaxKind.DefaultKeyword);

        statements.push(prefix ? file.text.slice(prefix.end, node.end) : node.getText(file));
      }
    }

    const declarations = statements.join('\n');

    if (scope === file) { return declarations + '\nexport default (' + expression + ');'; }

    if (statements.length) { expression = '(() => {\n' + declarations + '\nreturn (' + expression + ');\n})()'; }
  }

  throw new Error('Could not locate config scope');
}
