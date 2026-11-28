# Feature 10: Mac app. Validation

The numbers in brackets are the items in requirements.md that a check covers. "The Mac app" is Symple packaged with Electron, "the build" is `dist/symple/browser`, and "the disk image" is the `.dmg` file in `release/`. In the automated checks the Mac app runs from the folder of the repo with a fresh data folder, and Firebase is answered by canned replies.

## Automated checks

### A1. Build, lint and format (1, 7)

Commands: `npm run build`, `npm run lint` and `npm run format:check`

- Each ends with no errors, and the build writes `dist/symple/browser/index.html`.

### A2. The tests of the web app (7)

Commands: `npm test` and `npm run e2e`

- Every test that passed before the feature still passes. No test file of the web app is changed.

### A3. Unit tests of the Electron code (5, 9, 10)

Command: `npm run test:mac`

The tests are in `electron/files.test.mjs`. Each case uses a made-up build folder that holds `index.html`, `main-ABC123.js`, `symbols/help.svg` and `media/font.woff2`.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| FL1 | `app://symple/` | The file is `index.html`. |
| FL2 | `app://symple/main-ABC123.js` | The file is `main-ABC123.js`. |
| FL3 | `app://symple/symbols/help.svg` | The file is `symbols/help.svg`. |
| FL4 | `app://symple/board/needs` | The file is `index.html`. |
| FL5 | `app://symple/sign-in?next=home#top` | The file is `index.html`. |
| FL6 | `app://symple/symbols/missing.svg` | No file is returned. |
| FL7 | `app://symple/../package.json` and `app://symple/%2e%2e/package.json` | No file is returned for either. |
| FL8 | `app://other/index.html` and `https://symple/index.html` | No file is returned for either. |
| FL9 | `app://symple/symbols/help%20me.svg`, with the file `symbols/help me.svg` added to the folder | The file is `symbols/help me.svg`. |

The three cases below were added on 2026-11-27 for finding 2 of review.md, which says that a start from the repo shares the data folder and the single-copy lock of the installed app. They are in `electron/data-folder.test.mjs`.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| DF1 | The installed app, with no data folder asked for. | No folder is set, so Electron keeps `~/Library/Application Support/Symple`. |
| DF2 | A start from the repo, with no data folder asked for. | The folder is `Symple Dev` inside the folder of macOS for the data of apps. |
| DF3 | The data folder `/tmp/data` is asked for with `--user-data-dir`, in the installed app and in a start from the repo. | The folder is `/tmp/data` for both. |

### A4. End to end tests of the Mac app (2, 5, 9, 10, 11, 15, 16, 17, 18)

Command: `npm run e2e:mac`

The tests are in `e2e/electron/mac-app.spec.ts`. Unless a case says otherwise, the caregiver is signed in.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| MA1 | The Mac app is started with nobody signed in. | One window opens at an address under `app://symple/` and shows the sign in screen. |
| MA2 | The caregiver signs in. | The home screen shows its four cells. |
| MA3 | The home screen is shown. | The font Libre Franklin is loaded, by `document.fonts.check`. |
| MA4 | The board Needs is opened. | The image of its first symbol has a natural width above 0. |
| MA5 | The board Needs is shown and the window is reloaded. | The board Needs is shown again, at `app://symple/board/needs`. |
| MA6 | The caregiver is signed in, the Mac app is quit and started again with the same data folder. | The home screen is shown, with no sign in screen. |
| MA7 | The home screen is shown in `step` mode. Tab is pressed twice and then Enter twice. | The highlight moves to the second group, and the board of its first cell opens. No menu takes the keys. |
| MA8 | The settings panel is opened and the link "Source code" is pressed. | The address of the repo is handed to the default browser, which the test replaces with a stand-in. The window still shows `app://symple/`, and no second window opens. |
| MA9 | The page sets `location.href` to `https://example.com/`. | The window still shows an address under `app://symple/`. |
| MA10 | The page reads `window.require` and `window.process`. | Both are undefined. |
| MA11 | A second copy of the Mac app is started with the same data folder. | The second copy ends, and the first still has its one window. |
| MA12 | The window is closed. | The Mac app ends. |
| MA13 | The Firestore and Firebase Auth calls are blocked and the Mac app is started again, signed in. | The home screen is shown and the board Needs opens. |
| MA14 | The home screen is shown. | The window is at least 1024 wide and 768 high, and it cannot be set to 800 by 600. |
| MA15 | The Mac app is running with its window open. | No power save blocker of Electron is started. Added on 2026-11-26, when the user decided that the Mac app does not keep the Mac awake. |
| MA16 | The board Needs is shown and the page of the window is made to crash. | The window shows the board Needs again, at `app://symple/board/needs`. Added on 2026-11-27 for finding 1 of review.md, which says that a crashed page leaves a dead window. |
| MA17 | The page asks whether it may read the location, and asks for leave to show notifications. | Both answers are `denied`. Added on 2026-11-27 for finding 3 of review.md, which says that the window grants every permission a page asks for. |

