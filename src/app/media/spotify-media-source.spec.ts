import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MediaItem, NowPlaying } from './media-source';
import { SpotifyApi, SpotifyDevice, SpotifyError, SpotifySong } from './spotify-api';
import { SpotifyAccount, SpotifyAuth } from './spotify-auth';
import {
  DEFAULT_MUSIC_ORIGIN,
  DEVICE_FRESH_MS,
  FOLLOW_UP_MS,
  MUSIC_FROM_KEY,
  MusicFrom,
  SONGS_FRESH_MS,
  SpotifyMediaSource,
  WATCH_MS,
  pickDevice,
} from './spotify-media-source';

const THIS_MAC: SpotifyDevice = { id: 'd-mac', name: 'This Mac', active: false };
const PHONE: SpotifyDevice = { id: 'd-phone', name: 'Phone', active: true };

/** Song 1 to Song 8 of the playlist p-fav. Song 8 has no artist. */
const SONGS: SpotifySong[] = Array.from({ length: 8 }, (_, index) => ({
  id: `s-${index + 1}`,
  uri: `spotify:track:s-${index + 1}`,
  name: `Song ${index + 1}`,
  artists: index === 7 ? '' : 'Artist',
}));

/** One call that the source made to the fake service. */
type ApiCall =
  | { readonly kind: 'devices' | 'nowPlaying' }
  | { readonly kind: 'songs'; readonly playlist: string }
  | {
      readonly kind: 'play';
      readonly device: string;
      readonly playlist: string;
      readonly uri: string;
    }
  | { readonly kind: 'pause' | 'resume' | 'next' | 'previous'; readonly device: string };

/** The calls of `SpotifyApi` that the source uses. It answers as a test sets it, and records each call. */
class FakeApi {
  devicesOf: SpotifyDevice[] = [THIS_MAC];
  songsOf: Record<string, SpotifySong[]> = { 'p-fav': SONGS, 'p-empty': [] };
  now: NowPlaying | null = null;
  /** The fault that the next call that plays, pauses or skips fails with, or null when it goes well. */
  fault: SpotifyError | null = null;
  readonly calls: ApiCall[] = [];

  count(kind: ApiCall['kind']): number {
    return this.calls.filter((call) => call.kind === kind).length;
  }

  async devices(): Promise<SpotifyDevice[]> {
    this.calls.push({ kind: 'devices' });
    return this.devicesOf;
  }

  async songs(playlist: string): Promise<SpotifySong[]> {
    this.calls.push({ kind: 'songs', playlist });
    const songs = this.songsOf[playlist];
    if (songs === undefined) {
      throw new SpotifyError('refused', 404);
    }
    return songs;
  }

  async nowPlaying(): Promise<NowPlaying | null> {
    this.calls.push({ kind: 'nowPlaying' });
    return this.now;
  }

  async play(device: string, playlist: string, uri: string): Promise<void> {
    this.calls.push({ kind: 'play', device, playlist, uri });
    this.check();
  }

  async pause(device: string): Promise<void> {
    this.calls.push({ kind: 'pause', device });
    this.check();
  }

  async resume(device: string): Promise<void> {
    this.calls.push({ kind: 'resume', device });
    this.check();
  }

  async next(device: string): Promise<void> {
    this.calls.push({ kind: 'next', device });
    this.check();
  }

  async previous(device: string): Promise<void> {
    this.calls.push({ kind: 'previous', device });
    this.check();
  }

  private check(): void {
    const fault = this.fault;
    this.fault = null;
    if (fault !== null) {
      throw fault;
    }
  }
}

/** The parts of the sign in that the source reads. A test sets them. */
class FakeAuth {
  readonly connected = signal(true);
  readonly playlist = signal<string | null>('p-fav');
  account: SpotifyAccount | null = { name: 'Test User', premium: true };

  async readAccount(): Promise<SpotifyAccount | null> {
    return this.account;
  }
}

