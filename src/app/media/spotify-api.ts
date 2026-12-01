import { Injectable, inject } from '@angular/core';
import { NowPlaying, SongPlace } from './media-source';
import { SpotifyAuth } from './spotify-auth';
import { SPOTIFY_API_ADDRESS } from './spotify-config';

/**
 * The most entries of a playlist that are read, which is ten pages of 100. A person who scans
 * goes through six songs a page, so a longer list could not be used anyway, and one listing of
 * the songs makes at most ten calls.
 */
export const MOST_SONGS = 1000;

/** The most playlists of the account that the settings panel lists, which is four pages of 50. */
export const MOST_PLAYLISTS = 200;

/** The most playlists that Spotify gives in one page. */
const PLAYLIST_PAGE = 50;

/** One playlist of the account, as the settings panel lists it. */
export interface SpotifyPlaylist {
  readonly id: string;
  readonly name: string;
}

/** One song of a playlist. */
export interface SpotifySong {
  /** The id of the song. It is the id that the playlist holds, also when Spotify plays another copy of it. */
  readonly id: string;
  /** The address of the song for a play call, such as spotify:track:<id>. */
  readonly uri: string;
  readonly name: string;
  /** The names of the artists, joined with a comma, or an empty text when Spotify gives none. */
  readonly artists: string;
}

/** One Spotify app that can play, such as the Spotify app on this Mac. */
export interface SpotifyDevice {
  readonly id: string;
  readonly name: string;
  /** Whether the device is the one that plays now, or played last. */
  readonly active: boolean;
}

/**
 * Why a call to Spotify failed. `signed-out` means there is no access token, or Spotify refused
 * it. `no-device` means a call that plays, pauses or skips found no device to do it on. `refused`
 * is any other answer that is not a success, and `unreachable` is a call that got no answer.
 */
export type SpotifyFault = 'signed-out' | 'no-device' | 'refused' | 'unreachable';

/** A call to Spotify that failed, with the reason. */
export class SpotifyError extends Error {
  constructor(
    readonly fault: SpotifyFault,
    readonly status?: number,
  ) {
    super(`Spotify: ${fault}${status === undefined ? '' : ` (${status})`}`);
    this.name = 'SpotifyError';
  }
}

/** Reads a field of a value from JSON. A value that is no object has no fields. */
function fieldOf(value: unknown, name: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, name) : undefined;
}

/** A field of a value from JSON as a text, or null when it is not a text. */
function textOf(value: unknown, name: string): string | null {
  const field = fieldOf(value, name);
  return typeof field === 'string' ? field : null;
}

/** A field of a value from JSON as a list, or an empty list when it is not one. */
function listOf(value: unknown, name: string): readonly unknown[] {
  const field = fieldOf(value, name);
  return Array.isArray(field) ? field : [];
}

/**
 * The page of entries that a playlist holds. The reference project reads it from the field
 * `items`, which its notes call the new format of Spotify, and older answers hold it in `tracks`.
 * Both names are read, with `items` first.
 */
function entriesOf(playlist: unknown): unknown {
  for (const name of ['items', 'tracks']) {
    const page = fieldOf(playlist, name);
    if (Array.isArray(fieldOf(page, 'items'))) {
      return page;
    }
  }
  return undefined;
}

/**
 * Reads one song of an entry of a playlist, or null when the entry is not a song that can be
 * played: an entry with no song, a local file of the caregiver's computer, an episode of a
 * podcast, or a song that Spotify says cannot be played in the country of the account. The song
 * sits in the field `item` in the new format and in `track` in the old one, so both are read.
 */
function readSong(entry: unknown): SpotifySong | null {
  const song = fieldOf(entry, 'item') ?? fieldOf(entry, 'track');
  const name = textOf(song, 'name');
  const uri = textOf(song, 'uri');
  // Spotify can play another copy of a song than the one the playlist holds. It then names the
  // song of the playlist under `linked_from`, which is the id that the board keeps.
  const id = textOf(fieldOf(song, 'linked_from'), 'id') ?? textOf(song, 'id');
  if (
    id === null ||
    name === null ||
    uri === null ||
    fieldOf(song, 'type') !== 'track' ||
    fieldOf(song, 'is_local') === true ||
    fieldOf(entry, 'is_local') === true ||
    fieldOf(song, 'is_playable') === false
  ) {
    return null;
  }
  const artists = listOf(song, 'artists')
    .map((artist) => textOf(artist, 'name'))
    .filter((artist): artist is string => artist !== null && artist !== '')
    .join(', ');
  return { id, uri, name, artists };
}

