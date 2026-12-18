/** @jsxImportSource @bedrock-core/ui-runtime */
import { currentI18n } from '@bedrock-core/i18n';
import type { DisplayText } from '@bedrock-core/i18n';
import type { Runtime } from '@bedrock-core/server-runtime';
import { configOf } from '../server';
import { compiledTitleOf, render, waitForTransition, type JSX } from '@bedrock-core/ui-runtime';
import { trailText } from '@bedrock-core/ore-styled';
import { world, type Player } from '@minecraft/server';
import { resolveOptions } from '../config/sources';
import { flattenSchema, flattenGroups, listIssue, isEntry, type CollectionRow, type NamedOption, type FlatSchema, type FlatGroups } from '../server/schema';
import { rowValue, sameValue } from '../server/document';
import { rowGroup, rowPath, isFormField, formEntries, buildSectionTree, findSection, listEntries, schemaDefaultsPatch, type SectionNode } from '../config/schema';
import { isRecord, buildNestedPatch, mergeNested, resolveInitialValue, toItems } from '../config/nested';
import { getRoster, getScopeValues, hasResetValues, patchScope, scopeGroups, scopeSchema } from '../config/values';
import { i18n, translationsFor } from '../i18n';
import { allowedScopes, canEditScope, isOperator } from '../permissions';
import { currentLocation, hasBackDestination, renderDestination, type ScreenLocation } from '@bedrock-core/navigation/runtime';
import { navigateAsync } from '@bedrock-core/navigation';
import { navigation } from '@bedrock-core/navigation/core';
import { CONFIG_APP } from '../target';
import { validateField, type FieldError } from '../config/validation';
import type { ConfigAddon, ConfigSidebarProps } from './ConfigSidebar';
import type { PickerModel } from './picker.screen';
import type { ConfigScope, EntrySchema } from '../types';
import { ConfirmReset, confirmResetElement } from './confirm.screen';
import { MENU_ROWS, MenuList, PlayerRoot, playerRootElement, menuListElement, sectionListElement, choiceListElement, pageOf, type MenuListModel, type MenuListRow } from './menu.screen';
import { ScopePicker, scopePickerElement } from './picker.screen';
import { itemsListElement, type ItemsListRow, LIST_ROWS, pageOfItems } from './items.screen';
import { ITEM_FIELD, OPTION_OF, shapedElement, shapedItemScreen, shapedScreen } from './shaped';

/** Owner-side models and server boundaries for schema menus, live rosters and native editors. */

/** Whether this build carries the compiled scope picker. */
export const canPresentScopePicker = (): boolean => compiledTitleOf(ScopePicker) !== undefined;

export const canPresentPlayerRoot = (): boolean => compiledTitleOf(PlayerRoot) !== undefined;

/** Whether this build carries the compiled reset confirmation. */
export const canPresentConfirmReset = (): boolean => compiledTitleOf(ConfirmReset) !== undefined;

/** Whether this build carries the compiled menu list the roster and the sections show on. */
export const canPresentMenuList = (): boolean => compiledTitleOf(MenuList) !== undefined;

/** Where the picker sends a press it does not answer itself. */
export interface ScopePickerOpeners {
  /** Opens one scope of the addon: its roster, its sections, or its editor. */
  scope: (addonId: string, scope: ConfigScope) => unknown | Promise<unknown>;
  /** Where Back leads: the addon list, on the addon. */
  back: (addonId: string) => unknown | Promise<unknown>;
}

const { key } = i18n;
const general = (): DisplayText => ({ translate: key($ => $.config.general) });

/** The addon's display name as a reference: its key, which the client resolves; its id when it is not registered. */
const addonNameOf = (core: Runtime, addonId: string): DisplayText => {
  const manifest = core.registry.get(addonId)?.manifest;

  return { translate: manifest?.header.name === 'pack.name' ? `${manifest.namespace}.pack.name` : manifest?.header.name ?? addonId };
};

/** A scope's label as a reference. */
const scopeLabelOf = (scope: ConfigScope): DisplayText => ({
  translate: scope === 'world'
    ? key($ => $.scope.world.label)
    : key($ => $.scope.player.label),
});

