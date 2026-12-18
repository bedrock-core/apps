import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { setupProject, run } from '@bedrock-core/builder/testing';

const root = fileURLToPath(new URL('../../../', import.meta.url));

export function setup(t: TestContext, fixture: 'guides') {
  return setupProject(t, fileURLToPath(new URL('./fixtures/' + fixture, import.meta.url)), {
    '@bedrock-core/builder': join(root, 'node_modules/@bedrock-core/builder'),
    '@bedrock-core/flexbox': join(root, 'node_modules/@bedrock-core/flexbox'),
    '@bedrock-core/guides': join(root, 'packages/guides'),
    '@bedrock-core/i18n': join(root, 'node_modules/@bedrock-core/i18n'),
    '@bedrock-core/navigation': join(root, 'node_modules/@bedrock-core/navigation'),
    '@bedrock-core/ore-styled': join(root, 'node_modules/@bedrock-core/ore-styled'),
    '@bedrock-core/server-runtime': join(root, 'node_modules/@bedrock-core/server-runtime'),
    '@bedrock-core/ui': join(root, 'node_modules/@bedrock-core/ui'),
    '@bedrock-core/ui-compiler': join(root, 'node_modules/@bedrock-core/ui-compiler'),
    '@bedrock-core/ui-runtime': join(root, 'node_modules/@bedrock-core/ui-runtime'),
    '@minecraft': join(root, 'node_modules/@minecraft'),
    'typescript-native': join(root, 'node_modules/typescript-native'),
  });
}

export { run };
