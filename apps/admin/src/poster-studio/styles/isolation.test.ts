import { describe, expect, it } from 'vitest';
import postcss, { type AnyNode } from 'postcss';
import { buildPosterCss, isolatePosterCss } from '../../../../../scripts/poster-studio-css.mjs';

describe('海报样式隔离', () => {
  it('完整产物的所有顶层选择器均限定在海报容器，关键帧和 Tailwind 属性独立命名', async () => {
    const css = await buildPosterCss();
    const root = postcss.parse(css);
    let selectors = 0;
    root.walkRules((rule) => {
      for (let parent: AnyNode | undefined = rule.parent; parent; parent = parent.parent) {
        if (parent.type === 'rule' || (parent.type === 'atrule' && /keyframes$/.test(parent.name)))
          return;
      }
      for (const selector of rule.selectors) {
        expect(selector.startsWith('.scb-poster-studio')).toBe(true);
        selectors += 1;
      }
    });
    expect(selectors).toBeGreaterThan(500);
    root.walkAtRules(/keyframes$/, (rule) => {
      expect(rule.params.startsWith('scb-poster-')).toBe(true);
    });
    root.walkAtRules('property', (rule) => {
      expect(rule.params.startsWith('--scb-poster-tw-')).toBe(true);
    });
    expect(css).toContain('.scb-poster-studio .scbp-weekday-burst');
    expect(css).toContain('.scb-poster-studio .scbp-topbar');
    expect(css).not.toContain('--tw-');
    expect(css).not.toMatch(/@page\b/);
    expect(css).toContain('@container scb-poster-layout');
    expect(css).not.toMatch(/\.scb-poster-studio \.workspace[\s{]/);
  });

  it('嵌套状态与媒体查询保持父级隔离，动画引用与关键帧一起改名', () => {
    const css = isolatePosterCss(
      ':root{--ink:#000} body{margin:0}.panel{&:hover{color:red}@media(width>10px){color:blue}}@keyframes spin{to{transform:rotate(360deg)}}.icon{animation:spin 1s linear infinite}',
    );
    expect(css).toContain('.scb-poster-studio{--ink:#000}');
    expect(css).toContain('.scb-poster-studio .panel{&:hover');
    expect(css).not.toContain('.scb-poster-studio &:hover');
    expect(css).toContain('@keyframes scb-poster-spin{to{');
    expect(css).toContain('animation:scb-poster-spin 1s linear infinite');
  });
});
