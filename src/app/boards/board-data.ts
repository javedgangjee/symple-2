import { Injectable, computed, effect, inject } from '@angular/core';
import { LayoutName, isLayoutName } from '../layout/layout';
import { MEDIA_KINDS, MediaItem, MediaKind } from '../media/media-source';
import { BoardStore } from './board-store';

/** The cell colours. Each name is a class in src/styles/cells.css. */
export const CELL_COLOURS = ['dark', 'light', 'soft1', 'grey', 'ink', 'green', 'red'] as const;
export type CellColour = (typeof CELL_COLOURS)[number];

/** The cell styles that this feature draws. */
export const CELL_STYLES = ['bleed', 'signage', 'stage', 'symbol', 'key', 'message'] as const;
export type CellStyle = (typeof CELL_STYLES)[number];

/** The hues that the Colours theme gives a cell. */
export const CELL_HUES = ['c1', 'c2', 'c3', 'c4', 'c5'] as const;
export type CellHue = (typeof CELL_HUES)[number];

/** The line icons that the app draws itself. The drawings are in src/app/cells/icon.ts. */
export const CORE_ICON_NAMES = [
  'board',
  'heart',
  'chat',
  'keyboard',
  'back',
  'backspace',
  'caps',
  'trash',
  'check',
  'cross',
  'restaurant',
  'cafe',
  'mood',
  'group',
  'place',
  'game',
  'thumbs',
  'apps',
] as const;
export type CoreIconName = (typeof CORE_ICON_NAMES)[number];

/**
 * Any icon of the Lucide set, named by `lucide:` and its Lucide name, such as `lucide:apple`.
 * The prefix keeps it apart from the core names, some of which are also Lucide names.
 */
export type LucideIconName = `lucide:${string}`;

/** The name of an icon: one of the core names, or a Lucide name. */
export type IconName = CoreIconName | LucideIconName;

/**
 * The core names again, with the type of any icon name. A filter with a test for a kind of
 * icon name can then narrow the list, which it cannot do from the narrower type.
 */
export const ICON_NAMES: readonly IconName[] = CORE_ICON_NAMES;

/**
 * The form of a Lucide name: lower case letters, digits and hyphens after the prefix.
 * The loader checks the form only, so an icon that Lucide does not have still passes.
 */
const LUCIDE_ICON = /^lucide:[a-z0-9-]+$/;

/** Tells whether a value is a Lucide name in the right form. */
export function isLucideIconName(value: unknown): value is LucideIconName {
  return typeof value === 'string' && LUCIDE_ICON.test(value);
}

/** Tells whether a value is the name of an icon, core or Lucide. */
export function isIconName(value: unknown): value is IconName {
  return isOneOf(CORE_ICON_NAMES, value) || isLucideIconName(value);
}

/** The sizes with a name, and the number of parts each one takes. */
export const NAMED_SIZES = { small: 3, medium: 4, large: 5 } as const;
export type CellSize = keyof typeof NAMED_SIZES | number;

export type TileAction =
  | { readonly type: 'open'; readonly board: string }
  | { readonly type: 'speak'; readonly phrase: string }
  /** Speaks the message that the keyboard has written. */
  | { readonly type: 'speak-message' }
  | { readonly type: 'type'; readonly text: string }
  | { readonly type: 'back' }
  | { readonly type: 'backspace' }
  | { readonly type: 'clear' }
  | { readonly type: 'caps' }
  /** Pauses the song or the video that plays, or goes on with it. */
  | { readonly type: 'media-toggle' }
  /** Plays the next song, or shows the next photo. */
  | { readonly type: 'media-next' }
  | { readonly type: 'media-previous' }
  /** Jumps in the video by a number of seconds, back when the number is below 0. */
  | { readonly type: 'media-seek'; readonly seconds: number }
  /** Turns the page of the media group of the board. */
  | { readonly type: 'media-page'; readonly direction: PageDirection }
  /** Hides the tiles of an overlay board and does nothing else. */
  | { readonly type: 'overlay-close' }
  /**
   * Plays or shows one item. The board screen gives this action to the item cells that it
   * makes. It is not in the list of types below, so no tile of the data files can carry it.
   */
  | { readonly type: 'media-item'; readonly kind: MediaKind; readonly item: MediaItem };

/** The two ways that a page of a media group turns. */
export const PAGE_DIRECTIONS = ['next', 'previous'] as const;
export type PageDirection = (typeof PAGE_DIRECTIONS)[number];

