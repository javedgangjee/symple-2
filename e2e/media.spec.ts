import { expect, type Locator, type Page } from '@playwright/test';
import { axeViolations } from './support/axe';
import { THEMES, cell, cellsByGroup } from './support/boards';
import {
  POST_CLICK_DELAY,
  SCAN_TIME,
  grid,
  groups,
  pass,
  pickByScan,
  switchKey,
} from './support/scan';
import {
  ALBUM_PICTURE,
  CANNED_CODE,
  EMPTY,
  SONG_ARTIST,
  SPOTIFY_ACCOUNT_NAME,
  THIS_MAC,
  openWithSpotify,
  songCell,
  songNames,
  stopClock,
  test,
  untilWithClock,
  type CannedSpotify,
} from './support/spotify';

// The cases SP1 to SP13 of check A6 of specs/features/14-music-photos-video/validation.md, which
// is Spotify with canned replies, the cases F3f and F3g of check A8, which is a playlist with
// no songs, and the case SP14 of check A10, which is the previews on the home cells. Each page answers every call to Spotify with the canned Spotify
// of e2e/support/spotify.ts, so no test reaches Spotify.

const title = (page: Page) => page.locator('h1');
const panel = (page: Page) => page.locator('dialog.panel');
const musicPane = (page: Page) => page.locator('#settings-pane-music');
const playlistList = (page: Page) => musicPane(page).getByRole('combobox', { name: 'Playlist' });
/** The value of the row that names the Spotify player. */
const playerRow = (page: Page) =>
  musicPane(page).locator('.row').filter({ hasText: 'Spotify player' }).locator('.val');

const NO_PLAYER = 'No Spotify player found. Open Spotify on this computer to play music';
const NO_SONGS = 'This playlist has no songs that Symple can play. Pick another playlist.';
const SONGS_FAILED = 'The songs of this playlist could not be read from Spotify.';

/** The settings of the scanning cases, as the scanning tests store them. */
const SCANNING = {
  selectionMode: 'scan',
  scanTime: SCAN_TIME,
  postClickDelay: POST_CLICK_DELAY,
} as const;

/** The home cells of the first two columns, which the web app always shows. */
const FIRST_COLUMNS = [
  ['My boards', 'Needs'],
  ['Quick phrases', 'Keyboards'],
];

/** Opens the settings panel on the Music category. */
async function openMusicSettings(page: Page): Promise<void> {
  await page.keyboard.press('Control+Comma');
  await expect(panel(page)).toHaveAttribute('open', '');
  await panel(page).getByRole('tab', { name: 'Music', exact: true }).click();
  await expect(musicPane(page)).toBeVisible();
}

/** Closes the settings panel with Done. */
async function closeSettings(page: Page): Promise<void> {
  await panel(page).getByRole('button', { name: 'Done', exact: true }).click();
  await expect(panel(page)).not.toHaveAttribute('open');
}

/**
 * Presses Connect Spotify and waits for the return from the canned sign in page. The panel then
 * opens again on Music by itself.
 */
async function connectSpotify(page: Page, spotify: CannedSpotify): Promise<void> {
  await openWithSpotify(page, '/', 'Home', { stored: { selectionMode: 'step' } });
  await openMusicSettings(page);
  const signIn = page.waitForRequest(/^https:\/\/accounts\.spotify\.com\/authorize\?/);
  await musicPane(page).getByRole('button', { name: 'Connect Spotify' }).click();
  const sent = new URL((await signIn).url());
  expect(sent.searchParams.get('redirect_uri')).toBe(
    `${new URL(page.url()).origin}/spotify-callback`,
  );
  await expect(page).toHaveURL(/\/$/);
  await expect(panel(page)).toHaveAttribute('open', '');
  await expect(musicPane(page)).toBeVisible();
  await expect(musicPane(page).getByText(SPOTIFY_ACCOUNT_NAME)).toBeVisible();
  // The code of the canned sign in page went to the token call.
  expect(spotify.tokenCalls.map((form) => form.get('code'))).toContain(CANNED_CODE);
}

/** Waits until a cell is marked as the song that plays, for screen readers. */
async function expectPlaying(target: Locator): Promise<void> {
  await expect(target).toHaveAttribute('aria-current', 'true');
}

