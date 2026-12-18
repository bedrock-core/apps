/** @jsxImportSource @bedrock-core/ui-runtime */
import { ConfigFrame, ConfigPage, type ConfigWindowProps } from './layout';
import { Button as OreButton, theme } from '@bedrock-core/ore-styled';
import type { DisplayText } from '@bedrock-core/i18n';
import { Image, List, Panel, Scroll, Text, type FunctionComponent, type JSX, type PressEvent } from '@bedrock-core/ui-runtime';
import { i18n } from '../i18n';

/** List rows use their page offset for both movement and editing. */
const { spacing } = theme.tokens;
const row = theme.components.menuRow;

const ICON_REMOVE = 'textures/ui/config/remove';

/** Rows a page holds. */
export const LIST_ROWS = 12;

/** Characters the live strings reserve. */
const ITEM_MAX = 32;
const EMPTY_MAX = 48;
const PAGE_MAX = 8;

const ROW_HEIGHT = 22;
const ROW_GAP = spacing.xs;
const BODY_PADDING = spacing.sm;
/** The footer's row, held below the scroll rather than scrolling with it. */
const ACTION_HEIGHT = 20;
const EDIT_WIDTH = 40;
const PAGER_HEIGHT = 16;
const PAGER_BUTTON = 24;

const { t } = i18n;

export interface ItemsListRow {
  /** The item, as the value holds it. */
  title: DisplayText;
}

export interface ItemsListModel {
  /** The trail the screen is titled with, composed by `trailText`. */
  trail: DisplayText;
  /** This page's rows. */
  rows: readonly ItemsListRow[];
  /** What the screen says when there are no items at all. */
  empty: DisplayText;
  /** Whether one more item may be added: false hides the footer's action. */
  canAdd: boolean;
  /** One-based, for the pager; a single page hides it. */
  page: number;
  pages: number;
  onEdit?: (index: number, event: PressEvent) => unknown;
  onMove?: (index: number, direction: -1 | 1) => unknown;
  canRemove?: boolean;
  onRemove?: (index: number, event: PressEvent) => unknown;
  onAdd?: (event: PressEvent) => unknown;
  onPage?: (page: number, event: PressEvent) => unknown;
  onBack?: (event: PressEvent) => unknown;
}

export interface ItemsListProps extends ConfigWindowProps {
  model?: ItemsListModel;
}

const EMPTY_MODEL: ItemsListModel = { trail: '', rows: [], empty: '', canAdd: false, page: 1, pages: 1 };

export const ItemsList: FunctionComponent<ItemsListProps> = ({ model = EMPTY_MODEL, ...window }: ItemsListProps): JSX.Element => {
  const { rows, page, pages, canAdd } = model;
  const isEmpty = rows.length === 0;
  const paged = pages > 1;

  return (
    <ConfigFrame {...window}>
      <ConfigPage trail={model.trail} onBack={model.onBack}>
        <Panel flexGrow={1} flexBasis={0} width={'100%'}>
          <Scroll width={'100%'} height={'100%'}>
            <List
              max={LIST_ROWS}
              items={rows}
              gap={ROW_GAP}
              row={(item: ItemsListRow | undefined, index: number): JSX.Element => (
                <Panel width={'100%'} height={ROW_HEIGHT} flexDirection={'row'} alignItems={'center'} gap={spacing.xs}>
                  <Panel flexGrow={1} flexBasis={0} justifyContent={'center'} paddingLeft={row.padding + spacing.xs}>
                    <Text live={true} width={'100%'} font={row.textStyle.font} scale={row.textStyle.scale} maxLength={ITEM_MAX} maxLines={1} overflow={'ellipsis'}>
                      {item?.title ?? ''}
                    </Text>
                  </Panel>
                  <OreButton
                    variant={'secondary'}
                    transition={'forward'}
                    width={EDIT_WIDTH}
                    height={ROW_HEIGHT}
                    paddingTop={0}
                    paddingBottom={0}
                    justifyContent={'center'}
                    alignItems={'center'}
                    onPress={(event): unknown => model.onEdit?.(index, event)}
                  >
                    <Text>{`§0${t($ => $.list.edit)}`}</Text>
                  </OreButton>
                  <OreButton
                    variant={'secondary'}
                    width={ROW_HEIGHT}
                    height={ROW_HEIGHT}
                    paddingLeft={0}
                    paddingRight={0}
                    paddingTop={0}
                    paddingBottom={0}
                    enabled={model.canRemove !== false}
                    onPress={(event): unknown => model.onRemove?.(index, event)}
                  >
                    <Image width={10} height={10} texture={ICON_REMOVE} />
                  </OreButton>
                  {([-1, 1] as const).map(direction => (
                    <OreButton
                      variant={'contrast'}
                      width={ROW_HEIGHT}
                      height={ROW_HEIGHT}
                      paddingLeft={0}
                      paddingRight={0}
                      paddingTop={0}
                      paddingBottom={0}
                      enabled={direction < 0 ? page > 1 || index > 0 : page < pages || index + 1 < rows.length}
                      onPress={(): unknown => model.onMove?.(index, direction)}
                    >
                      <Image width={12} height={12} texture={direction < 0 ? 'textures/ui/up_arrow' : 'textures/ui/down_arrow'} />
                    </OreButton>
                  ))}
                </Panel>
              )}
            />
          </Scroll>
          {/* Over the scroll rather than in it: a scroll whose only child is the list follows the live row count. */}
          <Panel visible={isEmpty} liveVisible={true} position={'absolute'} left={BODY_PADDING} top={BODY_PADDING} right={BODY_PADDING} bottom={BODY_PADDING} justifyContent={'center'} alignItems={'center'} padding={spacing.lg}>
            <Text live={true} wordBreak={'break-word'} color={row.textStyle.mutedRgb} maxLength={EMPTY_MAX}>{model.empty}</Text>
          </Panel>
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
        {/* The screen's action, fixed under the rows. Carried rather than baked:
              whether one more item fits is the value's to say, per present. */}
        <OreButton
          variant={'primary'}
          transition={'forward'}
          width={'100%'}
          height={ACTION_HEIGHT}
          justifyContent={'center'}
          alignItems={'center'}
          visible={canAdd}
          liveVisible={true}
          onPress={(event): unknown => model.onAdd?.(event)}
        >
          <Text>{`§f${t($ => $.list.add)}`}</Text>
        </OreButton>
      </ConfigPage>
    </ConfigFrame>
  );
};

/** The list filled with one present's model, for `render()`. */
export const itemsListElement = (model: ItemsListModel): JSX.Element => <ItemsList model={model} />;

/** The rows of page `page` (one-based) of `all`, and how many pages there are. */
export function pageOfItems<T>(all: readonly T[], page: number): { rows: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(all.length / LIST_ROWS));
  const current = Math.min(Math.max(1, page), pages);

  return { rows: all.slice((current - 1) * LIST_ROWS, current * LIST_ROWS), page: current, pages };
}
