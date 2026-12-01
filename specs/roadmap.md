# Roadmap

Each feature lists its goal, the requirements it covers and its status. The requirement names are section headings in PRODUCT.md unless a line says otherwise.

Two rules apply to every feature. Each screen for the primary user must work by single switch scanning, and each screen must pass WCAG 2.2 Level AA.

`specs/issues.md` lists every pending and found issue of every feature in one table, with its status and its source.

## Core

1. **App shell and themes.** The Angular project builds, runs its tests and shows an empty screen with the shared header, the footer and the colour themes. Covers: Stack, Accessibility and Inclusion. Status: done.
2. **Home screen and boards from data.** The home screen, the communication boards and the keyboard are drawn from `boards.json` and `cells.json` as grids of cells, each with a colour, a label and an icon or a symbol. A cell on the home screen opens a board, and a Back tile leads back. The first boards are Needs, Quick phrases, My boards and the keyboard, whose letters are tiles that write a message. Covers: Capabilities (home screen, cell contents, communication boards), Product Purpose, Principles 3 and 4, the keyboard mockup, the data rule in tech-stack.md. Status: done.
3. **Sign in.** The caregiver signs in to Symple through Firebase Auth, and the theme and the layout sync to the caregiver's account through Firestore. Covers: the sign in step added on 2026-11-16, the cloud rule in tech-stack.md. Status: done.
4. **Scanning.** The app highlights groups and then cells in turn, and one switch or several switches pick a target, while caregiver controls are skipped. The sign in screen is a caregiver screen and is not scanned. After a pick, the scan waits for a set time, called the post click delay, before it starts again, and switch presses in that time are ignored. The feature also built the five selection modes, the dwell press and the scan time bar. Covers: Capabilities (scanning), Principle 2, Accessibility and Inclusion. Status: done.
5. **Speech.** The app speaks text through a voice source interface, with the system voices as the first source. Picking a cell on a board speaks its phrase and shows the confirmed look of feature 4, as any picked cell does, and picking the message on the keyboard speaks the message. Covers: Speech output, Product Purpose. Status: done.
8. **Settings.** The caregiver sets the scan time, the post click delay, the selection mode, the dwell time, the dwell style, whether the progress bar is shown, the theme, and the voice with its rate, pitch and volume. The layout of columns or rows is not set here. The user decided on 2026-11-23 that it is a setting of each board, which feature 9 adds. The settings panel shows the credit for the Mulberry symbols and for the Lucide icons. The Sign out button moves from the footer into the settings panel, and the new settings join the sync of feature 3. Covers: Speech output (caregiver picks the voice), Principle 5. Status: done.
9. **Board editing.** The caregiver adds, removes, moves and edits boards and cells on the device, and sets the layout of each board to columns or rows, and the changes are saved and join the sync of feature 3. An empty board shows an Add button, which is a caregiver control that scanning skips. An empty group shows nothing out of edit mode and keeps its place in the grid. Covers: Users (secondary user), Operating Context (caregiver configures on the same device), Principle 5. Status: done.
23. **Symbols and icons for a tile.** In the tile dialog the caregiver gives a tile a Mulberry symbol or a Lucide icon, and searches all the Mulberry symbols and all the Lucide icons by name. Covers: Capabilities (cell contents), Principle 5, the user's request of 2026-11-24. Status: done.
24. **New built-in boards for a saved set.** An account whose set of boards was saved or synced before an update gets the boards and tiles that the update adds, and the changes it makes to built-in tiles, such as the previews and the new Exit of feature 14. A cell that the caregiver removed does not come back. Features 17, 18 and 19 add home cells and boards too, so until this feature is built an account with a saved set does not get them either. Covers: finding 1 of the review.md of feature 14, Principles 4 and 6, the data rule in tech-stack.md. Status: planned.

## Release

