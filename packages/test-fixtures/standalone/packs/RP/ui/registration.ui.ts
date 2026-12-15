import manifest from '../../BP/manifest.json';

export default {
  manifest,
  config: {
    app: 'config',
    compiled: '@bedrock-core/config/compiled',
    definition: { server: { enabled: { type: 'boolean', default: true, label: 'Enabled' } } },
  },
} as const;