const ACTION_TYPES = [
  'open',
  'speak',
  'speak-message',
  'type',
  'back',
  'backspace',
  'clear',
  'caps',
  'media-toggle',
  'media-next',
  'media-previous',
  'media-seek',
  'media-page',
  'overlay-close',
] as const;

/** The one field that an action type takes beside its type. The other types take none. */
const ACTION_FIELDS: Partial<Record<(typeof ACTION_TYPES)[number], string>> = {
  open: 'board',
  speak: 'phrase',
  type: 'text',
  'media-seek': 'seconds',
  'media-page': 'direction',
};

/**
 * The board that a pick on a photo or a video opens. The item cells are not in the data
 * files, so no tile can name the board, and the two ids are named here. The same list says
 * which kind an overlay board shows.
 */
export const VIEWER_BOARDS = { photos: 'photo-viewer', video: 'video-player' } as const;

export interface Tile {
  readonly id: string;
  readonly label: string;
  readonly colour: CellColour;
  readonly style: CellStyle;
  readonly hue?: CellHue;
  readonly icon?: IconName;
  /** A key with an icon shows its label beside the icon when this is true. */
  readonly caption?: true;
  /** The file name of a symbol in public/symbols. */
  readonly symbol?: string;
  /** The name for screen readers, when the label is a sign. */
  readonly name?: string;
  readonly action?: TileAction;
  /**
   * The kind of media that the cell shows a preview of: the first photo, a still of the first
   * video, or the song that plays. The three cells of the home screen that open the media
   * boards carry it. A preview that cannot be drawn leaves the icon and the label.
   */
  readonly preview?: MediaKind;
}

export interface Cell {
  readonly tile: Tile;
  readonly size?: CellSize;
}

export interface Group {
  readonly cells: readonly Cell[];
  /** The kind of media that the app fills the group with, one cell for each item. */
  readonly media?: MediaKind;
}

export interface Board {
  readonly id: string;
  readonly title: string;
  /** The layout that the board is drawn in. A board that gives none is drawn in columns. */
  readonly layout?: LayoutName;
  /** A locked board cannot be edited. */
  readonly locked?: true;
  /**
   * An overlay board shows a photo or a video over the whole window, and its tiles lie over
   * it and are hidden until the first press.
   */
  readonly overlay?: true;
  readonly groups: readonly Group[];
}

/**
 * The kind of media that a board needs, or null for a board that needs none. A media board has a
 * group with the field `media`, and an overlay board shows the kind that `VIEWER_BOARDS` names
 * for it.
 */
export function mediaKindOf(board: Board): MediaKind | null {
  const listed = board.groups.find((group) => group.media !== undefined)?.media;
  const viewed = (['photos', 'video'] as const).find((kind) => VIEWER_BOARDS[kind] === board.id);
  return listed ?? (board.overlay ? viewed : undefined) ?? null;
}

/** A cell as `boards.json` writes it: the id of its tile, and its size. */
export interface CellRecord {
  readonly tile: string;
  readonly size?: CellSize;
}

export interface GroupRecord {
  readonly cells: readonly CellRecord[];
  readonly media?: MediaKind;
}

/** A board as `boards.json` writes it. */
export interface BoardRecord extends Omit<Board, 'groups'> {
  readonly groups: readonly GroupRecord[];
}

/**
 * The set: every tile and every board together, in the shape of the two data files and with
 * every rule of `loadBoards` kept. The edits of feature 9 take a set and give a new one.
 */
export interface BoardSet {
  readonly tiles: readonly Tile[];
  readonly boards: readonly BoardRecord[];
}

export interface LoadedBoards {
  readonly boards: readonly Board[];
  /** One line for each thing that was skipped. Each line names what was skipped and why. */
  readonly faults: readonly string[];
}

/** The id of the board that is the home screen. */
export const HOME_BOARD_ID = 'home';

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return list.some((item) => item === value);
}

function isNamedSize(value: unknown): value is keyof typeof NAMED_SIZES {
  return typeof value === 'string' && Object.hasOwn(NAMED_SIZES, value);
}

/** Gives the first field that is not in the list, or nothing when every field is known. */
function unknownField(value: Json, known: readonly string[]): string | undefined {
  return Object.keys(value).find((key) => !known.includes(key));
}

function show(value: unknown): string {
  return typeof value === 'string' ? `"${value}"` : JSON.stringify(value);
}