13. **Public release.** Symple is released to the public as the web app, with a link to the public repo and its licence. The user decided on 2026-11-25 that the release holds the web app and the repo only. The download link for the Mac app waits for step 7 of the plan.md of feature 10, and the App Store submission for the iPad app waits for feature 11. Covers: the release step added on 2026-11-16, Platform. Status: done.

## Packaging

10. **Mac app.** Electron packages the build as a Mac app that can stay open all day. The Mac app is offered only as a download and does not go to the Mac App Store. Its public download waits for step 7 of its plan.md, in which the user signs, notarizes and publishes the app. Covers: Platform, Stack, Operating Context. Status: done.
11. **iPad app.** Capacitor packages the build as an iPad app with the iOS system voices. Covers: Platform, Stack, Speech output. Status: planned.

## Media

14. **Music, photos and video.** The user picks and plays music, looks through photos, and picks and watches a video, all alone. The three activities are built in one feature. Covers: Capabilities (activities), Product Purpose. Status: done, merged on 2026-11-30 with its validation incomplete. Every automated check passes, and the manual checks H1 and H2, which try music, photos and video in the Mac app, pass. The manual checks H3, H4 and H5, which try Spotify in the web app, Spotify in the Mac app and Spotify with no device, are not run, so Spotify has not been tried with a real account. They wait until the user adds the four return addresses to the Spotify app in the Spotify dashboard. A saved set of boards from before the feature does not get it, which feature 24 fixes.

## Keyboard

7. **Word suggestions.** The keyboard shows suggested words for the word being typed. The keyboard itself was merged into feature 2 on 2026-11-16, and speaking the message moved to feature 5. Covers: Product Purpose (say something to the person in the room), the keyboard mockup. Status: planned.

## Activities

17. **Games.** The user plays a small set of games by scanning. The first set is untimed and holds Symple's own versions of chess against the computer, a five letter word guessing game and memory pairs. The user named it on 2026-11-30 as the next feature to plan. Until feature 24 is built, an account with a saved set of boards does not get the cell and the boards of the games. Covers: Capabilities (activities and the line on games), Product Purpose, Principle 4, the home mockup, added to scope on 2026-11-16. Status: planned.
18. **Messaging.** The user reads messages from a contact and sends a reply written with the keyboard. Covers: the home and messaging mockups, added to scope on 2026-11-16. Status: planned.
19. **Home control.** The user controls devices in the home from a board. Covers: Capabilities (activities), Product Purpose. Status: planned.

## Later

20. **Streaming services on Mac and iPad.** The iPad app plays music from Spotify, and the Mac and iPad apps play music from Apple Music and video from YouTube. The web version and the Mac app have Spotify from feature 14, and the web version gets Apple Music, YouTube and photos here if the user asks for them. Covers: the media decision of 2026-11-16. Status: planned.
21. **OBF support.** The caregiver imports boards from Open Board Format files and exports Symple boards to that format, so boards can move between Symple and other AAC apps. Covers: added to scope on 2026-11-16, the data rule in tech-stack.md. Status: planned.
22. **Ask a language model.** The user writes a question with the keyboard, sends it to a language model and reads the answer, on a screen laid out like the messaging screen. Covers: added to scope on 2026-11-16, the messaging mockup, the patent rule in tech-stack.md. Status: planned.

## Open questions

Each question must be answered in the plan of the feature it names.