/**
 * Opens home in `scan` mode with Spotify connected and Favourites picked, stops the clock, and
 * opens Music with one switch. It ends with the scan on the first column of the Music board.
 */
async function scanToMusic(page: Page): Promise<void> {
  await openWithSpotify(page, '/', 'Home', { stored: SCANNING, connected: true });
  await expect(cell(page, 'Music')).toBeVisible();
  await stopClock(page);
  // The third column holds Music alone, so the scan stops on the column and Enter picks it.
  await pickByScan(page, 2, 0);
  await untilWithClock(page, () => expect(title(page)).toHaveText('Music'));
  await expect.poll(async () => (await cellsByGroup(page))[1]).toEqual(songNames(1, 6));
  // The scan starts again on the first column once the post click delay has passed.
  await pass(page, POST_CLICK_DELAY);
  await expect(groups(page).nth(0)).toHaveAttribute('data-scan', '');
}

/** Scans to Song 2 and picks it. */
async function scanToSong2(page: Page): Promise<void> {
  await scanToMusic(page);
  await pickByScan(page, 1, 1);
  await untilWithClock(page, () => expectPlaying(songCell(page, 2)));
}

/** Picks a control tile of the first column of the Music board by scanning. */
async function scanToControl(page: Page, index: number): Promise<void> {
  await pass(page, POST_CLICK_DELAY);
  await expect(groups(page).nth(0)).toHaveAttribute('data-scan', '');
  await pickByScan(page, 0, index);
}

test('SP1: with Spotify not connected home shows no media cell and the scan visits two columns', async ({
  page,
  spotify,
}) => {
  await openWithSpotify(page, '/', 'Home', { stored: SCANNING });
  expect(await cellsByGroup(page)).toEqual([...FIRST_COLUMNS, []]);
  for (const name of ['Music', 'Photos', 'Video']) {
    await expect(cell(page, name)).toHaveCount(0);
  }

  await stopClock(page);
  await switchKey(page, 'Enter');
  await expect(groups(page).nth(0)).toHaveAttribute('data-scan', '');
  // The scan goes from the second column back to the first, and never stops on the third.
  for (const next of [1, 0, 1]) {
    await pass(page, SCAN_TIME);
    await expect(groups(page).nth(next)).toHaveAttribute('data-scan', '');
    await expect(groups(page).nth(2)).not.toHaveAttribute('data-scan', '');
  }
  // After two rounds of the two columns the scan goes to rest.
  await pass(page, SCAN_TIME);
  await expect(grid(page)).toHaveAttribute('data-state', 'rest');
  expect(spotify.playerCalls).toEqual([]);
});

test('SP2: with Spotify not connected the address of the Music board opens home', async ({
  page,
  spotify,
}) => {
  await openWithSpotify(page, '/board/music', 'Home');
  expect(new URL(page.url()).pathname).toBe('/');
  expect(spotify.playerCalls).toEqual([]);
});

test('SP3: Connect Spotify returns with the account and its playlists, and home then shows Music', async ({
  page,
  spotify,
}) => {
  await connectSpotify(page, spotify);
  await expect(playlistList(page).locator('option')).toHaveText(['Favourites', 'Empty']);
  await closeSettings(page);
  await expect(cell(page, 'Music')).toBeVisible();
  expect((await cellsByGroup(page))[2]).toEqual(['Music']);
  await expect(cell(page, 'Photos')).toHaveCount(0);
  await expect(cell(page, 'Video')).toHaveCount(0);
});

test('SP4: with Favourites picked the Music board lists Song 1 to Song 6', async ({
  page,
  spotify,
}) => {
  // Empty is picked at first, so home has no cell Music until Favourites is picked.
  await openWithSpotify(page, '/', 'Home', {
    stored: { selectionMode: 'step' },
    connected: true,
    playlist: EMPTY,
  });
  await expect(cell(page, 'Music')).toHaveCount(0);
  await openMusicSettings(page);
  await playlistList(page).selectOption({ label: 'Favourites' });
  await closeSettings(page);
  await cell(page, 'Music').click();
  await expect(title(page)).toHaveText('Music');
  expect((await cellsByGroup(page))[1]).toEqual(songNames(1, 6));
  expect(spotify.playerCalls).toEqual([]);
});

