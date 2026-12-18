/** @jsxImportSource @bedrock-core/ui-runtime */
import { theme } from '@bedrock-core/ore-styled';
import { Button, Image, List, Panel, Scroll, Text, type JSX, type PressEvent } from '@bedrock-core/ui-runtime';
import { sidebarFor, type GuideAddon } from '../navigation/sidebar';

const { textStyle, textures } = theme.components.menuRow;
const spacing = theme.tokens.spacing;
const iconSize = 16;
const itemMargin = spacing.xs;
const itemPadding = spacing.xs;
const itemSize = iconSize + 2 * itemPadding;
const sidebarBorder = 1;

export const collapsedSidebarWidth = itemSize + 2 * itemMargin;
export const expandedSidebarWidth = 85;

export function GuideAddonSidebar({ namespace }: { namespace: string }): JSX.Element {
  const source = sidebarFor(namespace);

  return (
    <Panel position={'absolute'} left={0} right={0} top={sidebarBorder} bottom={0} zIndex={1}>
      <Scroll width={'100%'} height={'100%'} scrollbar={'overlay'}>
        <List
          items={source?.addons() ?? []}
          row={(item: GuideAddon, index: number): JSX.Element => (
            <Panel width={'100%'}>
              <Panel margin={itemMargin} height={itemSize}>
                <Panel
                  position={'absolute'}
                  left={0}
                  top={0}
                  width={'100%'}
                  height={'100%'}
                  liveVisible={true}
                  visible={item.selected}
                  background={textures.backgroundSelected}
                />
                <Button
                  position={'absolute'}
                  left={0}
                  top={0}
                  width={'100%'}
                  height={'100%'}
                  testName={`Guide addon ${index + 1}`}
                  transition={item.transition ?? 'switch'}
                  background={theme.components.button.variants.transparent.textures.default}
                  backgroundHover={textures.backgroundHover}
                  backgroundPressed={textures.backgroundSelected}
                  onPress={({ player }: PressEvent) => source?.open(player, item.id, item.slide)}
                />
                <Panel width={'100%'} height={'100%'} zIndex={5} flexDirection={'row'} alignItems={'center'} padding={itemPadding}>
                  <Image width={iconSize} height={iconSize} texture={item.icon ?? 'pack_icon'} />
                  <Panel flexGrow={1} flexBasis={0} height={iconSize} paddingLeft={itemPadding + itemMargin + sidebarBorder} justifyContent={'center'}>
                    <Text
                      font={textStyle.font}
                      scale={textStyle.scale * 0.75}
                      shadow={true}
                      maxLength={40}
                      maxLines={1}
                      overflow={'ellipsis'}
                    >
                      {item.name ?? ''}
                    </Text>
                  </Panel>
                </Panel>
              </Panel>
              <Panel width={'100%'} height={2} background={theme.components.divider.textures.horizontal.default} />
            </Panel>
          )}
        />
      </Scroll>
    </Panel>
  );
}