- Feature 11: how switches reach the app on iPad.
- Feature 11: whether Firebase Auth keeps the sign in inside Capacitor.
- Feature 11: whether the iPad app works in portrait. Features before it are built and tested in landscape only.
- Feature 11: the end to end tests run in Chromium only until then. The plan must add WebKit.
- Feature 17: when the timed games are added, and how slow they run.
- Feature 17: whether the patent check of tech-stack.md applies. The computer picks the chess moves and the word to guess, and the plan must say whether that counts as generated content or suggestions.
- Feature 24: how a change to a built-in tile reaches a saved set when the caregiver may have edited that tile, and how a cell that the caregiver removed is kept from coming back.
- Feature 24: whether the caregiver gets a way to put back a removed cell that opens a board. The decisions of feature 9 say the app has none.
- Feature 18: where the Twilio keys are kept and how incoming texts reach the app. The two candidates are Firebase functions with Firestore, and Twilio Conversations.
- Feature 21: how an OBF grid of rows and columns maps to Symple's groups and cell sizes, and what happens to an OBF button that Symple cannot show.
- Feature 21: whether the feature reads and writes single boards (`.obf`), board sets (`.obz`) or both, and what happens to symbols whose licence does not allow sharing.
- Feature 22: the patent check. The plan must check the feature against the two generative patents before any code is written, and a patent attorney should confirm the result.
- Feature 22: which model answers, what data goes to it, and whether the answer can be spoken aloud.

## Decisions made on 2026-11-16

- Feature 3: only the caregiver signs in.
- Feature 3: the caregiver signs in with an email address and a password.
- Feature 3: sign in protects the cloud functions, syncs boards and settings across devices, and backs them up.
- Feature 3: the caregiver must sign in once before the app can be used. After that the app works with no network.
- Feature 2: the boards use the Mulberry symbols.
- Feature 2: a screen has two layouts. In the columns layout each group of cells is a column, and in the rows layout each group is a row. A stored setting picks the layout, and columns are the default. This replaced the rule that scan order runs by row.
- Feature 2: the feature reads the stored layout and shows no picker. Feature 8 adds the picker.
- Feature 2: the home screen draws four cells, which are My boards, Needs, Quick phrases and Keyboards. The other cells of the mockup wait for their own features.
- Feature 2: `cells.json` holds a list of tiles and `boards.json` holds a list of boards. A board has groups, a group has cells, and a cell names a tile and can give a size.
- Feature 2: the grid flexes with the tiles. The groups fill the main area equally, and the cells of a group fill it by their sizes. Large is 5 parts, medium is 4 and small is 3, and a number is that many parts.
- Feature 2: a board can hold any number of groups, and a group any number of cells. Keeping the cells few and large is up to the person who writes the data.
- Feature 2: a board with no groups and a group with no cells are allowed and are drawn empty. Feature 9 puts an Add button on an empty board, and an empty group shows its Add button in edit mode only.
- Feature 2: communication boards are part of feature 2, and feature 6 was removed.
- Feature 2: picking a cell that holds a phrase makes no sound until feature 5. Screen readers get the phrase.
- Feature 2: Back is a tile in the data. It goes to the previous screen, and it is the first cell of every board except home.
- Feature 2: My boards holds typical topic boards, as found in Proloquo2Go or Grid 3.
- Feature 2: the keyboard is a board in the data that is always drawn in the rows layout, and its letters are tiles.
- Feature 2: the Keyboards tile opens a list of three keyboards, which are QWERTY, ABC and Vowels. They share one board of numbers and symbols.
- Feature 2: seven labels of the first boards were changed because Mulberry has no symbol for them. Please, Thank you and Goodbye became More, Good and Finished. Bored and Uncomfortable became Worried and Hungry. Friend and Everyone became Grandparents and Parents.
- Feature 7: a language model generates the suggested words. The patent limits in tech-stack.md apply. There are three sources: the Apple model on the device, Claude and Gemini. The caregiver picks the source in settings, and a bundled word list is the fallback.
- Feature 12: on iPad, the iPad's own pointer carries head tracking and eye gaze and does the dwell click. Symple receives a tap.
- Feature 14: music, photos and video are built in one feature. Features 15 and 16 were removed.
- Feature 4: scanning has a post click delay. Feature 8 lets the caregiver set it.
- Features 21 and 22: OBF support and a screen for asking a language model were added to scope as later work.
- Feature 14: on the Mac and iPad apps, music, photos and videos come from the device's own libraries by default. Streaming services come later for those apps, in feature 20.
- Feature 14: the web version cannot read the device's libraries, so it gets streaming in this feature. Music comes from Spotify and Apple Music, and video comes from YouTube.
- Feature 17: the games cover four kinds. They are turn based board games, word games, card and matching games, and timed games with a slow mode for scanning.
- Feature 17: the first set is untimed. It holds chess against the computer, a five letter word guessing game and memory pairs. Each is Symple's own version. The timed games wait until the slow mode has been tried with real users.
- Feature 18: Twilio carries the messages as text messages (SMS), so contacts use their own messaging app. The caregiver sets which contacts the user can message.
- Feature 19: home control connects through a Home Assistant hub in the home. The caregiver sets up the hub and links it to Symple.

