import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { WCAG_AA_TAGS } from '../support/axe';
import {
  THEMES,
  cell,
  cellNames,
  cellsByGroup,
  focusedName,
  forStorage,
  pressTo,
  statusRegion,
  writeStored,
  type StoredSettings,
} from '../support/boards';
import { drawnContrast } from '../support/contrast';
import { endSpeech, spokenTexts, standInForSpeech } from '../support/speech';
import { CANNED_CODE, CannedSpotify, SPOTIFY_ACCOUNT_NAME, songNames } from '../support/spotify';
import {
  APP_ADDRESS,
  SAMPLE_FOLDER,
  SAMPLE_MEDIA,
  openAddress,
  signIn,
  startArguments,
  test,
  type MacApp,
  type MediaFolders,
  type Start,
} from './mac-app';

// The cases of check A4 of specs/features/10-mac-app/validation.md, which is the end to end
// tests of the Mac app, and the cases MA18 to MA32 of check A5 of
// specs/features/14-music-photos-video/validation.md, which is the media in the Mac app, the
// cases F2i and F2j of check A7 of the same file, and the cases MA33 to MA35 of check A10, which
// is the previews on the home cells. Each test starts its own copy of the Mac app.

const HOME_CELLS = ['My boards', 'Needs', 'Quick phrases', 'Keyboards'];
const REPO_ADDRESS = 'https://github.com/javedgangjee/symple-2';
/** The text of the link "Source code" in the settings panel. */
const REPO_LINK = 'github.com/javedgangjee/symple-2';
const INSIDE_APP = /^app:\/\/symple\//;
const SMALLEST_WINDOW = { width: 1024, height: 768 };
/** The name under which the stand-in for the default browser keeps the addresses it was given. */
const HANDED_TO_BROWSER = 'handedToBrowser';

const title = (page: Page) => page.locator('h1');

/** The width and the height of the one window, as Electron gives them. */
async function windowSize(app: ElectronApplication): Promise<{ width: number; height: number }> {
  return app.evaluate(({ BrowserWindow }) => {
    const [width, height] = BrowserWindow.getAllWindows()[0].getSize();
    return { width, height };
  });
}

/** The address and the title of the screen that the one window shows, as Electron gives them. */
async function shown(app: ElectronApplication): Promise<{ address: string; title: string }> {
  return app.evaluate(async ({ BrowserWindow }) => {
    const { webContents } = BrowserWindow.getAllWindows()[0];
    if (webContents.isCrashed()) {
      return { address: webContents.getURL(), title: '' };
    }
    const title: unknown = await webContents.executeJavaScript(
      'document.querySelector("h1")?.textContent ?? ""',
    );
    return { address: webContents.getURL(), title: String(title) };
  });
}

/**
 * Puts a stand-in in the place of the default browser, so no test opens a browser. It keeps
 * each address that the Mac app hands over.
 */
async function standInForBrowser(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ shell }, name) => {
    const handed: string[] = [];
    Reflect.set(globalThis, name, handed);
    shell.openExternal = async (address) => {
      handed.push(address);
    };
  }, HANDED_TO_BROWSER);
}

/** The addresses that the Mac app has handed to the stand-in for the default browser. */
async function handedToBrowser(app: ElectronApplication): Promise<string[]> {
  return app.evaluate((_, name) => {
    const handed: unknown = Reflect.get(globalThis, name);
    return Array.isArray(handed) ? handed.map(String) : [];
  }, HANDED_TO_BROWSER);
}

test('MA1: with nobody signed in, one window opens on the sign in screen', async ({ start }) => {
  const { app, page } = await start();
  await expect(title(page)).toHaveText('Sign in');
  expect(page.url()).toMatch(INSIDE_APP);
  expect(app.windows()).toHaveLength(1);
});

test('MA2: after the sign in the home screen shows its four cells', async ({ start }) => {
  const { page } = await start();
  await signIn(page);
  expect(await cellNames(page)).toEqual(HOME_CELLS);
});

test('MA3: the font Libre Franklin is loaded', async ({ start, signedInFolder }) => {
  const { page } = await start(signedInFolder);
  await expect(title(page)).toHaveText('Home');
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('1em "Libre Franklin"'))).toBe(true);
});

test('MA4: the first symbol of the board Needs is drawn', async ({ start, signedInFolder }) => {
  const { page } = await start(signedInFolder);
  await pressTo(page, 'Needs', 'Needs');
  const symbol = page.locator('main img').first();
  await expect
    .poll(() => symbol.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
});

test('MA5: a reload on the board Needs shows the board again', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await start(signedInFolder);
  await pressTo(page, 'Needs', 'Needs');
  await page.reload();
  await expect(title(page)).toHaveText('Needs');
  expect(page.url()).toBe(`${APP_ADDRESS}board/needs`);
});

test('MA6: after a quit and a new start the caregiver is still signed in', async ({
  start,
  signedInFolder,
}) => {
  // The caregiver signed in on this folder and the Mac app was quit, in the fixture.
  const { page } = await start(signedInFolder);
  await expect(title(page)).toHaveText('Home');
  expect(page.url()).toBe(APP_ADDRESS);
});

