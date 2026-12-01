import { expect, type Locator, type Page, type Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { forStorage, writeStored, type StoredSettings } from './boards';
import { test as firebaseTest } from './firebase';
import { standInForSpeech } from './speech';

/**
 * The canned Spotify of the end to end tests. No test reaches Spotify. Every call to a host of
 * Spotify gets a canned reply here, or is aborted and noted, and the `test` object of this file
 * fails a test that made such a call. The canned Spotify holds one account named Test User, the
 * playlists Favourites with Song 1 to Song 8 and Empty with no songs, and one device named
 * This Mac. A test can change it: a free account, no device, songs that cannot be read, the
 * song that plays, how far it is, and whether it has a picture of its album.
 *
 * It answers the sign in page, the token call and the calls of the Spotify service. The sign in
 * page sends the browser back to the return address with a code and the `state` value it was
 * given, as Spotify does once the caregiver allows Symple. It records each call that plays,
 * pauses or skips, so a test can count them and read their bodies.
 */

/** Every host of Spotify, and the hosts of its pictures. A call to any of them is answered here. */
const SPOTIFY_CALLS = /^https:\/\/([a-z0-9-]+\.)*(spotify\.com|scdn\.co|spotifycdn\.com)\//;

const SIGN_IN_PAGE = 'https://accounts.spotify.com/authorize';
const TOKEN_ADDRESS = 'https://accounts.spotify.com/api/token';
const API_HOST = 'api.spotify.com';

/** The code that the canned sign in page gives, and the tokens that the token call gives for it. */
export const CANNED_CODE = 'code-1';
const ACCESS = 'at-1';
const REFRESH = 'rt-1';

/** The name of the canned account. */
export const SPOTIFY_ACCOUNT_NAME = 'Test User';

/** The ids of the two playlists. */
export const FAVOURITES = 'p-fav';
export const EMPTY = 'p-empty';

/** The one device of the canned account. */
export const THIS_MAC = { id: 'd-mac', name: 'This Mac' } as const;

/**
 * The one artist of every song. The board names a song cell by its title and its artists, so
 * the cell of Song 2 is named "Song 2, Artist". `songName` gives that name.
 */
export const SONG_ARTIST = 'Artist';

/** The number of songs of Favourites. */
const SONG_COUNT = 8;

/** The name of the cell of Song n on the Music board. */
export function songName(n: number): string {
  return `Song ${n}, ${SONG_ARTIST}`;
}

/** The names of the cells of a run of songs, such as Song 1 to Song 6. */
export function songNames(first: number, last: number): string[] {
  return Array.from({ length: last - first + 1 }, (_, index) => songName(first + index));
}

/** The cell of Song n on the Music board. */
export function songCell(page: Page, n: number): Locator {
  return page.getByRole('main').getByRole('button', { name: songName(n), exact: true });
}

/** The id of Song n, as Spotify gives it. */
function songId(n: number): string {
  return `s-${n}`;
}

/** The address of the picture of the album, on the host of the pictures of Spotify. */
export const ALBUM_PICTURE = 'https://i.scdn.co/image/album-1';

/** The picture of the album: a photo of the made-up folders, which is a plain PNG file. */
const ALBUM_PICTURE_FILE = resolve('e2e', 'electron', 'media', 'Pictures', 'Photo 3.png');

/**
 * Song n as Spotify gives it in a playlist and as the song that plays. With `picture` its album
 * has the picture `ALBUM_PICTURE` in the three sizes that Spotify gives, and with none it has no
 * picture.
 */
function track(n: number, picture = false): object {
  const id = songId(n);
  const images = picture
    ? [640, 300, 64].map((size) => ({ url: ALBUM_PICTURE, width: size, height: size }))
    : [];
  return {
    type: 'track',
    id,
    uri: `spotify:track:${id}`,
    name: `Song ${n}`,
    is_local: false,
    is_playable: true,
    duration_ms: 30_000,
    artists: [{ name: SONG_ARTIST }],
    album: { name: 'Album', images },
  };
}

/** The songs of each playlist, by id. */
const PLAYLIST_SONGS: Readonly<Record<string, readonly number[]>> = {
  [FAVOURITES]: Array.from({ length: SONG_COUNT }, (_, index) => index + 1),
  [EMPTY]: [],
};

const PLAYLIST_NAMES: Readonly<Record<string, string>> = {
  [FAVOURITES]: 'Favourites',
  [EMPTY]: 'Empty',
};

/** The headers of every answer of the Spotify service, which the page calls from another origin. */
const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  // A wildcard does not cover Authorization, so it is named.
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
};

