import { defineConfig } from '@bedrock-core/builder';
import { guides } from '@bedrock-core/guides/builder';
import { i18n } from '@bedrock-core/i18n/builder';
import { ui } from '@bedrock-core/ui-compiler';

defineConfig({
  profiles: {
    default: {
      packs: {
        gameplay: { input: 'packs/BP', output: 'dist/gameplay' },
        resources: { input: 'packs/RP', output: 'dist/resources', scripts: { tsconfig: 'tsconfig.json' } },
      },
      plugins: [i18n(), guides(), ui()],
    },
  },
});