### A5. The package (1, 19, 21, 22, 23)

Command: `npm run mac`, then `node scripts/check-mac.mjs`

Step 3 of plan.md, which packages the Mac app, creates `scripts/check-mac.mjs`.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| PK1 | The folder `release/`. | It holds one disk image whose name has the version of `package.json`. |
| PK2 | `Info.plist` of the app. | The name is Symple, the id is `com.symple-aac.symple`, and the version is the version of `package.json`. |
| PK3 | The program file of the app, read with `lipo -archs`. | It lists `x86_64` and `arm64`. |
| PK4 | The files inside the app. | They hold the build and the folder `electron/`. They hold no `node_modules` folder of the project, no file under `specs/`, `context/`, `e2e/` or `src/`. |
| PK5 | `codesign --verify --deep` on the app. | It ends with no error. |
| PK6 | The tracked files. | No tracked file is under `release/`, and `.gitignore` names `/release/`. |

### A6. One build in `make check` (23)

Command: `make -n check`, which prints the commands of `make check` and runs none of them.

Added on 2026-11-27 for finding 7 of review.md, which says that `make check` builds the app twice.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| MK1 | The output of `make -n check`. | It holds no line `npm run build`, and one line `npm run e2e:mac`, which is the script that builds the app and then tests the Mac app. |

## Manual checks

The user runs these on the development Mac, with the app from the disk image of check A5, which is the package.

### H1. Open the packaged app (1, 2, 16, 22)

1. Open the disk image, drag Symple to Applications and open it. If macOS refuses, allow it under System Settings, Privacy and Security.
2. Expected: the window opens with the sign in screen. The Dock shows the blue Symple icon and the name Symple.
3. Sign in with a real account.
4. Expected: the home screen appears with its symbols and in Libre Franklin. A single switch on Enter scans and picks, as in the web app.

### H2. The sign in is kept (11)

1. Quit Symple with Command and Q, and open it again.
2. Expected: the home screen appears with no sign in screen.
3. Restart the Mac and open Symple.
4. Expected: the same.

### H3. Speech before any key press (4, 12)

1. In the settings panel set the selection mode to `dwell`. Quit Symple and open it again.
2. Without a key press or a click, rest the pointer on a cell of the board Needs until it is picked.
3. Expected: the phrase is spoken.
4. Do the same in Chrome at `https://symple-2.web.app`, after a reload.
5. Write down whether Chrome spoke. This answers the open question of the roadmap and does not fail the check.

### H4. A long text (4, 13)

1. In the Mac app, open the settings panel and look at the list of voices.
2. Write down whether any voice is a Google voice. Expected: the list holds the English voices of macOS.
3. On the keyboard, write a message that takes about 60 seconds to speak, and pick the message.
4. Expected: the message is spoken to its end.
5. Do the same in Chrome with a Google voice, and write down whether it was cut off. This answers the open question of the roadmap and does not fail the check.

### H5. No network (5)

1. Turn Wi-Fi off, quit Symple and open it again.
2. Expected: the home screen appears, the boards open with their symbols, and a phrase is spoken with a macOS voice.

### H6. Open all day (3, 15)