/** Resolve the player's name for the breadcrumb. */
const entityNameOf = (entityId: string): string =>
  world.getAllPlayers().find(candidate => candidate.id === entityId)?.name ?? entityId;

/** Where in the addon's config a screen is: the addon, the scope, the entity, the sections. */
export interface ConfigPlace {
  addonId: string;
  scope?: ConfigScope;
  entityId?: string;
  /** Dot-path of a level or list setting; `''` or absent is the scope root. */
  path?: string;
}

/**
 * The trail a config screen is titled with, as references: the addon's and
 * the scope's keys, the entity's name, and the key of every section down to
 * the level. The client resolves each in the player's language.
 */
export function trailOf(core: Runtime, place: ConfigPlace): DisplayText[] {
  const { addonId, scope, entityId, path = '' } = place;
  const trail: DisplayText[] = [addonNameOf(core, addonId)];

  if (scope === undefined) {
    return trail;
  }

  trail.push(scopeLabelOf(scope));

  if (scope !== 'world' && entityId !== undefined) {
    trail.push(entityNameOf(entityId));
  }

  if (path === '') {
    return trail;
  }

  const root = buildSectionTree(scopeSchema(core, scope), scopeGroups(core, scope));

  // Every prefix of the path names a level; each contributes its label.
  const segments = path.split('.');

  for (let depth = 1; depth <= segments.length; depth += 1) {
    const section = findSection(root, segments.slice(0, depth).join('.'));

    if (section !== undefined) {
      trail.push({ translate: section.label });
    }
  }

  const entry = scopeSchema(core, scope)[path];

  if (entry && !isFormField(entry)) { trail.push({ translate: entry.label }); }

  return trail;
}

const titleTrail = (player: Player, trail: readonly DisplayText[]): DisplayText =>
  trailText(trail, translationsFor(currentI18n()?.forPlayer(player).resolve).resolve);

/** Reset is available only to an authorized viewer with current non-default values. */
const canReset = (core: Runtime, player: Player, scope: ConfigScope, entityId?: string): boolean =>
  canEditScope(player, scope, entityId) && hasResetValues(scopeSchema(core, scope), getScopeValues(core, scope, entityId));

/** Every write rechecks the viewer after the native form has returned. */
function patchForPlayer(core: Runtime, player: Player, scope: ConfigScope, entityId: string | undefined, patch: Record<string, unknown>): void {
  if (canEditScope(player, scope, entityId)) { patchScope(core, scope, entityId, patch); }
}

// Player tags let separately installed Config owners share the same preference.
const compactTag = 'bedrock_core:config_compact';

export interface ConfigPresentation {
  location?: ScreenLocation;
  enter?: string;
  focus?: string;
}

async function afterExit(player: Player, show: () => void): Promise<void> {
  if (await waitForTransition(player)) { show(); }
}

function present(element: JSX.Element, player: Player, { location, enter }: ConfigPresentation = {}): void {
  const transition = { size: player.hasTag(compactTag) ? 'compact' : 'full', enter };

  if (location === undefined) { render(element, player, { transition }); } else { renderDestination(element, player, location, { transition }); }
}

function renderWindow(element: JSX.Element, player: Player, view: ConfigPresentation = {}): void {
  const onResize = async (compact: boolean): Promise<void> => {
    const location = currentLocation(player) ?? view.location;

    if (compact) { player.addTag(compactTag); } else { player.removeTag(compactTag); }

    if (await waitForTransition(player)) { present(root, player, { location, enter: 'resize' }); }
  };

  const root = { ...element, props: { ...element.props, onResize } };

  present(root, player, view);
}

type RootMenu = ConfigSidebarProps & { trail: DisplayText; canGoBack: boolean };

