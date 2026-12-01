import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Tile } from '../boards/board-data';
import { Message } from '../keyboard/message';
import { Icon } from './icon';

/** How a cell that stands for one song, photo or video is drawn. */
export interface ItemLook {
  /** A second line under the label, such as the album of a song. */
  readonly detail?: string;
  /** Whether the item is the song that plays. */
  readonly playing: boolean;
}

/**
 * What a cell of the home screen shows in place of its icon. A cell of photos is filled with a
 * photo and a cell of videos with a still of a video, and each keeps its label. The cell of music
 * is a small player: the song that plays or is paused, with a picture of its album behind it
 * when the source has one, and how far the song is, from 0 to 1, when the source knows it.
 */
export type PreviewLook =
  | { readonly kind: 'photos' | 'video'; readonly url: string }
  | {
      readonly kind: 'music';
      readonly song: string;
      readonly detail?: string;
      readonly paused: boolean;
      readonly progress?: number;
      readonly picture?: string;
    };

/**
 * One cell of a board. It is a button that takes its colour, its hue and its style from its tile
 * and reports a press to its screen. The host is the box that the label and the icon are sized from.
 */
@Component({
  selector: 'app-cell',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cell.html',
  styleUrl: './cell.css',
})
export class Cell {
  protected readonly message = inject(Message);

  /** The tile that this cell shows. */
  readonly tile = input.required<Tile>();

  /** Set for a cell that stands for one song, photo or video. Such a cell is drawn as a line of a list. */
  readonly item = input<ItemLook | null>(null);

  /**
   * Set for a cell of the home screen that shows a preview. The preview is a picture only: the
   * cell stays one button, and nothing inside it takes the focus.
   */
  readonly preview = input<PreviewLook | null>(null);

  /** Tells the screen that the cell was pressed. */
  readonly press = output<Tile>();

  /** The address of the last picture that could not be drawn. */
  private readonly failed = signal<string | null>(null);

  /**
   * The preview that is drawn. A photo or a video that cannot be drawn leaves the icon and the
   * label, as a cell with no preview has. A picture of an album that cannot be drawn is left out.
   */
  protected readonly look = computed<PreviewLook | null>(() => {
    const look = this.preview();
    const failed = this.failed();
    if (look === null || failed === null) {
      return look;
    }
    if (look.kind !== 'music') {
      return look.url === failed ? null : look;
    }
    if (look.picture !== failed) {
      return look;
    }
    const { kind, song, detail, paused, progress } = look;
    return {
      kind,
      song,
      paused,
      ...(detail !== undefined && { detail }),
      ...(progress !== undefined && { progress }),
    };
  });

  /** A picture of the preview could not be drawn. */
  protected fail(url: string): void {
    this.failed.set(url);
  }

  /**
   * The video of the preview knows its length. Many videos open on a black frame, so the still
   * is the frame a tenth of the way in. The video is never played.
   */
  protected still(event: Event): void {
    const video = event.target as HTMLVideoElement;
    if (Number.isFinite(video.duration) && video.duration > 0) {
      video.currentTime = video.duration / 10;
    }
  }

  protected readonly label = computed(() => {
    const { label, action } = this.tile();
    return action?.type === 'type' && action.text === label ? this.message.cased(label) : label;
  });

  /** The name for screen readers. The message tile is named by the message once there is one. */
  protected readonly name = computed(() => {
    const tile = this.tile();
    if (tile.style === 'message') {
      return this.message.text() || tile.label;
    }
    const name = tile.name ?? this.label();
    const look = this.look();
    if (look?.kind === 'music') {
      return look.paused ? `${name}, paused, ${look.song}` : `${name}, playing ${look.song}`;
    }
    return name;
  });

  /** Only the Caps lock key says whether it is pressed. */
  protected readonly pressed = computed(() =>
    this.tile().action?.type === 'caps' ? this.message.caps() : null,
  );

  protected readonly classes = computed(() => {
    const tile = this.tile();
    // A key that carries a word takes a smaller label than a key that carries one sign.
    const item = this.item() ? 'item' : '';
    const word = !item && tile.style === 'key' && [...tile.label].length > 1 ? 'word' : '';
    const look = this.look();
    const preview = look ? `preview ${look.kind}` : '';
    return `cell ${tile.colour} ${tile.hue ?? ''} ${tile.style} ${word} ${item} ${preview}`
      .replace(/\s+/g, ' ')
      .trim();
  });
}
