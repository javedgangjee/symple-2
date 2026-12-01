// Checks the Mac app and its disk image that `npm run mac` leaves in release/.
//
// Usage: npm run mac
//        node scripts/check-mac.mjs
// It runs the cases of check A5 of specs/features/10-mac-app/validation.md, and case PK7 of step 4
// of specs/features/14-music-photos-video/plan.md, and exits with an error when any case fails. It reads the app that electron-builder leaves next to the disk image in
// release/, which is the app that the disk image holds. Cases PK2 to PK5 read it with the tools of
// macOS: plutil, lipo and codesign. Case PK4 lists the files in the archive app.asar of the app
// with the package @electron/asar, which comes with electron-builder.

import { listPackage } from '@electron/asar';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RELEASE = join(ROOT, 'release');
const { version: VERSION } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

const APP_NAME = 'Symple';
const APP_ID = 'com.symple-aac.symple';
// The scheme that Spotify returns to after the sign in, as symple://spotify-callback.
const SCHEME = 'symple';
const ARCHS = ['x86_64', 'arm64'];
// The files that show the app holds the build and the code of the main process.
const MUST_HOLD = [
  'dist/symple/browser/index.html',
  'electron/main.mjs',
  'electron/files.mjs',
  'electron/data-folder.mjs',
  'package.json',
];
// The folders of the project that must stay out of the app.
const MUST_NOT_HOLD = ['node_modules', 'specs', 'context', 'e2e', 'src'];

const failures = [];

/** Runs one case and records each problem it finds. */
function check(id, title, run) {
  const problems = [];
  try {
    run(problems);
  } catch (error) {
    problems.push(`it could not run: ${error.message}`);
  }
  if (problems.length === 0) {
    console.log(`ok   ${id} ${title}`);
    return;
  }
  console.log(`FAIL ${id} ${title}`);
  const shown = problems.slice(0, 20);
  for (const problem of shown) {
    console.log(`       ${problem}`);
  }
  if (problems.length > shown.length) {
    console.log(`       and ${problems.length - shown.length} more.`);
  }
  failures.push(id);
}

/** Runs a command and gives its output. It throws with the error text when the command fails. */
function run(command, ...args) {
  try {
    return execFileSync(command, args, { cwd: ROOT, encoding: 'utf8', stdio: 'pipe' });
  } catch (error) {
    throw new Error(`${command} failed: ${String(error.stderr || error.message).trim()}`);
  }
}

/** The files of release/, or an empty list when the folder does not exist. */
function releaseFiles() {
  return existsSync(RELEASE) ? readdirSync(RELEASE) : [];
}

/** The path of Symple.app in a folder of release/, such as mac-universal, or undefined. */
function findApp() {
  for (const name of releaseFiles()) {
    const app = join(RELEASE, name, `${APP_NAME}.app`);
    if (existsSync(app)) {
      return app;
    }
  }
  return undefined;
}

/** One value of Info.plist of the app. */
function plistValue(app, key) {
  const plist = join(app, 'Contents', 'Info.plist');
  return run('plutil', '-extract', key, 'raw', '-o', '-', plist).trim();
}

/** The schemes that Info.plist of the app registers, under CFBundleURLTypes. None gives an empty list. */
function plistSchemes(app) {
  const plist = join(app, 'Contents', 'Info.plist');
  let types;
  try {
    types = JSON.parse(run('plutil', '-extract', 'CFBundleURLTypes', 'json', '-o', '-', plist));
  } catch {
    // The key is not there, so the app registers no scheme.
    return [];
  }
  return Array.isArray(types) ? types.flatMap((type) => type?.CFBundleURLSchemes ?? []) : [];
}

/** Every file under `folder`, as paths relative to it with forward slashes. */
function filesUnder(folder) {
  const found = [];
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) {
      found.push(...filesUnder(path).map((file) => `${name}/${file}`));
    } else {
      found.push(name);
    }
  }
  return found;
}

/**
 * The files of the app's own code: those in the archive app.asar, those that electron-builder left
 * beside it in app.asar.unpacked, and those in a plain folder app when there is no archive.
 */
