/** @jsxImportSource @bedrock-core/ui-runtime */
import { HEADER_HEIGHT } from '@bedrock-core/ore-styled';
import { createStackNavigator, createStaticNavigation } from '@bedrock-core/navigation';
import { CANONICAL_SCREEN, compiledKeyOf, Panel, Screen, Transition, TreeBoundary, useClientState, useState, type FunctionComponent,
  type JSX, type ScreenTransitions } from '@bedrock-core/ui-runtime';
import { visiblePageIds, visibleTree } from '../access';
import type { CompiledGuideOptions } from '../compiled';
import { resolveLanding } from '../landing';
import type { GuideManifest, GuideTreeNode, PageId } from '../types';
import { GuideHomeView } from '../views/GuideHome';
import { collapsedSidebarWidth, expandedSidebarWidth, GuideAddonSidebar } from '../views/GuideAddonSidebar';
import { sidebarFor } from './sidebar';
import { attachResize, GuideWindowActions } from '../views/GuideLayout';
import { GuidePageView } from '../views/GuidePage';
import { guidePageRoute } from './controls';

const borderWidth = 1;

export interface GuideNavigationOptions extends CompiledGuideOptions {
  /** Root component used for the existing guide view and navigation graph. Defaults to Screen. */
  screenRoot?: typeof Screen;
  /** Initial page when the guide has no confirmed navigation state. */
  entry?: 'home' | 'index' | { page: PageId };
  /** Return to the caller at the root; otherwise close the guide. */
  back?: boolean;
}

/** A sidebar may only offer pages mounted for this audience. */
function residentTree(tree: GuideTreeNode[], pages: ReadonlySet<PageId>): GuideTreeNode[] {
  return tree.flatMap((node): GuideTreeNode[] => {
    if (node.t === 'page') { return pages.has(node.id) ? [node] : []; }

    const children = residentTree(node.children, pages);

    return children.length === 0 ? [] : [{ ...node, children }];
  });
}

/** Mount linked articles on demand within the guide's form. */
export function guideNavigationScreen(manifest: GuideManifest, options: GuideNavigationOptions = {}): FunctionComponent {
  const audience = options.audience === 'op' && manifest.gated === true ? 'op' : 'player';
  const pageIds = visiblePageIds(manifest, audience);
  const pages = new Set(pageIds);
  const tree = residentTree(visibleTree(manifest, audience), pages);
  const { landing, hasSidebar } = resolveLanding(manifest, audience);
  const entry = options.entry ?? 'home';
  const initialRouteName = typeof entry === 'object'
    ? guidePageRoute(entry.page)
    : entry === 'index' || landing === undefined ? 'index' : guidePageRoute(landing);
  const hasIndex = hasSidebar || landing === undefined || entry === 'index';
  const isExpanded = (route: string): boolean => route === 'index' || (landing !== undefined && route === guidePageRoute(landing));

  if (typeof entry === 'object' && !pages.has(entry.page)) {
    throw new Error(`Guide '${manifest.ns}' has no page '${entry.page}' for audience '${audience}'.`);
  }

  const screens: Record<string, FunctionComponent> = Object.fromEntries(pageIds.map(pageId => [guidePageRoute(pageId),
    function GuidePage(): JSX.Element {
      return (
        <GuidePageView
          manifest={manifest}
          tree={tree}
          audience={audience}
          pageId={pageId}
          title={options.title ?? 'Guide'}
          expanded={pageId === landing}
          components={options.components}
          linkTo={guidePageRoute}
          indexTo={hasIndex ? 'index' : undefined}
        />
      );
    },
  ]));

  if (hasIndex) {
    screens.index = function GuideIndex(): JSX.Element {
      return (
        <GuideHomeView
          tree={tree}
          title={options.title ?? 'Guide'}
        />
      );
    };
  }

  const stack = createStackNavigator({ id: `guide:${manifest.ns}:${audience}${manifest.edition ? ':' + manifest.edition : ''}`, initialRouteName,
    screenOptions: { headerShown: false }, screens });
  const clientNavigation = { lazyPages: true, history: 'recent', maxStates: 512, fallback: 'error' } as const;
  const Navigation = createStaticNavigation(stack, {
    clientNavigation,
    rootBackBehavior: options.back === true ? 'caller-or-close' : 'close',
  });
  const Root = options.screenRoot ?? Screen;
  const transitions: ScreenTransitions = {
    sizes: { full: ['100%', '100%'], compact: [CANONICAL_SCREEN.width, CANONICAL_SCREEN.height] },
    enter: Transition.slide('left'), exit: Transition.slide('right'),
    actions: {
      resize: Transition.resize('full', 'compact'),
      up: Transition.slide('up'), down: Transition.slide('down'),
      switch: Transition.slide('right'), fade: Transition.fade(),
    },
    arrivals: entry === 'home' && !options.back ? ['resize', 'up', 'down', 'fade'] : ['resize'],
  };

  return function GuideScreen(props: JSX.Props): JSX.Element {
    const key = compiledKeyOf(GuideScreen);
    const namespace = key?.slice(0, key.lastIndexOf(':')) ?? manifest.ns;
    const source = sidebarFor(namespace);
    // The form keeps one size until replacement. A boolean state exposes both button looks to the compiler.
    const [compact] = useState(props.transitionSize === 'compact');
    const [expanded, setExpanded] = useClientState(isExpanded(initialRouteName));

    return (
      <Root transitions={transitions}>
        <Panel width={options.width ?? '100%'} height={options.height ?? '100%'} padding={borderWidth} background={'textures/ui/guides/frame'}>
          <Panel width={'100%'} height={'100%'}>
            <TreeBoundary transform={([tree]) => attachResize(tree, compact, ({ player }, page) =>
              source?.resize(player, { audience, back: options.back === true, page, edition: manifest.edition }, !compact))}
            >
              <Navigation onRouteChange={route => setExpanded(isExpanded(route))} />
            </TreeBoundary>
            <Panel position={'absolute'} left={0} width={expandedSidebarWidth} top={HEADER_HEIGHT} bottom={0} zIndex={2}>
              <Panel width={expanded ? '100%' : collapsedSidebarWidth} height={'100%'}>
                <GuideAddonSidebar namespace={namespace} />
              </Panel>
            </Panel>
            <GuideWindowActions />
          </Panel>
        </Panel>
      </Root>
    );
  };
}