test('MA7: Tab and Enter reach the page as switch keys', async ({ start, signedInFolder }) => {
  const { page } = await start(signedInFolder);
  await page.evaluate(writeStored, forStorage({ selectionMode: 'step' }));
  await page.reload();
  await expect(title(page)).toHaveText('Home');

  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect.poll(() => focusedName(page)).toBe('Column 2 of 3');
  await page.keyboard.press('Enter');
  await expect.poll(() => focusedName(page)).toBe('Quick phrases');
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Quick phrases');
});

test('MA8: the link Source code is handed to the default browser', async ({
  start,
  signedInFolder,
}) => {
  const { app, page } = await start(signedInFolder);
  await expect(title(page)).toHaveText('Home');
  await standInForBrowser(app);

  await page.keyboard.press('Control+Comma');
  await page.getByRole('tab', { name: 'About' }).click();
  await page.getByRole('link', { name: REPO_LINK }).click();

  await expect.poll(() => handedToBrowser(app)).toEqual([REPO_ADDRESS]);
  expect(await shown(app)).toEqual({ address: APP_ADDRESS, title: 'Home' });
  expect(app.windows()).toHaveLength(1);
});

test('MA9: the window refuses an address outside the app', async ({ start, signedInFolder }) => {
  const { app, page } = await start(signedInFolder);
  await expect(title(page)).toHaveText('Home');
  await standInForBrowser(app);

  await page.evaluate(() => {
    location.href = 'https://example.com/';
  });
  // A refused address leaves no event to wait for, so the test gives the window the time that
  // a load of the address would need to start. Playwright goes on waiting for the address, so
  // it cannot be asked about the page after this. The Mac app itself says what its window shows.
  await page.waitForTimeout(500);
  expect(await shown(app)).toEqual({ address: APP_ADDRESS, title: 'Home' });
  expect(await handedToBrowser(app)).toEqual([]);
});

test('MA10: the page has no Node access', async ({ start, signedInFolder }) => {
  const { page } = await start(signedInFolder);
  const kinds = await page.evaluate(() => ({
    require: typeof Reflect.get(window, 'require'),
    process: typeof Reflect.get(window, 'process'),
  }));
  expect(kinds).toEqual({ require: 'undefined', process: 'undefined' });
});

test('MA11: a second copy on the same data folder ends', async ({ start, signedInFolder }) => {
  const { app, page } = await start(signedInFolder);
  await expect(title(page)).toHaveText('Home');

  // The second copy is started as the Finder would start it, with no Playwright attached.
  const program = await app.evaluate(() => process.execPath);
  const second = spawn(program, startArguments(signedInFolder), { stdio: 'ignore' });
  const exitCode = await new Promise<number | null>((resolve, reject) => {
    second.once('error', reject);
    second.once('exit', resolve);
  });

  expect(exitCode).toBe(0);
  expect(app.windows()).toHaveLength(1);
  await expect(title(page)).toHaveText('Home');
});

test('MA12: closing the window ends the Mac app', async ({ start, signedInFolder }) => {
  const { app, page } = await start(signedInFolder);
  await expect(title(page)).toHaveText('Home');
  const process = app.process();
  const ended = app.waitForEvent('close');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await ended;
  await expect.poll(() => process.exitCode).toBe(0);
});

test('MA13: with Firebase blocked the signed in Mac app still works', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await start(signedInFolder, 'blocked');
  await expect(title(page)).toHaveText('Home');
  await pressTo(page, 'Needs', 'Needs');
  await expect(cell(page, 'Help')).toBeVisible();
});

test('MA14: the window cannot be made smaller than 1024 by 768', async ({
  start,
  signedInFolder,
}) => {
  const { app, page } = await start(signedInFolder);
  await expect(title(page)).toHaveText('Home');
  const atStart = await windowSize(app);
  expect(atStart.width).toBeGreaterThanOrEqual(SMALLEST_WINDOW.width);
  expect(atStart.height).toBeGreaterThanOrEqual(SMALLEST_WINDOW.height);

  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(800, 600));
  expect(await windowSize(app)).toEqual(SMALLEST_WINDOW);
});

test('MA15: the Mac app starts no power save blocker', async ({ start, signedInFolder }) => {
  const { app, page } = await start(signedInFolder);
  await expect(title(page)).toHaveText('Home');
  // Electron numbers its power save blockers from 0 and has no list of them, so the first ids
  // are asked one by one.
  const started = await app.evaluate(({ powerSaveBlocker }) =>
    Array.from({ length: 20 }, (_, id) => id).filter((id) => powerSaveBlocker.isStarted(id)),
  );
  expect(started).toEqual([]);
});

test('MA16: after a crash of the page the window shows the app again', async ({
  start,
  signedInFolder,
}) => {
  const { app, page } = await start(signedInFolder);
  await pressTo(page, 'Needs', 'Needs');
  // Playwright cannot answer the calls of a page that it has lost, and the page would wait for
  // it. So the canned replies are taken away first. No Firebase host is known to the Mac app
  // of the tests, so the page that is loaded again finds no network, as in case MA13.
  await page.unrouteAll();
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer(),
  );
  // Playwright loses the page with the crash, so the Mac app itself says what its window shows.
  const needs = { address: `${APP_ADDRESS}board/needs`, title: 'Needs' };
  await expect.poll(() => shown(app)).toEqual(needs);
});