function addonSidebar(core: Runtime, player: Player, addonId: string): RootMenu {
  const addonName = addonNameOf(core, addonId);
  const { screens } = navigation(core);
  const owners = core.registry.all()
    .filter(({ id }) => screens.find(id, CONFIG_APP) !== undefined)
    .map(({ id, manifest }) => ({ id, name: addonNameOf(core, id), icon: 'textures/' + manifest.namespace + '/pack_icon' }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const active = owners.findIndex(owner => owner.id === addonId);
  const addons = owners.map((owner, index): ConfigAddon => ({
    ...owner, selected: owner.id === addonId, transition: index === active ? 'fade' : index > active ? 'up' : 'down',
  }));

  return {
    trail: titleTrail(player, [addonName, { translate: key($ => $.config.breadcrumb) }]),
    canGoBack: hasBackDestination(player),
    addons,
    onAddon: async (id): Promise<void> => {
      const row = addons.find(item => item.id === id);
      const entry = screens.find(id, CONFIG_APP);

      if (row && entry && await waitForTransition(player)) {
        await navigateAsync(entry.key, player, { resetHistory: true, transition: { enter: row.transition } });
      }
    },
  };
}

function pickerModel(core: Runtime, player: Player, addonId: string, openers: ScopePickerOpeners, again: (location?: ScreenLocation) => void): PickerModel {
  const { t } = translationsFor(currentI18n()?.forPlayer(player).resolve);
  const scopes = allowedScopes(player).filter(scope => Object.keys(scopeSchema(core, scope)).length > 0);

  return {
    ...addonSidebar(core, player, addonId),
    scopes, canReset: canReset(core, player, 'world'),
    onScope: (scope): unknown => openers.scope(addonId, scope),
    onReset: async (): Promise<void> => {
      if (!await waitForTransition(player)) { return; }

      if (!canReset(core, player, 'world')) {
        again();

        return;
      }

      const returnLocation = currentLocation(player);

      presentConfirmReset(core, player, {
        trail: [addonNameOf(core, addonId), scopeLabelOf('world')], target: t($ => $.scope.world.label),
        onConfirm: (): Promise<void> => {
          if (canReset(core, player, 'world')) { patchForPlayer(core, player, 'world', undefined, schemaDefaultsPatch(scopeSchema(core, 'world'))); }

          return afterExit(player, () => again(returnLocation));
        },
        onCancel: (): Promise<void> => afterExit(player, () => again(returnLocation)),
      });
    },
    onBack: (): unknown => openers.back(addonId),
  };
}

export function presentScopePicker(core: Runtime, player: Player, addonId: string, openers: ScopePickerOpeners, view: ConfigPresentation = {}): void {
  const again = (location = view.location): void => { presentScopePicker(core, player, addonId, openers, { location, enter: 'back' }); };

  renderWindow(scopePickerElement(pickerModel(core, player, addonId, openers, again)), player, view);
}

/** What a reset asks about, and where each answer leads. */
export interface ConfirmResetRequest {
  /** The trail the screen is titled with. */
  trail: readonly DisplayText[];
  /** What the question names: the scope's label, or the player being reset. */
  target: string;
  /** Performs the reset, then shows whatever comes next. */
  onConfirm: () => unknown;
  /** Shows the screen that asked. */
  onCancel: () => unknown;
}

export function presentConfirmReset(_core: Runtime, player: Player, request: ConfirmResetRequest): void {
  const { t } = translationsFor(currentI18n()?.forPlayer(player).resolve);

  present(confirmResetElement({
    trail: titleTrail(player, request.trail),
    question: t($ => $.reset.question, { target: request.target }),
    onConfirm: request.onConfirm,
    onCancel: request.onCancel,
  }), player);
}

/** Where the roster sends a press it does not answer itself. */
export interface EntityRosterOpeners {
  /** Opens one entity's settings: its sections, or its editor. */
  entity: (addonId: string, scope: 'player', entityId: string) => unknown | Promise<unknown>;
  /** Where Back leads: the addon's scope picker. */
  back: (addonId: string) => unknown | Promise<unknown>;
}

/**
 * Each authorized player row opens the selected player's settings and offers
 * a reset with confirmation.
 */
export function presentEntityRoster(
  core: Runtime,
  player: Player,
  target: { addonId: string; scope: 'player' },
  openers: EntityRosterOpeners,
  view: ConfigPresentation = {},
  page?: number,
): void {
  const { addonId, scope } = target;
  const trail = trailOf(core, { addonId, scope });
  const roster = configOf(core).local !== undefined && allowedScopes(player).includes(scope)
    ? getRoster().filter(entry => isOperator(player) || entry.id === player.id)
    : [];
  const shown = pageOf(roster, page ?? pageContaining(roster.findIndex(row => row.id === view.focus)));

  const again = (at = shown.page): void => { presentEntityRoster(core, player, target, openers, { location: view.location, enter: 'back' }, at); };

  renderWindow(menuListElement({
    trail: titleTrail(player, trail),
    rows: shown.rows.map((entry): MenuListRow => ({ title: entry.name, action: canReset(core, player, scope, entry.id) ? 'reset' : undefined })),
    empty: { translate: key($ => $.roster.noPlayers) },
    page: shown.page,
    pages: shown.pages,
    onRow: (index): unknown => {
      const entry = shown.rows[index];

      return entry === undefined ? undefined : openers.entity(addonId, scope, entry.id);
    },
    onReset: async (index): Promise<void> => {
      if (!await waitForTransition(player)) { return; }

      const entry = shown.rows[index];

      if (entry === undefined || !canReset(core, player, scope, entry.id)) {
        return;
      }

      presentConfirmReset(core, player, {
        trail: [...trail, entry.name],
        target: entry.name,
        onConfirm: (): Promise<void> => {
          if (canReset(core, player, scope, entry.id)) { patchForPlayer(core, player, scope, entry.id, schemaDefaultsPatch(scopeSchema(core, scope))); }

          return afterExit(player, () => again());
        },
        onCancel: (): Promise<void> => afterExit(player, () => again()),
      });
    },
    onPage: (at): Promise<void> => afterExit(player, () => again(at)),
    onBack: (): unknown => openers.back(addonId),
  }), player, view);
}

/** The schema path is static. A selected row ID never becomes part of a dot-path. */
interface RowEditor {
  prefix: string;
  schema: FlatSchema;
  groups: FlatGroups;
  values: () => Record<string, unknown>;
  patch: (update: Record<string, unknown>) => void;
}

/** One level of the config tree to show. */
export interface SectionTarget {
  row?: RowEditor;
  addonId: string;
  scope: ConfigScope;
  entityId?: string;
  /** Dot-path of the level within the scope; `''` is the scope root. */
  path: string;
  /** The trail the screen is titled with, as references. */
  trail: readonly DisplayText[];
}

/** Where a level of the tree sends a press it does not answer itself. */
export interface SectionListOpeners {
  /** Open a child or restore its parent with the given row in view. */
  level: (target: SectionTarget, focus?: string) => unknown | Promise<unknown>;
  /** Opens one list setting's editor. `key` is the list's dot-path within the scope. */
  list: (target: SectionTarget & { key: string }) => unknown | Promise<unknown>;
  /** Where Back leads from the scope root: the roster, or the picker. */
  back: (target: SectionTarget) => unknown | Promise<unknown>;
}

/** The level of the tree `target` names, or undefined when the schema no longer holds it. */
const sectionAt = (core: Runtime, target: SectionTarget): SectionNode | undefined => {
  if (configOf(core).local === undefined) {
    return undefined;
  }

  return findSection(buildSectionTree(schemaFor(core, target), target.row?.groups ?? scopeGroups(core, target.scope)), target.path);
};

/** Mixed levels keep the current path for storage and open their fields under General. */
export function isSectionLevel(core: Runtime, target: SectionTarget): boolean {
  const section = sectionAt(core, target);

  return !!section && (section.children.length > 0 || listEntries(section).length > 0);
}

interface MenuAction extends MenuListRow {
  id: string;
  open: () => unknown;
}

function presentMenu(
  player: Player, rows: MenuAction[], trail: DisplayText, back: () => unknown,
  view: ConfigPresentation, { page, choice, root }: { page?: number; choice?: MenuListModel['choice']; root?: RootMenu } = {},
): void {
  const focus = view.focus === undefined && choice === 'single'
    ? rows.findIndex(row => row.selected)
    : rows.findIndex(row => row.id === view.focus);
  const shown = pageOf(rows, page ?? pageContaining(focus));
  const model: MenuListModel = {
    trail, rows: shown.rows, choice,
    empty: { translate: key($ => $.config.empty) },
    page: shown.page, pages: shown.pages,
    onRow: (index): unknown => {
      const row = shown.rows[index];

      if (choice === 'single' && row?.selected) { return; }

      return row?.open();
    },
    onPage: (at): Promise<void> => afterExit(player, () => presentMenu(player, rows, trail, back, { location: view.location }, { page: at, choice, root })),
    onBack: back,
  };
  const element = root ? playerRootElement({ ...model, ...root }) : choice ? choiceListElement(model) : sectionListElement(model);

  renderWindow(element, player, view);
}

export function presentSectionList(core: Runtime, player: Player, target: SectionTarget, openers: SectionListOpeners, view: ConfigPresentation = {}, page?: number): void {
  const section = sectionAt(core, target);

  if (!section) {
    void openers.back(target);

    return;
  }

  const parent = (): unknown => {
    if (!target.path) { return openers.back(target); }

    const path = target.path.slice(0, Math.max(0, target.path.lastIndexOf('.')));

    return openers.level({ ...target, path, trail: target.trail.slice(0, -1) }, target.path);
  };

  const rows = sectionRows(core, player, target, section, openers, view);

  presentMenu(player, rows, titleTrail(player, target.trail), parent, view, { page });
}

/** Show the first level of personal settings alongside the available addons. */
export function presentPlayerRoot(core: Runtime, player: Player, openers: SectionListOpeners, view: ConfigPresentation = {}): void {
  const root = addonSidebar(core, player, core.id);
  const target: SectionTarget = { addonId: core.id, scope: 'player', entityId: player.id, path: '', trail: [addonNameOf(core, core.id)] };
  const section = sectionAt(core, target);
  const rows = section ? sectionRows(core, player, target, section, openers, view) : [];

  presentMenu(player, rows, root.trail, () => openers.back(target), view, { root });
}

function sectionRows(core: Runtime, player: Player, target: SectionTarget, section: SectionNode, openers: SectionListOpeners, view: ConfigPresentation): MenuAction[] {
  const rows: MenuAction[] = [];
  const lists = listEntries(section);

  if (formEntries(section).length) {
    const title = section.children.length || lists.length ? general() : { translate: key($ => $.config.mySettings) };

    rows.push({ id: '$fields', title, open: () => afterExit(player, () => {
      const up = (): unknown => openers.level(target, '$fields');

      presentShapedEditor(core, player, { ...target, trail: [...target.trail, title] },
        valuesFor(core, target), up, { location: view.location });
    }) });
  }

  for (const child of section.children) {
    const title = { translate: child.label };

    rows.push({ id: child.path, title, subtitle: child.description ? { translate: child.description } : undefined,
      open: () => openers.level({ ...target, path: child.path, trail: [...target.trail, title] }) });
  }

  for (const [id, entry] of lists) {
    const title = { translate: entry.label };

    rows.push({ id, title, subtitle: entry.description ? { translate: entry.description } : undefined,
      open: () => openers.list({ ...target, key: id, trail: [...target.trail, title] }) });
  }

  return rows;
}

function pageContaining(index: number): number {
  return Math.floor(Math.max(0, index) / MENU_ROWS) + 1;
}

type EntryTarget = SectionTarget & { key: string };

function menuParent(target: EntryTarget, openers: SectionListOpeners): unknown {
  const path = target.key.slice(0, Math.max(0, target.key.lastIndexOf('.')));

  return openers.level({ ...target, path, trail: target.trail.slice(0, -1) }, target.key);
}

function showMessage(player: Player, translate: string): void {
  player.sendMessage({ translate });
}

function schemaFor(core: Runtime, target: SectionTarget): Record<string, EntrySchema> {
  return target.row?.schema ?? scopeSchema(core, target.scope);
}

function valuesFor(core: Runtime, target: SectionTarget): Record<string, unknown> {
  return target.row?.values() ?? getScopeValues(core, target.scope, target.entityId);
}

function screenPath(target: SectionTarget, path: string): string {
  return target.row ? target.row.prefix + (path ? '.' + path : '') : path;
}

function patchTarget(core: Runtime, player: Player, target: SectionTarget, patch: Record<string, unknown>): void {
  if (target.row) { target.row.patch(patch); } else { patchForPlayer(core, player, target.scope, target.entityId, patch); }
}

/** Reuse the section, form and list editors with a row-local schema and values. */
function presentRow(
  core: Runtime, player: Player, owner: EntryTarget, schema: CollectionRow, id: string, title: string,
  options: () => NamedOption[], current: () => unknown, back: () => Promise<void>, view: ConfigPresentation,
): void {
  const group = rowGroup(schema);
  const row: RowEditor = {
    prefix: rowPath(screenPath(owner, owner.key)),
    schema: flattenSchema(group),
    groups: flattenGroups(group),
    values: () => {
      const rows = current();
      const value = rowValue(schema, isRecord(rows) && Object.hasOwn(rows, id) ? rows[id] : undefined);

      return isEntry(schema) ? { value } : isRecord(value) ? value : {};
    },
    patch: (patch) => {
      if (!options().some(option => option.name === id)) {
        showMessage(player, key($ => $.config.unavailable));

        return;
      }

      const value = isEntry(schema) ? patch.value : patch;

      patchTarget(core, player, owner, buildNestedPatch({ [owner.key]: { [id]: value } }));
    },
  };
  const root: SectionTarget = {
    addonId: owner.addonId, scope: owner.scope, entityId: owner.entityId, row,
    path: '', trail: [...owner.trail, title],
  };
  const location = view.location;
  const openers: SectionListOpeners = {
    back,
    list: target => afterExit(player, () => presentListEditor(core, player, target, row.values(), openers, { location })),
    level: (target, focus) => afterExit(player, () => show(target, focus)),
  };

  function show(target: SectionTarget, focus?: string): void {
    const next = { location, focus };

    if (isSectionLevel(core, target)) {
      presentSectionList(core, player, target, openers, next);

      return;
    }

    const up = (): unknown => target.path
      ? menuParent({ ...target, key: target.path }, openers)
      : back();

    presentShapedEditor(core, player, target, row.values(), up, next);
  }

  if (isEntry(schema) && !isFormField(row.schema.value)) {
    presentListEditor(core, player, { ...root, key: 'value' }, row.values(), { ...openers, level: back }, { location });
  } else {
    show(root);
  }
}

/** A generated row is addressed by its original ID, even if the source changes order. */
function presentSource(
  core: Runtime, player: Player, target: EntryTarget, entry: EntrySchema, source: string,
  openers: SectionListOpeners, view: ConfigPresentation,
): void {
  const options = (): NamedOption[] => resolveOptions({ source }, configOf(core).local?.sources);
  const values = (): Record<string, unknown> => valuesFor(core, target);
  const current = (): unknown => resolveInitialValue(target.key, entry, values());
  const parent = (): unknown => menuParent(target, openers);
  const choice = entry.type === 'select' ? 'single' : entry.type === 'multiselect' ? 'multiple' : undefined;
  const selection = current();
  const selected = new Set(Array.isArray(selection) ? toItems(selection) : [String(selection)]);
  const rows = options().map(({ name, text }): MenuAction => ({
    id: name, title: text,
    selected: choice && selected.has(name),
    subtitle: entry.row && text !== name ? name : undefined,
    open: (): unknown => {
      if (!canEditScope(player, target.scope, target.entityId)) { return openers.back(target); }

      const refresh = (): Promise<void> => afterExit(player, () => presentSource(core, player, target, entry, source, openers,
        { location: view.location, enter: choice ? 'fade' : 'back', focus: name }));

      if (!options().some(option => option.name === name)) {
        showMessage(player, key($ => $.config.unavailable));

        return refresh();
      }

      const value = current();
      const row = entry.row;

      if (row) {
        return afterExit(player, () => presentRow(core, player, target, row, name, text, options, current, refresh, view));
      }

      const choices = toItems(value);
      const next = entry.type === 'select'
        ? name
        : choices.includes(name) ? choices.filter(id => id !== name) : [...choices, name];

      patchTarget(core, player, target, buildNestedPatch({ [target.key]: next }));

      return refresh();
    },
  }));

  presentMenu(player, rows, titleTrail(player, target.trail), parent, view, { choice });
}

export function presentListEditor(
  core: Runtime,
  player: Player,
  target: SectionTarget & { key: string },
  values: Record<string, unknown>,
  openers: SectionListOpeners,
  view: ConfigPresentation = {},
  page = 1,
): void {
  const entry = schemaFor(core, target)[target.key];

  if (!entry || isFormField(entry) || !canEditScope(player, target.scope, target.entityId)) {
    void openers.back(target);

    return;
  }

  if (entry.source) {
    presentSource(core, player, target, entry, entry.source, openers, view);

    return;
  }

  const items = toItems(resolveInitialValue(target.key, entry, values));
  const shown = pageOfItems(items.map((item): ItemsListRow => ({ title: item })), page);
  const offset = (shown.page - 1) * LIST_ROWS;
  const again = (at = shown.page): Promise<void> => afterExit(player, () => presentListEditor(core, player, target,
    valuesFor(core, target), openers, { location: view.location, enter: 'back' }, at));

  const commit = (next: string[], at = shown.page): unknown => {
    if (!canEditScope(player, target.scope, target.entityId)) { return openers.back(target); }

    const current = valuesFor(core, target);

    if (!sameValue(items, resolveInitialValue(target.key, entry, current))) {
      showMessage(player, key($ => $.config.changed));

      return again();
    }

    const issue = listIssue(entry, next);

    if (issue) {
      showMessage(player, key($ => $.list.errors[issue]));

      return again();
    }

    patchTarget(core, player, target, buildNestedPatch({ [target.key]: next }));

    return again(at);
  };

  const editAt = (at?: number): Promise<void> => afterExit(player, () => {
    const apply = (value: string): unknown => {
      const item = value.trim();

      return at === undefined
        ? commit([...items, item], 1 + Math.floor(items.length / LIST_ROWS))
        : commit(items.map((existing, i) => i === at ? item : existing));
    };

    const custom = (): Promise<void> | void => presentItemEditor(core, player, target, at, {
      current: at === undefined ? '' : items[at] ?? '', back: () => again(), apply,
    });

    if (!entry.suggestions) {
      void custom();

      return;
    }

    const choices = resolveOptions(entry.suggestions, configOf(core).local?.sources)
      .filter(option => entry.unique === false || !items.includes(option.name));

    presentMenu(player, [
      { id: '$custom', title: { translate: key($ => $.list.custom) }, open: (): Promise<void> => afterExit(player, () => { void custom(); }) },
      ...choices.map(({ name, text }) => ({ id: name, title: text, open: (): unknown => apply(name) })),
    ], titleTrail(player, target.trail), () => again(), { location: view.location });
  });

  renderWindow(itemsListElement({
    trail: titleTrail(player, target.trail),
    rows: shown.rows,
    empty: { translate: key($ => $.list.empty) },
    canAdd: items.length < (entry.maxItems ?? Infinity),
    canRemove: items.length > (entry.minItems ?? 0),
    page: shown.page, pages: shown.pages,
    onEdit: index => shown.rows[index] && editAt(offset + index),
    onAdd: () => editAt(),
    onMove: (index, direction) => {
      const from = offset + index;
      const to = from + direction;

      if (!shown.rows[index] || to < 0 || to >= items.length) { return; }

      const next = [...items];

      [next[from], next[to]] = [next[to], next[from]];

      return commit(next, 1 + Math.floor(to / LIST_ROWS));
    },
    onRemove: index => shown.rows[index] && commit(items.filter((_, other) => other !== offset + index)),
    onPage: at => again(at),
    onBack: () => menuParent(target, openers),
  }), player, view);
}

function presentItemEditor(
  _core: Runtime,
  player: Player,
  target: SectionTarget & { key: string },
  index: number | undefined,
  item: { current: string; apply: (value: string) => unknown; back: () => Promise<void> },
): Promise<void> | void {
  const screen = shapedItemScreen(target.scope, screenPath(target, target.key));

  if (screen === undefined) {
    console.error(`[config] no compiled item screen for ${target.scope}.${target.key} — build this pack with the ui-compiler filter`);

    return item.back();
  }

  // No parameter: the trail already ends with the list's own label, so the
  // segment says which of the two this is and nothing more.
  const label: DisplayText = {
    translate: index === undefined ? key($ => $.list.add) : key($ => $.list.editTitle),
  };

  present(shapedElement(screen, {
    trail: titleTrail(player, [...target.trail, label]),
    values: { [ITEM_FIELD]: item.current },
    onSubmit: (values): unknown => item.apply(String(values[ITEM_FIELD] ?? '')),
    // A modal's dismiss is its only other control, so it is the way back to the
    // list rather than the way out of the UI.
    onCancel: item.back,
  }), player);
}

/**
 * One section's settings, on the screen this addon's build shaped for them.
 *
 * The generic editor had to be told everything at present time — the labels,
 * which control each row shows, how many rows there are — because it was one
 * shape for every schema. A shaped screen was built against this section, so
 * the only thing that travels is the values, and they ride the modal rows the
 * engine reads anyway.
 */
export function presentShapedEditor(
  core: Runtime,
  player: Player,
  target: SectionTarget,
  values: Record<string, unknown>,
  back?: () => unknown,
  view: ConfigPresentation = {},
  errors: Readonly<Record<string, DisplayText>> = {},
): boolean {
  const screen = shapedScreen(target.scope, screenPath(target, target.path));

  if (screen === undefined || compiledTitleOf(screen) === undefined) {
    return false;
  }

  const schema = schemaFor(core, target);

  present(shapedElement(screen, {
    trail: titleTrail(player, target.trail),
    values, errors,
    onSubmit: (submitted: Record<string, unknown>): unknown => {
      if (!canEditScope(player, target.scope, target.entityId)) {
        return back?.();
      }

      const patch: Record<string, unknown> = {};
      const rejected: Record<string, DisplayText> = {};
      const staged: Record<string, unknown> = {};

      for (const [key, raw] of Object.entries(foldOptions(submitted, schema))) {
        const entry = schema[key];

        if (!entry || entry.type === 'label' || !isFormField(entry)) { continue; }

        if (key.slice(0, Math.max(0, key.lastIndexOf('.'))) !== target.path) { continue; }

        const result = validateField(entry, raw);

        staged[key] = result.error === undefined ? result.value : raw;

        if (result.error === undefined) { patch[key] = result.value; } else { rejected[key] = fieldErrorText(player, result.error); }
      }

      if (Object.keys(rejected).length > 0) {
        presentShapedEditor(core, player, target, mergeNested(values, buildNestedPatch(staged)), back, view, rejected);

        return;
      }

      patchTarget(core, player, target, buildNestedPatch(patch));

      // Saving leaves the screen: a leaf is one section's settings, and there is
      // nothing further to do on it once they are written. Where it goes is where
      // its dismiss goes — the level above.
      return back?.();
    },
    // The modal's dismiss is the way back up the tree, since a modal has no
    // third control to navigate with.
    onCancel: back,
  }), player, { location: view.location });

  return true;
}

/**
 * A multiselect's checkboxes, back as the array the setting holds.
 *
 * Each answers under `<key>#<option index>`, so the ones belonging to a setting
 * are gathered in the schema's own option order and everything else passes
 * through untouched. A setting whose boxes are all clear folds to an empty
 * array rather than vanishing — clearing the last one is a change, not a
 * no-op.
 */
const foldOptions = (submitted: Record<string, unknown>, schema: Record<string, EntrySchema>): Record<string, unknown> => {
  const folded: Record<string, unknown> = {};
  const chosen = new Map<string, Set<number>>();

  for (const [name, raw] of Object.entries(submitted)) {
    const at = name.indexOf(OPTION_OF);

    if (at === -1) {
      folded[name] = raw;
      continue;
    }

    const key = name.slice(0, at);
    const index = Number(name.slice(at + OPTION_OF.length));
    const picked = chosen.get(key) ?? new Set<number>();

    if (raw === true && Number.isInteger(index)) {
      picked.add(index);
    }

    chosen.set(key, picked);
  }

  for (const [key, picked] of chosen) {
    const options = schema[key]?.options ?? [];

    folded[key] = options.filter((_option, index) => picked.has(index));
  }

  return folded;
};

/** Resolves validation messages in the viewing player's language. */
function fieldErrorText(player: Player, error: FieldError): string {
  const { t } = translationsFor(currentI18n()?.forPlayer(player).resolve);

  switch (error.kind) {
    case 'boolean': return t($ => $.validation.boolean);
    case 'number': return t($ => $.validation.number);
    case 'range': return t($ => $.validation.range, { min: String(error.min ?? '-Infinity'), max: String(error.max ?? 'Infinity') });
    case 'string': return t($ => $.validation.string);
    case 'length': return t($ => $.validation.length, { max: String(error.max) });
    case 'choice': return t($ => $.validation.choice);
  }
}
