import { defineConfig } from '@bedrock-core/builder';
import { guides } from '@bedrock-core/guides/builder';

defineConfig({
  profiles: {
    default: {
      packs: {
        gameplay: { input: 'packs/BP', output: 'dist/gameplay' },
        resources: { input: 'packs/RP', output: 'dist/resources', scripts: { tsconfig: 'tsconfig.json' } },
      },
      plugins: [guides()],
    },
  },
});