/** One call that plays, pauses or skips. */
export interface PlayerCall {
  readonly kind: 'play' | 'pause' | 'next' | 'previous';
  /** The device that the call names, or null when it names none. */
  readonly device: string | null;
  /** The JSON that the call sent, or null for a call with no body. */
  readonly body: unknown;
}

/** The song that plays on the canned device, and whether it plays or is paused. */
export interface CannedNowPlaying {
  /** The number of the song, such as 5 for Song 5. */
  song: number;
  playing: boolean;
  /** How far the song is, in milliseconds. Each song is 30 seconds long. It is 0 when not given. */
  progressMs?: number;
  /** Whether the album of the song has a picture. */
  picture?: boolean;
}

/** Reads a field of a value from JSON. A value that is no object has no fields. */
function fieldOf(value: unknown, name: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, name) : undefined;
}

/** The canned Spotify. Each test gets its own, from the `spotify` fixture. */
export class CannedSpotify {
  /** The kind of the account. A test sets `free` to stand for an account with no Premium. */
  product: 'premium' | 'free' = 'premium';

  /** The devices of the account. A test empties it to stand for a Spotify app that was closed. */
  devices: { id: string; name: string }[] = [{ ...THIS_MAC }];

  /**
   * The status that the songs call of every playlist answers with, such as 500, or null when it
   * answers with the songs. A test sets it to stand for a playlist that Spotify does not give.
   */
  songsStatus: number | null = null;

  /** The song that plays, or null when nothing plays. A test sets it to stand for Spotify moving on. */
  nowPlaying: CannedNowPlaying | null = null;

  /** The calls that played, paused or skipped, in order. */
  readonly playerCalls: PlayerCall[] = [];

  /** The calls to the token address, as their forms. */
  readonly tokenCalls: URLSearchParams[] = [];

  /** Every call to Spotify that has no canned reply. The fixture fails the test when there is one. */
  readonly stray: string[] = [];

  /** Answers every call to Spotify of a page, also across the loads of the page. */
  async install(page: Page): Promise<void> {
    await page.route(SPOTIFY_CALLS, (route) => this.answer(route));
  }

  /** The number of calls of one kind that played, paused or skipped. */
  count(kind: PlayerCall['kind']): number {
    return this.playerCalls.filter((call) => call.kind === kind).length;
  }

