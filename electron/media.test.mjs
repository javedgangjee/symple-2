// Tries the functions of electron/media.mjs on made-up folders.
//
// Usage: npm run test:mac
// Each case makes a Music folder in the temp folder of the system that holds
// Abbey Road/01 Come Together.m4a, Abbey Road/cover.jpg, notes.txt, Loose.mp3 and .hidden.mp3,
// and removes it at the end. The cases are MF1 to MF7 of check A4 of
// specs/features/14-music-photos-video/validation.md.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { listMedia, mediaFileFor } from './media.mjs';

const MUSIC_FILES = [
  'Abbey Road/01 Come Together.m4a',
  'Abbey Road/cover.jpg',
  'notes.txt',
  'Loose.mp3',
  '.hidden.mp3',
];

/**
 * Makes a folder in the temp folder that holds `files`, and removes it when `t` ends. It gives
 * the folder with every link followed, as the Mac app resolves it.
 */
function makeFolder(t, files) {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'symple-media-')));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  for (const path of files) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), path);
  }
  return folder;
}

/** The three folders of the Mac app, with the made-up Music folder in place of ~/Music. */
function foldersWith(music) {
  return { music, photos: join(music, 'no-pictures'), video: join(music, 'no-movies') };
}

test('MF1: the list of music holds the two songs with their folder names, in order', async (t) => {
  const music = makeFolder(t, MUSIC_FILES);
  const songs = await listMedia(music, 'music');
  assert.deepEqual(
    songs.map(({ label, detail }) => ({ label, detail })),
    [
      { label: '01 Come Together', detail: 'Abbey Road' },
      { label: 'Loose', detail: undefined },
    ],
  );
});

test('MF2: the list of music holds no entry for cover.jpg, notes.txt or .hidden.mp3', async (t) => {
  const music = makeFolder(t, MUSIC_FILES);
  const ids = (await listMedia(music, 'music')).map((song) => song.id);
  for (const left of ['Abbey Road/cover.jpg', 'notes.txt', '.hidden.mp3']) {
    assert.equal(ids.includes(left), false, left);
  }
  assert.equal(ids.length, 2);
});

test('MF3: the address of "01 Come Together" from the list gives its file', async (t) => {
  const music = makeFolder(t, MUSIC_FILES);
  const songs = await listMedia(music, 'music');
  const song = songs.find((item) => item.label === '01 Come Together');
  assert.ok(song);
  assert.equal(
    await mediaFileFor(foldersWith(music), song.url),
    join(music, 'Abbey Road/01 Come Together.m4a'),
  );
});

test('MF4: a path that leaves the Music folder gets no file', async (t) => {
  const music = makeFolder(t, ['Music/Loose.mp3', 'secret.mp3']);
  const folders = foldersWith(join(music, 'Music'));
  assert.equal(
    await mediaFileFor(folders, 'app://symple/media/music/file/../../secret.mp3'),
    undefined,
  );
  assert.equal(
    await mediaFileFor(folders, 'app://symple/media/music/file/%2e%2e/%2e%2e/secret.mp3'),
    undefined,
  );
});

test('MF5: the address of notes.txt under the music files gets no file', async (t) => {
  const music = makeFolder(t, MUSIC_FILES);
  assert.equal(
    await mediaFileFor(foldersWith(music), 'app://symple/media/music/file/notes.txt'),
    undefined,
  );
});

test('MF6: a Music folder that does not exist gives an empty list and nothing throws', async (t) => {
  const parent = makeFolder(t, []);
  assert.deepEqual(await listMedia(join(parent, 'Music'), 'music'), []);
});

test('MF7: the list of photos holds a.jpg and b.PNG and leaves out c.heic', async (t) => {
  const pictures = makeFolder(t, ['a.jpg', 'b.PNG', 'c.heic']);
  const photos = await listMedia(pictures, 'photos');
  assert.deepEqual(
    photos.map((photo) => photo.label),
    ['a', 'b'],
  );
});
