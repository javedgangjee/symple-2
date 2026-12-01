import { TestBed } from '@angular/core/testing';
import { FolderMediaSource, SONG_ELEMENT, SongElement, isMacApp } from './folder-media-source';
import { MediaItem } from './media-source';

/**
 * An audio element that makes no sound. A play starts at once, or fails as a file that has gone
 * or a file that cannot be decoded fails, and a test ends the song or makes it fail part way.
 */
class FakeSong extends EventTarget implements SongElement {
  src = '';
  paused = true;
  currentTime = 0;
  duration = Number.NaN;
  /** The address of each play that started, in order. */
  readonly plays: string[] = [];
  /** The addresses whose play fails with no event, as a file that has gone can. */
  readonly gone = new Set<string>();
  /**
   * The addresses that cannot be decoded, such as an Apple Lossless song in the Mac app. As in
   * Chromium, a moment after the play the element fires `error`, and then the play rejects.
   */
  readonly broken = new Set<string>();

  async play(): Promise<void> {
    if (this.gone.has(this.src)) {
      this.paused = true;
      throw new DOMException('No supported source was found.', 'NotSupportedError');
    }
    if (this.broken.has(this.src)) {
      this.paused = true;
      await new Promise((resolve) => setTimeout(resolve, 0));
      this.dispatchEvent(new Event('error'));
      throw new DOMException(
        'Failed to load because no supported source was found.',
        'NotSupportedError',
      );
    }
    this.plays.push(this.src);
    this.paused = false;
  }

  pause(): void {
    this.paused = true;
  }

  /** Ends the song that plays, as the browser does. */
  end(): void {
    this.paused = true;
    this.dispatchEvent(new Event('ended'));
  }

  /** Makes the song that plays fail part way, as a file that is damaged further in does. */
  fail(): void {
    this.paused = true;
    this.dispatchEvent(new Event('error'));
  }
}

/** A song of the made-up Music folder, as the Mac app lists it. */
function song(number: number): MediaItem & { url: string } {
  return {
    id: `Song ${number}.m4a`,
    label: `Song ${number}`,
    url: `app://symple/media/music/file/Song%20${number}.m4a`,
  };
}

const SONGS = [1, 2, 3].map(song);