/** A symbol is a plain file name, so the data cannot point outside the symbols folder. */
const SYMBOL_FILE = /^[a-z0-9-]+\.svg$/;

const TILE_FIELDS = [
  'id',
  'label',
  'colour',
  'style',
  'hue',
  'icon',
  'caption',
  'symbol',
  'name',
  'action',
  'preview',
];

/** Reads the action of a tile. It gives the action, or a line that says what is wrong with it. */
function readAction(value: unknown): TileAction | string {
  if (!isRecord(value)) {
    return 'its action must be one object';
  }
  const type = value['type'];
  if (!isOneOf(ACTION_TYPES, type)) {
    return `its action type ${show(type)} is not known`;
  }
  const field = ACTION_FIELDS[type];
  const extra = unknownField(value, field ? ['type', field] : ['type']);
  if (extra) {
    return `its action has the unknown field "${extra}"`;
  }
  switch (type) {
    case 'open': {
      const board = value['board'];
      return isText(board) ? { type, board } : 'its open action names no board';
    }
    case 'speak': {
      const phrase = value['phrase'];
      return isText(phrase) ? { type, phrase } : 'its speak action gives no phrase';
    }
    case 'type': {
      const text = value['text'];
      // A space is a text that can be typed, so only the empty text is refused.
      return typeof text === 'string' && text !== ''
        ? { type, text }
        : 'its type action gives no text';
    }
    case 'media-seek': {
      const seconds = value['seconds'];
      return typeof seconds === 'number' && Number.isFinite(seconds) && seconds !== 0
        ? { type, seconds }
        : 'its media-seek action gives no number of seconds';
    }
    case 'media-page': {
      const direction = value['direction'];
      return isOneOf(PAGE_DIRECTIONS, direction)
        ? { type, direction }
        : `its media-page action has the direction ${show(direction)}, which is not next or previous`;
    }
    default:
      return { type };
  }
}

/** Reads one tile. It gives the tile, or a line that says what is wrong with it. */
function readTile(value: Json, id: string): Tile | string {
  const extra = unknownField(value, TILE_FIELDS);
  if (extra) {
    return `it has the unknown field "${extra}"`;
  }
  const { label, colour, style, hue, icon, caption, symbol, name, action, preview } = value;
  if (!isText(label)) {
    return 'it has no label';
  }
  if (!isOneOf(CELL_COLOURS, colour)) {
    return `its colour ${show(colour)} is not known`;
  }
  if (!isOneOf(CELL_STYLES, style)) {
    return `its style ${show(style)} is not known`;
  }
  if (hue !== undefined && !isOneOf(CELL_HUES, hue)) {
    return `its hue ${show(hue)} is not known`;
  }
  if (icon !== undefined && !isIconName(icon)) {
    return `its icon ${show(icon)} is not known`;
  }
  if ((style === 'bleed' || style === 'signage' || style === 'stage') && icon === undefined) {
    return `a ${style} tile must name an icon`;
  }
  if (caption !== undefined && caption !== true) {
    return `its caption ${show(caption)} is not true`;
  }
  if (symbol !== undefined && !(typeof symbol === 'string' && SYMBOL_FILE.test(symbol))) {
    return `its symbol ${show(symbol)} is not a file name such as "help.svg"`;
  }
  if (style === 'symbol' && symbol === undefined && icon === undefined) {
    return 'a symbol tile must name a symbol or an icon';
  }
  if (name !== undefined && !isText(name)) {
    return 'its name is empty';
  }
  if (preview !== undefined && !isOneOf(MEDIA_KINDS, preview)) {
    return `its preview ${show(preview)} is not music, photos or video`;
  }
  let readActionResult: TileAction | undefined;
  if (action !== undefined) {
    const result = readAction(action);
    if (typeof result === 'string') {
      return result;
    }
    readActionResult = result;
  }
  return {
    id,
    label,
    colour,
    style,
    ...(hue !== undefined && { hue }),
    ...(icon !== undefined && { icon }),
    ...(caption === true && { caption }),
    ...(symbol !== undefined && { symbol }),
    ...(name !== undefined && { name }),
    ...(readActionResult && { action: readActionResult }),
    ...(preview !== undefined && { preview }),
  };
}

