/** @jsxImportSource @bedrock-core/ui-runtime */
import type { DisplayText } from '@bedrock-core/i18n';
import { theme } from '@bedrock-core/ore-styled';
import { Button, Panel, Text, type JSX, type PressEvent } from '@bedrock-core/ui-runtime';
import { CONFIG_ROW_HEIGHT } from './layout';

const { padding, gap, textStyle, textures } = theme.components.menuRow;

interface ConfigRowProps {
  title: DisplayText;
  subtitle?: DisplayText;
  live?: boolean;
  onPress: (event: PressEvent) => unknown;
}

/** Keep the action on the button and the carried labels on its foreground. */
export function ConfigRow({ title, subtitle, live = false, onPress }: ConfigRowProps): JSX.Element {
  return (
    <Panel height={CONFIG_ROW_HEIGHT}>
      <Button
        position={'absolute'}
        left={0}
        top={0}
        width={'100%'}
        height={'100%'}
        background={textures.background}
        backgroundHover={textures.backgroundHover}
        backgroundPressed={textures.backgroundPressed}
        transition={'forward'}
        onPress={onPress}
      />
      <Panel width={'100%'} height={'100%'} flexDirection={'row'} alignItems={'center'} padding={padding} gap={gap} zIndex={5}>
        <Panel flexGrow={1} flexBasis={0} justifyContent={'center'}>
          <Text live={live} font={textStyle.font} scale={textStyle.scale} shadow={true} maxLength={48} maxLines={1} overflow={'ellipsis'}>{title}</Text>
          {subtitle !== undefined && (
            <Text live={live} font={textStyle.font} scale={textStyle.scale} color={textStyle.mutedRgb} shadow={false} maxLength={80} maxLines={1} overflow={'ellipsis'}>{subtitle}</Text>
          )}
        </Panel>
        <Text>{`${textStyle.muted}>`}</Text>
      </Panel>
    </Panel>
  );
}
