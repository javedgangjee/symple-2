import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { spawn } from 'node:child_process';
import { cell, cellNames, focusedName, forStorage, pressTo, writeStored } from '../support/boards';
import { APP_ADDRESS, signIn, startArguments, test } from './mac-app';

// The cases of check A4 of specs/features/10-mac-app/validation.md, which is the end to end
// tests of the Mac app. Each test starts its own copy of the Mac app.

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
