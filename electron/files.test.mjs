// Tries fileFor() of electron/files.mjs on a made-up build folder.
//
// Usage: npm run test:mac
// Each case makes a build folder in the temp folder of the system that holds index.html,
// main-ABC123.js, symbols/help.svg and media/font.woff2, and removes it at the end. The cases are
// those of check A3 of specs/features/10-mac-app/validation.md.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileFor } from './files.mjs';

const BUILD_FILES = ['index.html', 'main-ABC123.js', 'symbols/help.svg', 'media/font.woff2'];

/** Makes a build folder that holds BUILD_FILES and `extraFiles`, and removes it when `t` ends. */
function makeBuild(t, extraFiles = []) {
  const folder = mkdtempSync(join(tmpdir(), 'symple-build-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  for (const path of [...BUILD_FILES, ...extraFiles]) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), path);
  }
  return folder;
}

test('FL1: the root gets index.html', (t) => {
  const build = makeBuild(t);
  assert.equal(fileFor(build, 'app://symple/'), join(build, 'index.html'));
});

test('FL2: a script of the build gets that script', (t) => {
  const build = makeBuild(t);
  assert.equal(fileFor(build, 'app://symple/main-ABC123.js'), join(build, 'main-ABC123.js'));
});

test('FL3: a file in a folder of the build gets that file', (t) => {
  const build = makeBuild(t);
  assert.equal(fileFor(build, 'app://symple/symbols/help.svg'), join(build, 'symbols/help.svg'));
});

test('FL4: a path of the app with no file ending gets index.html', (t) => {
  const build = makeBuild(t);
  assert.equal(fileFor(build, 'app://symple/board/needs'), join(build, 'index.html'));
});

test('FL5: a path with a query and a hash gets index.html', (t) => {
  const build = makeBuild(t);
  assert.equal(fileFor(build, 'app://symple/sign-in?next=home#top'), join(build, 'index.html'));
});

test('FL6: a missing file with a file ending gets no file', (t) => {
  const build = makeBuild(t);
  assert.equal(fileFor(build, 'app://symple/symbols/missing.svg'), undefined);
});

test('FL7: a path that leaves the build gets no file', (t) => {
  const build = makeBuild(t);
  assert.equal(fileFor(build, 'app://symple/../package.json'), undefined);
  assert.equal(fileFor(build, 'app://symple/%2e%2e/package.json'), undefined);
});

test('FL8: an address of another host or scheme gets no file', (t) => {
  const build = makeBuild(t);
  assert.equal(fileFor(build, 'app://other/index.html'), undefined);
  assert.equal(fileFor(build, 'https://symple/index.html'), undefined);
});

test('FL9: a percent encoded space is decoded', (t) => {
  const build = makeBuild(t, ['symbols/help me.svg']);
  assert.equal(
    fileFor(build, 'app://symple/symbols/help%20me.svg'),
    join(build, 'symbols/help me.svg'),
  );
});
