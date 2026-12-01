import { TestBed } from '@angular/core/testing';
import { AppMediaSources } from './app.config';
import {
  FolderMediaSource,
  IN_MAC_APP,
  SONG_ELEMENT,
  SongElement,
} from './media/folder-media-source';
import { MusicFrom, SpotifyMediaSource } from './media/spotify-media-source';

/** An audio element that plays nothing, so the folder source can be made. */
function silentSong(): SongElement {
  return Object.assign(new EventTarget(), {
    src: '',
    paused: true,
    currentTime: 0,
    duration: Number.NaN,
    play: () => Promise.resolve(),
    pause: () => undefined,
  });
}

describe('AppMediaSources', () => {
  /** Makes the sources of the web app or of the Mac app. */
  function make(inMacApp: boolean): AppMediaSources {
    TestBed.configureTestingModule({
      providers: [
        AppMediaSources,
        { provide: IN_MAC_APP, useValue: inMacApp },
        { provide: SONG_ELEMENT, useFactory: silentSong },
      ],
    });
    return TestBed.inject(AppMediaSources);
  }

  afterEach(() => localStorage.clear());

  it('the web app plays music from Spotify and has no source for photos or video', () => {
    const sources = make(false);
    expect(sources.source('music')).toBe(TestBed.inject(SpotifyMediaSource));
    expect(sources.source('photos')).toBeNull();
    expect(sources.source('video')).toBeNull();
  });

  it('the web app plays music from Spotify whatever Music from holds', () => {
    const sources = make(false);
    TestBed.inject(MusicFrom).set('this-mac');
    expect(sources.source('music')).toBe(TestBed.inject(SpotifyMediaSource));
  });

  it('the Mac app reads photos and video from the folders, and music from where Music from says, at once', () => {
    const sources = make(true);
    const folders = TestBed.inject(FolderMediaSource);
    const music = TestBed.inject(MusicFrom);
    expect(sources.source('photos')).toBe(folders);
    expect(sources.source('video')).toBe(folders);
    expect(sources.source('music')).toBe(folders);

    music.set('spotify');
    expect(sources.source('music')).toBe(TestBed.inject(SpotifyMediaSource));
    expect(sources.source('photos')).toBe(folders);

    music.set('this-mac');
    expect(sources.source('music')).toBe(folders);
  });
});
