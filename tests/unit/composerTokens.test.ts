import { describe, expect, it } from 'vitest';
import { formatComposerValue, parseComposerText, referenceChip } from '../../src/renderer/session/composerTokens';

const chips = (text: string) => parseComposerText(text).map((segment) =>
  typeof segment === 'string' ? segment : `<${segment.type}:${segment.label}>`);

describe('composer token codec', () => {
  it('round-trips every chip kind back to the same draft text', () => {
    const text = '/review 看看 @src/app/page.tsx 和 @ssh:gs-dev ，用 #github 查 [文件:设计说明.md] [引用:引用 1]';
    expect(formatComposerValue(parseComposerText(text))).toBe(text);
    expect(chips(text)).toEqual([
      '<command:/review>', ' 看看 ', '<reference:page.tsx>', ' 和 ', '<reference:gs-dev>', ' ，用 ',
      '<capability:#github>', ' 查 ', '<attachment:设计说明.md>', ' ', '<attachment:引用 1>',
    ]);
  });

  it('reads Pi `/todex` commands and quoted agent names as one chip', () => {
    expect(chips('/todex compact now')).toEqual(['<command:/todex compact>', ' now']);
    expect(chips('请 @agent:"代码 审查" 看')).toEqual(['请 ', '<reference:代码 审查>', ' 看']);
  });

  it('leaves e-mail addresses, issue numbers, paths and mid-draft slashes as text', () => {
    for (const text of ['mail a@b.com', 'fix #123 today', '/usr/local/bin is a path', 'run /review later']) {
      expect(chips(text)).toEqual([text]);
    }
  });

  it('labels a path by its last segment and keeps a folder slash', () => {
    expect(referenceChip('@src/app/ ').label).toBe('app/');
    expect(referenceChip('@folder:docs/guides/').label).toBe('guides/');
    expect(referenceChip('@app:com.apple.Safari ').label).toBe('com.apple.Safari');
  });
});
