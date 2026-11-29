// Lists the songs, the photos and the videos of the Mac, and maps an address of them to a file.
//
// The Mac app reads plain files from three folders: ~/Music, ~/Pictures and ~/Movies, with the
// folders inside them. electron/main.mjs answers two kinds of address under app://symple/media/
// with the functions below:
//
//   app://symple/media/<kind>/list         the items of a kind, as JSON
//   app://symple/media/<kind>/file/<path>  one file of a kind, where <path> is the place of the
//                                          file inside the folder of the kind, each part percent
//                                          encoded
//
// The kind is `music`, `photos` or `video`. A file address that leaves the folder of its kind,
// or names a file with an ending of another kind, gets no file. This module does not import
// Electron, so `node --test` can run its tests in electron/media.test.mjs. They are cases MF1 to
// MF7 of check A4 of specs/features/14-music-photos-video/validation.md.

import { realpath, readdir, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { APP_HOST, APP_ORIGIN, APP_SCHEME } from './files.mjs';

/** The kinds of media, each with the endings of its files and the type that each ending is sent as. */
export const MEDIA_TYPES = {
  music: {
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.wav': 'audio/wav',
    '.flac': 'audio/flac',
  },
  photos: {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
  },
  video: {
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
  },
};

/** The names of the kinds, in the order of the home screen. */
export const MEDIA_KINDS = Object.keys(MEDIA_TYPES);

// A list walks at most this many folders deep below the folder of its kind. The Music app keeps
// its songs four folders deep, in Music/Media.localized/Music/<artist>/<album>.
export const MOST_DEPTH = 6;
// A list holds at most this many items. A person who scans turns six items a page, so a longer
// list could not be reached anyway.
export const MOST_ITEMS = 2000;
// A list reads at most this many names from the disk, files and folders together, so a huge
// folder cannot keep the Mac app busy for long.
export const MOST_ENTRIES = 20000;

// The endings of the folders that macOS shows as one file, such as the library of the Photos
// app. The list never walks into them, because they are not the plain files of the user.
const BUNDLE_ENDINGS = new Set([
  '.photoslibrary',
  '.photolibrary',
  '.migratedphotolibrary',
  '.aplibrary',
  '.musiclibrary',
  '.tvlibrary',
  '.imovielibrary',
  '.theater',
  '.fcpbundle',
  '.app',
  '.bundle',
  '.framework',
  '.plugin',
  '.lrdata',
  '.lrlibrary',
]);
// The library of Photo Booth is such a folder too, but its name has no ending.
const BUNDLE_NAMES = new Set(['photo booth library']);

const LIST_PATH = 'list';
const FILE_PATH = 'file';

/** Compares two names as a person reads them: with no regard to case, and with numbers in order. */
const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/**
 * Gives the three folders of the media. `asked` holds the values of the start options
 * --music-folder, --pictures-folder and --movies-folder, each an empty text when it is not given.
 * A folder that is not asked for is the folder of macOS inside `home`.
 */
export function mediaFolders({ home, asked }) {
  return {
    music: asked.music || join(home, 'Music'),
    photos: asked.photos || join(home, 'Pictures'),
    video: asked.video || join(home, 'Movies'),
  };
}

/**
 * Tells what an address under app://symple/media/ asks for: `{ kind, list: true }` for the list
 * of a kind, `{ kind, parts }` for a file, with the decoded parts of its path, or `null` for an
 * address of media that is not one of the two. It gives undefined for an address that is not
 * under app://symple/media/<kind>/ at all, which the build answers. It never throws.
 */
export function mediaRequest(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return undefined;
  }
  if (url.protocol !== `${APP_SCHEME}:` || url.host !== APP_HOST) return undefined;
  // The parts stay percent encoded here, so an encoded `/` cannot add a part.
  const [, top, kind, what, ...rest] = url.pathname.split('/');
  if (top !== 'media' || !Object.hasOwn(MEDIA_TYPES, kind)) return undefined;
  if (what === LIST_PATH && rest.length === 0) return { kind, list: true };
  if (what !== FILE_PATH || rest.length === 0) return null;
  const parts = [];
  for (const encoded of rest) {
    const part = decodePart(encoded);
    if (part === undefined) return null;
    parts.push(part);
  }
  return { kind, parts };
}

/**
 * Gives the absolute path of the file that a file address names, or undefined when there is
 * none. `folders` are the three folders of `mediaFolders`. The file must have an ending of its
 * kind, lie inside the folder of its kind once every link is followed, and be a regular file.
 * A hidden file or folder, a part `..`, and a folder that macOS shows as one file get nothing.
 * It never throws.
 */
export async function mediaFileFor(folders, address) {
  const request = mediaRequest(address);
  if (!request?.parts) return undefined;
  const { kind, parts } = request;
  const name = parts.at(-1);
  if (!hasEnding(kind, name) || parts.slice(0, -1).some(isBundle)) return undefined;
  try {
    const root = await realpath(resolve(folders[kind]));
    const file = await realpath(join(root, ...parts));
    if (!file.startsWith(root + sep)) return undefined;
    return (await stat(file)).isFile() ? file : undefined;
  } catch {
    // The folder or the file does not exist, or macOS refuses to read it.
    return undefined;
  }
}