  private async answer(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }
    const address = `${url.origin}${url.pathname}`;
    if (address === ALBUM_PICTURE && request.method() === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: readFileSync(ALBUM_PICTURE_FILE),
      });
      return;
    }
    if (address === SIGN_IN_PAGE && request.method() === 'GET') {
      await this.signInPage(route, url);
      return;
    }
    if (address === TOKEN_ADDRESS && request.method() === 'POST') {
      await this.token(route, new URLSearchParams(request.postData() ?? ''));
      return;
    }
    if (url.hostname === API_HOST && url.pathname.startsWith('/v1/')) {
      if (request.headers()['authorization'] !== `Bearer ${ACCESS}`) {
        await this.json(route, 401, { error: { status: 401, message: 'Invalid access token' } });
        return;
      }
      if (await this.service(route, request.method(), url, request.postData())) {
        return;
      }
    }
    // A call that the tests do not expect is aborted, and the fixture fails the test.
    this.stray.push(`${request.method()} ${request.url()}`);
    await route.abort();
  }

  /**
   * The sign in page. The caregiver allows Symple at once: the browser goes back to the return
   * address with the code and the `state` value of the address it came with.
   */
  private async signInPage(route: Route, url: URL): Promise<void> {
    const back = url.searchParams.get('redirect_uri');
    const state = url.searchParams.get('state');
    if (back === null || state === null) {
      this.stray.push(`GET ${url.href} with no return address or no state value`);
      await route.abort();
      return;
    }
    const answer = new URL(back);
    answer.search = new URLSearchParams({ code: CANNED_CODE, state }).toString();
    await route.fulfill({ status: 302, headers: { location: answer.href } });
  }

  /** The token call: a code of the sign in page, or the refresh token, gives an access token. */
  private async token(route: Route, form: URLSearchParams): Promise<void> {
    this.tokenCalls.push(form);
    const grant = form.get('grant_type');
    const known =
      (grant === 'authorization_code' && form.get('code') === CANNED_CODE) ||
      (grant === 'refresh_token' && form.get('refresh_token') === REFRESH);
    if (!known) {
      await this.json(route, 400, { error: 'invalid_grant' });
      return;
    }
    await this.json(route, 200, {
      access_token: ACCESS,
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'user-read-private',
      ...(grant === 'authorization_code' && { refresh_token: REFRESH }),
    });
  }

  /** Answers one call of the Spotify service. It gives false for a call that has no canned reply. */
  private async service(
    route: Route,
    method: string,
    url: URL,
    postData: string | null,
  ): Promise<boolean> {
    const path = url.pathname.replace(/^\/v1/, '');
    const playlist = /^\/playlists\/([^/]+)$/.exec(path)?.[1];
    if (method === 'GET' && path === '/me') {
      await this.json(route, 200, {
        id: 'test-user',
        display_name: SPOTIFY_ACCOUNT_NAME,
        product: this.product,
      });
    } else if (method === 'GET' && path === '/me/playlists') {
      await this.json(route, 200, {
        items: Object.entries(PLAYLIST_NAMES).map(([id, name]) => ({
          id,
          name,
          items: { total: PLAYLIST_SONGS[id].length },
        })),
        next: null,
      });
    } else if (method === 'GET' && playlist !== undefined) {
      const songs = PLAYLIST_SONGS[playlist];
      if (this.songsStatus !== null) {
        await this.json(route, this.songsStatus, {
          error: { status: this.songsStatus, message: 'The playlist cannot be read.' },
        });
      } else if (songs === undefined) {
        await this.json(route, 404, { error: { status: 404, message: 'Not found.' } });
      } else {
        // The shape of 2026, with `items` and `item`, which the reference project reads.
        await this.json(route, 200, {
          id: playlist,
          name: PLAYLIST_NAMES[playlist],
          items: { items: songs.map((n) => ({ item: track(n) })), next: null, total: songs.length },
        });
      }
    } else if (method === 'GET' && path === '/me/player/devices') {
      await this.json(route, 200, {
        devices: this.devices.map((device, index) => ({
          ...device,
          type: 'Computer',
          is_active: index === 0 && this.nowPlaying !== null,
          is_restricted: false,
          volume_percent: 50,
        })),
      });
    } else if (method === 'GET' && path === '/me/player/currently-playing') {
      const now = this.nowPlaying;
      if (now === null) {
        await route.fulfill({ status: 204, headers: CORS_HEADERS });
      } else {
        await this.json(route, 200, {
          is_playing: now.playing,
          progress_ms: now.progressMs ?? 0,
          item: track(now.song, now.picture === true),
        });
      }
    } else if (path.startsWith('/me/player/')) {
      return this.player(route, method, url, path.slice('/me/player/'.length), postData);
    } else {
      return false;
    }
    return true;
  }

  /**
   * A call that plays, pauses or skips. It is recorded. A call that names no device of the
   * account gets 404 with the reason NO_ACTIVE_DEVICE, as Spotify gives when the Spotify app
   * has been closed. Otherwise the song that plays changes as on Spotify, and the answer is 204.
   */
  private async player(
    route: Route,
    method: string,
    url: URL,
    action: string,
    postData: string | null,
  ): Promise<boolean> {
    const kinds: Record<string, PlayerCall['kind'] | undefined> = {
      'PUT play': 'play',
      'PUT pause': 'pause',
      'POST next': 'next',
      'POST previous': 'previous',
    };
    const kind = kinds[`${method} ${action}`];
    if (kind === undefined) {
      return false;
    }
    const device = url.searchParams.get('device_id');
    const body: unknown = postData ? JSON.parse(postData) : null;
    this.playerCalls.push({ kind, device, body });
    if (!this.devices.some((known) => known.id === device)) {
      await this.json(route, 404, {
        error: {
          status: 404,
          message: 'Player command failed: No active device found',
          reason: 'NO_ACTIVE_DEVICE',
        },
      });
      return true;
    }
    this.change(kind, body);
    await route.fulfill({ status: 204, headers: CORS_HEADERS });
    return true;
  }

  /** Changes the song that plays as Spotify would for a call. */
  private change(kind: PlayerCall['kind'], body: unknown): void {
    const now = this.nowPlaying;
    if (kind === 'play') {
      const uri = fieldOf(fieldOf(body, 'offset'), 'uri');
      const song = typeof uri === 'string' ? Number(/^spotify:track:s-(\d+)$/.exec(uri)?.[1]) : NaN;
      if (Number.isInteger(song)) {
        this.nowPlaying = { song, playing: true };
      } else if (now !== null) {
        this.nowPlaying = { ...now, playing: true };
      }
    } else if (kind === 'pause' && now !== null) {
      this.nowPlaying = { ...now, playing: false };
    } else if (kind === 'next' && now !== null) {
      this.nowPlaying = { song: Math.min(now.song + 1, SONG_COUNT), playing: true };
    } else if (kind === 'previous' && now !== null) {
      this.nowPlaying = { song: Math.max(now.song - 1, 1), playing: true };
    }
  }

  private async json(route: Route, status: number, body: object): Promise<void> {
    await route.fulfill({ status, headers: CORS_HEADERS, json: body });
  }
}

