import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { Auth } from '../auth/auth';
import { BoardData } from '../boards/board-data';
import { EditMode } from '../edit/edit-mode';
import { IN_MAC_APP } from '../media/folder-media-source';
import { MediaPlayer } from '../media/media-player';
import { MEDIA_SOURCES, MediaKind } from '../media/media-source';
import { SpotifyApi, SpotifyPlaylist } from '../media/spotify-api';
import { SpotifyAuth } from '../media/spotify-auth';
import {
  MUSIC_ORIGINS,
  MusicFrom,
  MusicOrigin,
  SpotifyMediaSource,
} from '../media/spotify-media-source';
import {
  DWELL_STYLES,
  DwellStyle,
  SELECTION_MODES,
  ScanSettings,
  SelectionMode,
  TIME_LIMITS,
} from '../scan/scan-settings';
import { Speech } from '../speech/speech';
import { BoardSyncState } from '../sync/board-sync-state';
import { VOICE_RANGES, VoiceSettings } from '../speech/voice-settings';
import { VOICE_SOURCE } from '../speech/voice-source';
import { THEME_NAMES, Theme, ThemeName } from '../theme/theme';
import { SettingsCategory, SettingsOpen } from './settings-open';
import { Stepper } from './stepper';

/**
 * The categories of the panel, in the order of the list. Both apps show all seven.
 * The template draws the icon of each one by its id, because a Lucide icon can have several parts.
 */
const TABS = [
  { id: 'boards', label: 'Boards' },
  { id: 'selection', label: 'Selection' },
  { id: 'speech', label: 'Speech' },
  { id: 'music', label: 'Music' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'account', label: 'Account' },
  { id: 'about', label: 'About' },
] as const satisfies readonly { id: SettingsCategory; label: string }[];

type TabId = (typeof TABS)[number]['id'];

/**
 * What the Music category says of each folder of the Mac: the name of the folder, what its
 * items are called, and the file endings that Symple reads. The endings are those of
 * electron/media.mjs.
 */
const FOLDERS: Readonly<
  Record<MediaKind, { folder: string; one: string; many: string; endings: string }>
> = {
  music: {
    folder: 'Music',
    one: 'song',
    many: 'songs',
    endings: '.mp3, .m4a, .aac, .wav or .flac',
  },
  photos: {
    folder: 'Pictures',
    one: 'photo',
    many: 'photos',
    endings: '.jpg, .jpeg, .png, .gif or .webp',
  },
  video: { folder: 'Movies', one: 'video', many: 'videos', endings: '.mp4, .m4v, .mov or .webm' },
};

/** The name of each value of the setting Music from of the Mac app. */
const MUSIC_ORIGIN_LABELS: Readonly<Record<MusicOrigin, string>> = {
  'this-mac': 'This Mac',
  spotify: 'Spotify',
};

/** The category that the panel shows each time it opens. */
const FIRST_TAB: TabId = 'boards';

/** The name of each selection mode in the list. */
const MODE_LABELS: Readonly<Record<SelectionMode, string>> = {
  scan: 'Scan',
  step: 'Step',
  cursor: 'Cursor',
  touch: 'Touch',
  dwell: 'Dwell',
};

const DWELL_STYLE_LABELS: Readonly<Record<DwellStyle, string>> = { grow: 'Grow', bar: 'Bar' };

const THEME_LABELS: Readonly<Record<ThemeName, string>> = {
  colours: 'Colours',
  blue: 'Blue',
  purple: 'Purple',
  teal: 'Teal',
  dark: 'Dark',
};

/** One press of a minus or a plus button changes a time by this much, in milliseconds. */
const TIME_STEP = 500;

type TimeName = keyof typeof TIME_LIMITS;

/**
 * The three amounts of the voice. Each is set with a minus and a plus button, as a time is.
 * `less` and `more` name the two buttons, and `text` shows the value.
 */
const AMOUNTS = [
  {
    name: 'rate',
    label: 'Rate',
    less: 'Slower rate',
    more: 'Faster rate',
    text: (value: number) => `${value.toFixed(1)}×`,
  },
  {
    name: 'pitch',
    label: 'Pitch',
    less: 'Lower pitch',
    more: 'Higher pitch',
    text: (value: number) => value.toFixed(1),
  },
  {
    name: 'volume',
    label: 'Volume',
    less: 'Lower volume',
    more: 'Higher volume',
    text: (value: number) => `${Math.round(value * 100)}%`,
  },
] as const;