test('SP5: in scan mode the switch opens Music and picks Song 2, which one play call starts', async ({
  page,
  spotify,
}) => {
  await scanToSong2(page);
  expect(spotify.playerCalls).toEqual([
    {
      kind: 'play',
      device: THIS_MAC.id,
      body: { context_uri: 'spotify:playlist:p-fav', offset: { uri: 'spotify:track:s-2' } },
    },
  ]);
  await expectPlaying(songCell(page, 2));
  await expect(page.locator('main [aria-current="true"]')).toHaveCount(1);
});

test('SP6: the switch picks Play or pause, Next song and Previous song, one call each', async ({
  page,
  spotify,
}) => {
  await scanToSong2(page);
  // The first column holds Back, Play or pause, Next song and Previous song.
  await scanToControl(page, 1);
  await untilWithClock(page, async () => expect(spotify.count('pause')).toBe(1));
  await scanToControl(page, 2);
  await untilWithClock(page, async () => expect(spotify.count('next')).toBe(1));
  await scanToControl(page, 3);
  await untilWithClock(page, async () => expect(spotify.count('previous')).toBe(1));

  expect(spotify.playerCalls.map((call) => [call.kind, call.device])).toEqual([
    ['play', THIS_MAC.id],
    ['pause', THIS_MAC.id],
    ['next', THIS_MAC.id],
    ['previous', THIS_MAC.id],
  ]);
});

test('SP7: when Spotify moves on to Song 5, its cell is marked after five seconds', async ({
  page,
  spotify,
}) => {
  // The clock is stopped before the Music board opens, so the timer of the board follows it.
  await scanToMusic(page);
  await expect(page.locator('main [aria-current="true"]')).toHaveCount(0);

  spotify.nowPlaying = { song: 5, playing: true };
  await pass(page, 4000);
  await expect(songCell(page, 5)).not.toHaveAttribute('aria-current', 'true');
  await pass(page, 1000);
  // Song 5 is on the first page, which is the page on show.
  await untilWithClock(page, () => expectPlaying(songCell(page, 5)));
  expect(spotify.playerCalls).toEqual([]);
});

test('SP8: a pick after the device has gone opens home, which shows no cell Music', async ({
  page,
  spotify,
}) => {
  await openWithSpotify(page, '/board/music', 'Music', {
    stored: { selectionMode: 'step' },
    connected: true,
  });
  await expect(songCell(page, 2)).toBeVisible();
  spotify.devices = [];
  await songCell(page, 2).click();
  await expect(title(page)).toHaveText('Home');
  await expect(cell(page, 'Music')).toHaveCount(0);
  expect((await cellsByGroup(page))[2]).toEqual([]);
});

test('SP9: a free account is told that Premium is needed, and home shows no cell Music', async ({
  page,
  spotify,
}) => {
  spotify.product = 'free';
  await connectSpotify(page, spotify);
  await expect(musicPane(page).getByText('Spotify Premium is needed')).toBeVisible();
  // A free account cannot play, so the category offers no playlist and no player.
  await expect(playlistList(page)).toHaveCount(0);
  await closeSettings(page);
  await expect(cell(page, 'Music')).toHaveCount(0);
});

test('SP10: with the playlist Empty picked home shows no cell Music', async ({ page, spotify }) => {
  await openWithSpotify(page, '/', 'Home', { stored: { selectionMode: 'step' }, connected: true });
  await expect(cell(page, 'Music')).toBeVisible();
  await openMusicSettings(page);
  await playlistList(page).selectOption({ label: 'Empty' });
  await closeSettings(page);
  await expect(cell(page, 'Music')).toHaveCount(0);
  expect(spotify.playerCalls).toEqual([]);
});

test('SP11: the Music board with songs passes axe in every theme', async ({ page, spotify }) => {
  for (const theme of THEMES) {
    await openWithSpotify(page, '/board/music', 'Music', {
      stored: { selectionMode: 'step', theme },
      connected: true,
    });
    // A song is marked as playing, so its look is checked too.
    await songCell(page, 2).click();
    await expectPlaying(songCell(page, 2));
    expect(await axeViolations(page), theme).toEqual([]);
  }
  expect(spotify.count('play')).toBe(THEMES.length);
});

