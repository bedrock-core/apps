/**
 * Guide IR emitted by the Builder guides stage and consumed by compiled guide screens.
 */
import type { FunctionComponent } from '@bedrock-core/ui-runtime';

/** Generated localization key, e.g. `bcg.my_addon.getting_started.intro.b3`. */
export type LangKey = string;

/** Extension-less POSIX path of a page, e.g. `getting-started/intro`. */
export type PageId = string;

export type AdmonitionKind = 'note' | 'tip' | 'info' | 'warning' | 'danger';

/**
 * Who a page or category is for. Absent means everyone.
 *
 * A string rather than a boolean because roles are the obvious next shape, and `'admin'`
 * alongside `'op'` is then an addition rather than a break. The value the filter emits is the
 * EFFECTIVE one — inheritance from a gated `_category_.json` is already applied — so a node is
 * gated by reading this field, never by walking its parents.
 */
export type GuideAccess = 'op';

/**
 * Which audience a guide is built for. `'op'` sees everything; `'player'` sees only ungated
 * content. A gated guide compiles one set of screens for each, and the entry decides which one a
 * reader walks, as they enter.
 */
export type GuideAudience = 'op' | 'player';

/**
 * A paragraph or list item's inline content. Without links it is one localized, §-styled key the
 * client wraps whole. With links it is a tagged string in every language, by locale — `See
 * <0>the page</0>.` — and the page each numbered tag opens: the build breaks it into lines per
 * language, and each link is pressable exactly where it is drawn.
 */
export type GuideInline = { k: LangKey } | { text: Record<string, string>; links: PageId[] };

export type GuideListItem = GuideInline & {
  /** One nesting level renders indented; deeper levels flatten. */
  items?: GuideListItem[];
};

export type GuideBlock<Inline = GuideInline, Item = GuideListItem>
  = | { t: 'h'; l: 1 | 2 | 3; k: LangKey }
    | ({ t: 'p' } & Inline)
    | { t: 'ul'; items: Item[] }
    | { t: 'ol'; items: Item[]; start?: number }
    | { t: 'img'; src: string; alt?: string; w?: number; h?: number }
    | { t: 'adm'; kind: AdmonitionKind; titleK?: LangKey; blocks: GuideBlock<Inline, Item>[] }
    | { t: 'code'; lang?: string; lines: string[] }
    | { t: 'hr' }
    | { t: 'cmp'; name: string; props?: Record<string, unknown>; blocks?: GuideBlock<Inline, Item>[] };

/**
 * A guide index entry. A page may supply a thumbnail texture and a localized subtitle.
 */
export type GuideTreeNode
  = | { t: 'page'; id: PageId; titleK: LangKey; icon?: string; descK?: LangKey; a?: GuideAccess }
    | { t: 'cat'; id: string; labelK: LangKey; collapsed?: boolean; link?: PageId; a?: GuideAccess; children: GuideTreeNode[] };

export interface GuidePageData<Block = GuideBlock> {
  id: PageId;
  titleK: LangKey;
  blocks: Block[];
  /** Previous page in sidebar DFS order (Docusaurus-style pagination). */
  prev?: PageId;
  /** Next page in sidebar DFS order. */
  next?: PageId;

  /** Effective access — set on every gated page, including `hidden` ones, which stay linkable. */
  a?: GuideAccess;

  /**
   * The same chain as `prev`/`next`, walked with gated pages left out — what a `'player'`
   * reads. Present only on a manifest that declares `gated`, and only on pages that audience
   * can reach; pagination cannot be pruned at render time as cheaply as the tree can, because
   * DFS order slots a category's `link` page ahead of its children.
   */
  pprev?: PageId;
  pnext?: PageId;
}

export interface GuideManifest<Block = GuideBlock> {
  /** IR format version. */
  v: 1;
  /** Addon namespace (the filter's `keyPrefix`, sanitized). */
  ns: string;
  defaultLocale: string;
  locales: string[];
  tree: GuideTreeNode[];
  pages: Record<PageId, GuidePageData<Block>>;
  /** Named sets of optional pages. The default guide includes only shared pages. */
  editions?: Record<string, GuideManifest<Block>>;
  /** The current edition for navigation and resize. */
  edition?: string;

  /**
   * Whether anything in this guide is gated. A guide with nothing gated compiles exactly as it
   * did before access existed — no flag, no `a`, no second pagination chain — so this is also
   * what tells the renderer the `pprev`/`pnext` chain is there to be used at all.
   */
  gated?: true;

  /**
   * The page the guide opens on, instead of the sidebar. Set it when the sidebar is not the
   * introduction you would have written — a landing page can say what the addon is before
   * offering a table of contents.
   *
   * The sidebar stays one press away whenever there is more than one page to choose between.
   * With a single page there is nothing to choose, so it is dropped entirely and the guide is
   * just that page. An id no page matches is ignored.
   */
  home?: PageId;

  /**
   * Each page's compiled screen name in the set every player reads, as the guides filter named
   * the module it generated: `getting-started/intro` -> `guide_getting_started_intro`. The filter
   * is the half that names the files, so a link follows this rather than re-deriving the fold. A
   * gated page has no screen in this set.
   */
  screens?: Record<PageId, string>;

  /**
   * The same for the operators' set, which only a gated guide compiles: every page, under names
   * of its own (`guideop_getting_started_intro`).
   */
  opScreens?: Record<PageId, string>;
}

/**
 * Component registry for MDX `cmp` blocks (`<Panel … />` in a guide).
 * Unregistered names render an "unsupported content" placeholder.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- registry accepts heterogeneous component prop shapes; props are validated by the authoring filter, not here
export type GuideComponents = Record<string, FunctionComponent<any>>;
