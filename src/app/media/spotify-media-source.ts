import { Injectable, computed, inject, signal } from '@angular/core';
import { LocalStore } from '../storage/local-store';
import { MediaItem, MediaKind, MediaSource, NowPlaying } from './media-source';
import { SpotifyApi, SpotifyDevice, SpotifyError, SpotifySong } from './spotify-api';
import { SpotifyAuth } from './spotify-auth';

/**
 * A device that Spotify named stays the one to play on for this long, in milliseconds, before it
 * is asked for again. The home screen and the guard of the Music board list the songs within a
 * moment of each other, and they then share one call. It is short, so a Spotify app that has
 * been closed is noticed within a few seconds.
 */
export const DEVICE_FRESH_MS = 3000;

/**
 * The songs of a playlist are kept for this long, in milliseconds, before they are read again.
 * A long playlist takes up to ten calls, and the songs of a playlist change seldom.
 */
export const SONGS_FRESH_MS = 60_000;

/** While the Music board is on show, Spotify is asked this often which song plays, in milliseconds. */
export const WATCH_MS = 5000;

/**
 * After a call that changes the song, Spotify is asked which song plays after this long, in
 * milliseconds. Spotify can still name the song from before when it is asked at once.
 */
export const FOLLOW_UP_MS = 1000;

/** The local storage key of the setting Music from of the Mac app. It stays on the device and is never synced. */
export const MUSIC_FROM_KEY = 'symple.musicSource';

/** The values of the setting Music from: the Music folder of this Mac, or Spotify. */
export const MUSIC_ORIGINS = ['this-mac', 'spotify'] as const;
export type MusicOrigin = (typeof MUSIC_ORIGINS)[number];

/** The value of Music from until the caregiver sets it. */
export const DEFAULT_MUSIC_ORIGIN: MusicOrigin = 'this-mac';

function isMusicOrigin(value: unknown): value is MusicOrigin {
  return MUSIC_ORIGINS.some((origin) => origin === value);
}

/**
 * The setting Music from of the Mac app, which says whether the music comes from the folders of
 * the Mac or from Spotify. The web app has no such setting and always uses Spotify. The setting
 * is kept on the device only, and a change takes effect at once, with no reload.
 */
@Injectable({ providedIn: 'root' })
export class MusicFrom {
  private readonly store = inject(LocalStore);

  private readonly chosen = signal<MusicOrigin>(this.stored());

  /** Where the music of the Mac app comes from now. */
  readonly value = this.chosen.asReadonly();

  set(origin: MusicOrigin): void {
    this.store.write(MUSIC_FROM_KEY, origin);
    this.chosen.set(origin);
  }

  /** The stored value, or the default when none is stored or it cannot be read. */
  private stored(): MusicOrigin {
    const text = this.store.read(MUSIC_FROM_KEY);
    return isMusicOrigin(text) ? text : DEFAULT_MUSIC_ORIGIN;
  }
}

/** A read of the devices, and the time it started, so callers within `DEVICE_FRESH_MS` share it. */
interface DeviceRead {
  readonly at: number;
  readonly answer: Promise<SpotifyDevice | null>;
}

/** A read of the songs of a playlist, and the time it started. */
interface SongsRead {
  readonly playlist: string;
  readonly at: number;
  readonly answer: Promise<SpotifySong[]>;
}

/**
 * What the last read of the songs of a playlist found: songs that can be played, no such songs,
 * or a fault, so the songs could not be read.
 */
export type SongsFound = 'songs' | 'none' | 'failed';

/** What a read of the songs of a playlist found, and the playlist it read. */
interface SongsSeen {
  readonly playlist: string;
  readonly found: SongsFound;
}

/**
 * Picks the device that Symple plays on, as the reference project does: the one that is active,
 * or else the first of the list. It gives null for an empty list.
 */
export function pickDevice(devices: readonly SpotifyDevice[]): SpotifyDevice | null {
  return devices.find((device) => device.active) ?? devices.at(0) ?? null;
}

/**
 * The music source of the web app, and of the Mac app when Music from says Spotify. It does not
 * play sound in the page. It tells a Spotify app that is open on some device of the account,
 * such as the Spotify app on this Mac, which song of the picked playlist to play.
 *
 * Music is ready when the caregiver is signed in to Spotify, the account has Premium, a playlist
 * with at least one song is picked, and a device is found. `list` gives the songs only when all
 * four hold. The devices are asked for at most every `DEVICE_FRESH_MS`, and the songs of the
 * playlist at most every `SONGS_FRESH_MS`, so the many listings of the home screen and the board
 * guard cost few calls. The source keeps what the last read of the songs found, so the settings
 * panel can say when the playlist has no songs that can be played or cannot be read.
 *
 * A call that plays, pauses or skips rejects when it fails, so the player opens the home screen.
 * When it failed because the device has gone, the source then knows of no device, and `list`
 * gives nothing until a device is found again. Such a call fails only for a fault of Spotify, of
 * the sign in or of the device. A song that Spotify cannot play is no such fault: `list` leaves
 * out the songs that cannot be played, and Spotify skips one by itself.
 */
