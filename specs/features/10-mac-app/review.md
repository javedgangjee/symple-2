# Feature 10: Mac app. Review

This review covers the branch `feature/10-mac-app` against `main`. I read every changed file and the code that they call.

What I ran:

- `npm run test:mac`. All 9 cases passed.
- `node scripts/check-mac.mjs` on the package that was already in `release/`. Cases PK1 to PK6, which look at the package, all passed.
- `npm run e2e:mac`. All 15 cases passed, in 15 seconds.
- Three throwaway scripts in the scratchpad, each with a temp data folder. One started the packaged app from `release/` and found the sign in screen, the font and a 404 for a missing file. One crashed the page of the window on purpose. One started a copy of the app with the navigation guard taken out, to see whether case MA9, which checks that the window refuses an address outside the app, would catch that. It does.

What I only read: the electron-builder signing code in `node_modules/app-builder-lib`, the Firebase code under `src/app/auth/`, and the scan settings. I did not run `npm run mac` or the web suite.

## Findings

### 1. A crashed or frozen page leaves the primary user with a dead window

- Level: medium.
- Where: `electron/main.mjs`, lines 53 to 92. The window has no handler for `render-process-gone` or `unresponsive`, and the menu has no Reload item.
- Case: I called `webContents.forcefullyCrashRenderer()` on a running copy. After 3 seconds the window was still open, `isCrashed()` was true, and nothing reloaded it. The window stays blank or frozen until a caregiver sees it and quits the app. The app is meant to stay open all day (items 3 and 15 of requirements.md), and the person in front of it cannot speak, so nobody may notice for hours. A page can crash from running out of memory after a long day.
- Fix: on `render-process-gone` with any reason other than `clean-exit`, call `webContents.reload()`. Allow a few reloads in a short time and then stop, so a page that crashes at once does not loop. On `unresponsive`, wait some seconds and then reload in the same way. Add a View item with the role `reload` for the caregiver. Its key is Command and R, so it does not take Tab or Enter. Add a case to the end to end tests that crashes the page and expects the home screen again.

### 2. A start from the repo shares the lock and the data of the installed app

- Level: low.
- Where: `electron/main.mjs`, lines 133 to 140, and `README.md`, line 65.
- Case: both copies take their data folder from the name Symple, so both use `~/Library/Application Support/Symple`, and the single instance lock lives in that folder. With the installed app open, `npm run mac:start` builds for a minute, then ends at once and brings the installed app to the front. The developer then looks at the old build and may not notice. A start from the repo also writes its settings and boards into the data of the real user of that Mac. The README says the sign in is shared, but it does not say that the second start ends. I confirmed this by reading the code. I did not run it, because it would touch the real data folder.
- Fix: when `app.isPackaged` is false and no `--user-data-dir` is given, use a folder of its own, such as `Symple Dev`. Or let `mac:start` pass `--user-data-dir`. Then change line 65 of the README.

### 3. The window grants every permission that a page asks for

- Level: low.
- Where: `electron/main.mjs`, lines 77 to 88.
- Case: Electron approves every permission request by default when the app sets no handler. A script in the page that asks for the camera, the microphone, the location or notifications gets them with no prompt. The page needs none of these today. The page only runs the code of the build, so the risk is small, but the fix is a few lines and is on the Electron security list.
- Fix: call `session.defaultSession.setPermissionRequestHandler` and `setPermissionCheckHandler` and refuse every permission. Add one to an allow list only when a feature needs it.

### 4. check-mac.mjs can check a stale app that the disk image does not hold

- Level: low.
- Where: `scripts/check-mac.mjs`, lines 74 to 82.
- Case: `findApp` takes the first folder of `release/` that holds `Symple.app`. electron-builder does not empty `release/`. If an earlier run left `mac-arm64/Symple.app`, that folder comes before `mac-universal` in the list. Cases PK2 to PK5, which check the plist, the two kinds of Mac, the files and the signature, then read the old app. They can pass for an app that is not the one in the new disk image, or fail for a reason that has nothing to do with it.
- Fix: read only `release/mac-universal/Symple.app`, and fail when it is missing. To check the disk image itself, mount it with `hdiutil attach -nobrowse -readonly` and read the app from there.

### 5. Case MA7 changes the shared signed in folder, so later cases depend on the order

- Level: low.
- Where: `e2e/electron/mac-app.spec.ts`, line 113, and the fixture `signedInFolder` in `e2e/electron/mac-app.ts`, lines 85 to 97.
- Case: the folder is made once for the worker. Case MA7, which checks that Tab and Enter reach the page, stores the selection mode `step` in it. The default mode is `scan`. So cases MA8 to MA15 run in `step` mode, and cases MA3 to MA6 run in `scan` mode. Run with `--grep MA8`, case MA8, which hands the link "Source code" to the browser, runs in `scan` mode instead. A retry on CI gets a new worker and a new folder, so a case can behave differently on its retry. I confirmed this by reading the code. I did not run the cases in a new order.
- Fix: let case MA7 start from its own copy of the signed in folder, made with `cp` in the test. Or give the fixture a scope of one test and copy a signed in template folder for each test.

### 6. Case MA11 can leave a stray copy of Electron running

