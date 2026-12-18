import { defineConfig } from '@bedrock-core/builder';
import { i18n } from '@bedrock-core/i18n/builder';
import { config } from '@bedrock-core/config/builder';
import { guides } from '@bedrock-core/guides/builder';
import { ui } from '@bedrock-core/ui-compiler';

defineConfig({
  profiles: {
    test: {
      packs: {
        gameplay: { input: 'packs/BP', output: 'build/BP', scripts: { tsconfig: 'tsconfig.json' } },
        resources: { input: 'packs/RP', output: 'build/RP', scripts: { tsconfig: 'tsconfig.json' } },
      },
      plugins: [i18n(), config(), guides(), ui()],
    },
  },
});
