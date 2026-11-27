# Feature 10: Mac app. Plan

The numbers in brackets are the items in requirements.md that a step covers. The agent does steps 1 to 6. The user does step 7, because it needs the user's Apple account and an upload to GitHub.

No step changes a file under `src/`. If a step finds that it must, it stops and asks the user.

## Step 1. Map an address to a file of the build (5, 9, 10)

- Creates `electron/files.mjs`. Its function takes the folder of the build and an address under `app://symple/`, and returns the file to send. A path that is a file of the build gets that file. A path with no file ending gets `index.html`. A missing file with a file ending gets nothing, so the handler answers 404. A path that leaves the folder of the build gets nothing.
- Creates `electron/files.test.mjs`, with the cases of check A3 of validation.md, which is the unit tests of the Electron code.
- Changes `package.json`, which gets the script `test:mac`, and `Makefile`, which gets the target `test-mac`. The target `check` runs it.

## Step 2. Open the build in an Electron window (1, 2, 4, 9, 12, 15, 16, 17, 18)

- Changes `package.json` and `package-lock.json`. Electron 45 is added as a development package. The field `main` names `electron/main.mjs`, and the script `mac:start` builds the app and starts Electron on it.
- Creates `electron/main.mjs`. It registers the address `app://symple/` and answers it with the function of step 1. It opens the one window with the size and the safety settings of items 16 and 18 of requirements.md, which are the window and its safety settings. It sets the short menu, lets only one copy run, and quits when the window closes. It does nothing that stops the Mac or its display from sleeping. It turns on the Electron switch that lets a page play sound with no key press or click. It refuses to load any address outside `app://symple/` and hands an `https` link to the default browser.
- The folder of the data of the app can be set with the Electron option `--user-data-dir`, so that the tests of step 4 never touch the real sign in.

## Step 3. Package the Mac app (1, 14, 19, 21, 22, 23)

- Changes `package.json` and `package-lock.json`. electron-builder 26 is added as a development package, with the script `mac`, which builds the app and makes the disk image. The fields `description` and `author` are added, because electron-builder asks for them.
- Creates `electron-builder.yml`. It names the app, its id and its icon, packs only the build and the folder `electron/`, makes one universal disk image in `release/`, and signs ad hoc when the environment holds no certificate. With the signing values in the environment it signs with the Developer ID certificate and notarizes.
- Creates `electron/icon.png`, made from `context/design/logo/symple-icon-blue.png` at 1024 by 1024.
- Changes `.gitignore`, which names `/release/`, and `.prettierignore`, which names `release/`.
- Creates `scripts/check-mac.mjs`, with the cases of check A5 of validation.md, which looks at the package.
- Changes `Makefile`, which gets the target `mac`. The target `check` does not run it.

## Step 4. Test the Mac app end to end (2, 5, 7, 9, 10, 11, 15, 16, 17, 18)

- Creates `playwright.electron.config.ts`. It runs the tests in `e2e/electron/` with one worker and starts no dev server.
- Creates `e2e/electron/mac-app.ts`. It starts Electron on the build with a fresh data folder, answers the Firebase Auth calls with the canned replies of `e2e/support/firebase.ts`, and blocks the Firestore calls.
- Creates `e2e/electron/mac-app.spec.ts`, with the cases of check A4 of validation.md, which is the end to end tests of the Mac app.
- Changes `playwright.config.ts`, so that the web tests leave out `e2e/electron/`.
- Changes `tsconfig.e2e.json` and the lint patterns in `angular.json`, so that the new config and the new tests are type checked and linted.
- Changes `package.json`, which gets the script `e2e:mac`. It builds the app and then runs the tests. Changes `Makefile`, which gets the target `e2e-mac`. The target `check` runs it after the build.
- If Playwright cannot answer the Firebase calls of an Electron window, the step stops and asks the user.

## Step 5. Write the documents (3, 14, 19, 20, 23)

- Changes `README.md`. It gets a section on the Mac app: how to build it, how to start it, where its data is kept, and that a build with no Developer ID opens only after the user allows it in System Settings.
- Changes `specs/tech-stack.md`. It gets the address `app://symple/`, the tools, the file names and the signing, and its line on Chrome and the first key press is updated when check H3 of validation.md, which tries speech before any key press, has a result.
- Changes `CLAUDE.md`, which gets the commands `npm run mac`, `npm run test:mac` and `npm run e2e:mac`.

## Step 6. Run the manual checks with the user (4, 11, 12, 13)

- The user runs checks H1 to H6 of validation.md, which try the packaged app by hand. The agent writes the answers to the open questions of items 12 and 13 of requirements.md, on speech before a key press and on a long text, into `specs/tech-stack.md`.
- This step is part of the validate mode. It is listed here so that the open questions of the roadmap are not lost.

## Step 7. Sign, notarize and publish, done by the user (19, 20)

1. Join the Apple Developer Program, install Xcode, and put a Developer ID Application certificate in the keychain.
2. Set `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` in the shell, and run `make mac`.
3. Open the disk image on a second Mac and check that the app opens with no warning.
4. Make a GitHub release for the version, upload the disk image, and add its address to `README.md`.

Step 7 can be done after the merge. Until it is done, the Mac app has no public download.