- Level: low.
- Where: `e2e/electron/mac-app.spec.ts`, lines 173 to 178.
- Case: case MA11, which starts a second copy on the same data folder, waits for that copy to end with no time limit of its own. If the single instance lock breaks, the second copy keeps running. The test then fails on the Playwright timeout, but nothing ends the process, because the fixture `start` only ends the copies that Playwright started. The stray copy keeps a window open on the Mac and holds the data folder while the next cases run.
- Fix: end the child process in a `finally` block with `second.kill()` when it has not ended, and wait for its exit with a limit of a few seconds.

### 7. make check builds the app twice

- Level: low.
- Where: `Makefile`, lines 63 and 64, and the script `e2e:mac` in `package.json`.
- Case: the target `check` runs `build`, and then `e2e-mac` runs `npm run build` again before Playwright. Each `make check` spends one more full Angular build for no gain.
- Fix: add a script that runs only Playwright on the Electron config, and let the target `e2e-mac` call it after `check` has built. Keep `e2e:mac` as the script that builds first for a run on its own.

## Votes, 2026-11-26

Five voters checked each finding against the code. None of them ran anything, so the crash run of finding 1 and the other runs of the reviewer stand unchecked. Every finding was kept, because at least three voters voted valid or partly on each. The level is the middle value of the five levels the voters gave. The order is by level, and within a level by the average rank the voters gave.

### Kept findings, in order

1. Finding 1, a crashed or frozen page leaves a dead window. Votes: 5 valid. Level: medium. Average rank 1.0. Two voters noted that a Reload item in the menu would change item 16 of requirements.md, which lists what the menu holds. A reload by the app itself after a crash does not change that item.
2. Finding 4, the package check reads the first `Symple.app` it finds in `release/`. Votes: 3 valid, 2 partly. Level: low. Average rank 3.2. The voters corrected one point: a stale folder needs an earlier build that was not universal, and the script `mac` only makes universal builds, so nothing is wrong today.
3. Finding 3, the window has no permission handler. Votes: 3 valid, 2 partly. Level: low. Average rank 3.6. One voter corrected "with no prompt": macOS still shows its own prompt for the camera, the microphone and the location. The page runs only the app's own build, so the voters see it as hardening.
4. Finding 6, case MA11, which checks that a second copy ends, waits with no time limit and never stops the second copy. Votes: 5 valid. Level: low. Average rank 4.0. It matters only when the single-copy lock is already broken.
5. Finding 5, case MA7, which checks that Tab and Enter reach the page, stores the `step` mode in the data folder that the cases share. Votes: 2 valid, 3 partly. Level: low. Average rank 4.4. The voters found the effect overstated: the cases after it use clicks and window checks and do not depend on the mode.
6. Finding 2, a start from the repo shares the data folder and the single-copy lock of the installed app. Votes: 4 valid, 1 partly. Level: low. Average rank 5.0. The voters noted that README.md already says the folder is shared. What it does not say is that a start from the repo ends at once while the installed app is open.
7. Finding 7, `make check` builds the Angular app twice. Votes: 5 valid. Level: low. Average rank 6.8. It costs time only.

### Dropped findings

None.

## Fixes, 2026-11-27

The user picked findings 1, 2, 3 and 7. They were fixed in the order of the kept list.

### Fixed

- Finding 1, a crashed page leaves a dead window. Commit `91cbac7`. It changed `electron/main.mjs`, `e2e/electron/mac-app.spec.ts` and `validation.md`. The page is loaded again after a crash, at most 3 times in 60 seconds. Case MA16 of check A4, which crashes the page of the board Needs and expects the board again, covers it. Two parts of the finding were left out. The menu got no Reload item, because item 16 of requirements.md lists what the menu holds. A page that is frozen and has not crashed is not covered, because Electron did not report a freeze in a trial of 50 seconds, so a fix could not be tested.
- Finding 3, the window grants every permission. Commit `fa06fcd`. It changed `electron/main.mjs`, `e2e/electron/mac-app.spec.ts` and `validation.md`. Every permission is refused. Case MA17 of check A4, which asks for the location and for notifications and expects `denied`, covers it.
- Finding 2, a start from the repo shares the data folder and the lock of the installed app. Commit `73e8fea`. It added `electron/data-folder.mjs` and `electron/data-folder.test.mjs`, and changed `electron/main.mjs`, `package.json`, `scripts/check-mac.mjs`, `README.md`, `specs/tech-stack.md` and `validation.md`. A start from the repo keeps its data in `~/Library/Application Support/Symple Dev`. Cases DF1 to DF3 of check A3, which give the data folder for the installed app, for a start from the repo and for a folder that is asked for, cover it.
- Finding 7, `make check` builds the app twice. Commit `3f567c9`. It changed `Makefile`, `README.md` and `validation.md`. The target `check` has no build step of its own, and `e2e-mac` builds the app once. Case MK1 of check A6, which reads the commands of `make check`, covers it.

### Kept and not fixed

- Finding 4, the package check reads the first `Symple.app` it finds in `release/`. The user did not pick it.
- Finding 6, case MA11, which checks that a second copy ends, waits with no time limit. The user did not pick it.
- Finding 5, case MA7, which checks that Tab and Enter reach the page, stores the `step` mode in the shared data folder. The user did not pick it.