function appFiles(app) {
  const resources = join(app, 'Contents', 'Resources');
  const files = [];
  const archive = join(resources, 'app.asar');
  if (existsSync(archive)) {
    // The archive lists its files from its root, as /dist/symple/browser/index.html.
    files.push(...listPackage(archive, { isPack: false }).map((file) => file.slice(1)));
  }
  for (const folder of ['app.asar.unpacked', 'app']) {
    if (existsSync(join(resources, folder))) {
      files.push(...filesUnder(join(resources, folder)));
    }
  }
  return files.map((file) => file.split(sep).join('/'));
}

const app = findApp();

/** Records a problem when there is no app, so the cases that read it say why they failed. */
function needApp(problems) {
  if (app === undefined) {
    problems.push(`release/ holds no ${APP_NAME}.app. Run npm run mac first.`);
  }
  return app !== undefined;
}

check('PK1', `release/ holds one disk image with the version ${VERSION}.`, (problems) => {
  const images = releaseFiles().filter((name) => name.endsWith('.dmg'));
  if (images.length !== 1) {
    problems.push(`release/ holds ${images.length} disk images, and it should hold one.`);
  }
  for (const image of images) {
    if (!image.includes(VERSION)) {
      problems.push(`${image} does not have the version ${VERSION} in its name.`);
    }
  }
});

check('PK2', 'Info.plist gives the name, the id and the version.', (problems) => {
  if (!needApp(problems)) {
    return;
  }
  const expected = {
    CFBundleName: APP_NAME,
    CFBundleIdentifier: APP_ID,
    CFBundleShortVersionString: VERSION,
  };
  for (const [key, value] of Object.entries(expected)) {
    const found = plistValue(app, key);
    if (found !== value) {
      problems.push(`${key} is "${found}", and it should be "${value}".`);
    }
  }
});

check('PK3', `The program file runs on ${ARCHS.join(' and ')}.`, (problems) => {
  if (!needApp(problems)) {
    return;
  }
  const program = join(app, 'Contents', 'MacOS', plistValue(app, 'CFBundleExecutable'));
  const archs = run('lipo', '-archs', program).trim().split(/\s+/);
  for (const arch of ARCHS) {
    if (!archs.includes(arch)) {
      problems.push(`lipo lists ${archs.join(', ')}, which leaves out ${arch}.`);
    }
  }
});

check(
  'PK4',
  'The app holds the build and electron/, and nothing else of the project.',
  (problems) => {
    if (!needApp(problems)) {
      return;
    }
    const files = appFiles(app);
    if (files.length === 0) {
      problems.push('the app holds no app.asar and no folder app.');
      return;
    }
    for (const file of MUST_HOLD) {
      if (!files.includes(file)) {
        problems.push(`the app does not hold ${file}.`);
      }
    }
    for (const file of files) {
      const top = file.split('/')[0];
      if (MUST_NOT_HOLD.includes(top) || file.split('/').includes('node_modules')) {
        problems.push(`the app holds ${file}.`);
      }
    }
  },
);

check('PK5', 'codesign --verify --deep accepts the app.', (problems) => {
  if (!needApp(problems)) {
    return;
  }
  run('codesign', '--verify', '--deep', app);
});

check('PK6', 'git tracks no file under release/, and .gitignore names /release/.', (problems) => {
  const tracked = run('git', 'ls-files', '--', 'release').trim();
  if (tracked !== '') {
    problems.push(`git tracks ${tracked.split('\n').join(', ')}.`);
  }
  const ignore = readFileSync(join(ROOT, '.gitignore'), 'utf8').split('\n');
  if (!ignore.includes('/release/')) {
    problems.push('.gitignore has no line /release/.');
  }
});

check('PK7', `Info.plist names the scheme ${SCHEME}, which Spotify returns to.`, (problems) => {
  if (!needApp(problems)) {
    return;
  }
  const schemes = plistSchemes(app);
  if (!schemes.includes(SCHEME)) {
    problems.push(
      schemes.length === 0
        ? 'Info.plist registers no scheme.'
        : `Info.plist registers ${schemes.join(', ')}, which leaves out ${SCHEME}.`,
    );
  }
});

if (failures.length > 0) {
  console.error(`check-mac: ${failures.length} case(s) failed: ${failures.join(', ')}.`);
  process.exit(1);
}
console.log(`check-mac: every case passed for ${relative(ROOT, app)}.`);
