# Feature 14: Music, photos and video. Plan

The numbers in brackets are the items in requirements.md that a step covers. "The reference project" is `~/Documents/Projects/_archive/spotify-shuffler`. Its code is read as a model and is not copied file for file, because it is written for another layout of an app.

## Step 1. The media source and the player (10, 16, 19, 38)

- Creates `src/app/media/media-source.ts`. It holds the type of an item, the interface of a media source and its injection token. A source lists the items of a kind, and it plays, pauses and skips.
- Creates `src/app/media/fake-media-source.ts`, the fake for the unit tests.
- Creates `src/app/media/media-player.ts`. The service holds the list on show, the page, the item that plays and whether it is paused.
- Creates `src/app/media/media-player.spec.ts`, with the cases of check A2 of validation.md, which is the unit tests of the player.

## Step 2. The boards, the tiles and the screens (3, 5, 12 to 18, 20, 21, 22, 42, 43)

- Changes `src/data/cells.json`. It gets the home tiles Music, Photos and Video and the control tiles of item 22 of requirements.md, which lists the new tile actions. No tile names the Mac app.
- Changes `src/data/boards.json`. The home board gets a third column, and the boards `music`, `photos`, `photo-viewer`, `video` and `video-player` are added, each with `locked: true`.
- Changes `src/app/boards/board-data.ts`. It gets the new action types, the field `media` of a group and the field `overlay` of a board, and `loadBoards` checks all three.
- Changes `src/app/boards/board-screen.ts`, `board-screen.html` and `board-screen.css`. A group with the field `media` draws the item cells of the page on show. A cell that opens a media board is drawn only while the source of that kind is ready. On a board with `overlay: true`, the photo or the video fills the whole window, the header and the footer are not drawn, and the tiles lie over it by item 42 of requirements.md, which is the overlay. The new actions call the player.
- Changes `src/app/cells/cell.ts`, `cell.html` and `cell.css`, so that an item cell can show a second line of text and can be marked as playing.
- Changes the unit tests beside each changed file, and creates `e2e/media.spec.ts`, with the cases of check A3 of validation.md, which is the end to end tests of the screens with the fake source.
- Changes `src/app/scan/scan.ts` or `src/app/scan/switches.ts`, so that the first switch press on an overlay board shows the tiles and makes no pick, and `src/styles/glass.css`, which gets the clear glass of the overlay tiles.
- If the scan cannot take in cells that are not in the data files without a larger change to `src/app/scan/scan.ts`, the step stops and asks the user.

## Step 3. The folders of the Mac (6, 19, 21, 23 to 27, 39, 40)

- The step starts with a trial on the development Mac: whether macOS lets the Mac app read the three folders, and whether a jump in a long video works through the handler of `app://symple/`. If either fails, the step stops and asks the user.
- Creates `electron/media.mjs`. Its functions list the files of a kind under a folder, and map an address under `app://symple/media/` to a file inside the three folders. A path that leaves them gets nothing.
- Creates `electron/media.test.mjs`, with the cases of check A4 of validation.md, which is the unit tests of the folder code.
- Changes `electron/main.mjs`. The handler of `app://symple/` answers the list and the file addresses, and a start option names three other folders for the tests.
- Creates `src/app/media/folder-media-source.ts` and its unit test. The source fetches the lists from `app://symple/media/`. It plays a song through one audio element that outlives the boards, and it pauses while `Speech` speaks.
- Changes `src/app/speech/speech.ts`, which tells the player when a phrase starts and ends.
- Changes `src/app/app.config.ts`, which gives the folder source in the Mac app. Step 5 adds the Spotify source.
- Changes `src/app/settings/settings-panel.ts` and `settings-panel.html`. In the Mac app the panel gets a Music category, which says so when the Music folder holds no songs, and a line each for photos and video when their folder holds none.
- Changes `e2e/electron/mac-app.ts` and `e2e/electron/mac-app.spec.ts`, with the cases of check A5 of validation.md, which is the end to end tests of the media in the Mac app. Adds small made-up files under `e2e/electron/media/`.

## Step 4. The sign in to Spotify (6, 7, 28, 29, 30, 35)