/** A board whose own fields are sound. Its cells are read later, when the tiles are known. */
interface BoardShell {
  readonly id: string;
  readonly title: string;
  readonly layout?: LayoutName;
  readonly locked?: true;
  readonly overlay?: true;
  readonly groups: readonly GroupShell[];
}

/** A group whose own fields are sound, with its cells as the file gives them. */
interface GroupShell {
  readonly cells: readonly unknown[];
  readonly media?: MediaKind;
}

/** Reads the fields of one board, without its cells. It gives the board, or a line that says what is wrong. */
function readBoardShell(value: Json, id: string): BoardShell | string {
  const extra = unknownField(value, ['id', 'title', 'layout', 'locked', 'overlay', 'groups']);
  if (extra) {
    return `it has the unknown field "${extra}"`;
  }
  const { title, layout, locked, overlay, groups } = value;
  if (!isText(title)) {
    return 'it has no title';
  }
  if (layout !== undefined && !isLayoutName(layout)) {
    return `its layout ${show(layout)} is not known`;
  }
  if (locked !== undefined && locked !== true) {
    return `its field "locked" is ${show(locked)} and not true`;
  }
  if (overlay !== undefined && overlay !== true) {
    return `its field "overlay" is ${show(overlay)} and not true`;
  }
  if (!Array.isArray(groups)) {
    return 'it has no list of groups';
  }
  const groupShells: GroupShell[] = [];
  for (const group of groups) {
    const cells: unknown = isRecord(group) ? group['cells'] : undefined;
    if (!isRecord(group) || !Array.isArray(cells) || unknownField(group, ['cells', 'media'])) {
      return 'each of its groups must hold a list of cells, and nothing else but the field "media"';
    }
    const media = group['media'];
    if (media !== undefined && !isOneOf(MEDIA_KINDS, media)) {
      return `the field "media" of one of its groups is ${show(media)}, which is not music, photos or video`;
    }
    groupShells.push(media === undefined ? { cells } : { cells, media });
  }
  return {
    id,
    title,
    ...(layout !== undefined && { layout }),
    ...(locked === true && { locked }),
    ...(overlay === true && { overlay }),
    groups: groupShells,
  };
}

/**
 * Checks the contents of cells.json and boards.json and joins each cell to its tile.
 * Data that breaks a rule is skipped and the rest is kept. A faulty tile takes its cells with it,
 * a faulty cell leaves the other cells of its group, and a faulty board is left out whole.
 * When two tiles or two boards share an id, the first is read and the others are skipped,
 * even when the first turns out to be faulty.
 */
