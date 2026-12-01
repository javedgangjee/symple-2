import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  MEDIA_KINDS,
  MEDIA_SOURCES,
  MediaItem,
  MediaKind,
  MediaSource,
  SongPlace,
} from './media-source';

/** A media group shows this many items at a time. A person who scans cannot scroll. */
export const PAGE_SIZE = 6;

type Lists = Readonly<Record<MediaKind, readonly MediaItem[]>>;
type Places = Readonly<Record<MediaKind, number>>;

const NO_ITEMS: Lists = { music: [], photos: [], video: [] };
const AT_START: Places = { music: 0, photos: 0, video: 0 };

/** Two lists are the same when they hold the same items in the same order. */
function sameItems(a: readonly MediaItem[], b: readonly MediaItem[]): boolean {
  return (
    a.length === b.length &&
    a.every((item, index) => {
      const other = b[index];
      return (
        item.id === other.id &&
        item.label === other.label &&
        item.detail === other.detail &&
        item.url === other.url
      );
    })
  );
}

/**
 * Holds what the media boards show: the list of each kind, its page, the photo or the video on
 * show, and the song that plays. The screens call it, and it calls the media source of the kind.
 * A kind is ready when its list holds an item. A call that fails because the source has gone
 * empties the list of the kind and opens the home screen, where the cell of the kind is hidden.
 * A song that cannot be played is no such fault, because the source skips it itself. A photo or
 * a video that cannot be shown is dropped, and is left out of every later list.
 */
@Injectable({ providedIn: 'root' })
export class MediaPlayer {
  private readonly sources = inject(MEDIA_SOURCES);
  private readonly router = inject(Router);

  private readonly lists = signal(NO_ITEMS);
  private readonly pages = signal(AT_START);
  private readonly shown = signal(AT_START);

  /** Counts the times each kind was listed, so an answer that comes late is dropped. */
  private readonly asked: Record<MediaKind, number> = { music: 0, photos: 0, video: 0 };

  /** The ids of the items of each kind that could not be shown since the app started. */
  private readonly dropped: Readonly<Record<MediaKind, Set<string>>> = {
    music: new Set(),
    photos: new Set(),
    video: new Set(),
  };

  /** The song that plays with its item of the music list, or null when none of the list plays. */
  private readonly song = computed(() => {
    const now = this.sources.source('music')?.playing() ?? null;
    const item = now && this.lists().music.find((song) => song.id === now.id);
    return item && now ? { item, now } : null;
  });

  /** The song that plays or is paused, or null when there is none. */
  readonly playing = computed(() => this.song()?.item ?? null);

  /** Whether the song is paused. */
  readonly paused = computed(() => this.song()?.now.paused ?? false);

  /** How far the song is, or null when there is no song or the source does not know. */
  readonly place = computed<SongPlace | null>(() => this.song()?.now.place ?? null, {
    equal: (a, b) => a?.position === b?.position && a?.duration === b?.duration,
  });

  /** The address of a picture of the album of the song, or null when the source has none. */
  readonly picture = computed(() => this.song()?.now.picture ?? null);

  /**
   * The item that the cell of a kind on the home screen shows as its preview: the first photo
   * or the first video of the list, or null when the list is empty.
   */
  preview(kind: 'photos' | 'video'): MediaItem | null {
    return this.lists()[kind].at(0) ?? null;
  }

  /** Whether a kind can be used now. */
  ready(kind: MediaKind): boolean {
    return this.lists()[kind].length > 0;
  }

  /** Every item of a kind. */
  items(kind: MediaKind): readonly MediaItem[] {
    return this.lists()[kind];
  }

  /** The items of the page on show. */
  page(kind: MediaKind): readonly MediaItem[] {
    const start = this.pageIndex(kind) * PAGE_SIZE;
    return this.lists()[kind].slice(start, start + PAGE_SIZE);
  }

  /** Whether the list goes on after the page on show. */
  hasNextPage(kind: MediaKind): boolean {
    return this.pageIndex(kind) < this.lastPage(kind);
  }

  /** Whether a page comes before the page on show. */
  hasPreviousPage(kind: MediaKind): boolean {
    return this.pageIndex(kind) > 0;
  }

  /** Turns the page. On the last page a turn forward does nothing, and so does a turn back on the first. */
  turn(kind: MediaKind, direction: 'next' | 'previous'): void {
    const page = this.pageIndex(kind) + (direction === 'next' ? 1 : -1);
    this.pages.update((pages) => ({
      ...pages,
      [kind]: Math.max(0, Math.min(page, this.lastPage(kind))),
    }));
  }