@Injectable({ providedIn: 'root' })
export class SpotifyMediaSource implements MediaSource {
  private readonly api = inject(SpotifyApi);
  private readonly auth = inject(SpotifyAuth);

  private readonly current = signal<NowPlaying | null>(null);
  readonly playing = this.current.asReadonly();

  private readonly found = signal<SpotifyDevice | null | undefined>(undefined);

  /**
   * The device that Symple plays on, as the last check found it: undefined before the first
   * check, and null when no device was found. The settings panel shows it.
   */
  readonly device = this.found.asReadonly();

  private readonly seen = signal<SongsSeen | null>(null);

  /**
   * What the last read of the songs of the picked playlist found, so the settings panel can say
   * why Music is hidden. It is null while Spotify is not connected, while no playlist is picked,
   * and until the playlist now picked has been read, so a change of playlist, Disconnect Spotify
   * and a sign out of Symple each take it away at once.
   */
  readonly songsFound = computed<SongsFound | null>(() => {
    const seen = this.seen();
    const playlist = this.auth.playlist();
    return seen !== null && this.auth.connected() && playlist === seen.playlist ? seen.found : null;
  });

  private deviceRead: DeviceRead | null = null;
  private songsRead: SongsRead | null = null;

  /** The playlist of the last list, which a pick on one of its songs plays. */
  private context: string | null = null;

  /** The address of each song of the last list, by its id, for the play call. */
  private uris = new Map<string, string>();

  /**
   * Counts the calls of Symple that changed the song that plays. An answer of Spotify that was
   * asked for before such a call is older than the call, so it is dropped.
   */
  private changes = 0;

  /** Counts the questions to Spotify of which song plays, so each one has a number. */
  private asked = 0;

  /**
   * The number of the newest question whose answer is in use. An answer to an older question
   * that comes later is dropped, because the newer answer says more.
   */
  private answered = 0;

  /** The timer of the question that follows a call that changed the song. */
  private followUpTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * The songs of the picked playlist, when music is ready, and an empty list otherwise. Only
   * music comes from Spotify. It never rejects.
   */
  async list(kind: MediaKind): Promise<readonly MediaItem[]> {
    const playlist = this.auth.playlist();
    if (kind !== 'music' || !this.auth.connected() || playlist === null) {
      return [];
    }
    try {
      const account = await this.auth.readAccount();
      if (account?.premium !== true) {
        return [];
      }
      const [songs, device] = await Promise.all([this.songsOf(playlist), this.findDevice()]);
      if (device === null) {
        return [];
      }
      this.context = playlist;
      this.uris = new Map(songs.map((song) => [song.id, song.uri]));
      return songs.map(({ id, name, artists }) => ({
        id,
        label: name,
        ...(artists !== '' && { detail: artists }),
      }));
    } catch {
      return [];
    }
  }

  /**
   * Plays the playlist of the list from a song, on the device. Spotify plays the songs after it by
   * itself. The song is marked as playing at once, and Spotify is asked again a moment later.
   */
  async play(items: readonly MediaItem[], index: number): Promise<void> {
    const song = items.at(index);
    const uri = song && this.uris.get(song.id);
    const playlist = this.context;
    if (song === undefined || uri === undefined || playlist === null) {
      throw new Error('The song is not in the playlist of the list.');
    }
    await this.onDevice((device) => this.api.play(device, playlist, uri));
    this.mark({ id: song.id, paused: false });
    this.followUp();
  }

  async pause(): Promise<void> {
    await this.onDevice((device) => this.api.pause(device));
    this.markPaused(true);
  }

  async resume(): Promise<void> {
    await this.onDevice((device) => this.api.resume(device));
    this.markPaused(false);
  }

  /** Plays the next song of the playlist. Spotify knows which it is, so it is asked a moment later. */
  async next(): Promise<void> {
    await this.onDevice((device) => this.api.next(device));
    this.followUp();
  }

  /** Plays the song before, or the start of this one, as Spotify decides. */
  async previous(): Promise<void> {
    await this.onDevice((device) => this.api.previous(device));
    this.followUp();
  }

  /**
   * Asks Spotify which song plays at once and then every `WATCH_MS`, so a song that Spotify moved
   * on to by itself is marked. The answer also says how far the song is and gives a picture of
   * its album, which the cell Music of the home screen shows. It returns the call that stops the
   * timer.
   */
  watch(): () => void {
    void this.askWhatPlays();
    const timer = setInterval(() => void this.askWhatPlays(), WATCH_MS);
    return () => clearInterval(timer);
  }

  /**
   * Does nothing. A pause through the Spotify service takes too long to be of use for the length
   * of a phrase, so Spotify keeps playing while Symple speaks.
   */
  quiet(): void {
    // Requirement 19 of feature 14: Spotify keeps playing in both apps.
  }

