import { defineConfig } from '@bedrock-core/builder';

defineConfig({
  defaultProfile: 'test',
  profiles: {
    test: {
      packs: {
        behaviorPack: { input: './packs/BP', output: './build/BP', scripts: { tsconfig: 'tsconfig.json' } },
      },
    },
  },
});
