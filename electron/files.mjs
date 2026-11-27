// Maps an address of the Mac app to a file of the build.
//
// The Mac app serves the build from its own address app://symple/, so the base href `/` of the
// app works as it is. electron/main.mjs answers that address with fileFor() below, and answers
// 404 when it gives no file. This module does not import Electron, so `node --test` can run its
// tests in electron/files.test.mjs. They are the cases of check A3 of
// specs/features/10-mac-app/validation.md.

import { statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

export const APP_SCHEME = 'app';
export const APP_HOST = 'symple';
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;

/**
 * Gives the absolute path of the file to send for `address`, or undefined when there is none.
 *
 * A path that is a file of `buildFolder` gets that file. Any other path with no file ending, such
 * as /board/needs, gets index.html, so a reload on any screen of the app works. A missing file
 * with a file ending, a path that leaves the build, an address of another scheme or host, and an
 * address that cannot be read all get undefined. The query and the hash are ignored. It reads the
 * disk with synchronous calls and never throws.
 */
export function fileFor(buildFolder, address) {
  const path = pathOf(address);
  if (path === undefined) return undefined;

  const root = resolve(buildFolder);
  // The URL parser takes out the segments `..`, but a decoded `%2f` can bring them back, so the
  // resolved file is checked to be inside the build as well.
  const file = resolve(root, `.${path}`);
  if (file !== root && !file.startsWith(root + sep)) return undefined;

  if (isFile(file)) return file;
  return extname(path) === '' ? join(root, 'index.html') : undefined;
}

/** Gives the decoded path of an address under app://symple/, or undefined for any other. */
function pathOf(address) {
  try {
    const url = new URL(address);
    if (url.protocol !== `${APP_SCHEME}:` || url.host !== APP_HOST) return undefined;
    const path = decodeURIComponent(url.pathname);
    return path.includes('\0') ? undefined : path;
  } catch {
    // The address is not a URL, or its percent encoding is bad.
    return undefined;
  }
}

/** Tells whether `file` is a regular file. A folder is not one. */
function isFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}
