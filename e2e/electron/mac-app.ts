import {
  _electron as electron,
  test as base,
  expect,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { blockFirebase, fillSignIn, standInForFirebase } from '../support/firebase';

/**
 * The end to end tests of the Mac app start Electron on the build, from the folder of the repo.
 * Each copy gets a data folder of the tests, so no test touches the real sign in.
 *
 * The tests never reach Firebase, in two ways. The window answers the Firebase Auth calls with
 * the canned replies of `e2e/support/firebase.ts` and blocks the Firestore calls, as the web
 * tests do. Those replies are set once the window is there, so a call that the app makes before
 * that could slip past them. `NO_FIREBASE_HOST` stops such a call inside Electron.
 */

/** Every address of the Mac app starts with this. */
export const APP_ADDRESS = 'app://symple/';

/** The Chromium switch that makes every Firebase host unknown, as it is with no network. */
const NO_FIREBASE_HOST = '--host-resolver-rules=MAP *.googleapis.com ~NOTFOUND';

/** How the window treats the Firebase calls: with the canned replies, or all refused. */
export type FirebaseKind = 'canned' | 'blocked';

/** One running copy of the Mac app, with its one window. */
export interface MacApp {
  app: ElectronApplication;
  page: Page;
}

/**
 * Starts a copy of the Mac app on a data folder and waits for its first screen. With no data
 * folder, the copy starts on the fresh folder of the test, where nobody has signed in.
 */
export type Start = (dataFolder?: string, firebase?: FirebaseKind) => Promise<MacApp>;

/** The arguments that start the Mac app from the folder of the repo on a data folder. */
export function startArguments(dataFolder: string): string[] {
  return ['.', `--user-data-dir=${dataFolder}`, NO_FIREBASE_HOST];
}

async function start(dataFolder: string, firebase: FirebaseKind): Promise<MacApp> {
  const app = await electron.launch({ args: startArguments(dataFolder) });
  const page = await app.firstWindow();
  await (firebase === 'canned' ? standInForFirebase(page) : blockFirebase(page));
  await expect(page.locator('h1')).not.toHaveText('');
  return { app, page };
}

async function newDataFolder(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'symple-mac-'));
}

/** Signs in through the form and waits for the home screen. */
export async function signIn(page: Page): Promise<void> {
  await fillSignIn(page);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('h1')).toHaveText('Home');
}

interface TestFixtures {
  /** Starts a copy of the Mac app. Every copy that a test starts is ended after the test. */
  start: Start;
  /** A data folder that nobody has signed in on. It is removed after the test. */
  freshFolder: string;
}

interface WorkerFixtures {
  /**
   * The data folder of a Mac on which the caregiver has signed in and then quit the app. It is
   * made once, and every start on it is a start after a quit, as on the Mac of a real user.
   */
  signedInFolder: string;
}

/** The `test` object of the end to end tests of the Mac app. */
export const test = base.extend<TestFixtures, WorkerFixtures>({
  signedInFolder: [
    // Playwright reads the names of the fixtures from this pattern, so it cannot be left out.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const folder = await newDataFolder();
      const { app, page } = await start(folder, 'canned');
      await signIn(page);
      await app.close();
      await use(folder);
      await rm(folder, { recursive: true, force: true });
    },
    { scope: 'worker' },
  ],

  // eslint-disable-next-line no-empty-pattern
  freshFolder: async ({}, use) => {
    const folder = await newDataFolder();
    await use(folder);
    await rm(folder, { recursive: true, force: true });
  },

  // The fresh folder is made before this fixture and removed after it, so every copy has ended
  // by the time its folder goes.
  start: async ({ freshFolder }, use) => {
    // The copies that are still running. A test can end a copy itself, as a second start does.
    const running = new Set<ElectronApplication>();
    await use(async (dataFolder = freshFolder, firebase = 'canned') => {
      const macApp = await start(dataFolder, firebase);
      running.add(macApp.app);
      macApp.app.once('close', () => running.delete(macApp.app));
      return macApp;
    });
    await Promise.all(Array.from(running, (app) => app.close()));
  },
});
