import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const rootDirectory = fileURLToPath(new URL('../', import.meta.url));
const studioDirectory = path.join(rootDirectory, 'apps/admin/src/poster-studio');
const requireAdmin = createRequire(path.join(rootDirectory, 'apps/admin/package.json'));
const postcss = requireAdmin('postcss');
const tailwind = requireAdmin('@tailwindcss/postcss');
const selectorParser = requireAdmin('postcss-selector-parser');
const wrapper = 'scb-poster-studio';
const virtualId = 'virtual:poster-studio.css';
const resolvedId = '\0' + virtualId;

export function isolatePosterCss(css) {
  // The standalone site used a 16px root; keep that scale inside the admin's 14px root.
  const root = postcss.parse(
    css
      .replaceAll('--tw-', '--scb-poster-tw-')
      .replace(/(-?\d*\.?\d+)rem\b/g, (_, value) => `${Number(value) * 16}px`),
  );
  const animationNames = new Map();
  root.walkAtRules(/keyframes$/, (rule) => {
    const original = rule.params;
    const name = `scb-poster-${original}`;
    animationNames.set(original, name);
    rule.params = name;
  });
  // Lift compiled layers while preserving their source order so scoped preflight and
  // utilities override the host admin's unlayered tag rules (button, h1, input).
  root.walkAtRules('layer', (rule) => {
    if (rule.nodes) rule.replaceWith(rule.nodes);
    else rule.remove();
  });
  root.walkDecls((declaration) => {
    if (/^(animation|animation-name|--animate-)/.test(declaration.prop)) {
      declaration.value = declaration.value.replace(
        /[a-zA-Z_][a-zA-Z0-9_-]*/g,
        (token) => animationNames.get(token) ?? token,
      );
    }
  });
  root.walkRules((rule) => {
    // Nested selectors already inherit the scoped outer rule. Keyframe steps are not selectors.
    for (let ancestor = rule.parent; ancestor; ancestor = ancestor.parent) {
      if (
        ancestor.type === 'rule' ||
        (ancestor.type === 'atrule' && /keyframes$/.test(ancestor.name))
      )
        return;
    }
    rule.selector = selectorParser((selectors) => {
      selectors.each((selector) => {
        let mappedRoot = false;
        selector.walk((node) => {
          if (
            (node.type === 'tag' && (node.value === 'html' || node.value === 'body')) ||
            (node.type === 'pseudo' && (node.value === ':root' || node.value === ':host'))
          ) {
            node.replaceWith(selectorParser.className({ value: wrapper }));
            mappedRoot = true;
          }
        });
        if (!mappedRoot) {
          selector.prepend(selectorParser.combinator({ value: ' ' }));
          selector.prepend(selectorParser.className({ value: wrapper }));
        }
      });
    }).processSync(rule.selector);
  });
  return root.toString();
}

export async function buildPosterCss() {
  const files = [
    'studio.css',
    'tournament.css',
    'draw-workspace.css',
    'poster-image-generator.css',
  ];
  const sources = await Promise.all(
    files.map((name) => fs.readFile(path.join(studioDirectory, 'styles', name), 'utf8')),
  );
  const result = await postcss([
    tailwind({ base: path.join(rootDirectory, 'apps/admin'), optimize: true }),
  ]).process(sources.join('\n'), { from: path.join(studioDirectory, 'styles/studio.css') });
  return isolatePosterCss(result.css);
}

export function posterStudioStyles() {
  return {
    name: 'scb-poster-studio-styles',
    resolveId(id) {
      if (id === virtualId) return resolvedId;
    },
    async load(id) {
      if (id !== resolvedId) return;
      for (const name of [
        'studio.css',
        'tournament.css',
        'draw-workspace.css',
        'poster-image-generator.css',
      ]) {
        this.addWatchFile(path.join(studioDirectory, 'styles', name));
      }
      return buildPosterCss();
    },
    handleHotUpdate(context) {
      if (!context.file.startsWith(studioDirectory)) return;
      const module = context.server.moduleGraph.getModuleById(resolvedId);
      if (module) {
        context.server.moduleGraph.invalidateModule(module);
        return [...new Set([...context.modules, module])];
      }
    },
  };
}