test('MA17: the page is refused every permission', async ({ start, signedInFolder }) => {
  const { page } = await start(signedInFolder);
  await expect(title(page)).toHaveText('Home');
  const states = await page.evaluate(async () => ({
    location: (await navigator.permissions.query({ name: 'geolocation' })).state,
    notifications: await Notification.requestPermission(),
  }));
  expect(states).toEqual({ location: 'denied', notifications: 'denied' });
});

// The media in the Mac app. Each test starts the signed in Mac app on the made-up folders of
// e2e/electron/media/, so no test reads the real folders of the Mac. The songs are silence.

const SONGS = ['Song 1', 'Song 2', 'Song 3', 'Song 4', 'Song 5', 'Song 6'];
const PHOTO_TILES = ['Previous photo', 'Next photo', 'Close', 'Exit'];
const VIDEO_TILES = ['Play or pause', 'Back 10 seconds', 'Forward 10 seconds', 'Close', 'Exit'];
/** A time of a song or a video moves on when it is at least this many seconds later. */
const MOVES_ON = 0.3;

/**
 * Runs axe on the whole window and returns the rules that failed. axe opens a second page to put
 * the results of the frames together, and the window of Electron cannot open one, so the old way
 * of axe is used, which runs in the window alone. The window has no frames.
 */
async function axeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(WCAG_AA_TAGS)
    .setLegacyMode(true)
    .analyze();
  return results.violations;
}

/** What the audio element of the songs says of itself. */
interface SongState {
  /** The file that the element plays, as the end of its address. */
  file: string;
  duration: number;
  time: number;
  paused: boolean;
}

/**
 * Starts the signed in Mac app on the made-up folders and waits for the home screen. The
 * selection mode is `step`, the theme is the default one and there is no post click delay,
 * unless the test asks for others.
 * The settings are stored in the data folder that all the tests share, so each test stores all
 * that it needs. With `speech`, the page has the stand-in for the Web Speech API.
 */
async function startWithMedia(
  start: Start,
  signedInFolder: string,
  {
    stored = {},
    speech = false,
    media = SAMPLE_MEDIA,
  }: { stored?: StoredSettings; speech?: boolean; media?: MediaFolders } = {},
): Promise<MacApp> {
  const macApp = await start(signedInFolder, 'canned', media);
  const { page } = macApp;
  await expect(title(page)).toHaveText('Home');
  if (speech) {
    await standInForSpeech(page);
  }
  await page.evaluate(
    writeStored,
    forStorage({
      selectionMode: 'step',
      theme: 'blue',
      dwellTime: 1000,
      postClickDelay: 0,
      ...stored,
    }),
  );
  await page.reload();
  await expect(title(page)).toHaveText('Home');
  await expect(cell(page, 'Music')).toBeVisible();
  return macApp;
}

/** What the audio element of the songs says of itself. */
async function songState(page: Page): Promise<SongState> {
  return page.locator('body > audio').evaluate((audio: HTMLAudioElement) => ({
    file: decodeURIComponent(audio.src.split('/').at(-1) ?? ''),
    duration: audio.duration,
    time: audio.currentTime,
    paused: audio.paused,
  }));
}

/** Waits until the time of the song moves on from where it is now. */
async function expectSongMovesOn(page: Page): Promise<void> {
  const { time } = await songState(page);
  await expect
    .poll(async () => (await songState(page)).time, { timeout: 5000 })
    .toBeGreaterThan(time + MOVES_ON);
}

/** The video of the video player. */
const video = (page: Page) => page.locator('.stage video');

/** What the video of the video player says of itself. */
async function videoState(page: Page): Promise<{ time: number; paused: boolean }> {
  return video(page).evaluate((element: HTMLVideoElement) => ({
    time: element.currentTime,
    paused: element.paused,
  }));
}

/** Waits until the video plays and its time moves on from where it is now. */
async function expectVideoMovesOn(page: Page): Promise<void> {
  const { time } = await videoState(page);
  await expect
    .poll(async () => (await videoState(page)).time, { timeout: 5000 })
    .toBeGreaterThan(time + MOVES_ON);
  expect((await videoState(page)).paused).toBe(false);
}

/** The photo of the photo viewer. */
const photo = (page: Page) => page.locator('.stage img');

/** Waits until the photo viewer shows a photo that is drawn, with its name for screen readers. */
async function expectPhoto(page: Page, name: string): Promise<void> {
  await expect(photo(page)).toHaveAttribute('alt', name);
  await expect
    .poll(() => photo(page).evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
}

/** Checks that the stage covers the whole window, and that no header, footer or tile is shown. */
async function expectWholeWindow(page: Page): Promise<void> {
  const cover = await page.locator('.stage').evaluate((stage) => {
    const box = stage.getBoundingClientRect();
    return { box: [box.left, box.top, box.width, box.height], window: [innerWidth, innerHeight] };
  });
  expect(cover.box).toEqual([0, 0, ...cover.window]);
  await expect(page.locator('app-header')).toBeHidden();
  await expect(page.locator('app-footer')).toBeHidden();
  await expect(page.locator('main button')).toHaveCount(0);
}

/** Presses the switch keys in turn: Tab moves the highlight and Enter picks. */
async function press(page: Page, ...keys: ('Tab' | 'Enter')[]): Promise<void> {
  for (const key of keys) {
    await page.keyboard.press(key);
  }
}

/** Opens the Photos board from home and picks a photo, which opens the photo viewer. */
async function openPhoto(page: Page, name: string): Promise<void> {
  await pressTo(page, 'Photos', 'Photos');
  if (name === 'Photo 7' || name === 'Photo 8') {
    await cell(page, 'More').click();
  }
  await cell(page, name).click();
  await expectPhoto(page, name);
}

/** Opens the Video board from home and picks Video 1, which opens the video player and plays it. */
async function openVideo(page: Page): Promise<void> {
  await pressTo(page, 'Video', 'Video');
  await cell(page, 'Video 1').click();
  await expect(video(page)).toHaveAttribute('aria-label', 'Video 1');
  await expectVideoMovesOn(page);
}

test('MA18: the home screen has a third column with Music, Photos and Video', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder);
  const groups = await cellsByGroup(page);
  expect(groups).toHaveLength(3);
  expect(groups[2]).toEqual(['Music', 'Photos', 'Video']);
});