type AmountName = (typeof AMOUNTS)[number]['name'];

/** Two values of the voice closer than this are the same value. It hides the rounding of decimals. */
const CLOSE = 1e-6;

/** The text that Play a sample speaks. */
export const VOICE_SAMPLE = 'Hello. This is my voice.';

/** Under this width the categories lie in a row above the settings. settings-panel.css uses the same width. */
const NARROW = '(width < 52rem)';

/** The keys that move between the categories, and where each one goes from the category at `at`. */
const TAB_KEYS: Readonly<Record<string, (at: number) => number>> = {
  ArrowDown: (at) => at + 1,
  ArrowRight: (at) => at + 1,
  ArrowUp: (at) => at - 1,
  ArrowLeft: (at) => at - 1,
  Home: () => 0,
  // One place before the first is the last, once the place wraps round the categories.
  End: () => -1,
};

/**
 * The settings panel. It is a caregiver screen, so scanning does not reach it. The caregiver
 * uses it with a pointer, or with the keyboard as the browser gives it.
 *
 * It is a native modal dialog. The browser makes the page behind it inert and closes it on
 * Escape. Each change applies and is stored at once, so the panel has no Save and no Cancel.
 */
@Component({
  selector: 'app-settings-panel',
  imports: [Stepper],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings-panel.html',
  styleUrl: './settings-panel.css',
})
export class SettingsPanel {
  private readonly state = inject(SettingsOpen);
  private readonly auth = inject(Auth);
  private readonly speech = inject(Speech);
  private readonly source = inject(VOICE_SOURCE);
  private readonly themeService = inject(Theme);
  private readonly router = inject(Router);
  private readonly boards = inject(BoardData);
  private readonly edit = inject(EditMode);
  private readonly player = inject(MediaPlayer);
  private readonly sources = inject(MEDIA_SOURCES);
  private readonly spotifyApi = inject(SpotifyApi);
  /** The music source of Spotify, which says which device Symple plays on. */
  protected readonly spotifyMusic = inject(SpotifyMediaSource);
  /** The setting Music from of the Mac app. */
  protected readonly musicFrom = inject(MusicFrom);
  /** Whether this is the Mac app, which reads the media from the folders of the Mac. */
  protected readonly inMacApp = inject(IN_MAC_APP);
  /** The sign in to Spotify, which the Music category starts, shows and ends. */
  protected readonly spotify = inject(SpotifyAuth);
  protected readonly boardSync = inject(BoardSyncState);
  protected readonly scan = inject(ScanSettings);
  protected readonly voice = inject(VoiceSettings);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  /** The two kinds that the Music category tells of after the songs. */
  protected readonly photosAndVideo = ['photos', 'video'] as const;

  /** The categories of the panel. */
  protected readonly tabs = TABS;
  protected readonly modes = SELECTION_MODES;
  protected readonly modeLabels = MODE_LABELS;
  protected readonly dwellStyles = DWELL_STYLES;
  protected readonly dwellStyleLabels = DWELL_STYLE_LABELS;
  protected readonly themes = THEME_NAMES;
  protected readonly themeLabels = THEME_LABELS;
  protected readonly amounts = AMOUNTS;
  protected readonly musicOrigins = MUSIC_ORIGINS;
  protected readonly musicOriginLabels = MUSIC_ORIGIN_LABELS;

  /** The chosen category. Only its settings are shown. */
  protected readonly tab = signal<TabId>(FIRST_TAB);

  /** Whether the categories lie in a row, as they do in a narrow window. Screen readers are told. */
  protected readonly narrow = signal(false);

  protected readonly theme = this.themeService.name;

  /** The voices in the list. */
  protected readonly voices = this.source.voices;

  /**
   * The voice that the list shows as chosen. Until the caregiver picks one, and when the stored
   * voice is not on this device, it is the voice that the source speaks with.
   */
  protected readonly voiceInUse = computed(() => this.source.inUse(this.voice.voice()));

  /** The email address of the account, or nothing when the account has none. */
  protected readonly email = computed(() => this.auth.account()?.email ?? null);