export function loadBoards(tilesInput: unknown, boardsInput: unknown): LoadedBoards {
  const faults: string[] = [];

  // Step 1. Read each tile on its own.
  const tiles = new Map<string, Tile>();
  const seenTiles = new Set<string>();
  if (!Array.isArray(tilesInput)) {
    faults.push('cells.json was skipped: it must hold a list of tiles.');
  }
  for (const value of Array.isArray(tilesInput) ? tilesInput : []) {
    const id: unknown = isRecord(value) ? value['id'] : undefined;
    if (!isRecord(value) || !isText(id)) {
      faults.push('A tile was skipped: it has no id.');
      continue;
    }
    if (seenTiles.has(id)) {
      faults.push(`A second tile "${id}" was skipped: an earlier tile already uses that id.`);
      continue;
    }
    seenTiles.add(id);
    const tile = readTile(value, id);
    if (typeof tile === 'string') {
      faults.push(`The tile "${id}" was skipped: ${tile}.`);
    } else {
      tiles.set(id, tile);
    }
  }

  // Step 2. Read the fields of each board.
  const shells = new Map<string, BoardShell>();
  const seenBoards = new Set<string>();
  if (!Array.isArray(boardsInput)) {
    faults.push('boards.json was skipped: it must hold a list of boards.');
  }
  for (const value of Array.isArray(boardsInput) ? boardsInput : []) {
    const id: unknown = isRecord(value) ? value['id'] : undefined;
    if (!isRecord(value) || !isText(id)) {
      faults.push('A board was skipped: it has no id.');
      continue;
    }
    if (seenBoards.has(id)) {
      faults.push(`A second board "${id}" was skipped: an earlier board already uses that id.`);
      continue;
    }
    seenBoards.add(id);
    const shell = readBoardShell(value, id);
    if (typeof shell === 'string') {
      faults.push(`The board "${id}" was skipped: ${shell}.`);
    } else {
      shells.set(id, shell);
    }
  }

  // Step 3. A tile that opens a board that is missing or was skipped is skipped too.
  for (const [id, tile] of tiles) {
    if (tile.action?.type === 'open' && !shells.has(tile.action.board)) {
      faults.push(
        `The tile "${id}" was skipped: it opens the board "${tile.action.board}", which is missing or was skipped.`,
      );
      tiles.delete(id);
    }
  }

  // Step 4. Read the cells and join each one to its tile.
  const boards: Board[] = [];
  for (const shell of shells.values()) {
    const groups = shell.groups.map((groupShell, groupIndex): Group => {
      const cells: Cell[] = [];
      groupShell.cells.forEach((value, cellIndex) => {
        const where = `Cell ${cellIndex + 1} of group ${groupIndex + 1} on the board "${shell.id}" was skipped`;
        if (!isRecord(value) || !isText(value['tile'])) {
          faults.push(`${where}: it names no tile.`);
          return;
        }
        const extra = unknownField(value, ['tile', 'size']);
        if (extra) {
          faults.push(`${where}: it has the unknown field "${extra}".`);
          return;
        }
        const size = value['size'];
        const sizeIsSound =
          size === undefined ||
          isNamedSize(size) ||
          (typeof size === 'number' && Number.isInteger(size) && size >= 1);
        if (!sizeIsSound) {
          faults.push(
            `${where}: its size ${show(size)} is not small, medium, large or a whole number of 1 or more.`,
          );
          return;
        }
        const tile = tiles.get(value['tile']);
        if (!tile) {
          // A tile that was skipped has its own line already. A tile that was never there gets one here.
          if (!seenTiles.has(value['tile'])) {
            faults.push(`${where}: there is no tile "${value['tile']}".`);
          }
          return;
        }
        cells.push(isNamedSize(size) || typeof size === 'number' ? { tile, size } : { tile });
      });
      return groupShell.media === undefined ? { cells } : { cells, media: groupShell.media };
    });
    boards.push({
      id: shell.id,
      title: shell.title,
      ...(shell.layout !== undefined && { layout: shell.layout }),
      ...(shell.locked && { locked: shell.locked }),
      ...(shell.overlay && { overlay: shell.overlay }),
      groups,
    });
  }

  return { boards, faults };
}

/**
 * Writes boards back in the shape of the two data files. The set holds each tile that a cell
 * shows once, so a tile that no cell uses is not in it.
 */
export function toBoardSet(boards: readonly Board[]): BoardSet {
  const tiles = new Map<string, Tile>();
  const records = boards.map(({ groups, ...fields }): BoardRecord => ({
    ...fields,
    groups: groups.map((group) => ({
      cells: group.cells.map(({ tile, size }) => {
        tiles.set(tile.id, tile);
        return size === undefined ? { tile: tile.id } : { tile: tile.id, size };
      }),
      ...(group.media !== undefined && { media: group.media }),
    })),
  }));
  return { tiles: [...tiles.values()], boards: records };
}

/**
 * Reads the set of the store and gives a board by its id. The set is read again when it
 * changes, so a screen that holds a board draws the change.
 */
@Injectable({ providedIn: 'root' })
export class BoardData {
  private readonly store = inject(BoardStore);

  private readonly loaded = computed(() => {
    const { tiles, boards } = this.store.set();
    return loadBoards(tiles, boards);
  });

  private readonly byId = computed(
    () => new Map(this.loaded().boards.map((board) => [board.id, board])),
  );

  /** The set in use, as the edits take it. */
  readonly set = computed(() => toBoardSet(this.loaded().boards));

  constructor() {
    // The caregiver or the developer can find each skipped item in the console.
    // The set in use is told of at once, and each later set when it is read.
    let told = this.loaded();
    this.warn(told);
    effect(() => {
      const loaded = this.loaded();
      if (loaded !== told) {
        told = loaded;
        this.warn(loaded);
      }
    });
  }

  /** Gives the board with this id, or nothing when there is none. */
  board(id: string): Board | undefined {
    return this.byId().get(id);
  }

  /** Changes the set with an edit and stores the result. An edit that gives the same set stores nothing. */
  change(edit: (set: BoardSet) => BoardSet): void {
    const before = this.set();
    const after = edit(before);
    if (after !== before) {
      this.store.save(after);
    }
  }

  private warn({ faults }: LoadedBoards): void {
    for (const fault of faults) {
      console.warn(fault);
    }
  }
}