/** Reads one playlist of the list of the account, or null when it has no id or no name. */
function readPlaylist(value: unknown): SpotifyPlaylist | null {
  const id = textOf(value, 'id');
  const name = textOf(value, 'name');
  return id !== null && name !== null ? { id, name } : null;
}

/**
 * Reads one device. A device with no id cannot be named in a call, and Spotify says that a
 * restricted device takes no calls from another app, so neither is given.
 */
function readDevice(value: unknown): SpotifyDevice | null {
  const id = textOf(value, 'id');
  const name = textOf(value, 'name');
  if (id === null || name === null || fieldOf(value, 'is_restricted') === true) {
    return null;
  }
  return { id, name, active: fieldOf(value, 'is_active') === true };
}

/**
 * How far a song is, from the time and the length that Spotify gives in milliseconds, or null
 * when either is missing or makes no sense.
 */
function readPlace(progress: unknown, length: unknown): SongPlace | null {
  if (
    typeof progress !== 'number' ||
    typeof length !== 'number' ||
    !Number.isFinite(progress) ||
    !Number.isFinite(length) ||
    progress < 0 ||
    length <= 0
  ) {
    return null;
  }
  return { position: progress / 1000, duration: length / 1000 };
}

/** The width in pixels of the smallest picture of an album that is still sharp on a cell. */
const PICTURE_WIDTH = 300;

/**
 * Picks the picture of an album that the cell Music shows: the smallest one that is at least
 * `PICTURE_WIDTH` wide, or else the widest one. Spotify gives three sizes, of 640, 300 and 64
 * pixels. Only an address of the `https` scheme is taken. It gives null when there is none.
 */
function pickPicture(images: readonly unknown[]): string | null {
  const pictures = images
    .map((image) => ({ url: textOf(image, 'url'), width: fieldOf(image, 'width') }))
    .filter(
      (image): image is { url: string; width: unknown } =>
        image.url !== null && image.url.startsWith('https://'),
    )
    .map(({ url, width }) => ({ url, width: typeof width === 'number' ? width : 0 }))
    .sort((a, b) => a.width - b.width);
  return (pictures.find((image) => image.width >= PICTURE_WIDTH) ?? pictures.at(-1))?.url ?? null;
}

/** Whether a value read from JSON is something, so a list can drop the nulls. */
function isSome<T>(value: T | null): value is T {
  return value !== null;
}

/** The JSON of an answer, or undefined when it holds none, as an answer of 204 does. */
async function jsonOf(answer: Response): Promise<unknown> {
  try {
    return await answer.json();
  } catch {
    return undefined;
  }
}

/** The address of a call that plays, pauses or skips, on a device. */
function playerAddress(action: string, device: string): string {
  return `${SPOTIFY_API_ADDRESS}/me/player/${action}?${new URLSearchParams({ device_id: device })}`;
}

/**
 * The calls that Symple makes to the Spotify service, after `spotify-api.service.ts` of the
 * reference project. It reads the playlists of the account, the songs of a playlist, the devices
 * and the song that plays, and it plays, pauses and skips. It holds no state: each call asks
 * `SpotifyAuth` for a token and calls Spotify through the global `fetch`, so the unit tests and
 * the end to end tests can answer it.
 *
 * Every method rejects with a `SpotifyError` when the call fails. A call that plays, pauses or
 * skips ends with no body when it goes well, as Spotify answers 204 or 202 then, and that is a
 * success.
 */
@Injectable({ providedIn: 'root' })
export class SpotifyApi {
  private readonly auth = inject(SpotifyAuth);

  /** The playlists of the account, those it made and those it follows, up to `MOST_PLAYLISTS`. */
  async playlists(): Promise<SpotifyPlaylist[]> {
    const playlists: SpotifyPlaylist[] = [];
    let address: string | null =
      `${SPOTIFY_API_ADDRESS}/me/playlists?${new URLSearchParams({ limit: String(PLAYLIST_PAGE) })}`;
    while (address !== null && playlists.length < MOST_PLAYLISTS) {
      const page = await this.read(address);
      playlists.push(...listOf(page, 'items').map(readPlaylist).filter(isSome));
      address = this.nextPage(page);
    }
    return playlists.slice(0, MOST_PLAYLISTS);
  }

