import type { DisplayText } from '@bedrock-core/i18n';
import type { Player } from '@minecraft/server';
import type { GuideSlide, GuideTransition } from '../names';
import type { GuideAudience, PageId } from '../types';

export interface GuideLocation {
  audience: GuideAudience;
  edition?: string;
  back: boolean;
  page?: PageId;
}

export interface GuideAddon {
  id: string;
  selected: boolean;
  name: DisplayText;
  icon: string;
  slide?: GuideSlide;
  transition?: GuideTransition | 'switch';
}

export interface GuideSidebarSource {
  addons: () => GuideAddon[];
  open: (player: Player, owner: string, slide?: GuideSlide) => Promise<void>;
  resize: (player: Player, location: GuideLocation, compact: boolean) => Promise<void>;
}

const sources = new Map<string, GuideSidebarSource>();

export const sidebarFor = (namespace: string): GuideSidebarSource | undefined => sources.get(namespace);

export function registerSidebar(namespace: string, source: GuideSidebarSource): () => void {
  sources.set(namespace, source);

  return () => { if (sources.get(namespace) === source) { sources.delete(namespace); } };
}
