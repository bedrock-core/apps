/** @jsxImportSource @bedrock-core/ui-runtime */
import { ConfigRow } from './ConfigRow';
import { Button as OreButton, theme } from '@bedrock-core/ore-styled';
import type { DisplayText } from '@bedrock-core/i18n';
import { Image, Panel, Text, type FunctionComponent, type JSX, type PressEvent } from '@bedrock-core/ui-runtime';
import { i18n } from '../i18n';
import type { ConfigScope } from '../types';
import { ConfigSidebar, type ConfigSidebarProps } from './ConfigSidebar';
import { ConfigFrame, ConfigPage, CONFIG_ROW_HEIGHT, type ConfigWindowProps } from './layout';

/**
 * The scope picker for one addon as a compiled screen: a row per scope the
 * addon declares and the player may open — world and player — with
 * the world row resetting in place.
 *
 * Which rows show is only known when the screen is shown, so each row sits
 * behind a carried visibility. The trail carries the addon's name, which the
 * client resolves like the baked labels and hints. A scope that is not offered
 * is left out rather than greyed.
 */

const { spacing, fontColor } = theme.tokens;

const ICON_RESET = 'textures/ui/config/reset';

/** The reset button's edge: the row's height, so it reads as part of the row. */
const RESET_SIZE = CONFIG_ROW_HEIGHT;

// Keys localize on the client; a string that takes a colour code bakes in the package's default locale.
const { raw, t } = i18n;

export interface PickerModel extends ConfigSidebarProps {
  /** The trail the screen is titled with, composed by `trailText`. */
  trail: DisplayText;
  /** The scopes offered, in the order the rows draw them. */
  scopes: readonly ConfigScope[];
  onScope?: (scope: ConfigScope, event: PressEvent) => unknown;
  canGoBack?: boolean;
  canReset?: boolean;
  /** Resets the world scope; only asked, never done, from here. */
  onReset?: (event: PressEvent) => unknown;
  onBack?: (event: PressEvent) => unknown;
}

export interface ScopePickerProps extends ConfigWindowProps {
  model?: PickerModel;
}

const EMPTY_MODEL: PickerModel = { trail: '', scopes: [] };

const ScopePickerView: FunctionComponent<ScopePickerProps> = ({ model = EMPTY_MODEL }: ScopePickerProps): JSX.Element => {
  const hasWorld = model.scopes.includes('world');
  const hasPlayer = model.scopes.includes('player');
  const isEmpty = model.scopes.length === 0;

  return (
    <ConfigPage trail={model.trail} canGoBack={model.canGoBack === true} onBack={model.onBack} sidebar={true}>
      <Panel flexDirection={'column'} gap={spacing.xs} stack={true}>
        <Panel visible={hasWorld} liveVisible={true} height={CONFIG_ROW_HEIGHT} flexDirection={'row'} alignItems={'stretch'} gap={spacing.xs}>
          <Panel flexGrow={1}>
            <ConfigRow title={raw($ => $.scope.world.label)} subtitle={raw($ => $.scope.world.hint)} onPress={(event): unknown => model.onScope?.('world', event)} />
          </Panel>
          <OreButton transition={'forward'} variant={'secondary'} width={RESET_SIZE} height={RESET_SIZE} paddingLeft={0} paddingRight={0} paddingTop={0} paddingBottom={0} enabled={model.canReset === true} onPress={model.onReset}>
            <Image width={10} height={10} texture={ICON_RESET} />
          </OreButton>
        </Panel>
        <Panel visible={hasPlayer} liveVisible={true} height={CONFIG_ROW_HEIGHT}>
          <ConfigRow title={raw($ => $.scope.player.label)} subtitle={raw($ => $.scope.player.hint)} onPress={(event): unknown => model.onScope?.('player', event)} />
        </Panel>
        <Panel visible={isEmpty} liveVisible={true} justifyContent={'center'} alignItems={'center'} padding={spacing.lg}>
          <Text>{`${fontColor.muted}${t($ => $.config.empty)}`}</Text>
        </Panel>
      </Panel>
    </ConfigPage>
  );
};

export const ScopePicker: FunctionComponent<ScopePickerProps> = ({ model = EMPTY_MODEL, ...window }): JSX.Element => (
  <ConfigFrame {...window} kind={'picker'}>
    <ScopePickerView model={model} />
    <ConfigSidebar addons={model.addons} onAddon={model.onAddon} />
  </ConfigFrame>
);

/** The picker filled with one present's model, for `render()`. */
export const scopePickerElement = (model: PickerModel): JSX.Element => <ScopePicker model={model} />;