  /**
   * Asks Spotify for the devices again now, whatever the last answer was, and gives the device
   * that Symple would play on. The settings panel calls this when the Music category opens and
   * when Check again is pressed. It never rejects.
   */
  checkDevice(): Promise<SpotifyDevice | null> {
    return this.findDevice(true);
  }

  /**
   * Reads the songs of the picked playlist, so `songsFound` says what it holds. The settings panel
   * calls this when the Music category opens and when a playlist is picked. A read that found
   * songs within `SONGS_FRESH_MS`, or one that is under way, is shared, so the panel makes no
   * extra call. A read that found no songs is made again, so songs that the caregiver has just
   * added to the playlist in Spotify are seen at once. A read that failed is not kept, so it is
   * made again too. With no sign in or no playlist it asks Spotify nothing. It never rejects.
   */
  async checkSongs(): Promise<void> {
    const playlist = this.auth.playlist();
    if (!this.auth.connected() || playlist === null) {
      return;
    }
    const seen = this.seen();
    const again = seen?.playlist === playlist && seen.found === 'none';
    await this.songsOf(playlist, again).catch(() => undefined);
  }

  /**
   * The device to play on. A read that started within `DEVICE_FRESH_MS` is shared, unless a fresh
   * one is asked for. A read that fails counts as no device. It never rejects.
   */
  private findDevice(fresh = false): Promise<SpotifyDevice | null> {
    const now = Date.now();
    const last = this.deviceRead;
    if (!fresh && last !== null && now - last.at < DEVICE_FRESH_MS) {
      return last.answer;
    }
    const answer = this.api.devices().then(pickDevice, () => null);
    const read = { at: now, answer };
    this.deviceRead = read;
    void answer.then((device) => {
      // An answer that a later read has overtaken says nothing new.
      if (this.deviceRead === read) {
        this.found.set(device);
      }
    });
    return answer;
  }

  /** Notes that the device has gone, so the next listings give nothing until a new read finds one. */
  private loseDevice(): void {
    this.deviceRead = { at: Date.now(), answer: Promise.resolve(null) };
    this.found.set(null);
  }

  /**
   * The songs of a playlist. A read of the same playlist that started within `SONGS_FRESH_MS` is
   * shared, unless a fresh one is asked for. A read that fails is not kept, so the next listing
   * tries again. What the read found is noted for `songsFound` when no later read has started.
   */
  private songsOf(playlist: string, fresh = false): Promise<SpotifySong[]> {
    const now = Date.now();
    const last = this.songsRead;
    if (!fresh && last !== null && last.playlist === playlist && now - last.at < SONGS_FRESH_MS) {
      return last.answer;
    }
    const answer = this.api.songs(playlist);
    const read = { playlist, at: now, answer };
    this.songsRead = read;
    // Until the new read ends, what an older read found is not said.
    this.seen.set(null);
    void answer.then(
      (songs) => {
        if (this.songsRead === read) {
          this.seen.set({ playlist, found: songs.length > 0 ? 'songs' : 'none' });
        }
      },
      () => {
        if (this.songsRead === read) {
          this.songsRead = null;
          this.seen.set({ playlist, found: 'failed' });
        }
      },
    );
    return answer;
  }

  /**
   * Runs a call that plays, pauses or skips on the device. With no device it rejects, and so it
   * does when the call fails. A call that failed because the device has gone also drops the
   * device.
   */
  private async onDevice(act: (device: string) => Promise<void>): Promise<void> {
    const device = await this.findDevice();
    if (device === null) {
      throw new SpotifyError('no-device');
    }
    try {
      await act(device.id);
    } catch (error) {
      if (error instanceof SpotifyError && error.fault === 'no-device') {
        this.loseDevice();
      }
      throw error;
    }
  }

  /**
   * Asks Spotify which song plays. An answer is dropped when Symple changed the song after the
   * question, or when the answer to a newer question is already in use. A fault changes nothing.
   */
  private async askWhatPlays(): Promise<void> {
    const changes = this.changes;
    const question = ++this.asked;
    let now: NowPlaying | null;
    try {
      now = await this.api.nowPlaying();
    } catch {
      return;
    }
    if (changes === this.changes && question > this.answered) {
      this.answered = question;
      this.current.set(now);
    }
  }

  /** Asks Spotify which song plays a moment after a call that changed it. */
  private followUp(): void {
    clearTimeout(this.followUpTimer);
    this.followUpTimer = setTimeout(() => void this.askWhatPlays(), FOLLOW_UP_MS);
  }

  /** Marks the song that a call of Symple has just changed. */
  private mark(now: NowPlaying): void {
    this.changes += 1;
    this.current.set(now);
  }

  private markPaused(paused: boolean): void {
    const now = this.current();
    if (now !== null) {
      this.mark({ ...now, paused });
    }
  }
}
