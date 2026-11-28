# Feature 10: Mac app. Requirements

"The Mac app" is Symple packaged with Electron as an app for macOS. "The build" is the output of `npm run build` in `dist/symple/browser`. "The web app" is the same build served to a browser. "The disk image" is the `.dmg` file that holds the Mac app.

Each item marked **Proposal** is my choice and not the user's. The user confirms the proposals by approving the plan, or changes them first.

## What the feature must do

1. Electron 45 packages the build as the Mac app. The Mac app and the web app use the same build, with no second build of the Angular app. Source: roadmap.md, feature 10. tech-stack.md, Languages and frameworks. PRODUCT.md, Stack.
2. The Mac app shows the same screens as the web app, and every screen for the primary user works by single switch scanning with Tab and Enter. No menu or shortcut of the Mac app takes Tab or Enter away from the page. Source: roadmap.md, the two rules for every feature. tech-stack.md, Input.
3. The Mac app can stay open all day. Source: roadmap.md, feature 10. PRODUCT.md, Operating Context. Item 15, on staying open all day, says what this means.
4. The Mac app speaks with the macOS system voices through the Web Speech API, with no change to the voice source. Source: tech-stack.md, Speech. PRODUCT.md, Speech output.
5. After one sign in, the Mac app works with no network. Its files load from the disk. Source: mission.md, What the system does.
6. The feature adds no cloud service. The Mac app uses Firebase Auth and Firestore as the web app does. Source: CLAUDE.md, Rules.
7. The web app does not change, and its tests still pass. Source: tech-stack.md, Languages and frameworks.
8. **Patent check.** The feature generates no content and no suggestions, so the patent check of tech-stack.md, Patents, does not apply.

## The open questions of the roadmap

9. **How Electron loads the build.** The Mac app serves the build from its own address `app://symple/`, through a protocol handler of Electron. The base href `/` of `src/index.html` then works as it is. A path that is not a file, such as `/board/needs`, gets `index.html`, so a reload on any board works. A path that points outside the build is refused. The font must load in the Mac app, and an automated case checks it. **Proposal.**
10. **Whether the symbol images load.** With item 9, the address `symbols/help.svg` becomes `app://symple/symbols/help.svg` and is read from the build. An automated case checks that a symbol is drawn.
11. **Whether Firebase Auth keeps the sign in.** The address `app://symple/` is the same at every start, so the stored sign in of Firebase Auth stays in the data folder of the Mac app. An automated case signs in, quits, starts again and expects the home screen. A manual check does the same with a real account, because the automated case uses canned replies.
12. **Whether Chrome stays silent before the first key press or click, and whether Electron lifts that.** The Mac app starts with the Electron switch that lets a page play sound with no key press or click. A manual check records what Chrome does and what the Mac app does in `dwell` mode after a start. If the switch does not lift it, the fix is a new plan step that needs the user's yes.
13. **Whether a voice on a server is cut off after about 15 seconds.** As far as I know, Electron has only the macOS voices and none of the Google voices of Chrome. A manual check lists the voices of the Mac app and speaks a text of about 60 seconds to its end. The same check is run in Chrome with a Google voice, and its result is written down. If the Mac app cuts a text off, the fix is a new plan step that needs the user's yes.
14. **Mac App Store or download.** The Mac app is offered only as a download, as a disk image. It does not go to the Mac App Store. A store build needs the sandbox and a second way to sign, and the download reaches the same users. **Proposal.**

## Things neither source covers

15. **Staying open all day.** Only one copy of the Mac app runs. A second start brings the open window to the front. The Mac app does not keep the Mac or its display awake, which the user decided on 2026-11-26. The caregiver sets the sleep times in the settings of the Mac. The Mac app does not update itself and does not start at login. **Proposal**, apart from that decision.
16. **The window.** The Mac app has one window. It opens at 1440 by 900 or the size of the screen if that is smaller, and it cannot be made smaller than 1024 by 768. The menu holds only About, Quit, the Edit items that the sign in form needs, and Enter Full Screen. Closing the window quits the app. **Proposal.**
17. **Links that leave the app.** The links "Source code" and "About Symple" open in the default browser. The window never loads an address outside `app://symple/`, and only an `https` link is handed to the browser. **Proposal.**
18. **Safety settings of the window.** The page runs with context isolation on, with the sandbox on and with no Node access. The Mac app has no preload script, because the page needs nothing from Electron in this feature. **Proposal.**
19. **Signing.** The development Mac has no signing certificate, and Xcode is not installed. A build made there is signed ad hoc and opens on that Mac. A public download must be signed with a Developer ID certificate and notarized by Apple, which needs a paid Apple Developer account and, as far as I know, Xcode. The packaging config supports both. The signing values come from the environment and are never in the repo. **Proposal.** The user says whether they have the account.
20. **The download link.** The roadmap says the download link of the release waits for this feature. The disk image goes on a GitHub release of the public repo, and `README.md` links to it. Firebase Hosting is not used for it, because one download is larger than half of the daily transfer of the free plan. The user uploads the disk image, since the agent never pushes. This step waits until the user can sign and notarize. **Proposal.**
21. **Which Macs.** One universal disk image runs on Apple silicon and on Intel Macs. **Proposal.**
22. **Names.** The app is named Symple, and its id is `com.symple-aac.symple`. The version is the version in `package.json`. The icon is made from `context/design/logo/symple-icon-blue.png` and is committed as `electron/icon.png`. **Proposal.**
23. **Tools and file names.** electron-builder 26 makes the app and the disk image, from `electron-builder.yml`, into the folder `release/`, which `.gitignore` names. The Electron code is plain JavaScript modules in `electron/`, as the scripts in `scripts/` are: `main.mjs` holds the window and `files.mjs` maps an address to a file of the build. `node --test` runs its unit tests, and Playwright starts the Mac app for the end to end tests from `playwright.electron.config.ts`, with the tests in `e2e/electron/`. The npm scripts are `mac`, `mac:start`, `test:mac` and `e2e:mac`, and the make targets are `mac`, `test-mac` and `e2e-mac`. `make check` runs `test-mac`, and it runs `e2e-mac` after the build. **Proposal.**

## Left for later features

- The Apple model for word suggestions, which needs a native helper, waits for feature 7.
- Reading the music, photo and video libraries of the Mac waits for feature 14.
- Updates from inside the app, and a start at login, are not in this feature.
- The Mac App Store is not in this feature.
