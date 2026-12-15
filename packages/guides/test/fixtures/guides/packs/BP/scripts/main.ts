import { registerGuides } from '@bedrock-core/guides/server';

export const fieldGuide = registerGuides({ commands: false });
export { default as guideManifest } from '@bedrock-core/generated/guides';
