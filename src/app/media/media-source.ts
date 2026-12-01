import { InjectionToken, Signal } from '@angular/core';

/** The kinds of media. Each has a board of its own. */
export const MEDIA_KINDS = ['music', 'photos', 'video'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

/** One song, one photo or one video. */
export interface MediaItem {
  /** The id that the source gives the item. It is unique among the items of its kind. */
  readonly id: string;
  /** The name that the cell shows. */
  readonly label: string;
  /** A second line under the name, such as the album of a song. */
  readonly detail?: string;
  /**
   * The address that a photo or a video is drawn from. A song has one when the source plays its
   * file in the page, as the folder source does, and none when another app plays it.
   */
  readonly url?: string;
}

/** How far a song is, in seconds. */
export interface SongPlace {
  /** The time from the start of the song. */
  readonly position: number;
  /** The length of the whole song. */
  readonly duration: number;
}

/**
 * The song that a source plays, and whether it is paused. The cell Music of the home screen
 * also shows how far the song is and a picture of its album, when the source knows them.
 */
export interface NowPlaying {
  readonly id: string;
  readonly paused: boolean;
  /** How far the song is, when the source knows it. */
  readonly place?: SongPlace;
  /** The address of a picture of the album of the song, when the source has one. */
  readonly picture?: string;
}

/**
 * Lists the items of one kind and plays the songs. The folders of the Mac and Spotify are the
 * sources for now. The screens never call a source directly. They use the `MediaPlayer` service.
 */
export interface MediaSource {
  /**
   * The items of a kind, in the order that the board shows them. The list is empty when the
   * kind cannot be used now, for example when the folder holds no file or Spotify has no
   * device. The promise never rejects.
   */
  list(kind: MediaKind): Promise<readonly MediaItem[]>;

  /** The song that plays, as far as the source knows, or null when none does. */
  readonly playing: Signal<NowPlaying | null>;

  /**
   * Plays the song at an index of a list from its start. The next song of the list follows
   * when it ends. The promise rejects when the source can no longer play, for example because
   * its device has gone. The same holds for the four calls below.
   *
   * A song that cannot be played, such as a file that the Mac app cannot decode, is a fault of
   * that one song and not of the source, so the promise does not reject for it. The source skips
   * the song and plays the next one of the list that can be played, or stops with no song
   * marked as playing when none is left. The user stays on the board, and a later list may leave
   * the song out.
   */
  play(items: readonly MediaItem[], index: number): Promise<void>;

  /** Pauses the song that plays. */
  pause(): Promise<void>;

  /** Goes on with the song that is paused. */
  resume(): Promise<void>;

  /** Plays the next song of the list. On the last song it does nothing. */
  next(): Promise<void>;

  /** Plays the song before. On the first song it does nothing. */
  previous(): Promise<void>;

  /**
   * Keeps `playing` up to date while the Music board is on show, and while the home screen shows
   * the cell Music, for a source that must ask a service which song plays. It returns the call
   * that ends the watch.
   */
  watch(): () => void;

  /**
   * Says that Symple starts or stops speaking a phrase. A source that makes the sound itself
   * pauses its song for the length of the phrase.
   */
  quiet(on: boolean): void;
}

/** Says which source a kind uses now. The answer can change while the app runs. */
export interface MediaSources {
  /** The source of a kind, or null when this app has none for it. */
  source(kind: MediaKind): MediaSource | null;
}

/**
 * The media sources in use. The app config provides the real ones, and the unit tests provide
 * a fake. With nothing provided no kind has a source, so no media cell is shown.
 */
export const MEDIA_SOURCES = new InjectionToken<MediaSources>('MEDIA_SOURCES', {
  providedIn: 'root',
  factory: () => ({ source: () => null }),
});
