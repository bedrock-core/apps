export default {
  profiles: {
    default: {
      packs: {
        gameplay: { input: 'packs/BP', output: 'dist/gameplay' },
        resources: { input: 'packs/RP', output: 'dist/resources', scripts: { tsconfig: 'tsconfig.json' } },
      },
      plugins: [{ module: '@bedrock-core/guides/builder' }],
    },
  },
};
