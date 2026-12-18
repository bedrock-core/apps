import { defineConfig } from '@bedrock-core/builder';
import { config } from '@bedrock-core/config/builder';
import { i18n } from '@bedrock-core/i18n/builder';
import { ui } from '@bedrock-core/ui-compiler';

defineConfig({
  profiles: {
    default: {
      packs: {
        gameplay: { input: 'packs/BP', output: 'dist/gameplay' },
        resources: { input: 'packs/RP', output: 'dist/resources' },
        shared: { input: 'packs/shared', output: 'dist/shared' },
      },
      plugins: [i18n(), config(), ui()],
    },
  },
});
