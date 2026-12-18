/** @jsxImportSource @bedrock-core/ui-runtime */
import { ConfigSidebar, type ConfigSidebarProps } from './ConfigSidebar';
import { ConfigRow } from './ConfigRow';
import { Button as OreButton, theme } from '@bedrock-core/ore-styled';
import type { DisplayText } from '@bedrock-core/i18n';
import { Button, Image, List, Panel, Scroll, Text, type FunctionComponent, type JSX, type PressEvent } from '@bedrock-core/ui-runtime';
import { i18n } from '../i18n';
import { ConfigFrame, ConfigPage, CONFIG_BODY_PADDING, CONFIG_ROW_HEIGHT, type ConfigWindowProps } from './layout';

const { spacing } = theme.tokens;
const row = theme.components.menuRow;

const ICON_RESET = 'textures/ui/config/reset';

/** Rows a page holds. */
export const MENU_ROWS = 12;

/** Characters the live strings reserve. */
const EMPTY_MAX = 48;
const PAGE_MAX = 8;

const ROW_HEIGHT = CONFIG_ROW_HEIGHT;
const ROW_GAP = spacing.xs;
const BODY_PADDING = CONFIG_BODY_PADDING;
const PAGER_HEIGHT = 16;
const PAGER_BUTTON = 24;

const { t } = i18n;

export interface MenuListRow {
  /** A key the client resolves, or a literal. */
  title: DisplayText;
  subtitle?: DisplayText;
  action?: 'reset';
  selected?: boolean;
}

export interface MenuListModel {
  choice?: 'single' | 'multiple';
  /** The trail the screen is titled with, composed by `trailText`. */
  trail: DisplayText;
  /** This page's rows. */
  rows: readonly MenuListRow[];
  /** What the screen says when there are no rows at all. */
  empty: DisplayText;
  /** One-based, for the pager; a single page hides it. */
  page: number;
  pages: number;
  onRow?: (index: number, event: PressEvent) => unknown;
  onReset?: (index: number, event: PressEvent) => unknown;
  onPage?: (page: number, event: PressEvent) => unknown;
  onBack?: (event: PressEvent) => unknown;
}

export interface PlayerRootModel extends MenuListModel, ConfigSidebarProps {
  canGoBack: boolean;
}

export interface MenuListProps extends ConfigWindowProps {
  model?: MenuListModel;
}

const EMPTY_MODEL: MenuListModel = { trail: '', rows: [], empty: '', page: 1, pages: 1 };

/** One press surface per option. Labels and indicators remain visible on a locked selection. */
function ChoiceRow({ item, multiple, onPress }: {
  item?: MenuListRow;
  multiple: boolean;
  onPress: (event: PressEvent) => unknown;
}): JSX.Element {
  const { radio, checkbox, button } = theme.components;
  const selected = item?.selected === true;
  const size = multiple ? checkbox.size : radio.size;
  const indicator = multiple
    ? selected ? checkbox.textures.checked : checkbox.textures.unchecked
    : selected ? radio.textures.selected : radio.textures.unselected;
  const clear = button.variants.transparent.textures.default;

  return (
    <Panel width={'100%'} height={ROW_HEIGHT}>
      <Panel
        position={'absolute'}
        left={0}
        top={0}
        width={'100%'}
        height={'100%'}
        visible={selected}
        liveVisible={true}
        background={row.textures.backgroundSelected}
      />
      <Button
        position={'absolute'}
        left={0}
        top={0}
        width={'100%'}
        height={'100%'}
        background={clear}
        backgroundLocked={clear}
        backgroundHover={row.textures.backgroundHover}
        backgroundPressed={row.textures.backgroundSelected}
        transition={'fade'}
        enabled={multiple || !selected}
        onPress={onPress}
      />
      <Panel width={'100%'} height={'100%'} flexDirection={'row'} padding={row.padding} gap={row.gap} alignItems={'center'} zIndex={5}>
        <Panel flexGrow={1} flexBasis={0} justifyContent={'center'}>
          <Text live={true} width={'100%'} font={row.textStyle.font} scale={row.textStyle.scale} maxLength={48} maxLines={1} overflow={'ellipsis'}>
            {item?.title ?? ''}
          </Text>
        </Panel>
        <Image live={true} texture={indicator} width={size} height={size} />
      </Panel>
    </Panel>
  );
}

