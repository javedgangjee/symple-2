import { DOCUMENT, Injectable, InjectionToken, inject, signal } from '@angular/core';
import { MediaItem, MediaKind, MediaSource, NowPlaying } from './media-source';

/** Every address of the Mac app starts with this. */
const MAC_APP_ADDRESS = 'app://symple/';

/** Tells whether a page address is one of the Mac app, which serves the build from app://symple/. */
export function isMacApp(address: string): boolean {
  return address.startsWith(MAC_APP_ADDRESS);
}

/** Whether this app is the Mac app. The unit tests can say either. */
export const IN_MAC_APP = new InjectionToken<boolean>('IN_MAC_APP', {
  providedIn: 'root',
  factory: () => isMacApp(inject(DOCUMENT).location.href),
});

/** The part of an audio element that the folder source uses. The unit tests give a fake. */
export interface SongElement extends EventTarget {
  src: string;
  readonly paused: boolean;
  /** How far the song is, in seconds. */
  readonly currentTime: number;
  /** The length of the song in seconds. It is not a finite number until the file is read. */
  readonly duration: number;
  play(): Promise<void>;
  pause(): void;
}

/**
 * The one audio element that plays the songs. It is made once, in the body of the page and
 * outside every screen, so the music goes on when the user leaves the Music board. It has no
 * controls, so it is not drawn.
 */
export const SONG_ELEMENT = new InjectionToken<SongElement>('SONG_ELEMENT', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    const audio = document.createElement('audio');
    audio.preload = 'auto';
    document.body.append(audio);
    return audio;
  },
});

/** Tells whether a value read from JSON is an item, with a text id, label and address. */
function isItem(value: unknown): value is MediaItem & { url: string } {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const field = (name: string): unknown => Reflect.get(value, name);
  const detail = field('detail');
  return (
    typeof field('id') === 'string' &&
    typeof field('label') === 'string' &&
    typeof field('url') === 'string' &&
    (detail === undefined || typeof detail === 'string')
  );
}

/** Takes the items of an answer of the Mac app, and leaves out anything that is not one. */
function readItems(value: unknown): MediaItem[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(isItem).map(({ id, label, detail, url }) => ({
    id,
    label,
    url,
    ...(detail !== undefined && { detail }),
  }));
}

/** Tells whether a failed play was cut short by a later pick or a pause, which is no fault of the file. */
function wasCutShort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/**
 * How a try to play a song ended: the song plays, the file cannot be played, or a later pick or
 * a pause cut the try short.
 */
type Outcome = 'plays' | 'fault' | 'overtaken';

/**
 * The media source of the Mac app. It reads the songs, the photos and the videos of the folders
 * of the Mac. The main process of the Mac app lists the files of a kind at
 * app://symple/media/<kind>/list and sends each file from the address of its item. Each item
 * carries that address, a song as well as a photo or a video.
 *
 * The source plays a song through one audio element, and the next song of the list follows when
 * it ends. It pauses the song while Symple speaks a phrase and goes on with it after, unless the
 * user paused it. It reads how far the song is from the element. The songs of the Mac have no
 * picture of their album, because the source reads no tags inside the files.
 *
 * A song whose file cannot be played, because it has gone or because the Mac app cannot decode
 * it, is a fault of that one file and not of the source. The source skips it and plays the next
 * song of the list that can be played, and its calls do not reject. The song is left out of every
 * later list until the app starts again, so it is not offered again and again.
 */
@Injectable({ providedIn: 'root' })
export class FolderMediaSource implements MediaSource {
  private readonly audio = inject(SONG_ELEMENT);

  private readonly current = signal<NowPlaying | null>(null);
  readonly playing = this.current.asReadonly();

  /** The list and the place of the song that plays. */
  private queue: readonly MediaItem[] = [];
  private index = 0;

  /** Whether Symple speaks a phrase now. */
  private speaking = false;
  /** Whether the song was paused for a phrase, so it goes on when the phrase ends. */
  private heldForPhrase = false;

  /** The ids of the songs that could not be played since the app started. */
  private readonly failed = new Set<string>();

  /** Counts the tries to play, so a try that a later one has overtaken changes nothing. */
  private tries = 0;

  /**
   * Ends the try to play that waits now as a fault of the file, or null when no try waits. The
   * element fires `error` when it cannot load or decode the file, and the play may then never
   * settle, so the event ends the try.
   */
  private loadFailed: (() => void) | null = null;

  constructor() {
    this.audio.addEventListener('ended', () => void this.afterEnd());
    this.audio.addEventListener('error', () => this.afterError());
    // The element says how far the song is a few times a second while it plays.
    for (const event of ['timeupdate', 'durationchange', 'seeked']) {
      this.audio.addEventListener(event, () => this.notePlace());
    }
  }

  /**
   * Asks the Mac app for the items of a kind. A fault of any sort gives an empty list. The songs
   * that could not be played are left out.
   */
  async list(kind: MediaKind): Promise<readonly MediaItem[]> {
    try {
      const answer = await fetch(`/media/${kind}/list`, { cache: 'no-store' });
      const items = answer.ok ? readItems(await answer.json()) : [];
      return kind === 'music' ? items.filter((item) => !this.failed.has(item.id)) : items;
    } catch {
      return [];
    }
  }

  async play(items: readonly MediaItem[], index: number): Promise<void> {
    this.queue = items;
    await this.playFrom(index, 1);
  }

