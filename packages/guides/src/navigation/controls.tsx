import { Link, useLinkProps, type ClientRouteDestination } from '@bedrock-core/navigation';
import { Button, theme, type ButtonProps } from '@bedrock-core/ore-styled';
import type { ButtonProps as LinkLayoutProps, JSX } from '@bedrock-core/ui-runtime';
import type { PageId } from '../types';

/** Page ids have their own route namespace, including ids such as "index". */
export const guidePageRoute = (pageId: PageId): string => `page:${pageId}`;

function guideDestination(route: string, replace = false): ClientRouteDestination {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- Consumers narrow RootNavigator to their app, but Guides owns a separate stack.
  return { route, replace } as ClientRouteDestination;
}

export function GuideButton({ edge, ...props }: ButtonProps & { edge: string }): JSX.Element {
  return Button({ ...props, ...useLinkProps(guideDestination(edge)) });
}

export function GuideFooterButton({ edge, ...props }: ButtonProps & { edge: string }): JSX.Element {
  return Button({ ...props, ...useLinkProps(edge === 'index'
    ? { action: { type: 'RESET', payload: { index: 0, routes: [{ name: 'index' }] } } }
    : guideDestination(edge, true)) });
}

export function GuideIndexLink({ pageId, ...props }: Omit<LinkLayoutProps, 'onPress'> & { pageId: PageId }): JSX.Element {
  const textures = theme.components.button.variants.transparent.textures;

  return Link({ ...props, background: textures.default, backgroundHover: theme.components.menuRow.textures.backgroundHover,
    backgroundPressed: textures.pressed, backgroundLocked: textures.default,
    ...guideDestination(guidePageRoute(pageId)) });
}