  /**
   * Whether Connect Spotify was pressed in the Mac app. The sign in then goes on in the default
   * browser, so the panel says where to finish it.
   */
  protected readonly inBrowser = signal(false);

  /** The playlists of the Spotify account, or null until they have been read. */
  protected readonly playlists = signal<readonly SpotifyPlaylist[] | null>(null);

  /** Whether the last read of the playlists failed, so the panel says so. */
  protected readonly playlistsFailed = signal(false);

  /** Whether the picked playlist is one of the list, so the list shows it as chosen. */
  protected readonly playlistListed = computed(() => {
    const picked = this.spotify.playlist();
    return this.playlists()?.some((playlist) => playlist.id === picked) ?? false;
  });

  /** What the row of the Spotify player says: the name of the device, or what the check found. */
  protected readonly playerName = computed(() => {
    const device = this.spotifyMusic.device();
    if (device === undefined) {
      return 'Checking';
    }
    return device?.name ?? 'None found';
  });

  /**
   * The line under the playlist when its songs cannot be used, or null. The source says nothing
   * while Spotify is not connected or no playlist is picked, and the template shows the line only
   * for an account that is not known to be free.
   */
  protected readonly songsNotice = computed(() => {
    switch (this.spotifyMusic.songsFound()) {
      case 'none':
        return 'This playlist has no songs that Symple can play. Pick another playlist.';
      case 'failed':
        return 'The songs of this playlist could not be read from Spotify.';
      default:
        return null;
    }
  });

  /** Counts the reads of the playlists, so an answer that comes after a later read is dropped. */
  private playlistReads = 0;

  constructor() {
    this.watchWidth();

    // The panel opens on the first category each time, unless the opener asks for another, as
    // the return from the sign in to Spotify asks for Music. In the Mac app the folders are read
    // again, so the Music category says what they hold now. The Spotify account is read when it
    // is not known yet, as after a reload.
    effect(() => {
      if (this.state.isOpen()) {
        untracked(() => {
          this.tab.set(this.state.category() ?? FIRST_TAB);
          this.inBrowser.set(false);
          if (this.inMacApp) {
            void this.player.refresh();
          }
          void this.spotify.readAccount();
        });
      }
    });

    // The dialog follows the open state. This runs after the page is drawn, so the chosen
    // category can take the focus, and a screen reader starts at the top of the dialog.
    afterRenderEffect(() => {
      const open = this.state.isOpen();
      const dialog = this.dialog().nativeElement;
      untracked(() => {
        if (open && !dialog.open) {
          dialog.showModal();
          this.focusTab(this.tab());
        } else if (!open && dialog.open) {
          dialog.close();
        }
      });
    });

    // While Spotify is connected, opening the Music category reads the playlists of the account,
    // reads the songs of the picked playlist and asks Spotify which device Symple would play on,
    // so the caregiver sees a fault at setup.
    effect(() => {
      if (this.state.isOpen() && this.tab() === 'music' && this.spotify.connected()) {
        untracked(() => {
          void this.readPlaylists();
          void this.spotifyMusic.checkSongs();
          void this.spotifyMusic.checkDevice();
        });
      }
    });

    // A panel that is taken away while it is open, as at a sign out, leaves nothing marked open.
    inject(DestroyRef).onDestroy(() => this.state.close());
  }

  /** Closes the panel. Done, Escape and a press on the dimmed page all end here. */
  protected close(): void {
    this.state.close();
  }

  /** Whether the press that is under way started on the dimmed page. */
  private pressStartedOnPage = false;

  /** Notes where a press starts. Only the backdrop gives the dialog itself as the target. */
  protected onDialogPointerDown(event: PointerEvent): void {
    this.pressStartedOnPage = event.target === this.dialog().nativeElement;
  }

