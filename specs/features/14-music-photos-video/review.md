# Feature 14: Music, photos and video. Review

This review covers the branch `feature/14-music-photos-video` against `main`. I read every changed source file and test in full, and the code that they call in the scan, the board store, the board sync, the auth service and the back service. I checked the code against each item of requirements.md and each case of validation.md.

What I ran:

- `npm test`: 46 files and 572 tests passed. `npm run test:mac`: 22 tests passed. `npm run lint`, `npm run format:check` and `npm run build` ended with no errors.
- `npm run e2e:mac`: 38 tests passed in 54 seconds. `npx playwright test e2e/media.spec.ts`: 27 tests passed.
- A throwaway Node script in the scratchpad that calls `mediaFileFor`, `listMedia` and `rangeOf` of `electron/media.mjs` on a made-up folder with links that point out of the Music folder, an encoded `..`, a file name in other case and several Range headers. Every path out of the folder got no file.
- A throwaway Electron script in the scratchpad that plays an AAC `.m4a` and an Apple Lossless `.m4a`, both made from `Song 1.m4a` with `afconvert`.
- A throwaway copy of `e2e/electron/mac-app.spec.ts` that prints the readings that case MA23e, which checks the overlay tiles over a white and a black photo, leaves out. I deleted it after the run.

What I only read: the OAuth flow against Spotify itself, the two tab case of finding 8, the sign out case of finding 5 and the case of a new photo in the folder of finding 7. I did not reach Spotify, did not read the real folders of the Mac and did not run `npm run mac`.

## Findings

### 1. A caregiver who has a stored or synced set of boards from before this feature never gets Music, Photos or Video, and cannot add them

- Level: high.
- Where: `src/app/boards/board-store.ts`, line 69, where the set in use is the stored set or else the built-in files. `src/app/sync/board-sync.ts`, lines 142 to 146, where a set from the cloud replaces the set of the device. `README.md`, line 94, which states the gap.
- Case: a caregiver changed one tile last week, so the device holds the whole set under `symple.boards`, and the cloud holds the same set. After this feature ships, the stored set has no tiles `home-music`, `home-photos` and `home-video` and no boards `music`, `photos`, `photo-viewer`, `video` and `video-player`. The home screen shows two columns, so requirements 1 and 3 do not work for that user. A new device that signs in takes the old set from the cloud. Edit mode cannot make a tile that opens an existing board, and the five boards are not in the set, so the caregiver has no way to add them. A caregiver who removes the cell Music, as requirement 20 allows, also cannot bring it back. Only an account that never changed a board gets the feature.
- Fix: when a stored or cloud set is read, add each built-in locked board and the tiles it needs when the set has no board with that id, and add the three home cells once, for example in a new group of the home board, with a mark in the set so a cell that the caregiver later removes is not added again. Add a unit test that loads the two data files of `main` as a stored set and expects the five boards and the three home cells, and a case for a set that already holds them.

### 2. A song or a video that the Mac app cannot decode is listed, and a pick on a song sends the user to the home screen each time

- Level: medium.
- Where: `src/app/media/folder-media-source.ts`, lines 101 to 103, where only the event `ended` is heard, and lines 175 to 193, where a failed `play` is thrown. `src/app/media/media-player.ts`, lines 196 to 209. `src/app/boards/board-screen.html`, lines 23 to 29, where the video has no error handling.
- Case: many Music libraries hold songs imported as Apple Lossless, in `.m4a` files. In my Electron script the AAC file played and the Apple Lossless file failed with `NotSupportedError`, and `canPlayType('audio/mp4; codecs="alac"')` gave an empty answer. The folder source lists the file, because its ending is `.m4a`. A pick throws, so `MediaPlayer.call` empties the music list and opens home. Home lists the folder again, the cell Music comes back, and the next pick on the same song sends the user home again. Requirement 21 sends the user home only when the source has gone, which is not this case. A file that fails part way through gives the event `error` and not `ended`, so the next song never follows and the cell still shows the song as playing. A video that cannot be decoded, such as a purchased `.m4v` under `~/Movies/TV`, shows a black window with no word for anyone. I ran the Electron script. The rest I only read.
- Fix: tell a fault of one file apart from a fault of the source. On `NotSupportedError` or an `error` event, skip to the next song of the list, keep the list and stay on the board. Leave out a video that fires `error` and go back to the Video board. Add a unit test with a fake element that rejects with `NotSupportedError` and expects no move to home, and an end to end case with an Apple Lossless sample made with `afconvert`.

