// The main process of the Mac app. It opens the build of the Angular app in one window.
//
// Usage: npm run mac:start
//        electron . --user-data-dir=<folder>
//        electron . --music-folder=<folder> --pictures-folder=<folder> --movies-folder=<folder>
// The second form keeps the data of the app, which includes the sign in, in <folder>. The end to
// end tests in e2e/electron/ use it, so they never touch the real sign in. With no folder given,
// electron/data-folder.mjs says where the data is kept.
// The third form reads the songs, the photos and the videos from the folders it names in place
// of ~/Music, ~/Pictures and ~/Movies. Each of the three can be given alone. It only moves where
// the media are read from. The end to end tests use it, so they never read the real folders.
//
// The window loads the build from app://symple/, and electron/files.mjs says which file answers
// an address. The addresses under app://symple/media/<kind>/ give the media of the Mac instead,
// and electron/media.mjs says which. The page gets nothing from Electron: it has no preload
// script and no Node access.
// Spotify returns to symple://spotify-callback after the sign in, and macOS hands that address to
// the app. The window then loads app://symple/spotify-callback with the answer, and
// electron/callback.mjs says which address that is. electron-builder.yml registers the scheme in
// the Info.plist of the installed app, so a start from the repo cannot finish the sign in.
// Nothing here stops the Mac or its display from sleeping. The caregiver sets the sleep times in
// the settings of the Mac.

import { app, BrowserWindow, Menu, net, protocol, screen, session, shell } from 'electron';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { windowAddressFor } from './callback.mjs';
import { dataFolderFor } from './data-folder.mjs';
import { APP_ORIGIN, APP_SCHEME, fileFor } from './files.mjs';
import { listMedia, mediaFileFor, mediaFolders, mediaRequest, rangeOf, typeOf } from './media.mjs';

// The folder that `ng build` writes. The packaged app holds it at the same place.
const BUILD_FOLDER = join(app.getAppPath(), 'dist', 'symple', 'browser');
const START_ADDRESS = `${APP_ORIGIN}/`;
const WINDOW_SIZE = { width: 1440, height: 900 };
const SMALLEST_WINDOW_SIZE = { width: 1024, height: 768 };
// A page that crashes is loaded again, at most this many times in this many milliseconds. A page
// that crashes as soon as it loads would otherwise be loaded for ever.
const MOST_RELOADS = 3;
const RELOADS_COUNTED_FOR = 60_000;

/** Tells whether `address` is inside the app, which is every address under app://symple/. */
function isInsideApp(address) {
  return address.startsWith(START_ADDRESS);
}

/** Tells whether `address` is an `https` address. Only such a link is handed to the browser. */
function isHttps(address) {
  try {
    return new URL(address).protocol === 'https:';
  } catch {
    return false;
  }
}

/** The answer to an address that has no file. */
function notFound() {
  return new Response('Not found', { status: 404 });
}

/**
 * Answers every request under the scheme `app`. An address under app://symple/media/<kind>/
 * gets the list of a kind or one of its files from `folders`, and any other address gets a file
 * of the build. Each gets 404 when there is nothing to send.
 */
function serveApp(folders) {
  protocol.handle(APP_SCHEME, (request) => {
    const media = mediaRequest(request.url);
    if (media === null) {
      return notFound();
    }
    if (media !== undefined) {
      return media.list ? sendList(folders, media.kind) : sendMedia(folders, media.kind, request);
    }
    const file = fileFor(BUILD_FOLDER, request.url);
    if (file === undefined) {
      return notFound();
    }
    return net.fetch(pathToFileURL(file).href);
  });
}

/** Sends the items of a kind as JSON. The list is read again for each request, so it is never stale. */
async function sendList(folders, kind) {
  const items = await listMedia(folders[kind], kind);
  return Response.json(items, { headers: { 'Cache-Control': 'no-store' } });
}

/**
 * Sends a file of a kind, or 404 when the address names no file that may be sent. A request
 * with a Range header gets that part of the file with the status 206, which is how the page
 * jumps to a later part of a song or a video. `net.fetch` of a file address sends the whole file
 * whatever the request asks, so the file is read here.
 */
async function sendMedia(folders, kind, request) {
  const file = await mediaFileFor(folders, request.url);
  if (file === undefined) {
    return notFound();
  }
  let size;
  try {
    ({ size } = await stat(file));
  } catch {
    // The file went between the two looks at it.
    return notFound();
  }
  const headers = { 'Content-Type': typeOf(kind, file), 'Accept-Ranges': 'bytes' };
  const range = rangeOf(request.headers.get('Range'), size);
  if (range === 'unsatisfiable') {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  const { start, end } = range ?? { start: 0, end: size - 1 };
  const body =
    request.method === 'HEAD' || size === 0
      ? null
      : Readable.toWeb(createReadStream(file, { start, end }));
  return new Response(body, {
    status: range === undefined ? 200 : 206,
    headers: {
      ...headers,
      'Content-Length': String(end - start + 1),
      ...(range !== undefined && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
    },
  });
}

/**
 * Refuses every permission that a page can ask for, such as the camera, the microphone and the
 * location. Electron grants them all when an app says nothing. No feature needs one yet, and a
 * feature that does adds it here by name.
 */
function refusePermissions() {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, answer) =>
    answer(false),
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
}

/**
 * Sets the short menu. It holds no item with Tab or Enter as its key, so the two switch keys
 * always reach the page. The Edit items are there for the sign in form.
 */
function setMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { label: app.name, submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }] },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
      { label: 'View', submenu: [{ role: 'togglefullscreen' }] },
    ]),
  );
}