  /** The photo or the video on show. It is the first of the list until one is picked. */
  viewed(kind: MediaKind): MediaItem | null {
    const items = this.lists()[kind];
    return items.at(Math.min(this.shown()[kind], items.length - 1)) ?? null;
  }

  /** Shows the photo or the video before or after the one on show. It stops at each end of the list. */
  step(kind: MediaKind, direction: 1 | -1): void {
    const last = this.lists()[kind].length - 1;
    this.shown.update((shown) => ({
      ...shown,
      [kind]: Math.max(0, Math.min(shown[kind] + direction, last)),
    }));
  }

  /**
   * An item was picked. A song is played, and a photo or a video becomes the one on show.
   * A video does not play over music, so the song is paused first.
   */
  async pick(kind: MediaKind, item: MediaItem): Promise<void> {
    const items = this.lists()[kind];
    const index = items.findIndex((other) => other.id === item.id);
    if (index === -1) {
      return;
    }
    if (kind === 'music') {
      await this.call('music', (source) => source.play(items, index));
      return;
    }
    this.shown.update((shown) => ({ ...shown, [kind]: index }));
    if (kind === 'video' && this.playing() && !this.paused()) {
      // The video source did not fail, so a pause that fails must not send the user home in
      // place of the video. The music source is asked again the next time the home screen opens.
      await this.sources
        .source('music')
        ?.pause()
        .catch(() => undefined);
    }
  }

  /**
   * Pauses the song that plays, or goes on with the song that is paused. With no song of the
   * list playing, it plays the first one, so the tile never does nothing.
   */
  async toggle(): Promise<void> {
    const song = this.song();
    const songs = this.lists().music;
    if (song) {
      await this.call('music', (source) => (song.now.paused ? source.resume() : source.pause()));
    } else if (songs.length > 0) {
      await this.call('music', (source) => source.play(songs, 0));
    }
  }

  /** Plays the next song. */
  async next(): Promise<void> {
    await this.call('music', (source) => source.next());
  }

  /** Plays the song before. */
  async previous(): Promise<void> {
    await this.call('music', (source) => source.previous());
  }

  /**
   * Keeps the song that plays up to date while the Music board or the cell Music of the home
   * screen is on show. It returns the call that ends it.
   */
  watch(): () => void {
    return this.sources.source('music')?.watch() ?? (() => undefined);
  }

  /** Symple starts or stops speaking a phrase. */
  quiet(on: boolean): void {
    this.sources.source('music')?.quiet(on);
  }

  /**
   * Leaves an item out of every later list of its kind until the app starts again, because it
   * cannot be shown, such as a video that the Mac app cannot decode. The list on show keeps it,
   * so the photo or the video on show does not change under the user. The board of the kind
   * lists its items again when it opens, and then the item is gone.
   */
  drop(kind: MediaKind, item: MediaItem): void {
    this.dropped[kind].add(item.id);
  }

  /** Lists every kind again. The home screen asks for this each time it opens. */
  async refresh(): Promise<void> {
    await Promise.all(MEDIA_KINDS.map((kind) => this.check(kind)));
  }

  /** Lists one kind again and says whether it is ready. */
  async check(kind: MediaKind): Promise<boolean> {
    const ask = ++this.asked[kind];
    const items = (await this.sources.source(kind)?.list(kind)) ?? [];
    if (ask === this.asked[kind]) {
      this.keep(
        kind,
        items.filter((item) => !this.dropped[kind].has(item.id)),
      );
    }
    return this.ready(kind);
  }

  private pageIndex(kind: MediaKind): number {
    return Math.min(this.pages()[kind], this.lastPage(kind));
  }

  private lastPage(kind: MediaKind): number {
    return Math.max(0, Math.ceil(this.lists()[kind].length / PAGE_SIZE) - 1);
  }

  /** Keeps a list. A list that holds the same items as before changes nothing on the page. */
  private keep(kind: MediaKind, items: readonly MediaItem[]): void {
    if (!sameItems(this.lists()[kind], items)) {
      this.lists.update((lists) => ({ ...lists, [kind]: items }));
    }
  }

  /** Calls the source of a kind. When the call fails, the kind is no longer ready and home opens. */
  private async call(kind: MediaKind, act: (source: MediaSource) => Promise<void>): Promise<void> {
    const source = this.sources.source(kind);
    if (!source) {
      return;
    }
    try {
      await act(source);
    } catch {
      // A later answer to a list that was asked for before the fault must not bring the kind back.
      this.asked[kind] += 1;
      this.keep(kind, []);
      await this.router.navigateByUrl('/');
    }
  }
}
