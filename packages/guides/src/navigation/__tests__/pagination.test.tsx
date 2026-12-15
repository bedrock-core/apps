/** @jsxImportSource @bedrock-core/ui-runtime */
import { useRoute } from '@bedrock-core/navigation';
import type { JSX } from '@bedrock-core/ui-runtime';
import { buildScreenTree, childElements, compileDataOf, setBuildLocales } from '@bedrock-core/ui-runtime/compile';
import { describe, expect, it } from 'vitest';
import { compileFormScreen } from '@bedrock-core/ui-compiler/compiler';
import { readingFixture } from '../../../../../test/reading-fixture';

import type { NativePlan, ReadingPlan } from '../../../../../test/navigation-plan';
import type { GuideManifest } from '../../types';
import { GuideButton, guidePageRoute } from '../controls';
import { guideNavigationScreen } from '../screen';

function manifest(count = 8): GuideManifest {
  const ids = Array.from({ length: count }, (_, index) => String(index));

  return {
    v: 1, ns: 'pagination', defaultLocale: 'en_US', locales: ['en_US'], home: '0',
    tree: ids.map(id => ({ t: 'page', id, titleK: `Page ${id}` })),
    pages: Object.fromEntries(ids.map((id, index) => [id, {
      id, titleK: `Page ${id}`, prev: ids[(index + count - 1) % count], next: ids[(index + 1) % count],
      blocks: [...id === '0' ? [{ t: 'p' as const, text: { en_US: '<0>Read details</0>', es_ES: '<0>Leer detalles</0>' }, links: ['3'] }] : [], { t: 'cmp' as const, name: 'Related' }],
    }])),
  };
}

function Related(): JSX.Element {
  return useRoute().name === 'page:0'
    ? <GuideButton edge={guidePageRoute('3')} testName={'Read details'} width={80} height={20} />
    : <></>;
}

function fixture(source = manifest(), back = true) {
  setBuildLocales({ defaultLocale: 'en_US', tables: { en_US: {}, es_ES: {} } });
  let tree: JSX.Element;

  const screen = guideNavigationScreen(source, { back, components: { Related } });
  let reading: ReturnType<typeof readingFixture> | undefined;
  let plan: NativePlan | ReadingPlan;
  try {
    tree = buildScreenTree(screen);
    plan = Object.values(compileDataOf(tree) ?? {})[0] as NativePlan | ReadingPlan;
    if (plan.v === 4) { reading = readingFixture(compileFormScreen(screen, { namespace: source.ns, name: 'guide' }).document); }
  } finally { setBuildLocales(undefined); }
  let context = 0;
  const inputs = (name?: string): JSX.Element[] => {
    const result: JSX.Element[] = [];
    const visit = (element: JSX.Element, reachable: boolean): void => {
      if (reading && element.props.__readingKind === 'page') { reachable &&= element.props.__readingPage === reading.page(); }
      if (reading && element.props.__readingKind === 'rootBack') { reachable &&= reading.root(); }
      if (reading && element.props.__readingKind === 'localBack') { reachable &&= !reading.root(); }
      const indexes = element.props.selectionIndexes ?? [element.props.selectionIndex];
      const active = element.props.selectionActiveIndexes;

      if (element.props.selectionGroup !== undefined) {
        reachable = reachable && Array.isArray(indexes) && indexes.includes(context)
          && (!Array.isArray(active) || active.includes(context));
      }

      if (reachable && (element.type === 'button' || (element.type === 'swap-slot' && element.props.passive !== true))
        && element.props.testName === name) { result.push(element); }
      for (const child of childElements(element.props.children)) { visit(child, reachable); }
    };

    visit(tree, true);

    return result;
  };

  return {
    inputs,
    plan,
    expanded: () => reading?.routeValue() === 1,
    follow(input: JSX.Element): void {
      expect(input.type).toBe('swap-slot');
      if (reading) { reading.follow(Number(input.props.index)); } else { context = Number(input.props.index); }
    },
    page: () => plan.v === 4 ? plan.bodies[reading!.page()].name
      : context === 0 ? guidePageRoute(source.home!) : plan.bodies.find(body => body.id === plan.contexts[context].body)?.name,
    press(name: string): void {
      const available = inputs(name);

      expect(available.map(input => input.type), `${name} at context ${context}`).toEqual(['swap-slot']);
      if (reading) { reading.follow(Number(available[0].props.index)); } else { context = Number(available[0].props.index); }
      expect(Number.isSafeInteger(context)).toBe(true);
    },
  };
}