## Decisions made on 2026-11-17

- Feature 3: the sync is built in feature 3. It covers the theme and the layout, and it uses Firestore. Feature 8 adds the other settings, and feature 9 adds the edited boards.
- Feature 3: the user makes each caregiver account by hand in the Firebase console. The app has no way to make an account, and account creation is turned off in the Firebase project.
- Feature 3: the Firebase project is `symple-2`.
- Feature 3: a temporary Sign out button sits in the bottom right corner of the footer. One press signs out. Feature 8 moves it into the settings panel.
- Feature 3: the tests do not use the Firebase emulator. The end to end tests answer the Firebase Auth calls with canned replies and block the Firestore calls. The Firestore access rules are checked by hand.
- Feature 3: one account holds one set of settings, in the Firestore document `users/{uid}`. A clinician with several clients needs one account for each client.
- Feature 3: a caregiver control carries the attribute `data-caregiver-control`. The settings button and the Sign out button carry it, and feature 4 skips every control that does.
- Feature 3: the sign in screen shows the blue logo of the mockup in every theme.

## Decisions made from 2026-11-19 to 2026-11-21

- Feature 4: Tab and Enter are the switch keys. Tab took the place of Space.
- Feature 4: the selection mode has five values, which are `scan`, `step`, `cursor`, `touch` and `dwell`. The user added `dwell`.
- Feature 4: the keyboard focus moves with the highlight, and nothing outside the grid is in the tab order.
- Feature 4: no cell is dimmed during a scan. The dimmed labels of the home mockup fail the contrast of 4.5 to 1.
- Feature 4: a highlighted group lies on a dark grey plate, which the home mockup does not have.
- Feature 4: the dwell press has the two styles `grow` and `bar`.
- Feature 4: a bar can count down the scan time in `scan` mode. It is off unless `symple.showProgressBar` is `true`.
- Feature 4: `cursor` mode draws a round cursor in place of the system arrow.
- Feature 4: a pointer press on a cell presses that cell and is not treated as a switch, because the app cannot tell a switch from a tap on a cell.
- Feature 4: the five findings of its second review are ignored. The cause of the lost sign in of the end to end tests stays unknown, and the test helper fails any test that loses the sign in and keeps a trace.
- Feature 5: a cell that speaks shows the confirmed look of feature 4 and has no look of its own.
- Feature 5: a voice that runs on a server, such as the Google voices of Chrome, is allowed.
- Feature 5: a new phrase stops the one that is being spoken. A pick that opens a board, goes back or types a key does not stop it.
- Feature 5: the message tile carries the action `speak-message` in `cells.json`. The message stays after it is spoken.
- Feature 5: findings 1, 3 and 8 of its review were fixed. The other six findings, which are all low apart from finding 2 on two untested paths of the wait for the voices, were left as they are.

## Decisions made on 2026-11-22 and 2026-11-23