### 3. The settings panel does not say why Music is hidden when the picked playlist has no songs that can be played, or cannot be read

- Level: medium.
- Where: `src/app/media/spotify-media-source.ts`, lines 153 to 177, where every such case gives an empty list. `src/app/settings/settings-panel.html`, lines 360 to 432. `e2e/media.spec.ts`, lines 275 to 283.
- Case: the caregiver picks the playlist Empty, or a playlist of local files or podcasts only, or a playlist whose songs call fails. The home screen hides Music, and the Music category shows the playlist as chosen and the device as found, with no line that says what is wrong. Requirement 21 asks the panel to tell the caregiver what is missing. As far as I know, Spotify also refuses the songs of playlists that Spotify itself makes, such as Discover Weekly, to apps made or kept in development mode since November 2024. Such playlists are in the list of the panel, because the account follows them. Case SP10, which picks Empty, checks only that home hides Music, so it passes with no line in the panel.
- Fix: let the Spotify source keep why its last list was empty, and show a line such as "This playlist has no songs that Symple can play. Pick another playlist." or "The songs of this playlist could not be read from Spotify." Extend SP10 to expect the line, and add a case where the canned Spotify answers 404 for the songs of a playlist.

### 4. A pick on a video while Spotify music is marked as playing can open home in place of the video

- Level: medium.
- Where: `src/app/media/media-player.ts`, lines 125 to 128, and `src/app/boards/board-screen.ts`, lines 716 to 722.
- Case: in the Mac app with Music from set to Spotify, the user plays a song. The Spotify app is then closed. The user opens Video and picks Video 1. The player sends a pause to Spotify, which fails with no device. `MediaPlayer.call` empties the music list and opens home, and that navigation ends after the one to the video player, so the user lands on home and the cell Music is hidden. The video source did not fail. The mark of the song is stale, because the Spotify source asks which song plays only while the Music board is on show. I only read this.
- Fix: pause the music for a video without the fault path of `call`, so a failed pause is ignored, or pause only the folder source. Add a unit test where the fake music source rejects `pause` and a video is picked, and expect no move to home.

### 5. A sign out leaves a song of the Mac playing on the sign in screen, where nothing can stop it

- Level: low.
- Where: `src/app/auth/auth.ts`, lines 122 to 131. `src/app/media/folder-media-source.ts`, lines 31 to 40.
- Case: a song of the Music folder plays, and the caregiver signs out, or Firebase ends the session. The audio element lies in the body of the page and outlives every screen, and the sign out removes the boards and the Spotify sign in but does not stop it. The sign in screen has no control for it, so the song goes on until it ends, and the next one follows. I only read this.
- Fix: when the account goes away, pause the music source and clear its queue. Add a unit test in `auth.spec.ts` that signs out with the fake source playing and expects a pause.

### 6. Any address symple://spotify-callback reloads the window and opens the settings panel, also with no sign in under way

- Level: low.
- Where: `electron/main.mjs`, lines 290 to 302, and `src/app/app.routes.ts`, lines 61 to 73.
- Case: the user scans a board. A link or another app opens `symple://spotify-callback?error=x`. The main process loads the callback address, which reloads the page, stops a song of the Mac, and opens home with the settings panel on Music and the line that the sign in did not finish. The switch keys do nothing while the panel is open, so the primary user waits for a caregiver. The `state` check keeps the sign in safe, so this is only an interruption. I only read this.
- Fix: open the panel only when a sign in was under way, which `SpotifyAuth.finish` can say, and otherwise go home with nothing open. Add a case to the Mac end to end tests that hands the app the address with no Connect first and expects the board to stay and the panel to stay closed.