describe('guide client pagination', () => {
  it('shows Back only inside the guide after opening it as a new root', () => {
    const guide = fixture(manifest(), false);
    expect(guide.inputs('Back')).toHaveLength(0);
    guide.press('Read details');
    expect(guide.page()).toBe('page:3');
    guide.press('Back');
    expect(guide.page()).toBe('page:0');
    expect(guide.inputs('Back')).toHaveLength(0);
  });

  it('restores the sidebar with a previous sibling and keeps it through the next visit', () => {
    const guide = fixture();
    guide.press('Read details');
    for (const [direction, page] of [['Next', '4'], ['Next', '5'], ['Previous', '4'], ['Previous', '3'], ['Next', '4']]) {
      guide.press(direction);
      expect(guide.page()).toBe('page:' + page);
      expect(guide.expanded()).toBe(false);
    }
    guide.press('Back');
    expect(guide.page()).toBe('page:0');
    expect(guide.expanded()).toBe(true);
  });

  it('reads every page repeatedly using only native inputs and keeps root Back at the caller', () => {
    const guide = fixture();

    for (const direction of ['Next', 'Previous']) {
      for (let step = 0; step < 40; step++) {
        guide.press(direction);
        expect(guide.inputs('Back').map(input => input.type)).toEqual(['button']);
      }
      expect(guide.page()).toBe('page:0');
    }

    if (guide.plan.v === 3) { expect(guide.plan.contexts.length).toBeLessThanOrEqual(64); }
  });

  it('retains the linked parent across pagination and returns there through header Back', () => {
    const guide = fixture();

    for (let visit = 0; visit < 3; visit++) {
      guide.press('Read details');
      expect(guide.page()).toBe('page:3');
      for (let step = 0; step < 2; step++) { guide.press('Next'); }
      guide.press('Back');
      expect(guide.page()).toBe('page:0');
    }
  });

  it('opens pages from the index, pages through them locally and returns to the index', () => {
    const guide = fixture();

    guide.press('Index');
    expect(guide.page()).toBe('index');
    expect(guide.expanded()).toBe(true);
    for (const page of ['0', '3', '7']) {
      guide.press(`Guide index: ${page}`);
      expect(guide.expanded()).toBe(page === '0');
      for (let step = 0; step < 2; step++) { guide.press('Next'); }
      guide.press('Back');
      expect(guide.page()).toBe('index');
    }
  });

  it('keeps localized inline page links local and retains their parent across pagination', () => {
    const guide = fixture();
    const links = guide.inputs();

    expect(links.length).toBeGreaterThan(0);
    guide.follow(links[0]);
    expect(guide.page()).toBe('page:3');
    for (let step = 0; step < 2; step++) { guide.press('Next'); }
    guide.press('Back');
    expect(guide.page()).toBe('page:0');
  });

  it('uses Index as the root even after following a related-page link', () => {
    const guide = fixture();

    guide.press('Read details');
    guide.press('Index');
    expect(guide.page()).toBe('index');
    expect(guide.expanded()).toBe(true);
    expect(guide.inputs('Back').map(input => input.type)).toEqual(['button']);
    guide.press('Guide index: 0');
    guide.press('Read details');
    for (let step = 0; step < 2; step++) { guide.press('Next'); }
    guide.press('Back');
    expect(guide.page()).toBe('page:0');
    guide.press('Back');
    expect(guide.page()).toBe('index');
  });
});

it('returns through consecutive article links and collapses a cycle on revisiting its root', () => {
  const ids = Array.from({ length: 9 }, (_, index) => String(index));
  const source: GuideManifest = { ...manifest(), pages: Object.fromEntries(ids.map((id, index) => [id, {
    id, titleK: 'Page ' + id, blocks: [{ t: 'p' as const, text: { en_US: '<0>Read next</0>', es_ES: '<0>Leer siguiente</0>' }, links: [ids[(index + 1) % ids.length]] }],
  }])) };
  const guide = fixture(source);

  for (let step = 0; step < 8; step++) {
    const links = guide.inputs();

    expect(links).toHaveLength(1);
    guide.follow(links[0]);
    expect(guide.page()).toBe('page:' + (step + 1));
    expect(guide.expanded()).toBe(false);
  }

  const retained = guide.plan.v === 4 ? 8 : 5;
  for (let step = 1; step <= retained; step++) {
    guide.press('Back');
    expect(guide.page()).toBe('page:' + (8 - step));
    if (guide.plan.v === 4) { expect(guide.expanded()).toBe(step === 8); }
  }
  expect(guide.inputs('Back').map(input => input.type)).toEqual(['button']);
  if (guide.plan.v === 4) {
    for (let step = 0; step < 9; step++) { guide.follow(guide.inputs()[0]); }
    expect(guide.page()).toBe('page:0');
    expect(guide.expanded()).toBe(true);
    expect(guide.inputs('Back').map(input => input.type)).toEqual(['button']);
  }
});
