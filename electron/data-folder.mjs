// Says where the Mac app keeps its data, which includes the sign in.
//
// The installed app keeps it in the folder that Electron gives it, which is
// ~/Library/Application Support/Symple. A start from the repo gets a folder of its own beside
// it, so it never ends because the installed app is open, and it never writes into the data of
// the real user of the Mac. This module does not import Electron, so `node --test` can run its
// tests in electron/data-folder.test.mjs.

import { join } from 'node:path';

// The name of the data folder of a start from the repo, inside `appData`.
export const DEVELOPMENT_FOLDER = 'Symple Dev';

/**
 * Gives the data folder that the Mac app must set, or undefined when it keeps the folder that
 * Electron gives it.
 *
 * `asked` is the value of the option --user-data-dir, or an empty text when the option is not
 * given. `packaged` says whether this is the installed app. `appData` is the folder of macOS
 * that holds the data folders of all apps.
 */
export function dataFolderFor({ asked, packaged, appData }) {
  if (asked !== '') {
    return asked;
  }
  return packaged ? undefined : join(appData, DEVELOPMENT_FOLDER);
}