1. Leave Symple open for eight hours with the scan running, and let the Mac sleep and wake at least once in that time.
2. Expected: the Mac and its display go to sleep at the times set in the settings of the Mac. After the wake the scan runs, a pick speaks, and the caregiver is still signed in.
3. Open Symple a second time from the Dock or from Applications.
4. Expected: no second window opens.

### H7. The signed download, after step 7 of plan.md (19, 20)

This check waits for step 7 of plan.md, in which the user signs, notarizes and publishes the app.

1. On a second Mac, download the disk image from the link in `README.md` and open the app.
2. Expected: the app opens with no warning beyond the question of macOS about an app from the internet.

## Results, 2026-11-27

An earlier run on this day was interrupted and recorded nothing. This run started every automated check again on commit 4008c4a.

### Automated checks

| Check | Result | Summary |
| ----- | ------ | ------- |
| A1, which is the build, the lint and the format check | Pass | Each of the three commands ended with no errors, and the build wrote `dist/symple/browser/index.html`. |
| A2, which is the tests of the web app | Pass | `npm test` passed 475 tests in 39 files, and `npm run e2e` passed 323 tests. The branch changes no file under `src/` and no test file of the web app. |
| A3, which is the unit tests of the Electron code | Pass | `npm run test:mac` passed 12 tests, which are cases FL1 to FL9 on the mapping of an address to a file and cases DF1 to DF3 on the data folder. |
| A4, which is the end to end tests of the Mac app | Pass | `npm run e2e:mac` passed 17 tests, which are cases MA1 to MA17. |
| A5, which is the package | Pass | `npm run mac` wrote `release/Symple-0.1.0-universal.dmg`, and `node scripts/check-mac.mjs` passed cases PK1 to PK6. The step that builds the disk image took about ten minutes. |
| A6, which is one build in `make check` | Pass | The output of `make -n check` holds no line `npm run build` and one line `npm run e2e:mac`, which is case MK1. |

### Manual checks

The user ran these from 2026-11-28, with the app from the disk image of this run.

| Check | Result | Summary |
| ----- | ------ | ------- |
| H1, which opens the packaged app | Pass | The user reported that the sign in screen, the Dock icon, the home screen and the scan on Enter were as expected. |
| H2, which tests that the sign in is kept | Pass | The user reported that the home screen appeared with no sign in screen after a quit and after a restart of the Mac. |
| H3, which tests speech before any key press | Pass | The user reported a pass, so the Mac app spoke in `dwell` mode with no key press or click. What Chrome did is not recorded yet. |
| H4, which speaks a long text | Pass | The user reported a pass, so the Mac app spoke a message of about 60 seconds to its end. The list of voices and what Chrome did are not recorded yet. |
| H5, which runs with no network | Pass | The user reported that with Wi-Fi off the home screen appeared, the boards opened with their symbols, and a phrase was spoken. |
| H6, which leaves the app open all day | Pass | The user reported a pass for the eight hours with a sleep and a wake, and for the second start that opens no second window. |
| H7, which opens the signed download on a second Mac | Not run | The user reported a pass, but the check cannot have run as written. `README.md` says the Mac app has no public download yet, and `codesign` shows that the Symple in Applications is signed ad hoc with no team. The check waits for step 7 of plan.md, in which the user signs, notarizes and publishes the app. |

### Requirements

Every item of requirements.md has a passing check, apart from the four below.

- Item 20, which is the download link on a GitHub release, has only check H7, which is the signed download and was not run. Plan.md says that step 7, which signs, notarizes and publishes, can be done after the merge.
- Item 6, which says the feature adds no cloud service, has no check. The branch adds no cloud service to `package.json`.
- Item 8, which says the patent check does not apply, has no check, because it states that nothing is generated.
- Item 14, which says the Mac app is offered only as a download, has no check, because it states what is left out.

Item 19, which is signing, passes only for the ad hoc build of case PK5. The Developer ID signing and the notarization of that item wait for check H7.

### Verdict

Every check that can run before step 7 of plan.md passes. The feature is not ready by the strict rule, because check H7, which is the signed download, has not run and item 20, which is the download link, has no passing check.
