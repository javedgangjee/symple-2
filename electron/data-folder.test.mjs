// Tries dataFolderFor() of electron/data-folder.mjs.
//
// Usage: npm run test:mac
// The cases are DF1 to DF3 of check A3 of specs/features/10-mac-app/validation.md.

import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { dataFolderFor } from './data-folder.mjs';

const APP_DATA = '/Users/anna/Library/Application Support';

test('DF1: the installed app with no folder asked for keeps the folder of Electron', () => {
  assert.equal(dataFolderFor({ asked: '', packaged: true, appData: APP_DATA }), undefined);
});

test('DF2: a start from the repo with no folder asked for gets a folder of its own', () => {
  assert.equal(
    dataFolderFor({ asked: '', packaged: false, appData: APP_DATA }),
    join(APP_DATA, 'Symple Dev'),
  );
});

test('DF3: a folder that is asked for is used, installed or not', () => {
  assert.equal(
    dataFolderFor({ asked: '/tmp/data', packaged: true, appData: APP_DATA }),
    '/tmp/data',
  );
  assert.equal(
    dataFolderFor({ asked: '/tmp/data', packaged: false, appData: APP_DATA }),
    '/tmp/data',
  );
});
