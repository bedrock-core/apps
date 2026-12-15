export default {
  profiles: {
    test: {
      packs: {
        gameplay: { input: 'packs/BP', output: 'build/BP', scripts: { tsconfig: 'tsconfig.json' } },
        resources: { input: 'packs/RP', output: 'build/RP', scripts: { tsconfig: 'tsconfig.json' } },
      },
      plugins: [{ module: '@bedrock-core/i18n/builder' }, { module: '@bedrock-core/guides/builder' }],
    },
  },
};