/** Lets the promises that are under way settle. */
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('FolderMediaSource', () => {
  let audio: FakeSong;
  let source: FolderMediaSource;

  beforeEach(() => {
    audio = new FakeSong();
    TestBed.configureTestingModule({ providers: [{ provide: SONG_ELEMENT, useValue: audio }] });
    source = TestBed.inject(FolderMediaSource);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('the app is the Mac app when its address starts with app://symple/', () => {
    expect(isMacApp('app://symple/board/music')).toBe(true);
    expect(isMacApp('https://symple-aac.com/')).toBe(false);
    expect(isMacApp('http://127.0.0.1:4200/app://symple/')).toBe(false);
  });

  it('a list is fetched from the address of its kind and keeps only the items', async () => {
    const fetch = vi.spyOn(window, 'fetch').mockResolvedValue(
      Response.json([
        {
          id: 'Abbey Road/01 Come Together.m4a',
          label: '01 Come Together',
          detail: 'Abbey Road',
          url: 'app://symple/media/music/file/a',
        },
        { id: 'Loose.mp3', label: 'Loose', url: 'app://symple/media/music/file/b' },
        { id: 7, label: 'Not an item', url: 'c' },
        'not an item',
      ]),
    );
    expect(await source.list('music')).toEqual([
      {
        id: 'Abbey Road/01 Come Together.m4a',
        label: '01 Come Together',
        detail: 'Abbey Road',
        url: 'app://symple/media/music/file/a',
      },
      { id: 'Loose.mp3', label: 'Loose', url: 'app://symple/media/music/file/b' },
    ]);
    expect(fetch).toHaveBeenCalledWith('/media/music/list', { cache: 'no-store' });
  });

  it('a list that fails, that is refused or that is not a list is empty', async () => {
    const fetch = vi.spyOn(window, 'fetch');
    fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await source.list('photos')).toEqual([]);
    fetch.mockResolvedValueOnce(new Response('Not found', { status: 404 }));
    expect(await source.list('photos')).toEqual([]);
    fetch.mockResolvedValueOnce(Response.json({ items: [] }));
    expect(await source.list('photos')).toEqual([]);
    fetch.mockResolvedValueOnce(new Response('not JSON'));
    expect(await source.list('video')).toEqual([]);
  });

  it('a pick plays the file of the song, and the song is the one that plays', async () => {
    await source.play(SONGS, 1);
    expect(audio.plays).toEqual([song(2).url]);
    expect(source.playing()).toEqual({ id: song(2).id, paused: false });
  });

  it('the next song of the list follows when a song ends, and the music stops after the last', async () => {
    await source.play(SONGS, 1);
    audio.end();
    await settle();
    expect(audio.plays).toEqual([song(2).url, song(3).url]);
    expect(source.playing()).toEqual({ id: song(3).id, paused: false });
    audio.end();
    await settle();
    expect(audio.plays).toHaveLength(2);
    expect(source.playing()).toEqual({ id: song(3).id, paused: true });
  });

  it('next on the last song and previous on the first do nothing', async () => {
    await source.play(SONGS, 2);
    await source.next();
    await source.play(SONGS, 0);
    await source.previous();
    expect(audio.plays).toEqual([song(3).url, song(1).url]);
    await source.next();
    await source.previous();
    expect(audio.plays).toEqual([song(3).url, song(1).url, song(2).url, song(1).url]);
  });

  it('pause and resume pause the song and go on with it', async () => {
    await source.play(SONGS, 0);
    await source.pause();
    expect(audio.paused).toBe(true);
    expect(source.playing()).toEqual({ id: song(1).id, paused: true });
    await source.resume();
    expect(audio.paused).toBe(false);
    expect(source.playing()).toEqual({ id: song(1).id, paused: false });
  });

  // F2a to F2e of check A7 cover finding 2 of review.md: a song that cannot be played is no
  // fault of the source, so it never sends the user home.

  it('F2a: a pick on a song that cannot be decoded plays the next song and does not reject', async () => {
    audio.broken.add(song(2).url);
    await expect(source.play(SONGS, 1)).resolves.toBeUndefined();
    await settle();
    expect(audio.plays).toEqual([song(3).url]);
    expect(source.playing()).toEqual({ id: song(3).id, paused: false });
    // The list is kept, so Previous song goes on from Song 3.
    await source.previous();
    await settle();
    expect(source.playing()).toEqual({ id: song(1).id, paused: false });
  });

  it('F2b: a pick on a song whose file has gone plays the next song and does not reject', async () => {
    audio.gone.add(song(2).url);
    await expect(source.play(SONGS, 1)).resolves.toBeUndefined();
    expect(audio.plays).toEqual([song(3).url]);
    expect(source.playing()).toEqual({ id: song(3).id, paused: false });
  });

  it('F2c: when no later song can be played the music stops and no song is marked', async () => {
    audio.broken.add(song(2).url);
    audio.gone.add(song(3).url);
    await expect(source.play(SONGS, 1)).resolves.toBeUndefined();
    await settle();
    expect(audio.plays).toEqual([]);
    expect(audio.paused).toBe(true);
    expect(source.playing()).toBeNull();
  });

  it('F2d: a song that fails part way is followed by the next song', async () => {
    await source.play(SONGS, 0);
    audio.fail();
    await settle();
    expect(audio.plays).toEqual([song(1).url, song(2).url]);
    expect(source.playing()).toEqual({ id: song(2).id, paused: false });
  });

  it('F2e: a song that could not be played is left out of the later lists', async () => {
    vi.spyOn(window, 'fetch').mockImplementation(async () => Response.json(SONGS));
    audio.broken.add(song(2).url);
    await source.play(SONGS, 1);
    await settle();
    expect(await source.list('music')).toEqual([song(1), song(3)]);
  });

  it('a phrase pauses the song for its length and it goes on after', async () => {
    await source.play(SONGS, 0);
    source.quiet(true);
    expect(audio.paused).toBe(true);
    // The board shows no change for the length of a phrase.
    expect(source.playing()).toEqual({ id: song(1).id, paused: false });
    source.quiet(false);
    expect(audio.paused).toBe(false);
    expect(audio.plays).toEqual([song(1).url, song(1).url]);
  });

  it('a song that the user paused stays paused after a phrase', async () => {
    await source.play(SONGS, 0);
    await source.pause();
    source.quiet(true);
    source.quiet(false);
    expect(audio.paused).toBe(true);
    expect(audio.plays).toHaveLength(1);
  });

  it('a song paused by the user during a phrase stays paused when the phrase ends', async () => {
    await source.play(SONGS, 0);
    source.quiet(true);
    await source.pause();
    source.quiet(false);
    expect(audio.paused).toBe(true);
    expect(source.playing()).toEqual({ id: song(1).id, paused: true });
  });

  it('a song that follows during a phrase waits for the phrase to end', async () => {
    await source.play(SONGS, 0);
    audio.end();
    source.quiet(true);
    await settle();
    expect(audio.paused).toBe(true);
    expect(source.playing()).toEqual({ id: song(2).id, paused: false });
    source.quiet(false);
    expect(audio.paused).toBe(false);
  });
});