  /**
   * A press on the dimmed page closes the panel. A press that starts inside the panel and ends
   * on the dimmed page, as when text is selected with the mouse, also reports its click on the
   * dialog, and that press must leave the panel open.
   */
  protected onDialogClick(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement && this.pressStartedOnPage) {
      this.close();
    }
    this.pressStartedOnPage = false;
  }

  /**
   * Tab goes round inside the panel. From the last control it goes to the first, and Shift with
   * Tab goes the other way, so the focus never leaves for the browser's own buttons.
   */
  protected onDialogKey(event: KeyboardEvent): void {
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const stops = this.tabStops();
    const first = stops.at(0);
    const last = stops.at(-1);
    const active = this.dialog().nativeElement.ownerDocument.activeElement;
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  protected showTab(id: TabId): void {
    this.tab.set(id);
  }

  /** The arrow keys, Home and End choose another category and give it the focus. */
  protected onTabKey(event: KeyboardEvent, at: number): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    const to = TAB_KEYS[event.key]?.(at);
    if (to === undefined) {
      return;
    }
    event.preventDefault();
    const { id } = this.tabs[(to + this.tabs.length) % this.tabs.length];
    this.tab.set(id);
    this.focusTab(id);
  }

  /**
   * Closes the panel and turns edit mode on for the board on show. A locked board, such as a
   * keyboard, cannot be edited, so home is opened first.
   */
  protected async editBoards(): Promise<void> {
    this.close();
    if (this.boards.board(this.edit.boardId())?.locked) {
      await this.router.navigateByUrl('/');
    }
    this.edit.start();
  }

  /** What a folder of the Mac holds, such as "8 songs in the Music folder", or null when it holds none. */
  protected folderCount(kind: MediaKind): string | null {
    const count = this.player.items(kind).length;
    const { folder, one, many } = FOLDERS[kind];
    return count === 0 ? null : `${count} ${count === 1 ? one : many} in the ${folder} folder`;
  }

  /** What the caregiver can do about a folder of the Mac that holds no items of its kind. */
  protected folderEmpty(kind: MediaKind): string {
    const { folder, many, endings } = FOLDERS[kind];
    return `The ${folder} folder holds no ${many}. Put ${endings} files in the ${folder} folder of this Mac, or in a folder inside it.`;
  }

  /**
   * Starts the sign in to Spotify. The web app leaves for the sign in page of Spotify and comes
   * back to /spotify-callback. The Mac app opens the page in the default browser.
   */
  protected async connectSpotify(): Promise<void> {
    this.inBrowser.set(this.inMacApp);
    await this.spotify.connect();
  }

  /** Removes the sign in to Spotify and the picked playlist from this device. */
  protected disconnectSpotify(): void {
    this.inBrowser.set(false);
    this.spotify.disconnect();
    this.playlistReads += 1;
    this.playlists.set(null);
    this.playlistsFailed.set(false);
    void this.player.check('music');
  }

  /**
   * Keeps the playlist that the caregiver picked, reads its songs, so the category can say when
   * it has none, and lists the music again. The listing shares the read of the songs.
   */
  protected pickPlaylist(id: string): void {
    if (id === '') {
      return;
    }
    this.spotify.pickPlaylist(id);
    void this.spotifyMusic.checkSongs();
    void this.player.check('music');
  }

  /** Asks Spotify again which device Symple would play on. */
  protected checkSpotifyPlayer(): void {
    void this.spotifyMusic.checkDevice();
  }

  /**
   * Sets where the music of the Mac app comes from. A song that plays from the other source is
   * paused first, so two songs never play at once, and the music is listed again from the new one.
   */
  protected setMusicFrom(origin: MusicOrigin): void {
    const before = this.sources.source('music');
    this.musicFrom.set(origin);
    if (
      before !== null &&
      before !== this.sources.source('music') &&
      before.playing()?.paused === false
    ) {
      void before.pause().catch(() => undefined);
    }
    void this.player.check('music');
  }

  /**
   * Reads the playlists of the Spotify account. When no playlist is picked yet, the first one is
   * picked, so the list never shows a playlist as chosen that is not in use.
   */
  private async readPlaylists(): Promise<void> {
    const read = ++this.playlistReads;
    try {
      const playlists = await this.spotifyApi.playlists();
      if (read !== this.playlistReads) {
        return;
      }
      this.playlists.set(playlists);
      this.playlistsFailed.set(false);
      const first = playlists.at(0);
      if (this.spotify.playlist() === null && first !== undefined) {
        this.pickPlaylist(first.id);
      }
    } catch {
      if (read === this.playlistReads) {
        this.playlistsFailed.set(this.playlists() === null);
      }
    }
  }

  protected setMode(value: string): void {
    this.scan.setFromText('selectionMode', value);
  }

  /** A time as the panel shows it, in seconds with one decimal place. */
  protected seconds(ms: number): string {
    return (ms / 1000).toFixed(1);
  }

  /** The unit of a time for screen readers, which hear the whole word. */
  protected unit(ms: number): string {
    return ms === 1000 ? 'second' : 'seconds';
  }

  /** Whether a time is at its shortest (`-1`) or at its longest (`1`), so that button does nothing. */
  protected atLimit(name: TimeName, direction: 1 | -1): boolean {
    const value = this.scan[name]();
    const { min, max } = TIME_LIMITS[name];
    return direction === 1 ? value >= max : value <= min;
  }

  /**
   * Makes a time one step shorter or longer. A time that is not on a step moves to the next
   * step in that direction. The buttons stay in the tab order at the ends of the range, so the
   * focus is not lost there, and a press at the end changes nothing.
   */
  protected stepTime(name: TimeName, direction: 1 | -1): void {
    if (this.atLimit(name, direction)) {
      return;
    }
    const value = this.scan[name]();
    const { min, max } = TIME_LIMITS[name];
    const next =
      direction === 1
        ? Math.floor(value / TIME_STEP) * TIME_STEP + TIME_STEP
        : Math.ceil(value / TIME_STEP) * TIME_STEP - TIME_STEP;
    this.scan.setFromText(name, String(Math.min(max, Math.max(min, next))));
  }

  /** Whether the rate, the pitch or the volume is at its lowest (`-1`) or at its highest (`1`). */
  protected atVoiceLimit(name: AmountName, direction: 1 | -1): boolean {
    const value = this.voice[name]();
    const { min, max } = VOICE_RANGES[name];
    return direction === 1 ? value >= max - CLOSE : value <= min + CLOSE;
  }

  /**
   * Makes the rate, the pitch or the volume one step lower or higher. A value that is not on a
   * step moves to the next step in that direction. A press at the end of the range changes nothing.
   */
  protected stepVoice(name: AmountName, direction: 1 | -1): void {
    if (this.atVoiceLimit(name, direction)) {
      return;
    }
    const { min, max, step } = VOICE_RANGES[name];
    const steps = this.voice[name]() / step;
    const next =
      (direction === 1 ? Math.floor(steps + CLOSE) + 1 : Math.ceil(steps - CLOSE) - 1) * step;
    // Two decimal places drop the rounding error of the sum, so 0.7000000000000001 is stored as 0.7.
    this.voice.setFromText(name, String(Number(Math.min(max, Math.max(min, next)).toFixed(2))));
  }

  protected setTheme(value: string): void {
    const name = THEME_NAMES.find((theme) => theme === value);
    if (name) {
      this.themeService.set(name);
    }
  }

  /** Speaks the sample with the chosen voice, rate, pitch and volume. It stops a speech that runs. */
  protected playSample(): void {
    this.speech.say(VOICE_SAMPLE);
  }

  /** Signs the caregiver out and closes the panel. The auth service then opens the sign in screen. */
  protected signOut(): void {
    this.close();
    // A sign out only clears the sign in stored on this device, so there is no failure to show.
    void this.auth.signOut().catch(() => undefined);
  }

  private focusTab(id: TabId): void {
    this.dialog().nativeElement.querySelector<HTMLElement>(`#settings-tab-${id}`)?.focus();
  }

  /** The controls that Tab stops on, in order. A group of radio buttons takes one stop, on the chosen one. */
  private tabStops(): HTMLElement[] {
    const candidates = this.dialog().nativeElement.querySelectorAll<HTMLElement>(
      'a[href], button, select, input, [tabindex]',
    );
    return Array.from(candidates).filter(
      (element) =>
        element.tabIndex >= 0 &&
        element.closest('[hidden]') === null &&
        !(element instanceof HTMLInputElement && element.type === 'radio' && !element.checked),
    );
  }

  /** Follows the width of the window, where the browser can tell of it. */
  private watchWidth(): void {
    const view = inject(DOCUMENT).defaultView;
    if (typeof view?.matchMedia !== 'function') {
      return;
    }
    const query = view.matchMedia(NARROW);
    const update = () => this.narrow.set(query.matches);
    update();
    query.addEventListener('change', update);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', update));
  }
}