- Feature 8: Control with the comma key opens the settings panel from any board. The settings button stays out of the tab order.
- Feature 8: a changed setting takes effect at once, with no reload, and the scan rests while the panel is open.
- Feature 8: the panel leaves out the Boards and Keyboard categories of the mockup until features 9 and 7.
- Feature 8: every line icon is a Lucide icon, and the stop symbol is Symple's own drawing in place of the OpenMoji one.
- Feature 8: the layout of columns or rows is a setting of each board. The panel has no layout control, and feature 9 adds the setting.
- Feature 8: the rate, the pitch and the volume are set with a minus and a plus button, as the times are. The panel has no sliders.
- Feature 8: Play a sample is an icon button beside the list of voices.
- Feature 8: the panel has no grey notes under its settings.
- Feature 8: the panel is 80 parts in 100 of the width of the window and 95 of its height, and each row is at least 4.2rem high.
- Features 9 and 7: board editing is built before word suggestions. The user swapped the two on 2026-11-23.
- Feature 8: the feature was merged on 2026-11-23 although its validate run did not pass. Step 12 of its plan.md, which fixes findings 2 and 4 of its review, was not implemented.
- Feature 8: findings 2 and 4 of its review were fixed after the merge, on 2026-11-23, on the branch of feature 9. Finding 2 was a drag out of the settings panel that closed it, and finding 4 was the markup of the minus and plus buttons that was written out four times. Their cases PA21, PA22, ST20 and ST21 pass.

## Decisions made on 2026-11-23 and 2026-11-24, on feature 9

- Feature 9: a cell is moved with a pointer only, by a drag or by two presses. The Move button of a cell and the arrow keys were removed.
- Feature 9: Remove takes away only the cell, with no dialog. A cell that opens a board leaves its board in the set, and the app has no way yet to put such a cell back.
- Feature 9: the cell that opens Keyboards can be moved, edited, opened and removed. The keyboards themselves cannot be edited.
- Feature 9: Add column is a dashed box beside the grid, and the footer holds Add Board, Add Tile, Configure Board and Done.
- Feature 9: an empty group shows nothing out of edit mode and keeps its place in the grid. The user decided this on 2026-11-24, and it replaced the decision of 2026-11-16 for groups. A board with no groups still shows its Add Tile button.
- Feature 9: the tile dialog has the size of the settings panel. Both read it from `--panel-width` and `--panel-height` in `src/styles.css`.
- Feature 9: the tab icon is the black and white Symple icon, in `public/favicon.svg`.
- Feature 9: the agent asks before a commit or a merge and then does it, and never pushes. CLAUDE.md holds the rule.
- Feature 9: the feature was merged on 2026-11-24 although its validate run did not pass. The three open points are in the list of skipped checks below.
- Feature 23: the search over all Mulberry symbols and all Lucide icons was asked for on 2026-11-24 as a fix of feature 9, and the user chose to plan it as a feature of its own.

## Decisions made on 2026-11-24 and 2026-11-25, on feature 23

- Feature 23: the Mulberry set comes from the release 3.6.1 on GitHub and is committed in `public/symbols/`. The Lucide set comes from the development package `lucide-static` 1.77.0 and is committed as `src/data/lucide.json`.
- Feature 23: a tile stores a Lucide icon in its `icon` field as `lucide:` followed by the Lucide name. A cell that opens a board can take a symbol.
- Feature 23: the tile dialog lists 60 pictures and a Show more button adds 60 more. The two lists of names are fetched when they are first needed.
- Feature 23: the tile dialog has the fields on the left and the Picture field on the right. The kind of picture is a drop down beside the box "Find a picture", and Style is a drop down.
- Feature 23: a tile that is dropped on Add column, or on Add row in the rows layout, goes into a new group at the end of the board. The user asked for this on 2026-11-25, after the review.
- Feature 23: the settings panel names the selection modes "Scan" and "Step", and Sign out is a button at the end of the Signed in as row.
- Feature 23: its validation is automated only. The user removed the manual checks on 2026-11-25.
- Feature 13: the public release holds the web app and the repo only. The user decided this on 2026-11-25.

## Decisions made on 2026-11-25, on feature 13

