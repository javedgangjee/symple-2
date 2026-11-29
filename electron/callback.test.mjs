// Tries windowAddressFor() of electron/callback.mjs on the addresses that macOS can hand the app.
//
// Usage: npm run test:mac
// The cases are CB1 to CB3 of check A4 of specs/features/14-music-photos-video/validation.md.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { windowAddressFor } from './callback.mjs';

test('CB1: the answer with a code and a state value is loaded in the window', () => {
  assert.equal(
    windowAddressFor('symple://spotify-callback?code=abc&state=xyz'),
    'app://symple/spotify-callback?code=abc&state=xyz',
  );
});

test('CB2: the answer with an error is loaded in the window', () => {
  assert.equal(
    windowAddressFor('symple://spotify-callback?error=access_denied'),
    'app://symple/spotify-callback?error=access_denied',
  );
});

test('CB3: another address under the scheme, another scheme and a text that is no address load nothing', () => {
  for (const address of [
    'symple://other?code=abc',
    'https://spotify-callback?code=abc',
    'not an address',
  ]) {
    assert.equal(windowAddressFor(address), undefined, address);
  }
});
