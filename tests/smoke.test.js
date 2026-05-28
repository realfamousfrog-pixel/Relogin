const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');

function existsFromRoot(relativePath) {
  return fs.existsSync(path.join(projectRoot, relativePath));
}

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(projectRoot, relativePath), 'utf8'));
}

test('test harness runs', () => {
  assert.equal(1 + 1, 2);
});

test('manifest JSON is parseable', () => {
  const manifest = readJson('manifest.json');
  assert.equal(manifest.manifest_version, 3);
});

test('manifest referenced local scripts exist', () => {
  const manifest = readJson('manifest.json');
  const scripts = [
    manifest.background.service_worker,
    ...manifest.content_scripts.flatMap((script) => script.js),
  ];

  assert.deepEqual(
    scripts.filter((scriptPath) => !existsFromRoot(scriptPath)),
    []
  );
});

test('service worker imported local scripts exist', () => {
  const serviceWorkerPath = path.join(projectRoot, 'background/service-worker.js');
  const serviceWorker = fs.readFileSync(serviceWorkerPath, 'utf8');
  const importedScripts = [...serviceWorker.matchAll(/['"]([^'"]+\.js)['"]/g)]
    .map((match) => match[1])
    .map((scriptPath) => path.normalize(path.join('background', scriptPath)));

  assert.deepEqual(
    importedScripts.filter((scriptPath) => !existsFromRoot(scriptPath)),
    []
  );
});

test('sidepanel referenced local scripts exist', () => {
  const sidepanelHtml = fs.readFileSync(path.join(projectRoot, 'sidepanel/sidepanel.html'), 'utf8');
  const scripts = [...sidepanelHtml.matchAll(/<script\s+src="([^"]+)"/g)]
    .map((match) => match[1])
    .map((scriptPath) => path.normalize(path.join('sidepanel', scriptPath)));

  assert.deepEqual(
    scripts.filter((scriptPath) => !existsFromRoot(scriptPath)),
    []
  );
});