- Feature 13: testers are invited only. The app has no sign up, and the user makes each account in the Firebase console.
- Feature 13: the code is under the Apache License 2.0.
- Feature 13: Firebase Hosting serves the web app at `https://symple-2.web.app`, and the version is `0.1.0`.
- Feature 13: the folder `context/` was removed from every commit and is kept on the development Mac only.
- Feature 13: the user connected the domain `symple-aac.com` to the same Hosting site during the validate run. The requirements of the feature had said the release has no domain of its own.
- Feature 7: no patent attorney needs to confirm the limits in tech-stack.md before word suggestions are built. The user decided this on 2026-11-25 and removed the open question. The patent check of the plan and the limits themselves still apply.
- Feature 7: word suggestions are built after the media feature, which is feature 14. The user moved the feature on 2026-11-25, so the Mac app of feature 10 is the next feature to plan.
- Feature 13: the feature was merged, pushed and made public on 2026-11-25, during its validate run, because check H3 of its validation.md, which looks at the public repo, needs the public repo.

## Decisions made from 2026-11-26 to 2026-11-28, on feature 10

- Feature 10: the Mac app serves the build from its own address `app://symple/`, so the base href `/` works as it is. The font and the symbol images load, and Firebase Auth keeps the sign in after a quit and after a restart of the Mac. These answer three open questions of the roadmap.
- Feature 10: the Mac app does not keep the Mac or its display awake. The user decided this on 2026-11-26, and the caregiver sets the sleep times in the settings of the Mac.
- Feature 10: the Mac app is offered only as a download, as one universal disk image on a GitHub release. It does not go to the Mac App Store.
- Feature 10: only one copy runs, closing the window quits the app, and the app does not update itself or start at login.
- Feature 10: the Mac app speaks in `dwell` mode with no key press or click after a start, and it spoke a message of about 60 seconds to its end. Checks H3 and H4 of its validation.md, which try speech before any key press and a long text, passed on 2026-11-28.
- Feature 10: findings 1, 2, 3 and 7 of its review were fixed on 2026-11-27. Findings 4, 5 and 6, which are all low, were left as they are.
- Feature 10: the feature was merged on 2026-11-28 with step 7 of its plan.md not done. The plan allows that. Until the user signs, notarizes and publishes the app, the Mac app has no public download.

## Decisions made on 2026-11-28, on feature 14

- Feature 14: in the web version, music comes from Spotify only, built after the user's own project `spotify-shuffler`. The Mac app gets Spotify too, beside the songs on the Mac, which brings Spotify for the Mac app forward from feature 20. This replaces the decision of 2026-11-16 that named Apple Music and YouTube.
- Feature 14: the web version has no photos and no video. This answers the open question on photos in the web version.
- Feature 14: Apple Music is not built at all for now.
- Feature 14: a photo or a video fills the whole window. Its tiles are clear glass over it, show at the first switch press or click and hide after a pick. Exit leaves the photo or the video, and Close hides the tiles.
- Feature 14: PRODUCT.md got a sixth principle, that nothing is shown that does not work. A cell that opens music, photos or video is shown only while the user can use it now. The settings panel tells the caregiver what is missing, and no board does.
- Feature 14: the Mac app reads plain files from `~/Music`, `~/Pictures` and `~/Movies`. The library of the Photos app and `.heic` photos are left for later.
- Feature 14: Symple controls a Spotify app that is open on some device, as `spotify-shuffler` does, and plays no Spotify sound itself. Each user needs Spotify Premium. The settings panel tells the caregiver whether a Spotify device is found.

## Decisions made on 2026-11-29 and 2026-11-30, on feature 14