### 7. The photo or the video on show is kept as a place in the list, so a list that changes during the pick shows another one

- Level: low.
- Where: `src/app/media/media-player.ts`, lines 96 to 100 and line 125, and the guard `boardOpens` in `src/app/app.routes.ts`, lines 41 to 50.
- Case: the user picks Photo 5, the fifth in the list. The guard of the photo viewer lists the folder again. If a photo whose name comes earlier has just arrived, for example through AirDrop or iCloud Drive into `~/Pictures`, the fifth place now holds Photo 4, and the viewer shows it with its name. I only read this.
- Fix: keep the id of the item on show and find its place in the list when it is read. Add a case to `media-player.spec.ts` where the list gains an item before the picked one between the pick and a new check.

### 8. Two tabs of the web app can end the Spotify sign in of each other

- Level: low.
- Where: `src/app/media/spotify-auth.ts`, line 210, where the refresh token is read once, and lines 407 to 436.
- Case: the web app is open in two tabs. Tab A renews the access token and stores the new refresh token. Tab B still holds the old one in memory. As far as I know, Spotify ends a refresh token of the PKCE flow once it has been used, so the renewal of tab B gets `invalid_grant`, and tab B removes `symple.spotifyRefreshToken` from the storage that both tabs share. Tab B then shows Connect Spotify and hides Music. I did not run this.
- Fix: read the stored token again before each renewal, follow the `storage` event, and remove the stored token on `invalid_grant` only when it is still the one that was sent. Add an SA case that changes the stored token between two renewals.

### 9. No test checks the 3 to 1 edge of the overlay tiles that requirement 43 promises

- Level: low.
- Where: `e2e/electron/mac-app.spec.ts`, lines 599 to 607, and `src/styles/glass.css`, the rules for `.grid[data-overlay]`.
- Case: case MA23e, which checks the overlay tiles over a white and a black photo, keeps only the readings of text and drops the rest. I printed the dropped readings. Over each photo and in each theme there is one, the edge of the highlighted tile Previous photo, and it reads 1 to 1, because the tool compares the dark fill of the tile with the dark line round it. The light edge between them, which is what gives the tile its 3 to 1, is measured by nothing. A change of the edge or of the highlight colours would pass every test.
- Fix: measure the light inset edge of each tile and of the highlight against the pixels just outside the dark line, and expect at least 3 to 1 in MA23e.

### 10. Next song and Previous song are shown when they do nothing

- Level: low.
- Where: `src/app/boards/board-screen.ts`, lines 496 to 514, and `src/app/media/folder-media-source.ts`, lines 136 to 146.
- Case: the user opens Music with no song of the list playing. Next song and Previous song are drawn and scanned, and a pick on either does nothing. Previous song does nothing on the first song, and Next song does nothing on the last. Principle 6 and requirement 21 say that nothing is shown that does not work, and the board already hides More and Previous page by that rule.
- Fix: in `works`, hide Next song and Previous song while no song of the list plays, and hide each one at its end of the list for the folder source. Add a case to `board-screen.spec.ts`.

## Votes

Date: 2026-11-29. Five voters checked each finding against the code. A finding is kept when at least three voted valid or partly. Its level is the middle value of the five levels the voters gave. The order is by level, and within a level by the average place the voters gave.

Kept findings, in order:

1. Finding 1, on a stored or synced set of boards from before this feature that never gets Music, Photos or Video. Votes: 5 valid. Level: high. Several voters said the level depends on whether any account has a stored set yet.
2. Finding 2, on a song or a video that the Mac app cannot decode. Votes: 5 valid. Level: medium. No voter ran the Apple Lossless trial again.
3. Finding 3, on the settings panel that does not say why Music is hidden for a playlist with no songs. Votes: 5 valid. Level: medium. The voters added that the panel already covers a free account and a missing player, so the gap is only the playlist with no songs that can be played and the playlist that cannot be read. No voter could check the claim about the playlists that Spotify makes.
4. Finding 4, on a pick on a video that opens home when the pause of Spotify fails. Votes: 5 valid. Level: medium. Four voters gave medium and one gave low.
5. Finding 10, on Next song and Previous song that are shown when they do nothing. Votes: 5 valid. Level: low.
6. Finding 5, on a song of the Mac that plays on after a sign out. Votes: 5 valid. Level: low.
7. Finding 6, on an address `symple://spotify-callback` that reloads the window with no sign in under way. Votes: 4 valid, 1 partly. Level: low.
8. Finding 7, on the photo or the video on show that is kept as a place in the list. Votes: 5 valid. Level: low.
9. Finding 9, on the 3 to 1 edge of the overlay tiles that no test checks. Votes: 3 valid, 2 partly. Level: low. No voter checked the readings.
10. Finding 8, on two tabs that end the Spotify sign in of each other. Votes: 5 partly. Level: low. The voters confirmed the code path. They doubted the premise that Spotify ends a refresh token once it is used, which the review gives as "as far as I know", so the fault may never happen.

Dropped findings: none.

No voter found a statement in the review that is false.

## Fixes

Date: 2026-11-29. The user asked for every medium finding to be fixed and for the low findings to be left for the user to decide.

Fixed:

- Finding 2, on a song or a video that the Mac app cannot decode. Commit `52b7e07`. It changed `src/app/media/folder-media-source.ts`, `media-player.ts`, `media-source.ts` and `spotify-media-source.ts`, `src/app/boards/board-screen.ts` and `board-screen.html`, the unit tests beside them, and `e2e/electron/mac-app.spec.ts`. The folder source now skips a song that cannot be played and leaves it out of later lists, and a photo or a video that cannot be drawn sends the screen back to its board and is left out of later lists. Check A7 of validation.md covers it, with cases F2a to F2j. The same commit makes the helper that closes the settings panel in the Mac end to end tests wait two frames, because case MA32, which checks the home screen after Disconnect Spotify, pressed the shortcut of the panel before the dialog had told of its close and failed in 3 of 15 runs.
- Finding 3, on the settings panel that does not say why Music is hidden for a playlist with no songs. Commit `3d86980`. It changed `src/app/media/spotify-media-source.ts`, `src/app/settings/settings-panel.ts` and `settings-panel.html`, the unit tests beside them, `e2e/media.spec.ts` and `e2e/support/spotify.ts`. The Music category now shows a line under the playlist when it has no songs that Symple can play, or when its songs cannot be read. Check A8 of validation.md covers it, with cases F3a to F3g.
- Finding 4, on a pick on a video that opens home when the pause of Spotify fails. Commit `da4982e`. It changed `src/app/media/media-player.ts` and `media-player.spec.ts`. A pause of the music that fails no longer counts as a fault of the source when a video is picked. Check A9 of validation.md covers it, with case F4a.

The checks A7, A8 and A9 are in validation.md, which is not in these commits, because the whole feature folder is still uncommitted and the user commits it.

Kept and not fixed:

- Finding 1, on a stored or synced set of boards from before this feature that never gets Music, Photos or Video. Level high. Its fix adds behaviour that requirements.md does not cover: how the new boards and the three home cells are added to a set that an account already has, and how a cell that the caregiver later removes is kept from coming back. The user decides that first.
- Finding 10, on Next song and Previous song that are shown when they do nothing. Level low. Left for the user to decide.
- Finding 5, on a song of the Mac that plays on after a sign out. Level low. Left for the user to decide.
- Finding 6, on an address `symple://spotify-callback` that reloads the window with no sign in under way. Level low. Left for the user to decide.
- Finding 7, on the photo or the video on show that is kept as a place in the list. Level low. Left for the user to decide.
- Finding 9, on the 3 to 1 edge of the overlay tiles that no test checks. Level low. Left for the user to decide.
- Finding 8, on two tabs that end the Spotify sign in of each other. Level low. Left for the user to decide.
