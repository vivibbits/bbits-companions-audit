import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';

const SKIN_ATTRIBUTES = new Set(['data-skin', 'data-deck-skin']);
const GROUP_RULES = new Set(['layer', 'media', 'supports', 'container', 'scope', 'document']);

function normalizeThemeIds(themeIds) {
  if (!Array.isArray(themeIds) || themeIds.length === 0) {
    throw new TypeError('Choose at least one public theme.');
  }
  const selected = new Set();
  for (const id of themeIds) {
    if (typeof id !== 'string' || !/^[a-z0-9-]+$/i.test(id)) {
      throw new TypeError('Theme IDs must contain only letters, numbers, and hyphens.');
    }
    selected.add(id);
  }
  return selected;
}

function attributeSelectsExcludedTheme(attribute, selectedThemes) {
  return SKIN_ATTRIBUTES.has(attribute.attribute) && attribute.operator === '=' &&
    typeof attribute.value === 'string' && !selectedThemes.has(attribute.value);
}

function pruneSelector(selector, selectedThemes) {
  let excluded = false;
  for (const node of selector.nodes) {
    if (node.type === 'attribute' && attributeSelectsExcludedTheme(node, selectedThemes)) {
      excluded = true;
      break;
    }

    if (node.type !== 'pseudo' || ![':is', ':where'].includes(node.value.toLowerCase())) continue;
    node.each(branch => {
      if (branch.type === 'selector' && pruneSelector(branch, selectedThemes)) branch.remove();
    });
    if (!node.nodes?.length) {
      excluded = true;
      break;
    }
  }
  return excluded;
}

function filterRule(rule, selectedThemes) {
  const parsed = selectorParser().astSync(rule.selector);
  parsed.each(selector => {
    if (pruneSelector(selector, selectedThemes)) selector.remove();
  });
  if (parsed.nodes.length === 0) {
    rule.remove();
  } else {
    rule.selector = parsed.toString();
  }
}

function removeEmptyGroupingRules(root) {
  let removed;
  do {
    removed = false;
    root.walkAtRules(rule => {
      if (!GROUP_RULES.has(rule.name.toLowerCase()) || rule.nodes === undefined) return;
      if (rule.nodes.some(node => node.type !== 'comment')) return;
      rule.remove();
      removed = true;
    });
  } while (removed);
}

/**
 * Removes theme-specific CSS selectors excluded from a Companion release profile.
 * Rules with unscoped or unknown skin selectors remain available to shared UI.
 * Selector lists retain every selected or shared selector while dropping excluded ones.
 *
 * @param {string} cssText CSS as compiled for the public desktop.
 * @param {readonly string[]} themeIds IDs selected for this release.
 * @returns {string} Filtered CSS text.
 */
export function filterThemeCss(cssText, themeIds) {
  if (typeof cssText !== 'string') throw new TypeError('CSS input must be a string.');
  const selectedThemes = normalizeThemeIds(themeIds);
  const root = postcss.parse(cssText);
  root.walkRules(rule => filterRule(rule, selectedThemes));
  removeEmptyGroupingRules(root);
  return root.toString();
}
