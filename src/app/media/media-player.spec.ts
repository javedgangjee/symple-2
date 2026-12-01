import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { FakeMediaSource } from './fake-media-source';
import { MediaPlayer } from './media-player';
import { MEDIA_SOURCES, MediaItem } from './media-source';

@Component({ template: '' })
class Blank {}

function labels(items: readonly MediaItem[]): string[] {
  return items.map((item) => item.label);
}

describe('MediaPlayer', () => {
  let source: FakeMediaSource;
  let player: MediaPlayer;
  let router: Router;

  /** The song of the fake with this number, such as Song 2. */
  function song(number: number): MediaItem {
    return source.items.music[number - 1];
  }

  beforeEach(() => {
    source = new FakeMediaSource();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: Blank },
          { path: 'board/:id', component: Blank },
        ]),
        { provide: MEDIA_SOURCES, useValue: source },
      ],
    });
    player = TestBed.inject(MediaPlayer);
    router = TestBed.inject(Router);
  });

  it('MP1: the first page of the music list holds Song 1 to Song 6', async () => {
    await player.refresh();
    expect(labels(player.page('music'))).toEqual([
      'Song 1',
      'Song 2',
      'Song 3',
      'Song 4',
      'Song 5',
      'Song 6',
    ]);
  });

  it('MP2: a turn forward shows Song 7 and Song 8, and a second turn stays there', async () => {
    await player.refresh();
    player.turn('music', 'next');
    expect(labels(player.page('music'))).toEqual(['Song 7', 'Song 8']);
    player.turn('music', 'next');
    expect(labels(player.page('music'))).toEqual(['Song 7', 'Song 8']);
    expect(player.hasNextPage('music')).toBe(false);
    expect(player.hasPreviousPage('music')).toBe(true);
  });

  it('MP3: a turn back on the first page changes nothing', async () => {
    await player.refresh();
    player.turn('music', 'previous');
    expect(labels(player.page('music')).at(0)).toBe('Song 1');
    expect(labels(player.page('music')).at(-1)).toBe('Song 6');
  });

  it('MP4: a pick on Song 2 tells the source to play it', async () => {
    await player.refresh();
    await player.pick('music', song(2));
    expect(source.calls).toEqual([{ kind: 'play', id: 'song-2' }]);
    expect(player.playing()?.label).toBe('Song 2');
  });

  it('MP5: Next song plays Song 3, and Previous song twice plays Song 1', async () => {
    await player.refresh();
    await player.pick('music', song(2));
    await player.next();
    expect(player.playing()?.label).toBe('Song 3');
    await player.previous();
    await player.previous();
    expect(player.playing()?.label).toBe('Song 1');
  });

  it('MP6: Play or pause pauses the song, and a second one plays it again', async () => {
    await player.refresh();
    await player.pick('music', song(2));
    await player.toggle();
    expect(player.paused()).toBe(true);
    await player.toggle();
    expect(player.paused()).toBe(false);
    expect(player.playing()?.label).toBe('Song 2');
    expect(source.calls.slice(1)).toEqual([{ kind: 'pause' }, { kind: 'resume' }]);
  });

  it('MP7: a source with no songs gives an empty list, and music is not ready', async () => {
    source.items.music = [];
    await player.refresh();
    expect(player.items('music')).toEqual([]);
    expect(player.ready('music')).toBe(false);
    expect(player.ready('photos')).toBe(true);
  });

  it('MP8: a pick that fails makes music not ready and asks for the home screen', async () => {
    await router.navigateByUrl('/board/music');
    await player.refresh();
    source.fails = true;
    await player.pick('music', song(2));
    expect(player.ready('music')).toBe(false);
    expect(router.url).toBe('/');
  });

  it('F2f: a video that cannot be played is left out of the later lists, and home does not open', async () => {
    await router.navigateByUrl('/board/video-player');
    await player.refresh();
    const [first, second] = source.items.video;
    player.drop('video', first);
    expect(router.url).toBe('/board/video-player');
    await player.check('video');
    expect(player.items('video')).toEqual([second]);
    expect(player.ready('video')).toBe(true);
    // The other kinds keep every item.
    expect(player.items('music')).toHaveLength(8);
  });

  it('F4a: a pause of the music that fails does not keep a picked video from opening', async () => {
    await router.navigateByUrl('/board/video');
    await player.refresh();
    await player.pick('music', song(2));
    source.fails = true;
    await player.pick('video', source.items.video[1]);
    expect(player.viewed('video')?.label).toBe('Video 2');
    expect(router.url).toBe('/board/video');
    expect(player.ready('music')).toBe(true);
  });

  it('MP9: the song that the source says now plays is the item that plays', async () => {
    await player.refresh();
    source.nowPlays('song-5');
    expect(player.playing()?.label).toBe('Song 5');
  });

  it('PV9: the previews are the first photo and the first video, and no photo gives no preview', async () => {
    await player.refresh();
    expect(player.preview('photos')?.label).toBe('Photo 1');
    expect(player.preview('video')?.label).toBe('Video 1');

    source.items.photos = [];
    await player.refresh();
    expect(player.preview('photos')).toBeNull();
    expect(player.preview('video')?.label).toBe('Video 1');
  });
});
