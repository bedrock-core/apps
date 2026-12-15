/** @jsxImportSource @bedrock-core/ui-runtime */
import type { DisplayText } from '@bedrock-core/i18n';
import { CommonActions, Link } from '@bedrock-core/navigation';
import { HEADER_HEIGHT, theme, Trail } from '@bedrock-core/ore-styled';
import { Button, Image, Panel, useExit, type JSX, type PressEvent } from '@bedrock-core/ui-runtime';
import { childElements } from '@bedrock-core/ui-runtime/compile';
import { collapsedSidebarWidth, expandedSidebarWidth } from './GuideAddonSidebar';

const header = theme.components.header;
const actionsWidth = 2 * header.iconSize + header.gap;

// Window controls belong to the form. Attach their server callbacks after the
// navigator has planned the article links, keeping its reading history local.
export function attachResize(tree: JSX.Element, compact: boolean, resize: (event: PressEvent, page?: string) => unknown): JSX.Element {
  if (tree.type === 'guide-resize') {
    const page = typeof tree.props.page === 'string' ? tree.props.page : undefined;
    const hover = compact ? header.textures.maximizeHover : header.textures.minimizeHover;

    return (
      <Button
        testName={'Resize guide'}
        transition={'resize'}
        width={header.iconSize}
        height={header.iconSize}
        onPress={(event: PressEvent) => resize(event, page)}
        background={compact ? header.textures.maximize : header.textures.minimize}
        backgroundHover={hover}
        backgroundPressed={hover}
      />
    );
  }

  const children = childElements(tree.props.children);
  let changed = false;
  const next = children.map((child) => {
    const result = attachResize(child, compact, resize);

    if (result !== child) { changed = true; }

    return result;
  });

  return changed ? { ...tree, props: { ...tree.props, children: next } } : tree;
}

export function GuideWindowActions(): JSX.Element {
  const close = useExit();

  return (
    <Panel
      position={'absolute'}
      right={header.padding}
      top={header.padding}
      width={header.iconSize}
      height={header.iconSize}
      zIndex={5}
    >
      <Button
        testName={'Close'}
        width={header.iconSize}
        height={header.iconSize}
        onPress={close}
        background={header.textures.close}
        backgroundHover={header.textures.closeHover}
        backgroundPressed={header.textures.closePressed}
      />
    </Panel>
  );
}

export function GuideLayout({ title, page, breadcrumbs = [], expanded, children }: {
  title: string; page?: string; breadcrumbs?: DisplayText[]; expanded: boolean; children: JSX.Node;
}): JSX.Element {
  const sidebarWidth = expanded ? expandedSidebarWidth : collapsedSidebarWidth;

  return (
    <Panel width={'100%'} height={'100%'}>
      <Panel
        height={HEADER_HEIGHT}
        flexDirection={'row'}
        alignItems={'center'}
        padding={header.padding}
        gap={header.gap}
        background={header.textures.background}
      >
        <Panel width={actionsWidth}>
          <Link
            action={CommonActions.goBack()}
            whenCanGoBack={true}
            testName={'Back'}
            width={header.iconSize}
            height={header.iconSize}
            background={header.textures.back}
            backgroundHover={header.textures.backHover}
            backgroundPressed={header.textures.backPressed}
          />
        </Panel>
        <Trail segments={[title, ...breadcrumbs]} flexGrow={1} flexShrink={1} />
        <Panel width={actionsWidth} height={header.iconSize}>
          {{ type: 'guide-resize', props: { page } }}
        </Panel>
      </Panel>
      <Panel flexDirection={'row'} flexGrow={1} flexBasis={0}>
        <Image
          position={'absolute'}
          left={-1}
          top={0}
          bottom={-1}
          width={sidebarWidth + 2}
          texture={theme.components.card.variants.default.textures.background}
        />
        <Panel width={sidebarWidth} height={'100%'} />
        <Panel flexGrow={1} flexBasis={0} height={'100%'}>
          <Image
            position={'absolute'}
            left={0}
            top={0}
            width={'100%'}
            height={'100%'}
            texture={'textures/ui/White'}
            color={[0.06, 0.06, 0.07]}
            alpha={0.8}
          />
          <Panel width={'100%'} height={'100%'} zIndex={1}>{children}</Panel>
        </Panel>
      </Panel>
    </Panel>
  );
}