- Creates `src/app/media/spotify-auth.ts` and its unit test, after `spotify-auth.service.ts` and `pkce.util.ts` of the reference project. It starts the sign in, takes the answer, checks the `state` value, keeps the refresh token and renews the access token.
- Creates `src/app/media/spotify-config.ts`, which holds the client id and builds the return address from the address of the page.
- Changes `src/app/app.routes.ts`, which gets the route `spotify-callback`, and whose guard of a board route opens the home screen for a media board whose source is not ready. It finishes the sign in and opens the home screen with the settings panel.
- Changes `src/app/settings/settings-panel.ts` and `settings-panel.html`. The panel gets a Music category with Connect Spotify, the name of the Spotify account and Disconnect Spotify. In the Mac app, Connect Spotify opens the sign in page in the default browser.
- Changes `src/app/auth/auth.ts`, so that a sign out of Symple removes the Spotify sign in.
- Changes `electron-builder.yml`, which registers the scheme `symple`, and `electron/main.mjs`, which takes an address `symple://spotify-callback` from macOS and loads `app://symple/spotify-callback` with its answer in the window. Any other address under the scheme is ignored.
- Creates `electron/callback.mjs` and `electron/callback.test.mjs`, with the cases of check A4 of validation.md, which is the unit tests of the Electron code. Its function maps an address under `symple://` to the address the window loads, or to nothing.
- Changes `scripts/check-mac.mjs`, which checks that `Info.plist` of the app names the scheme `symple`.
- The user adds the four return addresses of item 30 of requirements.md, which is the Spotify app, in the Spotify dashboard.

## Step 5. Music from Spotify (6, 7, 21, 31 to 34, 36, 39)

- Creates `src/app/media/spotify-api.ts` and its unit test, after `spotify-api.service.ts` of the reference project. It reads the playlists, the songs of a playlist, the devices and the song that plays, and it sends play, pause, next and previous.
- Creates `src/app/media/spotify-media-source.ts` and its unit test. It is the music source of the web app, and of the Mac app when the setting Music from says Spotify.
- Changes `src/app/settings/settings-panel.ts` and `settings-panel.html`, which get the list of playlists in the Music category, the row that names the Spotify device with its button Check again, and in the Mac app the setting Music from.
- Changes `src/app/app.config.ts`, which picks the music source by item 39 of requirements.md, which says which source runs.
- Creates `e2e/support/spotify.ts`, which answers the Spotify calls with canned replies, and adds the cases of check A6 of validation.md, which is Spotify with canned replies, to `e2e/media.spec.ts`. Adds the cases MA29 to MA31 of check A5 of validation.md, which is the end to end tests of the media in the Mac app, to `e2e/electron/mac-app.spec.ts`.

## Step 6. Write the documents (7, 8, 23, 28)

- Changes `README.md`, which gets a section on music, photos and video: where the Mac app looks, how the caregiver connects Spotify, and what does not work yet.
- Changes `specs/tech-stack.md`, which gets the media source interface, the addresses under `app://symple/media/`, the file types and the Spotify sign in.

## Step 7. Run the manual checks with the user

- The user runs the manual checks of validation.md. This step is part of the validate mode.

## Step 8. Exit opens the home screen (17, 18, 42)

The user asked for this step and the next one on 2026-11-30, in check H2 of validation.md, which is photos and video in the Mac app.

- Changes `src/data/cells.json`, where the tile Exit of the overlay opens the home board.
- Changes the code and the tests that expect the Photos or the Video board after Exit, and cases MA23d and MA26 of check A5 of validation.md, which are the picks on Exit in the photo viewer and the video player.

## Step 9. Previews on the three home cells (3, 12)

- Changes `src/data/cells.json`, where the three home tiles get the field `preview`, and `src/app/boards/board-data.ts`, which reads and checks the field.
- Changes `src/app/media/media-source.ts`, `media-player.ts`, `fake-media-source.ts`, `folder-media-source.ts`, `spotify-media-source.ts` and `spotify-api.ts`, so the player knows the first photo, the first video, and how far the song is, with the picture of the album from Spotify.
- Changes `src/app/boards/board-screen.ts`, `board-screen.html` and `board-screen.css`, which draw the previews after the home mockup.
- Adds the cases of check A10 of validation.md, which is the previews on the home cells, to the spec files that it names.
- Changes `README.md` and `specs/tech-stack.md` where they describe the home cells or the media source interface.