test('MA19: in step mode Tab and Enter open Music and pick Song 2, which plays', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder);
  await press(page, 'Tab', 'Tab', 'Tab');
  await expect.poll(() => focusedName(page)).toBe('Column 3 of 3');
  await press(page, 'Enter');
  await expect.poll(() => focusedName(page)).toBe('Music');
  await press(page, 'Enter');
  await expect(title(page)).toHaveText('Music');
  await expect.poll(async () => (await cellsByGroup(page))[1]).toEqual(SONGS);

  // The scan starts again after the pick that opened the board, on its first column.
  await expect.poll(() => focusedName(page)).toBe('Column 1 of 3');
  await press(page, 'Tab');
  await expect.poll(() => focusedName(page)).toBe('Column 2 of 3');
  await press(page, 'Enter', 'Tab');
  await expect.poll(() => focusedName(page)).toBe('Song 2');
  await press(page, 'Enter');
  await expect.poll(async () => (await songState(page)).file).toBe('Song 2.m4a');
  await expect.poll(async () => (await songState(page)).duration).toBeGreaterThan(0);
  await expectSongMovesOn(page);
  await expect(cell(page, 'Song 2')).toHaveAttribute('aria-current', 'true');
});

test('MA20: the song goes on when Back opens the home screen', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder);
  await pressTo(page, 'Music', 'Music');
  await cell(page, 'Song 2').click();
  await expectSongMovesOn(page);
  await pressTo(page, 'Back', 'Home');
  await expectSongMovesOn(page);
  expect((await songState(page)).file).toBe('Song 2.m4a');
});

test('MA21: More shows Song 7, Song 8 and Previous page', async ({ start, signedInFolder }) => {
  const { page } = await startWithMedia(start, signedInFolder);
  await pressTo(page, 'Music', 'Music');
  await expect(cell(page, 'Previous page')).toHaveCount(0);
  await cell(page, 'More').click();
  await expect.poll(async () => (await cellsByGroup(page))[1]).toEqual(['Song 7', 'Song 8']);
  await expect(cell(page, 'Previous page')).toBeVisible();
});

test('MA22: the song is paused while a phrase is spoken and goes on after it', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder, { speech: true });
  await pressTo(page, 'Music', 'Music');
  await cell(page, 'Song 2').click();
  await expectSongMovesOn(page);
  await pressTo(page, 'Back', 'Home');
  await pressTo(page, 'Needs', 'Needs');

  await cell(page, 'Help').click();
  await expect.poll(() => spokenTexts(page)).toHaveLength(1);
  await expect.poll(async () => (await songState(page)).paused).toBe(true);
  // The stand-in speaks until the test ends it, so the song must stay where it is meanwhile.
  const { time } = await songState(page);
  await page.waitForTimeout(500);
  expect((await songState(page)).time).toBe(time);

  await endSpeech(page);
  await expect.poll(async () => (await songState(page)).paused).toBe(false);
  await expectSongMovesOn(page);
});

test('MA23: Photo 2 fills the window with its name for screen readers and no tile', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder);
  await openPhoto(page, 'Photo 2');
  await expectWholeWindow(page);
});

test('MA23a: the first Enter shows the tiles over the photo, with the highlight on their row', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder);
  await openPhoto(page, 'Photo 2');
  await press(page, 'Enter');
  await expect.poll(() => cellNames(page)).toEqual(PHOTO_TILES);
  await expectPhoto(page, 'Photo 2');
  // The board has one row, so the scan has no step for the row and starts on its first tile.
  await expect.poll(() => focusedName(page)).toBe('Previous photo');
  expect(await page.locator('main .group').count()).toBe(1);
});

test('MA23b: Next photo in step mode shows Photo 3 and hides the tiles', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder);
  await openPhoto(page, 'Photo 2');
  await press(page, 'Enter', 'Tab');
  await expect.poll(() => focusedName(page)).toBe('Next photo');
  await press(page, 'Enter');
  await expectPhoto(page, 'Photo 3');
  await expect(page.locator('main button')).toHaveCount(0);
});

test('MA23c: Close hides the tiles and leaves the photo', async ({ start, signedInFolder }) => {
  const { page } = await startWithMedia(start, signedInFolder);
  await openPhoto(page, 'Photo 2');
  await press(page, 'Enter', 'Tab', 'Tab');
  await expect.poll(() => focusedName(page)).toBe('Close');
  await press(page, 'Enter');
  await expect(page.locator('main button')).toHaveCount(0);
  await expectPhoto(page, 'Photo 2');
});