/**
 * The `test` object of the Spotify tests. Its page stands in for Firebase, as every page does,
 * and answers every call to Spotify with the canned Spotify of the `spotify` fixture. A test that
 * made a call to Spotify with no canned reply fails after it ends.
 */
export const test = firebaseTest.extend<{ spotify: CannedSpotify }>({
  spotify: async ({ page }, use) => {
    const spotify = new CannedSpotify();
    await spotify.install(page);
    await use(spotify);
    expect(spotify.stray, 'Calls to Spotify that have no canned reply').toEqual([]);
  },
});

/** What is stored before the app starts in a Spotify test. */
export interface SpotifyStart {
  /** The settings to store, as the other tests store them. */
  stored?: StoredSettings;
  /** Whether Spotify is connected, with the refresh token of the canned Spotify. */
  connected?: boolean;
  /** The id of the playlist to store as picked. It is stored only while Spotify is connected. */
  playlist?: string | null;
}

/**
 * Opens an address of the app with stored settings and, when asked, with Spotify connected and
 * a playlist picked. The page gets the stand-in for the Web Speech API. It waits for the title.
 */
export async function openWithSpotify(
  page: Page,
  path: string,
  title: string,
  { stored = {}, connected = false, playlist = FAVOURITES }: SpotifyStart = {},
): Promise<void> {
  await standInForSpeech(page);
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.evaluate(writeStored, {
    ...forStorage(stored),
    ...(connected && { spotifyRefreshToken: REFRESH }),
    ...(connected && playlist !== null && { spotifyPlaylist: playlist }),
  });
  await page.goto(path);
  await expect(page.locator('h1')).toHaveText(title);
}

/**
 * Takes over the clock of a page and stops it a little ahead of where it is, as the scanning
 * tests do. Timers made after this run only when the test moves the clock.
 */
export async function stopClock(page: Page): Promise<void> {
  await page.clock.install();
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 2000);
}

/**
 * Waits for something while the clock of the page is stopped. Each try moves the clock by one
 * millisecond, so the app can draw what an answer of the network changed.
 */
export async function untilWithClock(page: Page, check: () => Promise<void>): Promise<void> {
  await expect(async () => {
    await page.clock.runFor(1);
    await check();
  }).toPass({ timeout: 5000 });
}