describe('SpotifyMediaSource', () => {
  let api: FakeApi;
  let auth: FakeAuth;

  function make(): SpotifyMediaSource {
    TestBed.configureTestingModule({
      providers: [
        { provide: SpotifyApi, useValue: api },
        { provide: SpotifyAuth, useValue: auth },
      ],
    });
    return TestBed.inject(SpotifyMediaSource);
  }

  /** Lets the promises of the source settle under fake timers. */
  async function settle(): Promise<void> {
    await vi.advanceTimersByTimeAsync(0);
  }

  /** The songs of a list, by label. */
  const labels = (items: readonly MediaItem[]) => items.map((item) => item.label);

  beforeEach(() => {
    vi.useFakeTimers();
    api = new FakeApi();
    auth = new FakeAuth();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('lists the songs of the picked playlist, with the artists as the detail', async () => {
    const source = make();
    const items = await source.list('music');
    expect(labels(items)).toEqual(SONGS.map((song) => song.name));
    expect(items[1]).toEqual({ id: 's-2', label: 'Song 2', detail: 'Artist' });
    // A song with no artist has no detail, so its cell is named by its title alone.
    expect(items[7]).toEqual({ id: 's-8', label: 'Song 8' });
  });

  it('lists nothing, and asks Spotify nothing, when Spotify is not connected or no playlist is picked', async () => {
    const source = make();
    auth.connected.set(false);
    expect(await source.list('music')).toEqual([]);
    auth.connected.set(true);
    auth.playlist.set(null);
    expect(await source.list('music')).toEqual([]);
    expect(api.calls).toEqual([]);
  });

  it('lists nothing for a free account, an account that cannot be read, and for photos and video', async () => {
    const source = make();
    auth.account = { name: 'Test User', premium: false };
    expect(await source.list('music')).toEqual([]);
    auth.account = null;
    expect(await source.list('music')).toEqual([]);
    auth.account = { name: 'Test User', premium: true };
    expect(await source.list('photos')).toEqual([]);
    expect(await source.list('video')).toEqual([]);
  });

  it('lists nothing with no device, with an empty playlist, and when the songs cannot be read', async () => {
    const source = make();
    api.devicesOf = [];
    expect(await source.list('music')).toEqual([]);
    expect(source.device()).toBeNull();

    api.devicesOf = [THIS_MAC];
    vi.advanceTimersByTime(DEVICE_FRESH_MS);
    auth.playlist.set('p-empty');
    expect(await source.list('music')).toEqual([]);

    auth.playlist.set('p-gone');
    await expect(source.list('music')).resolves.toEqual([]);
  });

  it(`shares one read of the devices for ${DEVICE_FRESH_MS} ms and one read of the songs for ${SONGS_FRESH_MS} ms`, async () => {
    const source = make();
    await Promise.all([source.list('music'), source.list('music')]);
    await source.list('music');
    expect(api.count('devices')).toBe(1);
    expect(api.count('songs')).toBe(1);

    vi.advanceTimersByTime(DEVICE_FRESH_MS);
    await source.list('music');
    expect(api.count('devices')).toBe(2);
    expect(api.count('songs')).toBe(1);

    vi.advanceTimersByTime(SONGS_FRESH_MS);
    await source.list('music');
    expect(api.count('songs')).toBe(2);

    // Another playlist is read at once.
    auth.playlist.set('p-empty');
    await source.list('music');
    expect(api.calls.at(-1)).toEqual({ kind: 'songs', playlist: 'p-empty' });
  });

  it('F3a: says what the last read of the songs of the picked playlist found', async () => {
    const source = make();
    expect(source.songsFound()).toBeNull();
    await source.list('music');
    expect(source.songsFound()).toBe('songs');

    auth.playlist.set('p-empty');
    await source.list('music');
    expect(source.songsFound()).toBe('none');

    // A playlist whose songs call fails, here with 404.
    auth.playlist.set('p-gone');
    await source.list('music');
    expect(source.songsFound()).toBe('failed');
  });

  it('F3b: what the songs read found follows a change of playlist, a disconnect and a sign out', async () => {
    const source = make();
    auth.playlist.set('p-empty');
    await source.list('music');
    expect(source.songsFound()).toBe('none');

    // Another playlist has not been read yet, so nothing is known of it.
    auth.playlist.set('p-fav');
    expect(source.songsFound()).toBeNull();
    auth.playlist.set('p-empty');
    expect(source.songsFound()).toBe('none');

    // Disconnect Spotify and a sign out of Symple remove the sign in and the playlist.
    auth.connected.set(false);
    expect(source.songsFound()).toBeNull();
    auth.connected.set(true);
    auth.playlist.set(null);
    expect(source.songsFound()).toBeNull();
  });

  it(`F3c: the check of the panel shares a read that found songs for ${SONGS_FRESH_MS} ms, and reads a playlist with no songs again at once`, async () => {
    const source = make();
    await source.checkSongs();
    expect(source.songsFound()).toBe('songs');
    await source.checkSongs();
    await source.list('music');
    expect(api.count('songs')).toBe(1);

    auth.playlist.set('p-empty');
    await source.checkSongs();
    expect(source.songsFound()).toBe('none');
    expect(api.count('songs')).toBe(2);

    // The caregiver adds songs to the playlist in Spotify and opens the Music category again.
    api.songsOf['p-empty'] = SONGS.slice(0, 2);
    await source.checkSongs();
    expect(source.songsFound()).toBe('songs');
    expect(api.count('songs')).toBe(3);
    expect(labels(await source.list('music'))).toEqual(['Song 1', 'Song 2']);
    expect(api.count('songs')).toBe(3);

    // A read that failed is not kept, so the next check reads again.
    auth.playlist.set('p-gone');
    await source.checkSongs();
    expect(source.songsFound()).toBe('failed');
    await source.checkSongs();
    expect(api.count('songs')).toBe(5);

    // With no sign in or no playlist the check asks Spotify nothing.
    const before = api.calls.length;
    auth.playlist.set(null);
    await source.checkSongs();
    auth.playlist.set('p-fav');
    auth.connected.set(false);
    await source.checkSongs();
    expect(api.calls).toHaveLength(before);
  });

  it('notices within a few seconds that the device has gone', async () => {
    const source = make();
    expect(await source.list('music')).toHaveLength(8);
    api.devicesOf = [];
    vi.advanceTimersByTime(DEVICE_FRESH_MS);
    expect(await source.list('music')).toEqual([]);
  });

  it('plays on the active device, or else on the first one', () => {
    expect(pickDevice([THIS_MAC, PHONE])).toEqual(PHONE);
    expect(pickDevice([THIS_MAC, { ...PHONE, active: false }])).toEqual(THIS_MAC);
    expect(pickDevice([])).toBeNull();
  });

  it('a pick plays the playlist from the song on the device, marks it, and asks Spotify again a moment later', async () => {
    const source = make();
    const items = await source.list('music');
    await source.play(items, 1);

    expect(api.calls.at(-1)).toEqual({
      kind: 'play',
      device: 'd-mac',
      playlist: 'p-fav',
      uri: 'spotify:track:s-2',
    });
    expect(source.playing()).toEqual({ id: 's-2', paused: false });

    api.now = { id: 's-3', paused: false };
    vi.advanceTimersByTime(FOLLOW_UP_MS - 1);
    expect(api.count('nowPlaying')).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(api.count('nowPlaying')).toBe(1);
    expect(source.playing()).toEqual({ id: 's-3', paused: false });
  });

  it('pause and resume mark the song, and next and previous ask Spotify which song plays', async () => {
    const source = make();
    const items = await source.list('music');
    await source.play(items, 1);
    await source.pause();
    expect(source.playing()).toEqual({ id: 's-2', paused: true });
    await source.resume();
    expect(source.playing()).toEqual({ id: 's-2', paused: false });

    api.now = { id: 's-3', paused: false };
    await source.next();
    await vi.advanceTimersByTimeAsync(FOLLOW_UP_MS);
    expect(source.playing()).toEqual({ id: 's-3', paused: false });

    api.now = { id: 's-2', paused: false };
    await source.previous();
    await vi.advanceTimersByTimeAsync(FOLLOW_UP_MS);
    expect(source.playing()).toEqual({ id: 's-2', paused: false });

    expect(api.calls.filter((call) => call.kind !== 'nowPlaying').map((call) => call.kind)).toEqual(
      ['songs', 'devices', 'play', 'pause', 'resume', 'next', 'previous'],
    );
  });

  it('rejects a pick when the device has gone, and then lists nothing until a device is found', async () => {
    const source = make();
    const items = await source.list('music');
    api.devicesOf = [];
    api.fault = new SpotifyError('no-device', 404);

    await expect(source.play(items, 1)).rejects.toBeInstanceOf(SpotifyError);
    expect(source.device()).toBeNull();
    expect(await source.list('music')).toEqual([]);

    api.devicesOf = [THIS_MAC];
    vi.advanceTimersByTime(DEVICE_FRESH_MS);
    expect(await source.list('music')).toHaveLength(8);
  });

  it('rejects each call when the device list is empty, and when the sign in has gone', async () => {
    const source = make();
    const items = await source.list('music');
    api.fault = new SpotifyError('signed-out', 401);
    await expect(source.next()).rejects.toBeInstanceOf(SpotifyError);

    api.devicesOf = [];
    vi.advanceTimersByTime(DEVICE_FRESH_MS);
    await expect(source.play(items, 0)).rejects.toBeInstanceOf(SpotifyError);
    await expect(source.pause()).rejects.toBeInstanceOf(SpotifyError);
    await expect(source.resume()).rejects.toBeInstanceOf(SpotifyError);
    await expect(source.previous()).rejects.toBeInstanceOf(SpotifyError);
    // With no device, no call that plays, pauses or skips was sent.
    expect(api.calls.filter((call) => 'device' in call)).toHaveLength(1);
  });

  it('rejects a pick of a song that is not in the last list', async () => {
    const source = make();
    await expect(source.play([{ id: 's-2', label: 'Song 2' }], 0)).rejects.toThrow();
    expect(api.count('play')).toBe(0);
  });

  it(`the watch asks which song plays at once and every ${WATCH_MS} ms, until it is stopped`, async () => {
    const source = make();
    api.now = { id: 's-5', paused: false };
    const stop = source.watch();
    await settle();
    expect(source.playing()).toEqual({ id: 's-5', paused: false });

    api.now = { id: 's-6', paused: true };
    await vi.advanceTimersByTimeAsync(WATCH_MS);
    expect(source.playing()).toEqual({ id: 's-6', paused: true });
    expect(api.count('nowPlaying')).toBe(2);

    stop();
    await vi.advanceTimersByTimeAsync(WATCH_MS * 3);
    expect(api.count('nowPlaying')).toBe(2);
  });

  it('drops an answer of the watch that was asked for before a pick', async () => {
    const source = make();
    const items = await source.list('music');
    let answer: (now: NowPlaying | null) => void = () => undefined;
    vi.spyOn(api, 'nowPlaying').mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const stop = source.watch();
    await source.play(items, 1);
    answer({ id: 's-7', paused: false });
    await settle();
    expect(source.playing()).toEqual({ id: 's-2', paused: false });
    stop();
  });

  it('an older answer of the watch does not undo a newer one, in either order', async () => {
    const source = make();
    const answers: ((now: NowPlaying | null) => void)[] = [];
    vi.spyOn(api, 'nowPlaying').mockImplementation(
      () => new Promise((resolve) => answers.push(resolve)),
    );
    const stop = source.watch();
    await vi.advanceTimersByTimeAsync(WATCH_MS);
    expect(answers).toHaveLength(2);

    // The first question is answered first, and the second answer is still taken.
    answers[0](null);
    await settle();
    answers[1]({ id: 's-5', paused: false });
    await settle();
    expect(source.playing()).toEqual({ id: 's-5', paused: false });

    // The fourth question is answered before the third, and the third answer is dropped.
    await vi.advanceTimersByTimeAsync(WATCH_MS * 2);
    expect(answers).toHaveLength(4);
    answers[3]({ id: 's-6', paused: false });
    await settle();
    answers[2]({ id: 's-1', paused: false });
    await settle();
    expect(source.playing()).toEqual({ id: 's-6', paused: false });
    stop();
  });

  it('Check again asks for the devices at once and shows the device found', async () => {
    const source = make();
    expect(source.device()).toBeUndefined();
    api.devicesOf = [];
    expect(await source.checkDevice()).toBeNull();
    expect(source.device()).toBeNull();
    api.devicesOf = [THIS_MAC];
    expect(await source.checkDevice()).toEqual(THIS_MAC);
    expect(source.device()).toEqual(THIS_MAC);
    expect(api.count('devices')).toBe(2);
  });

  it('a device that cannot be read counts as none', async () => {
    const source = make();
    vi.spyOn(api, 'devices').mockRejectedValueOnce(new SpotifyError('unreachable'));
    expect(await source.checkDevice()).toBeNull();
    expect(await source.list('music')).toEqual([]);
  });

  it('does nothing while Symple speaks, because Spotify keeps playing', async () => {
    const source = make();
    const items = await source.list('music');
    await source.play(items, 1);
    const before = api.calls.length;
    source.quiet();
    expect(api.calls).toHaveLength(before);
    expect(source.playing()).toEqual({ id: 's-2', paused: false });
  });
});

describe('MusicFrom', () => {
  afterEach(() => localStorage.clear());

  it('says This Mac until the caregiver sets it, and keeps a change on the device', () => {
    const music = TestBed.inject(MusicFrom);
    expect(music.value()).toBe(DEFAULT_MUSIC_ORIGIN);
    expect(DEFAULT_MUSIC_ORIGIN).toBe('this-mac');
    music.set('spotify');
    expect(music.value()).toBe('spotify');
    expect(localStorage.getItem(MUSIC_FROM_KEY)).toBe('spotify');
  });

  it('reads the stored value, and takes the default for a value it does not know', () => {
    localStorage.setItem(MUSIC_FROM_KEY, 'spotify');
    expect(TestBed.inject(MusicFrom).value()).toBe('spotify');
    TestBed.resetTestingModule();
    localStorage.setItem(MUSIC_FROM_KEY, 'apple-music');
    expect(TestBed.inject(MusicFrom).value()).toBe('this-mac');
  });
});
