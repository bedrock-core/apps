/** @jsxImportSource @bedrock-core/ui-runtime */
import type { DisplayText } from '@bedrock-core/i18n';
import { HEADER_HEIGHT, theme } from '@bedrock-core/ore-styled';
import {
  Button, CANONICAL_SCREEN, createContext, Form, Image, Panel, Screen, Text, Transition, useContext, useExit, useState,
  type FormProps, type JSX, type PressEvent, type ScreenTransitions,
} from '@bedrock-core/ui-runtime';
import { expandedSidebarWidth } from './ConfigSidebar';

export const CONFIG_ROW_HEIGHT = 28;
export const CONFIG_BODY_PADDING = theme.tokens.spacing.sm;

const header = theme.components.header;
const actionsWidth = 2 * header.iconSize + header.gap;
const { font, scale, colorRgb } = header.textStyle;
const windowTransitions = {
  sizes: { full: ['100%', '100%'], compact: [CANONICAL_SCREEN.width, CANONICAL_SCREEN.height] },
  enter: Transition.slide('left'), exit: Transition.slide('right'),
  actions: { back: Transition.slide('right') }, arrivals: [],
} as const satisfies ScreenTransitions;

const transitions: ScreenTransitions = {
  ...windowTransitions,
  actions: {
    resize: Transition.resize('full', 'compact'),
    forward: Transition.slide('left'),
    ...windowTransitions.actions,
  },
  arrivals: ['back', 'resize'],
};

const choiceTransitions: ScreenTransitions = {
  ...transitions,
  actions: { ...transitions.actions, fade: Transition.fade() },
  arrivals: ['back', 'resize', 'fade'],
};

const pickerTransitions: ScreenTransitions = {
  ...transitions,
  actions: { ...transitions.actions, up: Transition.slide('up'), down: Transition.slide('down'), fade: Transition.fade() },
  arrivals: ['back', 'resize', 'up', 'down', 'fade'],
};

export interface ConfigWindowProps {
  transitionSize?: string;
  onResize?: (compact: boolean) => unknown;
}

/** Native forms keep one exit action. The header arrow cancels pending edits. */
export function ConfigModal({ trail, children, ...handlers }: Pick<FormProps, 'onCancel' | 'onSubmit'> & {
  trail: DisplayText; children: JSX.Node;
}): JSX.Element {
  return (
    <Form {...handlers} transitions={windowTransitions}>
      <Panel width={'100%'} height={'100%'} padding={1} background={'textures/ui/guides/frame'}>
        <ConfigPage trail={trail} modal={true}>{children}</ConfigPage>
      </Panel>
    </Form>
  );
}

const Window = createContext<{ compact: boolean; onResize?: ConfigWindowProps['onResize'] }>({ compact: false });

export function ConfigFrame({ transitionSize, onResize, children, kind }: ConfigWindowProps & { children: JSX.Node; kind?: 'picker' | 'choice' }): JSX.Element {
  const [compact] = useState(transitionSize === 'compact');
  const close = useExit();

  return (
    <Screen transitions={kind === 'picker' ? pickerTransitions : kind === 'choice' ? choiceTransitions : transitions}>
      <Panel width={'100%'} height={'100%'} padding={1} background={'textures/ui/guides/frame'}>
        <Panel width={'100%'} height={'100%'}>
          <Window value={{ compact, onResize }}>{children}</Window>
          <Panel position={'absolute'} right={header.padding} top={header.padding} width={header.iconSize} height={header.iconSize} zIndex={5}>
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
        </Panel>
      </Panel>
    </Screen>
  );
}

interface ConfigPageProps {
  trail: DisplayText;
  onBack?: (event: PressEvent) => unknown;
  canGoBack?: boolean;
  sidebar?: boolean;
  modal?: boolean;
  children: JSX.Node;
}

export function ConfigPage({ trail, onBack, canGoBack = true, sidebar, modal, children }: ConfigPageProps): JSX.Element {
  const { compact, onResize } = useContext(Window);
  const hover = compact ? header.textures.maximizeHover : header.textures.minimizeHover;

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
          {modal
            ? (
                <Form.Button
                  type={'exit'}
                  testName={'Cancel'}
                  label={''}
                  width={header.iconSize}
                  height={header.iconSize}
                  background={header.textures.back}
                  backgroundHover={header.textures.backHover}
                  backgroundPressed={header.textures.backPressed}
                />
              )
            : (
                <Button
                  testName={'Back'}
                  transition={'back'}
                  visible={canGoBack}
                  liveVisible={sidebar}
                  width={header.iconSize}
                  height={header.iconSize}
                  onPress={onBack ?? ((): void => {})}
                  background={header.textures.back}
                  backgroundHover={header.textures.backHover}
                  backgroundPressed={header.textures.backPressed}
                />
              )}
        </Panel>
        <Panel stack={true} flexDirection={'row'} justifyContent={'center'} alignItems={'center'} flexGrow={1} flexShrink={1}>
          <Text live={true} font={font} scale={scale} color={colorRgb} hug={true} maxLength={64}>{trail}</Text>
        </Panel>
        <Panel width={actionsWidth} height={header.iconSize}>
          {!modal && (
            <Button
              testName={'Resize config'}
              transition={'resize'}
              width={header.iconSize}
              height={header.iconSize}
              onPress={() => onResize?.(!compact)}
              background={compact ? header.textures.maximize : header.textures.minimize}
              backgroundHover={hover}
              backgroundPressed={hover}
            />
          )}
        </Panel>
      </Panel>
      <Panel flexDirection={'row'} flexGrow={1} flexBasis={0}>
        {sidebar && (
          <Panel width={expandedSidebarWidth} height={'100%'}>
            <Image
              position={'absolute'}
              left={-1}
              top={0}
              bottom={-1}
              width={expandedSidebarWidth + 2}
              texture={theme.components.card.variants.default.textures.background}
            />
          </Panel>
        )}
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
          <Panel width={'100%'} height={'100%'} zIndex={1} padding={CONFIG_BODY_PADDING} gap={theme.tokens.spacing.xs}>
            {children}
          </Panel>
        </Panel>
      </Panel>
    </Panel>
  );
}