/**
 * Opens the one window of the app, at its usual size or the size of the screen if that is smaller.
 * It loads `firstAddress`, which is the home screen unless macOS started the app with an answer
 * of Spotify.
 */
function openWindow(firstAddress) {
  const screenSize = screen.getPrimaryDisplay().workAreaSize;
  const window = new BrowserWindow({
    width: Math.min(WINDOW_SIZE.width, screenSize.width),
    height: Math.min(WINDOW_SIZE.height, screenSize.height),
    minWidth: SMALLEST_WINDOW_SIZE.width,
    minHeight: SMALLEST_WINDOW_SIZE.height,
    title: 'Symple',
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  keepInsideApp(window.webContents);
  bringBackAfterCrash(window.webContents);
  window.loadURL(firstAddress);
  return window;
}

/**
 * Keeps a window on the addresses of the app. A frame never loads an address outside
 * app://symple/, and no second window opens. A link that asks for a new window, as "Source code"
 * and "About Symple" do, is handed to the default browser when its address is `https`.
 */
function keepInsideApp(contents) {
  contents.on('will-frame-navigate', (event) => {
    if (!isInsideApp(event.url)) {
      event.preventDefault();
    }
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (isHttps(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
}

/**
 * Loads the page of a window again when it has crashed, so the window is never left dead. The
 * primary user cannot restart the app alone, and the app stays open all day. A page that is
 * frozen and has not crashed is not covered.
 */
function bringBackAfterCrash(contents) {
  let reloads = [];
  contents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') {
      return;
    }
    const now = Date.now();
    reloads = reloads.filter((time) => now - time < RELOADS_COUNTED_FOR);
    if (reloads.length < MOST_RELOADS) {
      reloads.push(now);
      contents.reload();
    }
  });
}

/** Brings a window to the front, as a second start of the app does. */
function bringToFront(window) {
  if (window.isMinimized()) {
    window.restore();
  }
  window.show();
  window.focus();
}

// The scheme must be registered before the app is ready. `standard` gives the addresses a host
// and relative paths, and `secure` gives the page what an `https` page has, which Firebase Auth
// needs to keep the sign in in IndexedDB. `stream` lets an audio or a video element play a file
// of the scheme as it arrives, and ask for a later part of it.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

// Lets the page play sound before any key press or click. Whether this also lifts the silence of
// speech in `dwell` mode is the question of check H3 of specs/features/10-mac-app/validation.md.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// The data folder is set before the lock is asked for, because the lock is kept in that folder.
const dataFolder = dataFolderFor({
  asked: app.commandLine.getSwitchValue('user-data-dir'),
  packaged: app.isPackaged,
  appData: app.getPath('appData'),
});
if (dataFolder !== undefined) {
  app.setPath('userData', dataFolder);
}

// The folders that the songs, the photos and the videos are read from.
const folders = mediaFolders({
  home: homedir(),
  asked: {
    music: app.commandLine.getSwitchValue('music-folder'),
    photos: app.commandLine.getSwitchValue('pictures-folder'),
    video: app.commandLine.getSwitchValue('movies-folder'),
  },
});

// Only one copy runs. A second start ends at once and the first copy shows its window.
if (app.requestSingleInstanceLock()) {
  let window;
  // The answer of Spotify that came before the window was open, which the window loads first.
  let firstAnswer;
  app.on('second-instance', () => {
    if (window !== undefined) {
      bringToFront(window);
    }
  });
  // macOS hands the app each address under symple://. It can do so before the app is ready, when
  // the address is what started the app, so the listener is added here and not once the app is
  // ready. An address that is not the answer of Spotify is ignored. The end to end tests of the
  // Mac app send this event themselves, so it stays a plain listener on `app`.
  app.on('open-url', (event, address) => {
    event.preventDefault();
    const answer = windowAddressFor(address);
    if (answer === undefined) {
      return;
    }
    if (window === undefined) {
      firstAnswer = answer;
      return;
    }
    window.loadURL(answer);
    bringToFront(window);
  });
  // Closing the window quits the app, which is not the habit of a Mac app with several windows.
  app.on('window-all-closed', () => app.quit());

  // This must not be a top level `await`. Electron is ready only after this module has run to its
  // end, so the module would wait for itself.
  app.whenReady().then(() => {
    serveApp(folders);
    refusePermissions();
    setMenu();
    window = openWindow(firstAnswer ?? START_ADDRESS);
  });
} else {
  app.quit();
}