test('MA23d: Exit opens the home screen', async ({ start, signedInFolder }) => {
  const { page } = await startWithMedia(start, signedInFolder);
  await openPhoto(page, 'Photo 2');
  await press(page, 'Enter', 'Tab', 'Tab', 'Tab');
  await expect.poll(() => focusedName(page)).toBe('Exit');
  await press(page, 'Enter');
  await expect(title(page)).toHaveText('Home');
  await expect(cell(page, 'Photos')).toBeVisible();
});

test('MA23e: the tiles over a white photo and a black photo pass axe and keep their labels readable in every theme', async ({
  start,
  signedInFolder,
}) => {
  test.setTimeout(120_000);
  const { page } = await startWithMedia(start, signedInFolder);
  // Photo 1 is white and Photo 2 is black.
  for (const theme of THEMES) {
    await page.evaluate(writeStored, forStorage({ theme }));
    await page.reload();
    await expect(title(page)).toHaveText('Home');
    for (const name of ['Photo 1', 'Photo 2']) {
      await openPhoto(page, name);
      await press(page, 'Enter');
      await expect.poll(() => cellNames(page)).toEqual(PHOTO_TILES);
      // The tiles fade in. The checks read the colours once they have settled.
      await page.waitForTimeout(400);
      const where = `${name} in the theme ${theme}`;
      expect(await axeViolations(page), where).toEqual([]);
      const labels = (await drawnContrast(page, '.grid[data-overlay]')).filter((reading) =>
        reading.what.startsWith('text'),
      );
      expect(labels.map((reading) => reading.what).sort(), where).toEqual(
        PHOTO_TILES.map((tile) => `text "${tile}"`).sort(),
      );
      for (const reading of labels) {
        expect(reading.ratio, `${reading.what} over ${where}`).toBeGreaterThanOrEqual(4.5);
      }
      // Exit opens home.
      await press(page, 'Tab', 'Tab', 'Tab', 'Enter');
      await expect(title(page)).toHaveText('Home');
    }
  }
  await page.evaluate(writeStored, forStorage({ theme: 'blue' }));
});

test('MA24: Next photo on Photo 8, the last photo, leaves Photo 8 and hides the tiles', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder);
  await openPhoto(page, 'Photo 8');
  await press(page, 'Enter', 'Tab');
  await expect.poll(() => focusedName(page)).toBe('Next photo');
  await press(page, 'Enter');
  await expect(page.locator('main button')).toHaveCount(0);
  await expectPhoto(page, 'Photo 8');
});

test('MA25: Video 1 fills the window and plays, and Forward 10 seconds jumps on', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder);
  await openVideo(page);
  await expectWholeWindow(page);

  await press(page, 'Enter');
  await expect.poll(() => cellNames(page)).toEqual(VIDEO_TILES);
  await press(page, 'Tab', 'Tab');
  await expect.poll(() => focusedName(page)).toBe('Forward 10 seconds');
  await press(page, 'Enter');
  await expect.poll(async () => (await videoState(page)).time).toBeGreaterThanOrEqual(10);
  await expectVideoMovesOn(page);
  await expect(page.locator('main button')).toHaveCount(0);
});

test('MA26: Exit leaves the video and opens the home screen, and no video plays', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder);
  await openVideo(page);
  await press(page, 'Enter');
  await expect.poll(() => cellNames(page)).toEqual(VIDEO_TILES);
  await press(page, 'Tab', 'Tab', 'Tab', 'Tab');
  await expect.poll(() => focusedName(page)).toBe('Exit');
  await press(page, 'Enter');
  await expect(title(page)).toHaveText('Home');
  await expect(cell(page, 'Video')).toBeVisible();
  const playing = await page.evaluate(() =>
    Array.from(document.querySelectorAll('video')).filter((element) => !element.paused),
  );
  expect(playing).toHaveLength(0);
});

test('MA26a: in dwell mode a pointer that rests on the video shows the tiles', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder, {
    stored: { selectionMode: 'dwell' },
  });
  await openVideo(page);
  await expect(page.locator('main button')).toHaveCount(0);
  const { width, height } = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
  }));
  await page.mouse.move(width / 2 - 20, height / 3);
  await page.mouse.move(width / 2, height / 3);
  // The dwell time is one second.
  await expect.poll(() => cellNames(page), { timeout: 5000 }).toEqual(VIDEO_TILES);
});

test('MA27: a file address outside the Music folder gets 404', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder);
  // Outside.m4a lies beside the three made-up folders, so no file address may reach it.
  const outside = join(SAMPLE_FOLDER, 'Outside.m4a');
  const statuses = await page.evaluate(
    async (addresses) =>
      Promise.all(addresses.map(async (address) => (await fetch(address)).status)),
    [
      'app://symple/media/music/file/..%2FOutside.m4a',
      'app://symple/media/music/file/%2e%2e/Outside.m4a',
      'app://symple/media/music/file/../Outside.m4a',
      `app://symple/media/music/file/${encodeURIComponent(outside)}`,
      'app://symple/media/photos/file/..%2FMusic%2FSong%201.m4a',
      'app://symple/media/music/file/Song%201.m4a',
    ],
  );
  // The last address is a song of the Music folder, which is sent.
  expect(statuses).toEqual([404, 404, 404, 404, 404, 200]);
});

