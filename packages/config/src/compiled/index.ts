import type { FunctionComponent } from '@bedrock-core/ui-runtime';
import type { ConfigDefinition } from '../server';
import { ConfirmReset } from './confirm.screen';
import { ItemsList } from './items.screen';
import { ChoiceList, MenuList, PlayerRoot, SectionList } from './menu.screen';
import { ScopePicker } from './picker.screen';
import { configScreens, registerConfigScreens } from './shaped';

/** The screens the ui-compiler filter bakes from this package into an addon's pack, by name. */
const screens: Record<string, FunctionComponent> = {
  scope_picker: ScopePicker,
  player_root: PlayerRoot,
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- model defaults allow compilation without props
  confirm_reset: ConfirmReset as FunctionComponent,
  menu_list: MenuList,
  section_list: SectionList,
  choice_list: ChoiceList,
  list_items: ItemsList,
};

export default screens;

/**
 * The screens that follow from what the addon declared: one per section of its schema, shaped
 * for the settings that section has. Called by the module the ui-compiler filter generates, at
 * build time to bake them and at runtime to register them, so a section's screen is found under
 * the name it was compiled as.
 */
export function shape({ definition }: { definition: ConfigDefinition }): Record<string, FunctionComponent> {
  const shaped = configScreens(definition);

  registerConfigScreens(shaped);

  return shaped;
}
