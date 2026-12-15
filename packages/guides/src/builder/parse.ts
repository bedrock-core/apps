import type { GuideNode } from './types.ts';
// MDX/markdown parsing — one unified pipeline for every guide file.
//
// Both .md and .mdx run through the same processor (including remark-mdx) so
// document structure never depends on the file extension — key assignment
// must stay identical across locales. Consequence: a literal '<' in prose
// must be escaped (\<), exactly like Docusaurus in MDX mode.

import { definitions } from 'mdast-util-definitions';
import remarkDirective from 'remark-directive';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { parse as parseYaml } from 'yaml';

const processor = unified()
  .use(remarkParse)
  .use(remarkFrontmatter, ['yaml'])
  .use(remarkGfm)
  .use(remarkDirective)
  .use(remarkMdx);

function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Parse one guide source file.
 *
 * Throws on MDX syntax errors; the caller reports file + message.
 *
 */
export function parseGuideFile(source: string): {
  frontmatter: Record<string, unknown>;
  root: GuideNode;
  getDefinition: (id: string) => GuideNode | undefined;
} {
  const parsed = processor.parse(source);
  const tree = processor.runSync(parsed);

  if (!('children' in tree) || !Array.isArray(tree.children)) { throw new Error('Expected a Markdown document'); }

  const root: GuideNode = { type: tree.type, children: tree.children };

  let frontmatter: Record<string, unknown> = {};

  if (root.children![0]?.type === 'yaml') {
    const value: unknown = parseYaml(root.children![0].value ?? '');

    if (value != null && !isMapping(value)) {
      throw new Error('frontmatter must be an object');
    }

    frontmatter = value ?? {};
    root.children = root.children!.slice(1);
  }

  return { frontmatter, root, getDefinition: definitions(parsed) };
}

/** 'first-screen' → 'First Screen' — last-resort page title. */
export function humanizeFilename(name: string): string {
  return name
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}
