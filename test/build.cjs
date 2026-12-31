const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sass = require('sass');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const postcss = require('postcss');
const { build, artifactPaths } = require('../scripts/build.cjs');

const entry = path.resolve(__dirname, '../src/index.scss');
const options = { url: pathToFileURL(entry), logger: sass.Logger.silent };
const source = fs.readFileSync(entry, 'utf8');
const core = sass.compileString(source, options).css;
const enabled = sass.compileString('$enable-forms: true;\n' + source, options).css;
assert.doesNotMatch(core, /\.form-(control|choice|fieldset|message)\b/);
assert.ok(enabled.startsWith(core + '\n'), 'Forms must only append optional CSS to the default build');
const forms = enabled.slice(core.length);
for (const selector of ['.form-control', '.form-choice', '.form-fieldset', '.form-message', ':user-invalid', '[aria-invalid=true]']) {
  assert.ok(forms.includes(selector), `Missing optional Forms selector ${selector}`);
}

// A disposable package proves version derivation without editing this package.
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'epic-css-build-'));
try {
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src/index.scss'), '.sample { color: #123456; }');
  for (const version of ['9.8.7', '9.8.8-preview.1']) {
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ version }));
    const output = build(root);
    assert.equal(path.basename(output.css), version + '.css');
    assert.equal(path.basename(output.map), version + '.css.map');
    const css = fs.readFileSync(output.css, 'utf8');
    assert.ok(css.includes('.sample'));
    assert.ok(css.includes('sourceMappingURL=' + version + '.css.map'));
    const map = JSON.parse(fs.readFileSync(output.map, 'utf8'));
    assert.equal(map.file, version + '.css');
    assert.deepEqual(map.sources, ['../src/index.scss']);
    assert.ok(map.sourcesContent[0].includes('#123456'));
  }
  assert.ok(fs.existsSync(path.join(root, 'build/9.8.7.css')), 'Keep older version artifacts');
  assert.throws(() => artifactPaths(root, '../escape'), /package version/);
  fs.writeFileSync(path.join(root, 'src/index.scss'), '.broken {');
  assert.throws(() => build(root), /expected/i, 'Sass compilation errors must propagate');
  console.log('Versioned build: package-derived names, embedded relative maps, retained versions, and failure handling pass.');

  const consumerBuild = path.join(root, 'node_modules/epic-css/src/epic-build.js');
  fs.mkdirSync(path.dirname(consumerBuild), { recursive: true });
  fs.copyFileSync(path.resolve(__dirname, '../src/epic-build.js'), consumerBuild);
  const dependencies = path.resolve(__dirname, '../node_modules');
  const compileConsumer = (source, output) => {
    fs.writeFileSync(path.join(root, 'src/index.scss'), source);
    fs.writeFileSync(path.join(root, 'epicConfig.js'),
      `module.exports = { epicThemeDir: 'src', projectStyleDir: ${JSON.stringify(output)} };`);
    const result = spawnSync(process.execPath, [consumerBuild], {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_PATH: dependencies,
        PATH: `${path.join(dependencies, '.bin')}${path.delimiter}${process.env.PATH}`
      }
    });
    assert.ifError(result.error);
    return result;
  };
  fs.mkdirSync(path.join(root, 'styles'));
  const consumerSource = '.sample { color: #123456; }';
  const success = compileConsumer(consumerSource, 'styles');
  assert.equal(success.status, 0, success.stderr);
  const consumerCss = fs.readFileSync(path.join(root, 'styles/style.css'), 'utf8');
  assert.match(consumerCss, /\.sample\s*\{\s*color: #123456;/);
  assert.equal(consumerCss, fs.readFileSync(path.join(root, 'src/pre-light.css'), 'utf8'));

  fs.mkdirSync(path.join(root, 'invalid-styles'));
  const invalidSass = compileConsumer('.broken {', 'invalid-styles');
  assert.equal(invalidSass.status, 1, invalidSass.stderr);
  assert.match(invalidSass.stderr, /Error: expected/i);
  assert.equal(fs.existsSync(path.join(root, 'invalid-styles/style.css')), false);

  const failedCopy = compileConsumer(consumerSource, 'missing-styles');
  assert.equal(failedCopy.status, 1, failedCopy.stderr);
  assert.match(failedCopy.stderr, /File copy failed: ENOENT/);
  assert.equal(fs.existsSync(path.join(root, 'missing-styles/style.css')), false);
  console.log('Consumer build: valid CSS, invalid Sass, and failed copy exit statuses pass.');

  const filter = path.join(root, 'node_modules/epic-css/src/epic-light.js');
  fs.mkdirSync(path.dirname(filter), { recursive: true });
  fs.copyFileSync(path.resolve(__dirname, '../src/epic-light.js'), filter);
  fs.writeFileSync(path.join(root, 'epicConfig.js'), "module.exports={projectDir:'src',epicThemeDir:'.',projectStyleDir:'.',outputFileName:'filtered.css'};");
  fs.writeFileSync(path.join(root, 'src/index.html'), '<div class="qzx\nqzy\tqzz\fqzw&#13;qzu qzt"></div>');
  fs.writeFileSync(path.join(root, 'pre-light.css'), `
@layer early, late;
.qzx { color: black }
.qzy { width: 1px }
.qzz { width: 2px }
.qzw { width: 3px }
.qzu { width: 4px }
.qzt { width: 5px }
@media (min-width: 600px) { .qzx { color: red } }
@supports (display: grid) { @media (min-width: 600px) { .qzx { color: orange } } }
@media (min-width: 600px) { .qzx { color: red } }
@layer late { .qzx { color: green } }
.qzx { color: blue }
.qxx { color: pink }
@media (min-width: 600px) { .qxx { color: pink } }
@media (min-width: 600px) { @font-face { font-family: Test; src: url(test.woff2) } }
`);
  const result = spawnSync(process.execPath, [filter], {
    cwd: root, encoding: 'utf8', env: { ...process.env, NODE_PATH: path.resolve(__dirname, '../node_modules') }
  });
  assert.equal(result.status, 0, result.error?.message || result.stderr);
  const filtered = postcss.parse(fs.readFileSync(path.join(root, 'filtered.css'), 'utf8'));
  assert.deepEqual(filtered.nodes.map(node => node.selector || `${node.name} ${node.params}`), [
    'layer early, late', '.qzx', '.qzy', '.qzz', '.qzw', '.qzu', '.qzt',
    'media (min-width: 600px)', 'supports (display: grid)', 'media (min-width: 600px)', 'layer late', '.qzx',
    'media (min-width: 600px)'
  ]);
  assert.equal(filtered.nodes[8].first.first.first.value, 'orange');
  assert.equal(filtered.last.first.name, 'font-face');
  console.log('Epic Light: HTML whitespace, cascade order, repeated media, nested groups and conditional resources pass.');
} finally {
  // Exact unique temporary fixture created above; never touches module artifacts.
  assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(root).startsWith('epic-css-build-'));
  fs.rmSync(root, { recursive: true, force: true });
}
