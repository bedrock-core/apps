import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { setupProject, run } from '../../../../builder/test-support/project.ts';

const root = fileURLToPath(new URL('../../../../', import.meta.url));

export function setup(t: TestContext, fixture: 'guides') {
  return setupProject(t, fileURLToPath(new URL('./fixtures/' + fixture, import.meta.url)), {
    '@bedrock-core/builder': join(root, 'builder'),
    '@bedrock-core/flexbox': join(root, 'ui/packages/flexbox'),
    '@bedrock-core/guides': join(root, 'apps/packages/guides'),
    '@bedrock-core/i18n': join(root, 'server/packages/i18n'),
    '@bedrock-core/navigation': join(root, 'ui/packages/navigation'),
    '@bedrock-core/ore-styled': join(root, 'ui/packages/ore-styled'),
    '@bedrock-core/server-runtime': join(root, 'server/packages/server-runtime'),
    '@bedrock-core/ui': join(root, 'ui'),
    '@bedrock-core/ui-compiler': join(root, 'ui/packages/ui-compiler'),
    '@bedrock-core/ui-runtime': join(root, 'ui/packages/ui-runtime'),
    '@minecraft': join(root, 'ui/node_modules/@minecraft'),
    'typescript-native': join(root, 'ui/node_modules/typescript-native'),
  }, ['@bedrock-core/ui-compiler']);
}

export { run };
