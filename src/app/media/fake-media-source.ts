import { signal } from '@angular/core';
import { MediaItem, MediaKind, MediaSource, MediaSources, NowPlaying } from './media-source';

/** One call that the fake got. */
export type MediaCall =
  | { readonly kind: 'play'; readonly id: string }
  | { readonly kind: 'pause' | 'resume' | 'next' | 'previous' };

/** Makes the items of the fake, such as Song 1 to Song 8. */
function items(name: string, count: number, withUrl: boolean): MediaItem[] {
  return Array.from({ length: count }, (_, index) => {
    const label = `${name} ${index + 1}`;
    const id = label.toLowerCase().replace(' ', '-');
    return withUrl ? { id, label, url: `media/${id}` } : { id, label };
  });
}

/**
 * A media source for the unit tests. It makes no sound and records each call. It holds eight
 * songs, eight photos and two videos, and a test can change them. It is also the list of
 * sources, with itself as the source of every kind.
 */
export class FakeMediaSource implements MediaSource, MediaSources {
  /** The items of each kind. A test sets them. */
  readonly items: Record<MediaKind, readonly MediaItem[]> = {
    music: items('Song', 8, false),
    photos: items('Photo', 8, true),
    video: items('Video', 2, true),
  };

  /** The kinds that this app has a source for. A test takes one away to stand for the web app. */
  readonly kinds = new Set<MediaKind>(['music', 'photos', 'video']);

  /** Whether the next call that plays, pauses or skips fails, as a source that has gone does. */
  fails = false;

  /** The calls made so far, in order. */
  readonly calls: MediaCall[] = [];

  /** The number of watches that run. */
  watches = 0;

  /** What `quiet` was last told, or null when it was never called. */
  quietOn: boolean | null = null;

  private readonly current = signal<NowPlaying | null>(null);
  readonly playing = this.current.asReadonly();

  /** The list and the place of the song that plays. */
  private queue: readonly MediaItem[] = [];
  private index = 0;

  source(kind: MediaKind): MediaSource | null {
    return this.kinds.has(kind) ? this : null;
  }

  list(kind: MediaKind): Promise<readonly MediaItem[]> {
    return Promise.resolve(this.items[kind]);
  }

  async play(list: readonly MediaItem[], index: number): Promise<void> {
    this.check();
    this.queue = list;
    this.start(index);
    this.calls.push({ kind: 'play', id: list[index].id });
  }

  async pause(): Promise<void> {
    this.check();
    this.calls.push({ kind: 'pause' });
    this.current.update((now) => now && { ...now, paused: true });
  }

  async resume(): Promise<void> {
    this.check();
    this.calls.push({ kind: 'resume' });
    this.current.update((now) => now && { ...now, paused: false });
  }

  async next(): Promise<void> {
    this.check();
    this.calls.push({ kind: 'next' });
    this.start(Math.min(this.index + 1, this.queue.length - 1));
  }

  async previous(): Promise<void> {
    this.check();
    this.calls.push({ kind: 'previous' });
    this.start(Math.max(this.index - 1, 0));
  }

  watch(): () => void {
    this.watches += 1;
    return () => {
      this.watches -= 1;
    };
  }

  quiet(on: boolean): void {
    this.quietOn = on;
  }

  /**
   * Says that a song now plays, as Spotify does when the song was changed on another device. A
   * test can also say how far the song is and give a picture of its album, as Spotify does.
   */
  nowPlays(id: string, more: Pick<NowPlaying, 'place' | 'picture'> = {}): void {
    this.current.update((now) => ({ id, paused: now?.id === id && now.paused, ...more }));
  }

  private start(index: number): void {
    const item = this.queue.at(index);
    if (item) {
      this.index = index;
      this.current.set({ id: item.id, paused: false });
    }
  }

  private check(): void {
    if (this.fails) {
      throw new Error('The fake source has gone.');
    }
  }
}
