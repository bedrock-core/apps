/** @jsxImportSource @bedrock-core/ui-runtime */
import { ConfigModal } from './layout';
import { Form, theme } from '@bedrock-core/ore-styled';
import type { DisplayText } from '@bedrock-core/i18n';
import { Panel, Text, type FunctionComponent, type JSX } from '@bedrock-core/ui-runtime';
import { i18n } from '../i18n';

/**
 * The step in front of a reset, as a compiled modal: the native modal's two
 * controls are its submit and its dismiss, which is exactly a confirm/cancel
 * pair. What the question names — the scope or the entity being reset — is
 * only known when it is asked, so the trail and the question are live rows;
 * the warning and the buttons are baked. Both answers lead somewhere the host
 * decides: the screen that asked, or what follows the reset.
 */

const { spacing, fontColor } = theme.tokens;

/** Characters the live question reserves. */
const QUESTION_MAX = 96;

// A modal button's label bakes as text: the package's default locale, as the editor's do.
const { key, t } = i18n;

export interface ConfirmModel {
  /** The trail the screen is titled with, composed by `trailText`. */
  trail: DisplayText;
  /** The question, with what it names filled in, in the viewing player's language. */
  question: string;
  onConfirm?: () => unknown;
  onCancel?: () => unknown;
}

export interface ConfirmResetProps {
  model?: ConfirmModel;
}

const EMPTY_MODEL: ConfirmModel = { trail: '', question: '' };

export const ConfirmReset: FunctionComponent<ConfirmResetProps> = ({ model = EMPTY_MODEL }: ConfirmResetProps): JSX.Element => (
  <ConfigModal trail={model.trail} onSubmit={(): unknown => model.onConfirm?.()} onCancel={(): unknown => model.onCancel?.()}>
    <Panel flexDirection={'column'} gap={spacing.md} padding={spacing.sm}>
      <Text live={true} wordBreak={'break-word'} maxLength={QUESTION_MAX}>{model.question}</Text>
      <Text wordBreak={'break-word'}>{`${fontColor.muted}${key($ => $.reset.warning)}`}</Text>
      <Panel flexDirection={'row'} gap={spacing.sm}>
        <Form.Button type={'submit'} transition={'back'} label={t($ => $.action.reset)} variant={'danger'} flex={2} />
      </Panel>
    </Panel>
  </ConfigModal>
);

/** The confirmation filled with one present's model, for `render()`. */
export const confirmResetElement = (model: ConfirmModel): JSX.Element => <ConfirmReset model={model} />;