test('SP12: the Music category names the device This Mac', async ({ page, spotify }) => {
  await openWithSpotify(page, '/', 'Home', { stored: { selectionMode: 'step' }, connected: true });
  await openMusicSettings(page);
  await expect(playerRow(page)).toHaveText(THIS_MAC.name);
  await expect(musicPane(page).getByText(NO_PLAYER)).toHaveCount(0);
  expect(spotify.playerCalls).toEqual([]);
});

test('SP13: with no device the category says so, and Check again finds This Mac', async ({
  page,
  spotify,
}) => {
  spotify.devices = [];
  await openWithSpotify(page, '/', 'Home', { stored: { selectionMode: 'step' }, connected: true });
  await expect(cell(page, 'Music')).toHaveCount(0);

  await openMusicSettings(page);
  await expect(musicPane(page).getByText(NO_PLAYER)).toBeVisible();
  spotify.devices = [{ ...THIS_MAC }];
  await musicPane(page).getByRole('button', { name: 'Check again' }).click();
  await expect(playerRow(page)).toHaveText(THIS_MAC.name);
  await expect(musicPane(page).getByText(NO_PLAYER)).toHaveCount(0);
  // The home screen behind the panel still shows no cell Music before the panel is closed.
  await expect(cell(page, 'Music')).toHaveCount(0);

  await closeSettings(page);
  await expect(cell(page, 'Music')).toBeVisible();
});

test('SP14: home shows the song that Spotify plays in the cell Music, with the picture of its album', async ({
  page,
  spotify,
}) => {
  spotify.nowPlaying = { song: 5, playing: true, progressMs: 10_000, picture: true };
  await openWithSpotify(page, '/', 'Home', { stored: { selectionMode: 'step' }, connected: true });
  const music = cell(page, 'Music, playing Song 5');
  await expect(music.locator('.song')).toHaveText('Song 5');
  await expect(music.locator('.about')).toHaveText(SONG_ARTIST);
  const picture = music.locator('.picture img');
  await expect(picture).toHaveAttribute('src', ALBUM_PICTURE);
  await expect
    .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  expect(spotify.playerCalls).toEqual([]);
});

test('F3f: with the playlist Empty picked the Music category says so, and home shows no cell Music', async ({
  page,
  spotify,
}) => {
  await openWithSpotify(page, '/', 'Home', { stored: { selectionMode: 'step' }, connected: true });
  await expect(cell(page, 'Music')).toBeVisible();
  await openMusicSettings(page);
  await expect(playerRow(page)).toHaveText(THIS_MAC.name);
  await expect(musicPane(page).getByText(NO_SONGS)).toHaveCount(0);
  await playlistList(page).selectOption({ label: 'Empty' });
  await expect(musicPane(page).getByText(NO_SONGS)).toBeVisible();
  await expect(musicPane(page).getByText(SONGS_FAILED)).toHaveCount(0);
  await closeSettings(page);
  await expect(cell(page, 'Music')).toHaveCount(0);

  // The line shows when the category opens with Empty picked, with no visit to the home screen.
  await openWithSpotify(page, '/board/needs', 'Needs', {
    stored: { selectionMode: 'step' },
    connected: true,
    playlist: EMPTY,
  });
  await openMusicSettings(page);
  await expect(musicPane(page).getByText(NO_SONGS)).toBeVisible();
  expect(spotify.playerCalls).toEqual([]);
});

test('F3g: when the songs of the picked playlist cannot be read the Music category says so, until they can', async ({
  page,
  spotify,
}) => {
  spotify.songsStatus = 500;
  await openWithSpotify(page, '/', 'Home', { stored: { selectionMode: 'step' }, connected: true });
  await expect(cell(page, 'Music')).toHaveCount(0);
  await openMusicSettings(page);
  await expect(musicPane(page).getByText(SONGS_FAILED)).toBeVisible();
  await expect(musicPane(page).getByText(NO_SONGS)).toHaveCount(0);
  await expect(playerRow(page)).toHaveText(THIS_MAC.name);

  // Spotify gives the songs again, and the caregiver opens the Music category again.
  spotify.songsStatus = null;
  await panel(page).getByRole('tab', { name: 'Speech', exact: true }).click();
  await panel(page).getByRole('tab', { name: 'Music', exact: true }).click();
  await expect(musicPane(page).getByText(SONGS_FAILED)).toHaveCount(0);
  await closeSettings(page);
  await expect(cell(page, 'Music')).toBeVisible();
});
