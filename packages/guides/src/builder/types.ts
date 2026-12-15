import type { GuideBlock } from '../types.ts';
export type { AdmonitionKind, GuideAccess, GuideManifest, GuidePageData, GuideTreeNode } from '../types.ts';

/** Normalized guide destination and half-open character range inside inline text. */
export interface InlineLink {
  to: string;
  at: [number, number];
}

/** Guide source selection, localization, navigation and optional screen generation. */
export interface GuidesSettings {
  /** Content directory inside each resource pack. Defaults to guides. */
  sourceDir?: string;
  /** Guide fallback locale; defaults to en_US. */
  defaultLocale?: string;
  /** Source globs; defaults to Markdown and MDX files. */
  include?: string[];
  /** Source exclusion globs. */
  exclude?: string[];
  /** Maximum displayed code-line bytes; defaults to 60, valid range 4 through 80. */
  maxCodeLineBytes?: number;
  /** Fail when locale reconciliation finds unsupported inconsistencies. */
  strictLocales?: boolean;
  /** Generate guide screen modules for the UI stage. */
  compileScreens?: boolean;
  /** Logical screen source directory under the resource pack ui/ directory. Defaults to ui/guides. */
  screensDir?: string;
  /** Optional resource-pack-relative JSON copy of the compiled guide manifest. */
  manifestPath?: string;
  /** Manifest JSON indentation. */
  pretty?: false | { indent?: 'space' | 'tab'; size?: number };
}

/** Page IR before locale linking replaces keyed spans with tagged strings. */
export interface CompiledInline {
  k?: string;
  links?: InlineLink[] | string[];
  text?: Record<string, string>;
}

/** Intermediate inline list item with optional nested entries. */
export interface CompiledListItem extends CompiledInline {
  items?: CompiledListItem[];
}

/** Guide block using intermediate inline and list representations. */
export type CompiledBlock = GuideBlock<CompiledInline, CompiledListItem>;

/** Parsed page metadata and intermediate localized blocks. */
export interface CompiledPage {
  frontmatter: Record<string, unknown>;
  titleK: string;
  blocks: CompiledBlock[];
  icon?: string;
  descK?: string;
}

/** Guide compilation warning or error scoped to a page or locale. */
export interface GuideDiagnostic {
  /** Warning or error severity. */
  level: 'warning' | 'error';
  /** Affected page or locale. */
  scope: string;
  /** Actionable diagnostic text. */
  message: string;
}

/** One parsed guide page with language entries, link targets and diagnostics. */
export interface GuidePageCompilation {
  /** Parsed localized page content. */
  page: CompiledPage;
  /** Generated language-key/value pairs. */
  lang: [string, string][];
  /** Normalized internal links, validated against the current page set during assembly. */
  targets: string[];
  /** Page compilation issues. */
  diagnostics: GuideDiagnostic[];
}

/** Supported fields of remark's MDX tree, projected at the parser boundary. */
export interface GuideNode {
  type: string;
  children?: GuideNode[];
  value?: string;
  url?: string;
  identifier?: string;
  name?: string | null;
  alt?: string | null;
  depth?: number;
  ordered?: boolean;
  start?: number | null;
  lang?: string | null;
  data?: { directiveLabel?: boolean };
  attributes?: { type: string; name: string; value?: string | null | { value: string } }[];
}
