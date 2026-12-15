/** @jsxImportSource @bedrock-core/ui-runtime */
import { Divider, theme } from '@bedrock-core/ore-styled';
import { Disclosure, Image, Panel, Scroll, Text, type JSX } from '@bedrock-core/ui-runtime';
import { GuideIndexLink } from '../navigation/controls';
import { GuideLayout } from './GuideLayout';
import type { GuideTreeNode } from '../types';

const { spacing } = theme.tokens;

/** Page thumbnail edge in UI pixels. */
const ICON_SIZE = 16;
const ICON_ROW_HEIGHT = ICON_SIZE + 2 * spacing.sm;
const ICON_GAP = spacing.sm + spacing.xs;

/** The header box of a client-folded section: a row of text with its padding. */
const SECTION_HEADER_HEIGHT = 20;

export interface GuideHomeViewProps {
  /**
   * The sidebar as the viewing audience sees it — `visibleTree(manifest, audience)`. The home
   * screen IS the tree, so it takes the filtered one rather than a manifest plus an audience
   * to filter it by all over again.
   */
  tree: GuideTreeNode[];
  /** Header title (raw text, colorable). */
  title: string;
}

type Category = Extract<GuideTreeNode, { t: 'cat' }>;
type Page = Extract<GuideTreeNode, { t: 'page' }>;

function pageRow(node: Page, depth: number): JSX.Element {
  const height = node.descK !== undefined ? 28 : node.icon !== undefined ? ICON_ROW_HEIGHT : 20;

  return (
    <GuideIndexLink pageId={node.id} testName={`Guide index: ${node.id}`} width={'100%'} height={height} marginBottom={spacing.xs}>
      <Panel
        width={'100%'}
        height={'100%'}
        flexDirection={'row'}
        alignItems={'center'}
        gap={node.icon === undefined ? spacing.sm : ICON_GAP}
        paddingLeft={spacing.sm + depth * spacing.md}
        paddingRight={spacing.sm}
      >
        {node.icon !== undefined && <Image texture={node.icon} width={ICON_SIZE} height={ICON_SIZE} />}
        <Panel flexGrow={1} flexShrink={1} gap={spacing.xs}>
          <Text width={'100%'} shadow={true} color={[0.5, 0.78, 1]} maxLines={1} overflow={'ellipsis'}>{node.titleK}</Text>
          {node.descK !== undefined && <Text width={'100%'} color={theme.components.menuRow.textStyle.mutedRgb} maxLines={1} overflow={'ellipsis'}>{node.descK}</Text>}
        </Panel>
      </Panel>
    </GuideIndexLink>
  );
}

function sectionHeader(node: Category, depth: number, open: boolean, hovered = false): JSX.Element {
  return (
    <Panel width={'100%'} height={'100%'} background={hovered ? theme.components.menuRow.textures.backgroundHover : undefined}>
      <Panel
        width={'100%'}
        height={'100%'}
        flexDirection={'row'}
        alignItems={'center'}
        gap={spacing.sm}
        paddingLeft={spacing.sm + depth * spacing.md}
        paddingRight={spacing.sm}
      >
        <Panel width={8} height={8} alignItems={'center'} justifyContent={'center'}>
          <Image
            texture={open ? 'textures/ui/white_pixel_chevron_down' : 'textures/ui/white_pixel_chevron_right'}
            width={open ? 7 : 4}
            height={open ? 4 : 7}
          />
        </Panel>
        <Text font={'minecraftTen'} shadow={true} maxLines={1} overflow={'ellipsis'} offsetY={-2} flexGrow={1} flexShrink={1}>{node.labelK}</Text>
      </Panel>
      {!hovered && <Divider variant={'light'} position={'absolute'} left={0} top={0} width={'100%'} />}
      {!hovered && open && <Divider variant={'light'} position={'absolute'} left={0} bottom={0} width={'100%'} />}
    </Panel>
  );
}

function indexRows(nodes: GuideTreeNode[], depth: number): JSX.Element[] {
  return nodes.map((node) => {
    if (node.t === 'page') { return pageRow(node, depth); }

    return (
      <Disclosure
        header={sectionHeader(node, depth, true)}
        headerClosed={sectionHeader(node, depth, false)}
        headerHover={sectionHeader(node, depth, true, true)}
        headerClosedHover={sectionHeader(node, depth, false, true)}
        headerHeight={SECTION_HEADER_HEIGHT}
        defaultOpen={node.collapsed !== true}
      >
        {indexRows(node.children, depth + 1)}
      </Disclosure>
    );
  });
}

export function GuideHomeView({ tree, title }: GuideHomeViewProps): JSX.Element {
  return (
    <GuideLayout title={title} expanded={true}>
      <Panel flexGrow={1} padding={spacing.sm} paddingRight={spacing.xs}>
        <Scroll>
          <Panel flexDirection={'column'}>
            {indexRows(tree, 0)}
          </Panel>
        </Scroll>
      </Panel>
    </GuideLayout>
  );
}
