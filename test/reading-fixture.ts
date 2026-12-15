/** Inspect the radio groups and factory arguments emitted by a reading screen. */
type Value = string | boolean;
type Variables = Record<string, Value>;
interface Control {
  controls?: Record<string, Control>[];
  property_bag?: Record<string, unknown>;
  bindings?: { target_property_name?: string; source_property_name?: string; source_control_name?: string }[];
  variables?: Variables[];
  toggle_group_forced_index?: number;
  factory?: { control_ids: { page: string }; factory_variables: string[] };
}
type Document = Record<string, Control>;
type Frame = { page: number; vars: Variables };

function value(expr: Value, vars: Variables): Value {
  if (typeof expr !== 'string') { return expr; }
  const concat = /^\((\$\w+) \+ '([^']*)'\)$/.exec(expr);
  const reference = concat?.[1] ?? expr;
  if (!reference.startsWith('$')) { return expr; }
  if (!Object.hasOwn(vars, reference)) { throw new Error('Missing inherited reading variable ' + reference); }
  return concat ? String(vars[reference]) + concat[2] : vars[reference];
}

function variables(control: Control, inherited: Variables): Variables {
  const result = { ...inherited };
  for (const [name, expression] of Object.entries(control)) {
    if (name.startsWith('$') && (typeof expression === 'string' || typeof expression === 'boolean')) {
      result[name] = value(expression, inherited);
    }
  }
  return result;
}

function children(control: Control): [string, Control][] {
  return (control.controls ?? []).flatMap(entry => Object.entries(entry).flatMap(([name, child]): [string, Control][] =>
    [[name, child], ...children(child)]));
}

export function readingFixture(document: unknown) {
  const doc = document as Document;
  const [start, args] = children(doc.screen).find(([name]) => name.startsWith('start@'))!;
  const pageOf = (name: string) => Number(/_page_(\d+)$/.exec(name)![1]);
  const mount = (page: number, args: Variables): Frame => {
    const body = doc['reading_0_page_' + page].controls?.[0]?.reading;
    if (!body) { throw new Error('Missing scoped page content'); }
    return { page, vars: variables(body, args) };
  };
  const stack: Frame[] = [mount(pageOf(start), variables(args, {}))];
  const current = () => stack.at(-1)!;
  const sources = new Map(children(doc.screen));
  return {
    page: () => current().page,
    root: () => current().vars.$read_parent === '',
    routeValue() {
      const owner = current().vars.$reading_0_value;
      const state = sources.get(String(owner));
      if (!state?.property_bag) { throw new Error('Missing route value source ' + owner); }
      return state.property_bag['#id'];
    },
    follow(index: number) {
      const { page, vars } = current();
      const frame = doc['reading_0_page_' + page];
      const input = children(frame).find(([, node]) => node.toggle_group_forced_index === index)![1];
      let group = variables(input, vars)['$read_group|default'];
      for (const rule of input.variables ?? []) {
        const address = /\$(\w+)/.exec(String(rule.requires))![0];
        if (vars[address]) { group = value(rule.$read_group, vars); }
      }
      if (group !== vars.$read_scope) {
        const owner = stack.findIndex(frame => frame.vars.$read_scope === group);
        if (owner < 0) { throw new Error('No mounted frame owns group ' + group); }
        stack.splice(owner + 1);
        return;
      }
      const branch = children(frame).find(([name]) => name === 'branch_' + index)?.[1];
      if (!branch) { return; }
      const factory = branch.controls?.[0]?.['children_' + index];
      if (!factory?.factory) { return; }
      const next = variables(factory, variables(branch, vars));
      const passed = Object.fromEntries(factory.factory.factory_variables.map(key => [key, value(key, next)]));
      stack.push(mount(pageOf(factory.factory.control_ids.page), passed));
    },
  };
}
