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

/** Tells whether a failed play was cut short by a later pick, which is no fault of the file. */
function wasCutShort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/**
 * The media source of the Mac app. It reads the songs, the photos and the videos of the folders
 * of the Mac. The main process of the Mac app lists the files of a kind at
 * app://symple/media/<kind>/list and sends each file from the address of its item. Each item
 * carries that address, a song as well as a photo or a video.
 *
 * The source plays a song through one audio element, and the next song of the list follows when
 * it ends. It pauses the song while Symple speaks a phrase and goes on with it after, unless the
 * user paused it.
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

  constructor() {
    this.audio.addEventListener('ended', () => void this.afterEnd());
  }

  /** Asks the Mac app for the items of a kind. A fault of any sort gives an empty list. */
  async list(kind: MediaKind): Promise<readonly MediaItem[]> {
    try {
      const answer = await fetch(`/media/${kind}/list`, { cache: 'no-store' });
      return answer.ok ? readItems(await answer.json()) : [];
    } catch {
      return [];
    }
  }

  async play(items: readonly MediaItem[], index: number): Promise<void> {
    this.queue = items;
    await this.start(index);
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
    await this.audio.play();
    this.markPaused(false);
  }

  async next(): Promise<void> {
    if (this.index + 1 < this.queue.length) {
      await this.start(this.index + 1);
    }
  }

  async previous(): Promise<void> {
    if (this.index > 0) {
      await this.start(this.index - 1);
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
      // A song that cannot go on stays paused, and Play or pause can try it again.
      this.audio.play().catch(() => this.markPaused(true));
    }
  }

  /**
   * Plays the song at a place of the list from its start. A song picked while a phrase is
   * spoken starts at once, because the user asked for it. The promise rejects when the file
   * cannot be played, for example because it has gone from the folder.
   */
  private async start(index: number): Promise<void> {
    const song = this.queue.at(index);
    if (!song?.url) {
      throw new Error('The song has no file.');
    }
    this.index = index;
    this.heldForPhrase = false;
    this.audio.src = song.url;
    this.current.set({ id: song.id, paused: false });
    try {
      await this.audio.play();
    } catch (error) {
      if (wasCutShort(error)) {
        return;
      }
      this.current.set(null);
      throw error;
    }
  }

  /** A song has ended. The next song of the list follows, and after the last one the music stops. */
  private async afterEnd(): Promise<void> {
    if (this.index + 1 >= this.queue.length) {
      this.markPaused(true);
      return;
    }
    try {
      await this.start(this.index + 1);
      if (this.speaking) {
        // A phrase began as the song ended, so the next song waits for it.
        this.quiet(true);
      }
    } catch {
      // The next song cannot be played. The music stops, and the user can pick another song.
      this.markPaused(true);
    }
  }

  private markPaused(paused: boolean): void {
    this.current.update((now) => now && { ...now, paused });
  }
}
