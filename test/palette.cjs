const assert = require('node:assert/strict');
const path = require('node:path');
const sass = require('sass');
const postcss = require('postcss');

const compile = (prefix = '') => postcss.parse(sass.compileString(
  `${prefix}\n@import "index";`, { loadPaths: [path.resolve(__dirname, '../src')] }
).css);
const declaration = (css, selector, property) => {
  let value;
  css.walkRules(rule => {
    if (rule.selector.replaceAll('"', '') === selector.replaceAll('"', '')) rule.walkDecls(property, decl => { value = decl.value; });
  });
  assert.ok(value, `Missing ${selector} { ${property} }`);
  return value;
};
const cases = [
  ['clr-body', 'body', 'color', '#ffffff'],
  ['clr-body-bg', '.clr-body-bg', 'background-color', '#2e106a'],
  ['clr-primary', '.clr-primary', 'color', '#00d886'],
  ['clr-primary-light', 'a.clr-underline:hover', 'color', '#00e78f'],
  ['clr-primary-bg', '.clr-primary-bg', 'background', '#3e1689'],
  ['clr-secondary', '.clr-secondary', 'color', '#c6c9e5'],
  ['clr-secondary-bg', '.clr-secondary-bg', 'background', '#412677'],
  ['clr-white', '.clr-white', 'color', '#ffffff'],
];
const defaults = compile();
const rgb = hex => hex.match(/[\da-f]{2}/gi).map(value => parseInt(value, 16));
const luminance = channels => channels.map(value => value / 255)
  .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
const fill = declaration(defaults, ':root', '--btn-primary-bg');
assert.match(fill, /^#[\da-f]{6}$/i);
const hover = declaration(defaults, '.btn.btn-primary:not(:disabled):hover', 'background');
const pressed = declaration(defaults, '.btn.btn-primary:not(:disabled):is(:active, [aria-pressed=true], [aria-selected=true], [aria-expanded=true])', 'background');
for (const surface of [declaration(defaults, '.btn.btn-primary', 'background'), hover, pressed]) {
  const fraction = Number(/ (\d+)%, black/.exec(surface)?.[1] || 100) / 100;
  const ratio = 1.05 / (luminance(rgb(fill).map(channel => channel * fraction)) + 0.05);
  assert.ok(ratio >= 4.5, `${surface} contrast ${ratio.toFixed(2)} must be at least 4.5:1`);
}
assert.equal(declaration(compile('$clr-primary: #0067b8;'), ':root', '--btn-primary-bg'), '#0067b8', 'An accessible accent stays intact');
assert.equal(declaration(compile('$clr-primary: var(--brand);'), ':root', '--btn-primary-bg'), 'var(--brand)', 'Runtime accent remains overridable');
const overrides = cases.map(([variable], i) => `$${variable}: #12345${i};`).join('\n');
const custom = compile(overrides);
cases.forEach(([variable, selector, property, expected], i) => {
  assert.equal(declaration(defaults, ':root', `--${variable}`), expected);
  assert.equal(declaration(custom, ':root', `--${variable}`), `#12345${i}`);
  assert.equal(declaration(defaults, selector, property), `var(--${variable}, ${expected})`);
  assert.equal(declaration(custom, selector, property), `var(--${variable}, #12345${i})`);
});
assert.ok(!defaults.toString().includes('data-theme'), 'Single-palette consumers do not receive workshop modes');
const roles = cases.map(([variable], index) => `"${variable.slice(4)}": #12345${index}`).join(', ');
const modes = compile(`$color-modes: (light: (${roles}), dark: (${roles}));`);
for (const mode of ['light', 'dark']) {
  cases.forEach(([variable], index) => assert.equal(declaration(modes, `html[data-theme="${mode}"]`, `--${variable}`), `#12345${index}`));
}
assert.throws(() => compile('$color-modes: (light: (body: #000));'), /both light and dark/);
assert.throws(() => compile('$color-modes: (light: (body: #000), dark: (body: #fff));'), /all eight/);
const baseOnly = postcss.parse(sass.compileString('@import "variables"; @import "base";', { loadPaths: [path.resolve(__dirname, '../src')] }).css);
assert.equal(declaration(baseOnly, 'body', 'color'), 'var(--clr-body, #ffffff)', 'Selective base keeps its Sass fallback');
console.log('Palette regression: eight defaults/overrides, paired runtime roles, incomplete-map rejection and selective base fallback pass.');