test('MA28: with an empty Music folder home shows no cell Music and the settings say why', async ({
  start,
  signedInFolder,
}) => {
  const emptyMusic = await mkdtemp(join(tmpdir(), 'symple-no-music-'));
  try {
    const { page } = await start(signedInFolder, 'canned', { ...SAMPLE_MEDIA, music: emptyMusic });
    await expect(title(page)).toHaveText('Home');
    await page.evaluate(writeStored, forStorage({ selectionMode: 'step', theme: 'blue' }));
    await page.reload();
    await expect(cell(page, 'Photos')).toBeVisible();
    expect((await cellsByGroup(page))[2]).toEqual(['Photos', 'Video']);
    await expect(cell(page, 'Music')).toHaveCount(0);

    await page.keyboard.press('Control+Comma');
    await page.getByRole('tab', { name: 'Music' }).click();
    await expect(
      page.getByRole('tabpanel', { name: 'Music' }).getByText('The Music folder holds no songs.'),
    ).toBeVisible();
  } finally {
    await rm(emptyMusic, { recursive: true, force: true });
  }
});

// MA33 to MA35 cover the previews on the three home cells: the first photo fills the cell
// Photos, a still of the first video fills the cell Video, and the cell Music shows the song.

/** The picture of the cell Photos and the video of the cell Video on the home screen. */
const photoPreview = (page: Page) => cell(page, 'Photos').locator('img');
const videoPreview = (page: Page) => cell(page, 'Video').locator('video');

/** Waits until the photo of the cell Photos is drawn and the video of the cell Video holds a frame. */
async function expectPreviewsDrawn(page: Page): Promise<void> {
  await expect
    .poll(() => photoPreview(page).evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  // HAVE_CURRENT_DATA, which is 2, means that the frame at the current time can be drawn.
  await expect
    .poll(() => videoPreview(page).evaluate((element: HTMLVideoElement) => element.readyState))
    .toBeGreaterThanOrEqual(2);
}

test('MA33: the cell Photos shows Photo 1 and the cell Video holds a still of Video 1 that is muted and paused', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder);
  await expect(photoPreview(page)).toHaveAttribute('src', /\/Photo%201\.png$/);
  await expect(videoPreview(page)).toHaveAttribute('src', /\/Video%201\.mp4$/);
  await expectPreviewsDrawn(page);
  // A moment later the video is still paused a tenth of the way in, so it does not play.
  await page.waitForTimeout(500);
  expect(
    await videoPreview(page).evaluate((element: HTMLVideoElement) => ({
      muted: element.muted,
      paused: element.paused,
      atATenth: Math.abs(element.currentTime - element.duration / 10) < 0.1,
    })),
  ).toEqual({ muted: true, paused: true, atATenth: true });
});

test('MA34: home shows Song 2 in the cell Music with a progress line that grows, and the pick opens the Music board', async ({
  start,
  signedInFolder,
}) => {
  const { page } = await startWithMedia(start, signedInFolder);
  await pressTo(page, 'Music', 'Music');
  await cell(page, 'Song 2').click();
  await expectSongMovesOn(page);
  await pressTo(page, 'Back', 'Home');

  const music = cell(page, 'Music, playing Song 2');
  await expect(music.locator('.song')).toHaveText('Song 2');
  const progress = () =>
    music.locator('.bar > span').evaluate((part: HTMLElement) => parseFloat(part.style.width));
  await expect.poll(progress).toBeGreaterThan(0);
  const before = await progress();
  await page.waitForTimeout(2000);
  expect(await progress()).toBeGreaterThan(before);

  // In step mode Tab moves to the third column, Enter goes into it, and Enter picks Music.
  await press(page, 'Tab', 'Tab', 'Tab');
  await expect.poll(() => focusedName(page)).toBe('Column 3 of 3');
  await press(page, 'Enter');
  await expect.poll(() => focusedName(page)).toBe('Music, playing Song 2');
  await press(page, 'Enter');
  await expect(title(page)).toHaveText('Music');
});