function MenuListView({ model = EMPTY_MODEL, kind, canGoBack = true }: MenuListProps & { kind: 'roster' | 'section' | 'choice' | 'root'; canGoBack?: boolean }): JSX.Element {
  const roster = kind === 'roster';
  const { rows, page, pages } = model;
  const isEmpty = rows.length === 0;
  const paged = pages > 1;

  return (
    <ConfigPage trail={model.trail} onBack={model.onBack} sidebar={kind === 'root'} canGoBack={canGoBack}>
      <Panel flexGrow={1} flexBasis={0} width={'100%'}>
        <Scroll width={'100%'} height={'100%'}>
          <List
            max={MENU_ROWS}
            items={rows}
            gap={ROW_GAP}
            row={(item: MenuListRow | undefined, index: number): JSX.Element => {
              if (kind === 'choice') {
                return <ChoiceRow item={item} multiple={model.choice === 'multiple'} onPress={(event): unknown => model.onRow?.(index, event)} />;
              }

              const action = item?.action;

              return (
                <Panel width={'100%'} height={ROW_HEIGHT} flexDirection={'row'} alignItems={'center'} gap={spacing.xs}>
                  <Panel width={0} flexGrow={1} flexShrink={1}>
                    <ConfigRow
                      live={true}
                      title={item?.title ?? ''}
                      subtitle={roster ? undefined : item?.subtitle ?? ''}
                      onPress={(event): unknown => model.onRow?.(index, event)}
                    />
                  </Panel>
                  {roster && (
                    <OreButton
                      variant={'secondary'}
                      transition={'forward'}
                      width={ROW_HEIGHT}
                      height={ROW_HEIGHT}
                      paddingLeft={0}
                      paddingRight={0}
                      paddingTop={0}
                      paddingBottom={0}
                      enabled={action === 'reset'}
                      onPress={(event): unknown => model.onReset?.(index, event)}
                    >
                      <Image width={10} height={10} texture={ICON_RESET} />
                    </OreButton>
                  )}
                </Panel>
              );
            }}
          />
        </Scroll>
      </Panel>
      {/* Over the scroll rather than in it: a scroll whose only child is the list follows the live row count. */}
      <Panel visible={isEmpty} liveVisible={true} position={'absolute'} left={BODY_PADDING} top={BODY_PADDING} right={BODY_PADDING} bottom={BODY_PADDING + PAGER_HEIGHT + spacing.xs} justifyContent={'center'} alignItems={'center'} padding={spacing.lg}>
        <Text live={true} wordBreak={'break-word'} color={row.textStyle.mutedRgb} maxLength={EMPTY_MAX}>{model.empty}</Text>
      </Panel>
      <Panel visible={paged} liveVisible={true} flexDirection={'row'} alignItems={'center'} justifyContent={'center'} gap={spacing.sm} height={PAGER_HEIGHT}>
        <OreButton variant={'secondary'} width={PAGER_BUTTON} height={PAGER_HEIGHT} paddingLeft={0} paddingRight={0} paddingTop={0} paddingBottom={0} enabled={page > 1} onPress={(event): unknown => model.onPage?.(page - 1, event)}>
          <Text>{`§0${t($ => $.paging.previous)}`}</Text>
        </OreButton>
        <Text live={true} width={48} maxLength={PAGE_MAX}>{t($ => $.paging.of, { page: String(page), pages: String(pages) })}</Text>
        <OreButton variant={'secondary'} width={PAGER_BUTTON} height={PAGER_HEIGHT} paddingLeft={0} paddingRight={0} paddingTop={0} paddingBottom={0} enabled={page < pages} onPress={(event): unknown => model.onPage?.(page + 1, event)}>
          <Text>{`§0${t($ => $.paging.next)}`}</Text>
        </OreButton>
      </Panel>
    </ConfigPage>
  );
}

export const MenuList: FunctionComponent<MenuListProps> = ({ model, ...window }): JSX.Element => (
  <ConfigFrame {...window}>
    <MenuListView model={model} kind={'roster'} />
  </ConfigFrame>
);

export const SectionList: FunctionComponent<MenuListProps> = ({ model, ...window }): JSX.Element => (
  <ConfigFrame {...window}>
    <MenuListView model={model} kind={'section'} />
  </ConfigFrame>
);

/** The player's first menu shares the addon sidebar and transitions with the operator picker. */
export const PlayerRoot: FunctionComponent<ConfigWindowProps & { model?: PlayerRootModel }> = ({ model, ...window }) => (
  <ConfigFrame {...window} kind={'picker'}>
    <MenuListView model={model} kind={'root'} canGoBack={model?.canGoBack === true} />
    <ConfigSidebar addons={model?.addons} onAddon={model?.onAddon} />
  </ConfigFrame>
);

export const playerRootElement = (model: PlayerRootModel): JSX.Element => <PlayerRoot model={model} />;

export const ChoiceList: FunctionComponent<MenuListProps> = ({ model, ...window }): JSX.Element => (
  <ConfigFrame {...window} kind={'choice'}>
    <MenuListView model={model} kind={'choice'} />
  </ConfigFrame>
);

export const choiceListElement = (model: MenuListModel): JSX.Element => <ChoiceList model={model} />;
export const menuListElement = (model: MenuListModel): JSX.Element => <MenuList model={model} />;
export const sectionListElement = (model: MenuListModel): JSX.Element => <SectionList model={model} />;

/** The rows of page `page` (one-based) of `all`, and how many pages there are. */
export function pageOf<T>(all: readonly T[], page: number): { rows: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(all.length / MENU_ROWS));
  const current = Math.min(Math.max(1, page), pages);

  return { rows: all.slice((current - 1) * MENU_ROWS, current * MENU_ROWS), page: current, pages };
}
