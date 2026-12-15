import assert from 'node:assert/strict';
import { test } from 'vitest';
import { compileGuidePage } from '../build.ts';
import { wrapCodeLines } from '../compile.ts';

test('MDX blocks retain styles, nested lists, admonitions, code wrapping, images and literal components', () => {
  const result = compileGuidePage({
    source: '# Title\n\n#### Deep\n\n**bold** *italic* `code` ~~dim~~\n\n- item\n  - nested\n\n:::warning[Careful]\nDanger.\n:::\n\n```ts\nabcdef ghijkl\n```\n\n![Photo](textures/ui/photo.png)\n\n<Panel n={1} flag label="x" />\n\n---\n',
    pageId: 'page', prefix: 'flow_test.guides', maxCodeLineBytes: 8, imageSize: () => ({ w: 32, h: 16 }),
  });
  const { blocks } = result.page;
  const lang = new Map(result.lang);

  assert.deepEqual(blocks.map(block => block.t), ['h', 'h', 'p', 'ul', 'adm', 'code', 'img', 'cmp', 'hr']);
  assert.deepEqual(blocks[1], { t: 'h', l: 3, k: 'flow_test.guides.page.b1' });
  assert.equal(lang.get('flow_test.guides.page.b2'), '§lbold§r §oitalic§r §7code§r §8dim§r');
  assert.ok(blocks[3].t === 'ul');
  assert.equal(blocks[3].items[0].items?.[0].k, 'flow_test.guides.page.b3.i0.i0');
  assert.equal(lang.get('flow_test.guides.page.b4.t'), '§6§lCareful');
  assert.ok(blocks[5].t === 'code');
  assert.deepEqual(blocks[5].lines, ['abcdef', 'ghijkl']);
  assert.deepEqual(blocks[6], { t: 'img', src: 'textures/ui/photo', alt: 'Photo', w: 32, h: 16 });
  assert.deepEqual(blocks[7], { t: 'cmp', name: 'Panel', props: { n: 1, flag: true, label: 'x' } });
  assert.ok(result.diagnostics.some(item => item.message.includes('clamped')));
  assert.ok(wrapCodeLines('🦊🦊🦊', 4).every(line => Buffer.byteLength(line) <= 4));
  assert.throws(() => wrapCodeLines('text', 0), /between 4 and 80/);
});

test('MDX import/export and expressions remain warnings and are never executed', () => {
  const result = compileGuidePage({ source: 'import data from "./data.ts";\n\nexport const a = 1;\n\n{process.exit(1)}\n\nText [web](https://example.com).', pageId: 'page', prefix: 'test.guides', maxCodeLineBytes: 60 });

  assert.equal(result.page.blocks.length, 1);
  assert.equal(result.diagnostics.filter(item => item.level === 'warning').length, 3);
  assert.deepEqual(result.targets, []);
});

test('namespaced inline commands dim only the namespace and preserve command punctuation and arguments', () => {
  const result = compileGuidePage({
    source: 'Run `/bt_gc_graves:graves`, then `/demo.addon:send_item @s ~ ~ ~`.',
    pageId: 'commands', prefix: 'flow_test.guides', maxCodeLineBytes: 60,
  });
  const strings = new Map(result.lang);
  const text = strings.get('flow_test.guides.commands.b0');

  assert.equal(text, 'Run §7/§8bt_gc_graves:§r§7graves§r, then §7/§8demo.addon:§r§7send_item @s ~ ~ ~§r.');
  assert.equal(text.replace(/§./g, ''), 'Run /bt_gc_graves:graves, then /demo.addon:send_item @s ~ ~ ~.');
});

test('inline command colors restore outer styles without recoloring resource IDs or command arguments', () => {
  const result = compileGuidePage({
    source: '**Use `/demo:open` now**; `minecraft:stone` and `/give @s minecraft:stone` stay ordinary code.',
    pageId: 'styles', prefix: 'flow_test.guides', maxCodeLineBytes: 60,
  });
  const text = new Map(result.lang).get('flow_test.guides.styles.b0');

  assert.equal(text, '§lUse §7/§8demo:§r§l§7open§r§l now§r; §7minecraft:stone§r and §7/give @s minecraft:stone§r stay ordinary code.');
});
