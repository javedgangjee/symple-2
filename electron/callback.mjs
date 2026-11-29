// Maps an address under symple:// to the address that the window of the Mac app loads.
//
// Spotify returns to symple://spotify-callback after the sign in, and macOS hands that address to
// the Mac app. electron/main.mjs then loads app://symple/spotify-callback with the answer in the
// window, and the page finishes the sign in as the web app does. Any other address gets nothing,
// so the scheme cannot be used to load another screen of the app. This module does not import
// Electron, so `node --test` can run its tests in electron/callback.test.mjs. They are the cases
// CB1 to CB3 of check A4 of specs/features/14-music-photos-video/validation.md.

import { APP_ORIGIN } from './files.mjs';

/** The scheme that electron-builder.yml registers for the Mac app. */
export const CALLBACK_SCHEME = 'symple';

/** The one address under the scheme that the app takes. */
const CALLBACK_HOST = 'spotify-callback';

/** The parts of the answer of Spotify that the page reads. Anything else is left out. */
const ANSWER_FIELDS = ['code', 'state', 'error'];

/**
 * Gives the address that the window loads for `address`, or undefined when it loads nothing.
 *
 * Only symple://spotify-callback is taken, with or without a slash after it and with no user,
 * password or port. The window then loads app://symple/spotify-callback with the code, the
 * `state` value and the error of the answer, in that order. Any other address, and a text that
 * is no address, gets undefined. It never throws.
 */
export function windowAddressFor(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return undefined;
  }
  if (
    url.protocol !== `${CALLBACK_SCHEME}:` ||
    url.host !== CALLBACK_HOST ||
    url.username !== '' ||
    url.password !== '' ||
    (url.pathname !== '' && url.pathname !== '/')
  ) {
    return undefined;
  }
  const answer = new URLSearchParams();
  for (const field of ANSWER_FIELDS) {
    const value = url.searchParams.get(field);
    if (value !== null) {
      answer.set(field, value);
    }
  }
  const query = answer.toString();
  return `${APP_ORIGIN}/${CALLBACK_HOST}${query === '' ? '' : `?${query}`}`;
}