/**
 * Lists the files of a kind in a folder and the folders inside it, as the items of the board.
 * Each item has the id of its place inside the folder, its file name with no ending as its label,
 * and its file address. A song inside a folder also has the name of that folder as its detail,
 * which is the album in the folders of the Music app.
 *
 * The items are in the order of their places, compared part by part as a person reads them, so
 * "Abbey Road/01 Come Together" comes before "Loose" and "Song 2" before "Song 10". Hidden files
 * and folders, links, files of other kinds and the folders that macOS shows as one file are left
 * out. A folder that does not exist or cannot be read gives no items, and nothing throws.
 */
export async function listMedia(folder, kind) {
  const found = [];
  const budget = { entries: MOST_ENTRIES };
  await walk(resolve(folder), [], kind, found, budget);
  found.sort(comparePlaces);
  return found.slice(0, MOST_ITEMS).map((parts) => itemOf(kind, parts));
}

/**
 * Reads a Range header for a file of `size` bytes. It gives `{ start, end }` for one range that
 * can be sent, with `end` the last byte, `'unsatisfiable'` for a range that lies past the end of
 * the file, and undefined when the whole file is sent, which is also the answer to a header that
 * cannot be read or that asks for several ranges.
 */
export function rangeOf(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '');
  if (!match || (match[1] === '' && match[2] === '')) return undefined;
  if (match[1] === '') {
    // A suffix range asks for the last bytes of the file.
    const length = Number(match[2]);
    if (length === 0) return 'unsatisfiable';
    return { start: Math.max(0, size - length), end: size - 1 };
  }
  const start = Number(match[1]);
  const end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  if (start >= size) return 'unsatisfiable';
  return start > end ? undefined : { start, end };
}

/** The type that a file of a kind is sent as. */
export function typeOf(kind, file) {
  return MEDIA_TYPES[kind][extname(file).toLowerCase()];
}

/** Gives the item of a file from the parts of its place inside the folder. */
function itemOf(kind, parts) {
  const name = parts.at(-1);
  const label = name.slice(0, name.length - extname(name).length);
  const id = parts.join('/');
  const url = `${APP_ORIGIN}/media/${kind}/${FILE_PATH}/${parts.map(encodeURIComponent).join('/')}`;
  const folder = parts.at(-2);
  return kind === 'music' && folder !== undefined
    ? { id, label, detail: folder, url }
    : { id, label, url };
}

/**
 * Adds to `found` the place of each file of a kind in `folder` and the folders inside it, down
 * to MOST_DEPTH, while `budget` has names left to read. `parts` is the place of `folder`.
 */
async function walk(folder, parts, kind, found, budget) {
  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch {
    // The folder does not exist, or macOS refuses to read it, as it does for the folder of the
    // Music app when the app has no leave to read it.
    return;
  }
  entries.sort((a, b) => collator.compare(a.name, b.name));
  for (const entry of entries) {
    if (budget.entries <= 0 || found.length >= MOST_ITEMS) return;
    budget.entries -= 1;
    // A link is not followed, so no list leads outside the folder and none goes round in a loop.
    if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
    const place = [...parts, entry.name];
    if (entry.isDirectory()) {
      if (parts.length < MOST_DEPTH && !isBundle(entry.name)) {
        await walk(join(folder, entry.name), place, kind, found, budget);
      }
    } else if (entry.isFile() && hasEnding(kind, entry.name)) {
      found.push(place);
    }
  }
}

/** Compares two places part by part, as a person reads them. Two places that read the same keep a fixed order. */
function comparePlaces(a, b) {
  for (let index = 0; index < Math.min(a.length, b.length); index++) {
    const order = collator.compare(a[index], b[index]);
    if (order !== 0) return order;
  }
  if (a.length !== b.length) return a.length - b.length;
  const first = a.join('/');
  const second = b.join('/');
  return first < second ? -1 : first > second ? 1 : 0;
}

/** Tells whether a file name has an ending of a kind, with no regard to case. */
function hasEnding(kind, name) {
  return Object.hasOwn(MEDIA_TYPES[kind], extname(name).toLowerCase());
}

/** Tells whether a folder name is that of a folder that macOS shows as one file. */
function isBundle(name) {
  return BUNDLE_ENDINGS.has(extname(name).toLowerCase()) || BUNDLE_NAMES.has(name.toLowerCase());
}

/**
 * Decodes one part of the path of a file address, or gives undefined for a part that must not be
 * used: one that is empty, is hidden or is `..`, or that holds a slash, a backslash or a NUL.
 */
function decodePart(encoded) {
  let part;
  try {
    part = decodeURIComponent(encoded);
  } catch {
    // The percent encoding is bad.
    return undefined;
  }
  if (part === '' || part.startsWith('.') || /[/\\\0]/.test(part)) return undefined;
  return part;
}