  /**
   * The songs of a playlist, in its order, up to `MOST_SONGS` entries. The first page comes with
   * the playlist, and each next page is read from the address that Spotify gives for it.
   * Entries that are not songs that can be played are left out, and so is a second entry of the
   * same song, because each cell of the board needs an id of its own. `market=from_token` asks
   * Spotify to say which songs cannot be played in the country of the account.
   */
  async songs(playlistId: string): Promise<SpotifySong[]> {
    const songs = new Map<string, SpotifySong>();
    const query = new URLSearchParams({ market: 'from_token' });
    const playlist = await this.read(
      `${SPOTIFY_API_ADDRESS}/playlists/${encodeURIComponent(playlistId)}?${query}`,
    );
    let page = entriesOf(playlist);
    let entries = 0;
    while (page !== undefined) {
      for (const entry of listOf(page, 'items')) {
        entries += 1;
        const song = readSong(entry);
        if (song !== null && !songs.has(song.id)) {
          songs.set(song.id, song);
        }
      }
      const next = this.nextPage(page);
      page = next !== null && entries < MOST_SONGS ? await this.read(next) : undefined;
    }
    return Array.from(songs.values());
  }

  /** The devices of the account that can play, in the order that Spotify gives them. */
  async devices(): Promise<SpotifyDevice[]> {
    const answer = await this.read(`${SPOTIFY_API_ADDRESS}/me/player/devices`);
    return listOf(answer, 'devices').map(readDevice).filter(isSome);
  }

  /**
   * The song that plays or is paused on Spotify, or null when nothing plays or it is no song.
   * The same answer says how far the song is and gives the pictures of its album, so the cell
   * Music of the home screen needs no other call.
   */
  async nowPlaying(): Promise<NowPlaying | null> {
    const answer = await this.read(`${SPOTIFY_API_ADDRESS}/me/player/currently-playing`);
    const song = fieldOf(answer, 'item');
    const id = textOf(fieldOf(song, 'linked_from'), 'id') ?? textOf(song, 'id');
    if (id === null || fieldOf(song, 'type') !== 'track') {
      return null;
    }
    const place = readPlace(fieldOf(answer, 'progress_ms'), fieldOf(song, 'duration_ms'));
    const picture = pickPicture(listOf(fieldOf(song, 'album'), 'images'));
    return {
      id,
      paused: fieldOf(answer, 'is_playing') !== true,
      ...(place && { place }),
      ...(picture !== null && { picture }),
    };
  }

  /**
   * Plays a playlist on a device from one of its songs. The playlist is named as the context, so
   * Spotify plays the songs after it by itself.
   */
  async play(device: string, playlistId: string, songUri: string): Promise<void> {
    await this.command('PUT', playerAddress('play', device), {
      context_uri: `spotify:playlist:${playlistId}`,
      offset: { uri: songUri },
    });
  }

  /** Goes on with the song that is paused on a device. */
  async resume(device: string): Promise<void> {
    await this.command('PUT', playerAddress('play', device));
  }

  async pause(device: string): Promise<void> {
    await this.command('PUT', playerAddress('pause', device));
  }

  async next(device: string): Promise<void> {
    await this.command('POST', playerAddress('next', device));
  }

  async previous(device: string): Promise<void> {
    await this.command('POST', playerAddress('previous', device));
  }

  /**
   * The address of the next page of a list, or null when there is none. Only an address of the
   * Spotify service is followed, so the access token never goes anywhere else.
   */
  private nextPage(page: unknown): string | null {
    const next = textOf(page, 'next');
    return next !== null && next.startsWith(`${SPOTIFY_API_ADDRESS}/`) ? next : null;
  }

  /** Reads an address of the Spotify service and gives its JSON, or undefined for an answer with none. */
  private async read(address: string): Promise<unknown> {
    return jsonOf(await this.send('GET', address, undefined, false));
  }

  /** Sends a call that plays, pauses or skips. Its answer holds nothing that is read. */
  private async command(method: 'PUT' | 'POST', address: string, body?: object): Promise<void> {
    await this.send(method, address, body, true);
  }

  /**
   * Sends one call with the access token and gives the answer when it is a success. A call that
   * plays, pauses or skips and gets 404 found no device: Spotify answers so with the reason
   * NO_ACTIVE_DEVICE, and also when the device that the call names has gone.
   */
  private async send(
    method: 'GET' | 'PUT' | 'POST',
    address: string,
    body: object | undefined,
    onDevice: boolean,
  ): Promise<Response> {
    const token = await this.auth.token();
    if (token === null) {
      throw new SpotifyError('signed-out');
    }
    let answer: Response;
    try {
      answer = await fetch(address, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body !== undefined && { 'Content-Type': 'application/json' }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    } catch {
      throw new SpotifyError('unreachable');
    }
    if (answer.ok) {
      return answer;
    }
    if (answer.status === 401) {
      this.auth.refused(token);
      throw new SpotifyError('signed-out', 401);
    }
    const reason = textOf(fieldOf(await jsonOf(answer), 'error'), 'reason');
    if (reason === 'NO_ACTIVE_DEVICE' || (onDevice && answer.status === 404)) {
      throw new SpotifyError('no-device', answer.status);
    }
    throw new SpotifyError('refused', answer.status);
  }
}