- Feature 14: findings 2, 3 and 4 of its review were fixed on 2026-11-29. They covered a song or a video that the Mac app cannot play, a playlist with no songs that Symple can play, and a video picked while the pause of Spotify fails.
- Feature 14: Exit of the photo viewer and the video player opens the home screen. The user asked for this on 2026-11-30, in check H2 of its validation.md, and it replaces the Photos or Video board that Exit opened before.
- Feature 14: the three home cells Music, Photos and Video show previews, as in the home mockup. The field `preview` of a tile in `cells.json` turns a preview on. The user asked for this on 2026-11-30, in the same check.
- Feature 14: the still of the cell Video is the frame a tenth of the way into the first video, because many videos open on a black frame.
- Feature 14: the feature was merged on 2026-11-30 with its validation incomplete, on purpose. The three Spotify checks H3, H4 and H5 of its validation.md wait until the user adds the four return addresses to the Spotify app in the Spotify dashboard.
- Feature 14: finding 1 of its review is high and is not fixed. An account with a saved or synced set of boards from before the feature never gets the new boards, the new cells, the previews or the new Exit. The user's own account got them only after its boards document was deleted in Firestore twice. The fix is feature 24, a feature of its own, because it changes the board store and the sync that every board shares, and features 17, 18 and 19 need it too.
- Feature 14: findings 5 to 10 of its review, which are all low, are left for the user to decide.
- `specs/issues.md` was added on 2026-11-30. It is one table of every pending and found issue of every feature. Rows 14-1 to 14-28 hold the issues of feature 14.
- Feature 17, games, is the next feature to plan. The user named it on 2026-11-30.

## Skipped checks

Each line is a check that was skipped during validation, with the requirement that has no passing check until it is run. A check is removed from this list when it is run and passes.