  async pause(): Promise<void> {
    // A song that the user pauses stays paused when a phrase ends.
    this.heldForPhrase = false;
    this.audio.pause();
    this.markPaused(true);
  }

  async resume(): Promise<void> {
    if (!this.current()) {
      return;
    }
    this.heldForPhrase = false;
    await this.goOn();
  }

  async next(): Promise<void> {
    if (this.index + 1 < this.queue.length) {
      await this.playFrom(this.index + 1, 1);
    }
  }

  /** Plays the song before. A song before it that cannot be played is skipped, going back. */
  async previous(): Promise<void> {
    if (this.index > 0) {
      await this.playFrom(this.index - 1, -1);
    }
  }

  /** The audio element tells of each change itself, so there is nothing to watch. */
  watch(): () => void {
    return () => undefined;
  }

  /**
   * Pauses the song that plays while a phrase is spoken, and goes on with it when the phrase
   * ends. A song that the user had paused stays paused. The song keeps its place as the one that
   * plays, so the Music board shows no change for the length of a phrase.
   */
  quiet(on: boolean): void {
    this.speaking = on;
    if (on && !this.audio.paused) {
      this.heldForPhrase = true;
      this.audio.pause();
    } else if (!on && this.heldForPhrase) {
      this.heldForPhrase = false;
      void this.goOn();
    }
  }

  /**
   * Plays the first song from a place of the list that can be played, going one way through the
   * list. Each song that cannot be played is skipped. When none is left, the music stops and no
   * song is marked as playing. A song picked while a phrase is spoken starts at once, because the
   * user asked for it.
   */
  private async playFrom(start: number, step: 1 | -1): Promise<void> {
    for (let place = start; place >= 0 && place < this.queue.length; place += step) {
      const outcome = await this.start(place);
      if (outcome !== 'fault') {
        return;
      }
    }
    this.stop();
  }

  /** Tries to play the song at a place of the list from its start, and says how the try ended. */
  private async start(index: number): Promise<Outcome> {
    const song = this.queue.at(index);
    const attempt = ++this.tries;
    this.index = index;
    this.heldForPhrase = false;
    if (!song?.url) {
      if (song) {
        this.failed.add(song.id);
      }
      return 'fault';
    }
    this.audio.src = song.url;
    this.current.set({ id: song.id, paused: false });
    const outcome = await this.tryPlay();
    if (attempt !== this.tries) {
      return 'overtaken';
    }
    if (outcome === 'fault') {
      this.failed.add(song.id);
    }
    return outcome;
  }

  /**
   * Goes on with the song where it is, after a pause by the user or for a phrase. A song that
   * cannot go on is skipped, and the next song of the list follows.
   */
  private async goOn(): Promise<void> {
    const attempt = this.tries;
    const song = this.queue.at(this.index);
    const outcome = await this.tryPlay();
    if (attempt !== this.tries || outcome === 'overtaken') {
      return;
    }
    if (outcome === 'plays') {
      this.markPaused(false);
      return;
    }
    if (song) {
      this.failed.add(song.id);
    }
    await this.follow(this.index + 1);
  }

  /**
   * Starts the element and says how the play ended. A play that rejects for any reason but a
   * later pick or a pause is a fault of the file, and so is the event `error` while the play
   * waits.
   */
  private tryPlay(): Promise<Outcome> {
    let failLoad = (): void => undefined;
    const loadFails = new Promise<Outcome>((resolve) => {
      failLoad = () => resolve('fault');
    });
    this.loadFailed = failLoad;
    const played = this.audio.play().then(
      (): Outcome => 'plays',
      (error: unknown): Outcome => (wasCutShort(error) ? 'overtaken' : 'fault'),
    );
    return Promise.race([played, loadFails]).finally(() => {
      // A later try has its own call, which must stay.
      if (this.loadFailed === failLoad) {
        this.loadFailed = null;
      }
    });
  }

  /** A song has ended. The next song of the list follows, and after the last one the music stops. */
  private async afterEnd(): Promise<void> {
    if (this.index + 1 >= this.queue.length) {
      this.markPaused(true);
      return;
    }
    await this.follow(this.index + 1);
  }

  /**
   * The element could not load or decode the file. While a play waits, that play ends as a fault
   * and its caller skips the song. A song that fails part way is skipped here, and the next song
   * of the list that can be played follows.
   */
  private afterError(): void {
    if (this.loadFailed) {
      this.loadFailed();
      return;
    }
    const song = this.current() && this.queue.at(this.index);
    if (song) {
      this.failed.add(song.id);
      void this.follow(this.index + 1);
    }
  }

  /** Plays the next song that can be played from a place of the list, after a song that ended or failed. */
  private async follow(start: number): Promise<void> {
    await this.playFrom(start, 1);
    if (this.speaking) {
      // A phrase began as the song ended, so the next song waits for it.
      this.quiet(true);
    }
  }

  /** No song of the list can be played. The music stops and no song is marked as playing. */
  private stop(): void {
    this.heldForPhrase = false;
    this.audio.pause();
    this.current.set(null);
  }

  private markPaused(paused: boolean): void {
    this.current.update((now) => now && { ...now, paused });
  }

  /** Notes how far the song that plays is, once the element knows the length of the song. */
  private notePlace(): void {
    const { currentTime: position, duration } = this.audio;
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position)) {
      return;
    }
    this.current.update((now) => now && { ...now, place: { position, duration } });
  }
}