test('MA35: the cells Photos and Video over a white and a black first photo pass axe and keep their labels readable in every theme', async ({
  start,
  signedInFolder,
}) => {
  test.setTimeout(180_000);
  // Photo 1 of the made-up folders is white. A folder of its own holds a copy of the black
  // Photo 2 alone, so the first photo is black.
  const root = await mkdtemp(join(tmpdir(), 'symple-black-photo-'));
  await copyFile(join(SAMPLE_MEDIA.pictures, 'Photo 2.png'), join(root, 'Black.png'));
  try {
    for (const [colour, pictures] of [
      ['white', SAMPLE_MEDIA.pictures],
      ['black', root],
    ] as const) {
      const { app, page } = await startWithMedia(start, signedInFolder, {
        media: { ...SAMPLE_MEDIA, pictures },
      });
      for (const theme of THEMES) {
        await page.evaluate(writeStored, forStorage({ theme }));
        await page.reload();
        await expect(title(page)).toHaveText('Home');
        await expectPreviewsDrawn(page);
        const where = `a ${colour} first photo in the theme ${theme}`;
        expect(await axeViolations(page), where).toEqual([]);
        const labels = (
          await drawnContrast(
            page,
            'main app-cell:has(> button[aria-label="Photos"]), main app-cell:has(> button[aria-label="Video"])',
          )
        ).filter((reading) => reading.what.startsWith('text'));
        expect(labels.map((reading) => reading.what).sort(), where).toEqual([
          'text "Photos"',
          'text "Video"',
        ]);
        for (const reading of labels) {
          expect(reading.ratio, `${reading.what} over ${where}`).toBeGreaterThanOrEqual(4.5);
        }
      }
      await page.evaluate(writeStored, forStorage({ theme: 'blue' }));
      await app.close();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

// F2i and F2j cover finding 2 of specs/features/14-music-photos-video/review.md, which is a song
// or a video that the Mac app cannot decode. Each gets a Music folder and a Movies folder of its
// own, made in the temporary folder of the Mac, so the made-up folders keep exactly their eight
// songs and two videos. Each folder holds one file that is text under the ending of a song or a
// video, which Chromium cannot decode, and one good file copied from the made-up folders.

/** Makes a Music folder and a Movies folder that each hold one file that cannot be decoded. */
async function faultyMedia(): Promise<{ media: MediaFolders; remove: () => Promise<void> }> {
  const root = await mkdtemp(join(tmpdir(), 'symple-faulty-media-'));
  const music = join(root, 'Music');
  const movies = join(root, 'Movies');
  await mkdir(music);
  await mkdir(movies);
  await writeFile(join(music, 'Broken song.m4a'), 'This is text and not a song.');
  await copyFile(join(SAMPLE_MEDIA.music, 'Song 1.m4a'), join(music, 'Song 1.m4a'));
  await writeFile(join(movies, 'Broken video.mp4'), 'This is text and not a video.');
  await copyFile(join(SAMPLE_MEDIA.movies, 'Video 1.mp4'), join(movies, 'Video 1.mp4'));
  return {
    media: { music, pictures: SAMPLE_MEDIA.pictures, movies },
    remove: () => rm(root, { recursive: true, force: true }),
  };
}

/** Starts the signed in Mac app on the folders with the faulty files, in `step` mode. */
async function startWithFaultyMedia(
  start: Start,
  signedInFolder: string,
  media: MediaFolders,
): Promise<Page> {
  const { page } = await start(signedInFolder, 'canned', media);
  await expect(title(page)).toHaveText('Home');
  await page.evaluate(
    writeStored,
    forStorage({ selectionMode: 'step', theme: 'blue', postClickDelay: 0 }),
  );
  await page.reload();
  await expect(cell(page, 'Music')).toBeVisible();
  return page;
}

test('F2i: a pick on a song that cannot be decoded plays the next song, stays on the board, and the song is left out after', async ({
  start,
  signedInFolder,
}) => {
  const { media, remove } = await faultyMedia();
  try {
    const page = await startWithFaultyMedia(start, signedInFolder, media);
    await pressTo(page, 'Music', 'Music');
    await expect.poll(async () => (await cellsByGroup(page))[1]).toEqual(['Broken song', 'Song 1']);
    await cell(page, 'Broken song').click();
    await expect.poll(async () => (await songState(page)).file).toBe('Song 1.m4a');
    await expectSongMovesOn(page);
    await expect(title(page)).toHaveText('Music');
    await expect(cell(page, 'Song 1')).toHaveAttribute('aria-current', 'true');

    await pressTo(page, 'Back', 'Home');
    // The cell Music names the song that plays.
    await pressTo(page, 'Music, playing Song 1', 'Music');
    await expect.poll(async () => (await cellsByGroup(page))[1]).toEqual(['Song 1']);
  } finally {
    await remove();
  }
});

test('F2j: a video that cannot be decoded goes back to the Video board, says why, and is left out', async ({
  start,
  signedInFolder,
}) => {
  const { media, remove } = await faultyMedia();
  try {
    const page = await startWithFaultyMedia(start, signedInFolder, media);
    await pressTo(page, 'Video', 'Video');
    await cell(page, 'Broken video').click();
    // The video player has gone and the Video board is on show again.
    await expect(video(page)).toHaveCount(0);
    await expect(title(page)).toHaveText('Video');
    await expect(statusRegion(page)).toHaveText('Broken video cannot be played');
    await expect(cell(page, 'Broken video')).toHaveCount(0);
    await expect(cell(page, 'Video 1')).toBeVisible();
  } finally {
    await remove();
  }
});

// MA29 to MA32 sign in to the canned Spotify of e2e/support/spotify.ts. Each starts on a fresh
// data folder and signs in to Symple first, so no sign in to Spotify and no setting Music from
// stays behind for the other tests, which share one signed in folder.

/** The settings panel and its Music category. */
const panel = (page: Page) => page.locator('dialog.panel');
const musicPane = (page: Page) => page.locator('#settings-pane-music');

/** The choice of the setting Music from with a name, as "This Mac" or "Spotify". */
const musicFrom = (page: Page, name: 'This Mac' | 'Spotify') =>
  musicPane(page).locator('.seg label').filter({ hasText: name });

/** Opens the settings panel on the Music category. */
async function openMusicSettings(page: Page): Promise<void> {
  await page.keyboard.press('Control+Comma');
  await expect(panel(page)).toHaveAttribute('open', '');
  await page.getByRole('tab', { name: 'Music', exact: true }).click();
  await expect(musicPane(page)).toBeVisible();
}

/**
 * Closes the settings panel with Done. The dialog tells of its close a moment after it has
 * closed, and the panel then marks itself closed once more. A shortcut pressed before that would
 * be undone by it, which no person is fast enough to do, so the helper waits for two frames.
 */
async function closeSettings(page: Page): Promise<void> {
  await panel(page).getByRole('button', { name: 'Done', exact: true }).click();
  await expect(panel(page)).not.toHaveAttribute('open');
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

/** A copy of the Mac app with the made-up folders and the canned Spotify, and the state of its sign in. */
interface SpotifyMacApp extends MacApp {
  spotify: CannedSpotify;
  /** The address that the Mac app handed to the default browser. */
  handed: URL;
}

/**
 * Starts the Mac app on a fresh data folder with the made-up folders, signs in to Symple, gives
 * the window the canned Spotify, and presses Connect Spotify. That is case MA29, and the sign in
 * address that went to the stand-in for the default browser is given back.
 */
async function connectInMacApp(start: Start): Promise<SpotifyMacApp> {
  const { app, page } = await start(undefined, 'canned', SAMPLE_MEDIA);
  await signIn(page);
  const spotify = new CannedSpotify();
  await spotify.install(page);
  await standInForBrowser(app);
  await openMusicSettings(page);
  await musicPane(page).getByRole('button', { name: 'Connect Spotify' }).click();
  await expect.poll(() => handedToBrowser(app)).toHaveLength(1);
  const [address] = await handedToBrowser(app);
  return { app, page, spotify, handed: new URL(address) };
}

/** Hands the Mac app the answer of Spotify to the sign in of MA29, and waits for the account. */
async function finishInMacApp({ app, page, handed }: SpotifyMacApp): Promise<void> {
  const state = handed.searchParams.get('state') ?? '';
  const query = new URLSearchParams({ code: CANNED_CODE, state });
  await openAddress(app, `symple://spotify-callback?${query}`);
  await expect(musicPane(page).getByText(SPOTIFY_ACCOUNT_NAME)).toBeVisible();
}

test('MA29: Connect Spotify hands the sign in address to the default browser, and the window stays in the app', async ({
  start,
}) => {
  const macApp = await connectInMacApp(start);
  const { app, page, handed, spotify } = macApp;
  expect(`${handed.origin}${handed.pathname}`).toBe('https://accounts.spotify.com/authorize');
  expect(handed.searchParams.get('redirect_uri')).toBe('symple://spotify-callback');
  expect(handed.searchParams.get('state')).toMatch(/^[\w-]{16,}$/);
  expect(await shown(app)).toEqual({ address: APP_ADDRESS, title: 'Home' });
  expect(app.windows()).toHaveLength(1);
  await expect(
    musicPane(page).getByText('Sign in to Spotify in the browser.', { exact: false }),
  ).toBeVisible();
  expect(spotify.stray).toEqual([]);
});

test('MA30: the answer at symple://spotify-callback shows the account Test User and its playlists', async ({
  start,
}) => {
  const macApp = await connectInMacApp(start);
  const { app, page, spotify } = macApp;
  await finishInMacApp(macApp);
  // The main process loaded app://symple/spotify-callback, which opened home with the panel. The
  // canned Spotify of the page answered the calls of that new load too.
  expect((await shown(app)).address).toBe(APP_ADDRESS);
  await expect(panel(page)).toHaveAttribute('open', '');
  await expect(
    musicPane(page).getByRole('combobox', { name: 'Playlist' }).locator('option'),
  ).toHaveText(['Favourites', 'Empty']);
  expect(spotify.tokenCalls.map((form) => form.get('redirect_uri'))).toEqual([
    'symple://spotify-callback',
  ]);
  expect(spotify.stray).toEqual([]);
});

test('MA31: Music from Spotify lists Favourites, and This Mac then lists the Music folder', async ({
  start,
}) => {
  const macApp = await connectInMacApp(start);
  const { page, spotify } = macApp;
  await finishInMacApp(macApp);
  await musicPane(page)
    .getByRole('combobox', { name: 'Playlist' })
    .selectOption({ label: 'Favourites' });
  await musicFrom(page, 'Spotify').click();
  await closeSettings(page);
  await pressTo(page, 'Music', 'Music');
  await expect.poll(async () => (await cellsByGroup(page))[1]).toEqual(songNames(1, 6));

  await openMusicSettings(page);
  await musicFrom(page, 'This Mac').click();
  await closeSettings(page);
  await expect.poll(async () => (await cellsByGroup(page))[1]).toEqual(SONGS);
  expect(spotify.stray).toEqual([]);
});

test('MA32: with Music from Spotify and Spotify disconnected, home shows no cell Music until This Mac is set', async ({
  start,
}) => {
  const macApp = await connectInMacApp(start);
  const { page, spotify } = macApp;
  await finishInMacApp(macApp);
  await musicFrom(page, 'Spotify').click();
  await musicPane(page).getByRole('button', { name: 'Disconnect Spotify' }).click();
  await closeSettings(page);
  await expect(title(page)).toHaveText('Home');
  await expect(cell(page, 'Photos')).toBeVisible();
  await expect(cell(page, 'Music')).toHaveCount(0);

  await openMusicSettings(page);
  await musicFrom(page, 'This Mac').click();
  await closeSettings(page);
  await expect(cell(page, 'Music')).toBeVisible();
  expect((await cellsByGroup(page))[2]).toEqual(['Music', 'Photos', 'Video']);
  expect(spotify.stray).toEqual([]);
});