- Feature 3, skipped on 2026-11-17: check H8 of its validation.md, which listens with VoiceOver for the wrong password message on the sign in screen. Requirement 23, which says that the message is announced to screen readers, has only automated checks of the alert and status roles until then.
- Feature 3, skipped on 2026-11-19: check H6 of its validation.md, which tests the Firestore access rules in the Rules Playground. Requirement 29, which says that an account can reach only its own document `users/{uid}`, has no passing check until then. No automated test covers the rules, because the tests do not use the Firebase emulator.
- Feature 4, merged on 2026-11-21 with no validate run: its validation.md has no Results section, so no check of it is recorded as passed. The manual checks H1 to H8, which try the scan, the look, a real switch, the modes and the dwell press by hand, were not recorded. Until validate is run, none of its requirements has a recorded passing check.
- Feature 8, skipped on 2026-11-23: check H2 of its validation.md, which uses the settings panel with the keyboard only and listens with VoiceOver. It is the only manual check of feature 8 that was not run. Requirements 9, 10 and 14, on the keyboard and screen readers in the panel, have only automated checks until then.
- Feature 9, failed on 2026-11-24: check H2 of its validation.md, which uses edit mode with the keyboard only. One expectation failed: after Enter on Done the focus is on the page body, where the check says the focus is never there. Nothing was changed. Either Done must send the focus to a control, or the check must say that it holds only while edit mode is on.
- Feature 9, skipped on 2026-11-24: check H6 of its validation.md, which signs in with a second account on the same device and looks for the first account's tile. Item 16 of its requirements, the device that forgets the boards at sign out, has only the unit case AU1 and the end to end case N14 until then.
- Feature 9, on 2026-11-24: check A4 of its validation.md, the end to end tests, had no clean full run. On a quiet machine one or two tests of each run stopped at the sign in screen before their first step, a different test each time, and each passed when run again. This is the lost sign in that the decisions of feature 4 record, and its cause is still unknown. ED13, the axe check of edit mode in every theme, takes 44 to 60 seconds of its 90 second limit and ran past it once.
- Feature 23, on 2026-11-25: its manual checks H1 to H4 were removed before validation and were never run. They tried the look of the tile dialog, the search with real names, VoiceOver in the Picture field, and the sync of a tile with a new picture to a second device. Requirements 1, 2, 4, 5, 14, 17, 18 and 21 of feature 23 have only automated checks.
- Feature 23, on 2026-11-25: requirements 7, 8, 23 and 24 of feature 23 have no check in its validation.md. They say that the feature adds no cloud service, that the patent check does not apply to the search, that the credits name the Mulberry release, and which file names the feature uses.
- Feature 23, on 2026-11-25: finding 4 of its review is kept and not fixed. It says the third edit button of a narrow cell runs past the cell and is covered by the Remove button of the next cell.
- Feature 13, on 2026-11-25: check A5 of its validation.md, the end to end tests, had no clean full run. Case K31 of feature 4, which checks that no round cursor is drawn outside `cursor` mode, stopped at the sign in screen and passed when run again. This is the lost sign in that the decisions of feature 4 record.
- Feature 13, on 2026-11-25: items 6, 7 and 10 of its requirements have no check. They say that the patent check does not apply, which features the release holds, and that the question for the patent attorney stays open for feature 7.
- Feature 13, on 2026-11-25: nobody has yet seen `https://symple-aac.com` answer. Firebase had accepted the proof of ownership and was still waiting to see the A record when the run ended.
- Feature 10, not run on 2026-11-28: check H7 of its validation.md, which downloads the signed disk image on a second Mac. It waits for step 7 of its plan.md, in which the user signs, notarizes and publishes the app. Item 20 of its requirements, the download link on a GitHub release, has no passing check until then, and item 19, the signing, has a passing check only for the ad hoc build.
- Feature 10, on 2026-11-28: nobody wrote down what Chrome did in checks H3 and H4 of its validation.md. Two questions about the web app stay open: whether Chrome stays silent in `dwell` mode until the first key press or click after a load, and whether Chrome cuts a Google voice off on a message of about 60 seconds. Nobody wrote down either whether the Mac app lists any Google voice.
- Feature 10, on 2026-11-28: items 6, 8 and 14 of its requirements have no check. They say that the feature adds no cloud service, that the patent check does not apply, and that the Mac app does not go to the Mac App Store.
- Feature 10, on 2026-11-28: findings 4, 5 and 6 of its review are kept and not fixed. Finding 4 says the package check reads the first `Symple.app` it finds in `release/`. Finding 5 says case MA7, which checks that Tab and Enter reach the page, stores the `step` mode in the data folder that the cases share. Finding 6 says case MA11, which checks that a second copy ends, waits with no time limit.
- Feature 14, not run on 2026-11-30: checks H3, H4 and H5 of its validation.md, which try Spotify in the web app, Spotify in the Mac app and Spotify with no device. Spotify refused the sign in, because the four return addresses are not on the list of the Spotify app in the Spotify dashboard. Item 30 of its requirements, the Spotify app and its return addresses, has no passing check until then, and items 28 and 31 to 35, on the Spotify sign in, the playlist, the device, Premium, the controls and the sign in of the Mac app, have been tried only with canned replies and unit tests.
- Feature 14, on 2026-11-30: items 2, 9, 10, 11, 37, 38, 40 and 41 of its requirements have no check. They state a rule or a limit of scope, such as no Apple Music, no iPad app, the cloud rule and the file layout.
- Feature 14, on 2026-11-30: check H1 of its validation.md, which plays music from `~/Music` in the Mac app, passed on 2026-11-29 on the build before Exit and the previews were changed, and was not run again.
- Feature 14, on 2026-11-30: findings 1 and 5 to 10 of its review are kept and not fixed. Finding 1, which is high, is the saved set of boards that never gets the feature, and feature 24 fixes it. The six low findings are listed as rows 14-5 to 14-10 of `specs/issues.md`.

## Not on the roadmap

- A second voice source is not on the roadmap, because none has been chosen.
- Head tracker and eye gaze, which was feature 12, was removed from the roadmap on 2026-11-21. The dwell press was built in feature 4.
- Languages other than English are not on the roadmap.
- The library of the Photos app, `.heic` photos, album art from the Mac and the tags inside a song are not on the roadmap. They wait for a native helper of the Mac app, which needs Xcode.
- The tile dialog of edit mode still offers a colour and an icon for the three home cells of feature 14, which a preview covers. No feature changes this yet.
- Generative features other than the keyboard suggestions in feature 7 and the language model screen in feature 22 are not on the roadmap. Adding one needs the patent check first.
