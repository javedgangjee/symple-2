# Feature 14: Music, photos and video. Validation

The numbers in brackets are the items in requirements.md that a check covers. "The fake source" is `fake-media-source.ts`, which holds eight songs named Song 1 to Song 8, eight photos named Photo 1 to Photo 8 and two videos named Video 1 and Video 2, unless a case says otherwise. "The made-up folders" are under `e2e/electron/media/` and hold the same eight songs, eight photos and two videos as small files, with Video 1 30 seconds long. "The canned Spotify" is `e2e/support/spotify.ts`, which answers every Spotify call. It holds one account named Test User, the playlists Favourites with Song 1 to Song 8 and Empty with no songs, and one device named This Mac. No automated check plays real sound or reaches Spotify.

## Automated checks

### A1. Build, lint, format and the old tests (4, 5)

Commands: `npm run build`, `npm run lint`, `npm run format:check`, `npm run check:pictures`, `npm run check:release`, `npm test`, `npm run e2e`, `npm run test:mac` and `npm run e2e:mac`

- Each ends with no errors, and every test that passed before the feature still passes.

### A2. Unit tests of the player (15, 16, 21)

Command: `npm test`

The tests are in `src/app/media/media-player.spec.ts` and use the fake source.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| MP1 | The music list is opened. | The page holds Song 1 to Song 6. |
| MP2 | The page is turned forward, and then forward again. | The page holds Song 7 and Song 8, and stays there. |
| MP3 | The page is turned back on the first page. | The page still holds Song 1 to Song 6. |
| MP4 | Song 2 is picked. | The source is told to play Song 2, and Song 2 is the item that plays. |
| MP5 | Song 2 plays, and Next song is asked for and then Previous song twice. | Song 3 plays, and then Song 1. |
| MP6 | Song 2 plays and Play or pause is asked for twice. | The song is paused and then plays again. |
| MP7 | The source holds no songs. | The list is empty and music is not ready. |
| MP8 | The source fails while the Music board is on show and Song 2 is picked. | Music is not ready, and the player asks for the home screen. |
| MP9 | The source says that Song 5 now plays. | Song 5 is the item that plays. |

### A3. Unit tests of the board data and the board screen (5, 13, 14, 20, 22)

Command: `npm test`

The cases are added to `src/app/boards/board-data.spec.ts` and `src/app/boards/board-screen.spec.ts`.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| BD1 | The built-in data files are loaded. | The boards `music`, `photos`, `photo-viewer`, `video` and `video-player` are there and each is locked. |
| BD2 | A group with `media: "games"`. | `loadBoards` refuses the set. |
| BD3 | The fake source says that music is not ready, and the home board is drawn. | The home board has no cell Music, and the scan does not stop on it. |
| BD4 | A tile with the action `media-seek` and no number of seconds, and a board whose field `overlay` is the text "yes". | `loadBoards` refuses each set. |
| BS1 | The home board is drawn in the web app with Spotify not connected. | The third column shows no cell and keeps its place. |
| BS2 | The home board is drawn in the Mac app. | The third column holds Music, Photos and Video. |
| BS3 | The Photos board is drawn with the fake source. | Its media group holds the cells Photo 1 to Photo 6. |

### A4. Unit tests of the Electron code (23 to 26, 35)

Command: `npm run test:mac`

MF1 to MF7 are in `electron/media.test.mjs`, and CB1 to CB3 are in `electron/callback.test.mjs`. Each MF case uses a made-up Music folder that holds `Abbey Road/01 Come Together.m4a`, `Abbey Road/cover.jpg`, `notes.txt`, `Loose.mp3` and `.hidden.mp3`.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| MF1 | The list of music. | It holds "01 Come Together" with the folder name "Abbey Road", and "Loose" with no folder name, in that order. |
| MF2 | The same list. | It holds no entry for `cover.jpg`, `notes.txt` or `.hidden.mp3`. |
| MF3 | The address of the file of "01 Come Together" from the list. | The file is `Abbey Road/01 Come Together.m4a`. |
| MF4 | `app://symple/media/music/file/../../secret.mp3` and the same with `%2e%2e`. | No file is returned for either. |
| MF5 | The address of `notes.txt` under the music files. | No file is returned. |
| MF6 | The Music folder does not exist. | The list is empty and nothing throws. |
| MF7 | The list of photos, with a Pictures folder that holds `a.jpg`, `b.PNG` and `c.heic`. | It holds "a" and "b" only. |
| CB1 | `symple://spotify-callback?code=abc&state=xyz` | The window loads `app://symple/spotify-callback?code=abc&state=xyz`. |
| CB2 | `symple://spotify-callback?error=access_denied` | The window loads `app://symple/spotify-callback?error=access_denied`. |
| CB3 | `symple://other?code=abc`, `https://spotify-callback?code=abc` and a text that is no address | Nothing is loaded for any of them. |

### A5. End to end tests of the media in the Mac app (1, 3, 4, 6, 12, 14 to 19, 21, 24, 35, 36, 39, 42, 43)

Command: `npm run e2e:mac`

The tests are in `e2e/electron/mac-app.spec.ts`. The Mac app is started with the made-up folders, and cases MA29 to MA31 use the canned Spotify.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| MA18 | The home screen is shown. | A third column holds the cells Music, Photos and Video. |
| MA19 | In `step` mode, Tab and Enter open Music and pick Song 2. | The Music board lists Song 1 to Song 6, and after the pick the audio element has a duration above 0 and its time moves on. |
| MA20 | Song 2 plays and Back is picked. | The home screen is shown and the time of the song still moves on. |
| MA21 | On the Music board, More is picked. | The board shows Song 7 and Song 8, and Previous page. |
| MA22 | Song 2 plays and a phrase of the board Needs is picked. | The song is paused while the stand-in voice speaks, and its time moves on again after. |
| MA23 | On the Photos board, Photo 2 is picked. | Photo 2 fills the window with a natural width above 0 and its name as the text for screen readers. No header, no footer and no tile is shown. |
| MA23a | Photo 2 is shown and Enter is pressed once. | The tiles Previous photo, Next photo, Close and Exit are shown, Photo 2 is still shown, and the highlight is on the row of tiles. |
| MA23b | The tiles are shown and Next photo is picked in `step` mode. | Photo 3 is shown and no tile is shown. |
| MA23c | The tiles are shown and Close is picked. | Photo 2 is still shown and no tile is shown. |
| MA23d | The tiles are shown and Exit is picked. | The home screen is shown. |
| MA23e | The tiles are shown over a white photo and over a black photo, in every theme. | axe finds nothing against WCAG 2.2 Level AA, and each label has a contrast of at least 4.5 to 1 against its plate. |
| MA24 | Photo 8 is shown, the tiles are shown and Next photo is picked. | Photo 8 is still shown and no tile is shown. |
| MA25 | On the Video board, Video 1 is picked. Then Enter is pressed once and Forward 10 seconds is picked. | The video fills the window and plays with no tile shown. After the pick its time is at least 10 seconds, it still plays, and no tile is shown. |
| MA26 | Video 1 plays, Enter is pressed once and Exit is picked. | The home screen is shown and no video plays. |
| MA26a | Video 1 plays in `dwell` mode and the pointer rests on the video for the dwell time. | The tiles are shown. |
| MA27 | The page fetches `app://symple/media/music/file/` with a path outside the Music folder. | The answer is 404. |
| MA28 | The Mac app is started with an empty Music folder. | The home screen shows Photos and Video and no cell Music, and the Music category of the settings panel says that the Music folder holds no songs. |
| MA29 | The settings panel of the Mac app is opened and Connect Spotify is pressed. | The sign in address of Spotify is handed to the default browser, which the test replaces with a stand-in, and its return address is `symple://spotify-callback`. The window still shows `app://symple/`. |
| MA30 | After MA29, the test hands the Mac app the address `symple://spotify-callback` with a code and the `state` value of MA29. | The settings panel shows the account Test User and its playlists. |
| MA31 | Favourites is picked, Music from is set to Spotify, and Music is opened. Then Music from is set to This Mac. | The board lists the songs of Favourites, and then the songs of the made-up Music folder. |
| MA32 | Music from is set to Spotify and Disconnect Spotify is pressed. Then Music from is set to This Mac. | The home screen shows no cell Music, and then shows it again. |

### A6. Spotify with canned replies (1, 4, 7, 8, 13, 21, 28, 29, 31 to 34)

Commands: `npm test` for SA1 to SA6, and `npm run e2e` for SP1 to SP13

SA1 to SA6 are in `src/app/media/spotify-auth.spec.ts`. SP1 to SP13 are in `e2e/media.spec.ts` and use the canned Spotify.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| SA1 | The sign in is started on the page `https://symple-aac.com/board/needs`. | The address handed to Spotify names the return address `https://symple-aac.com/spotify-callback`, a `state` value and a code challenge. |
| SA2 | Spotify returns with a code and the same `state` value. | The token call is made and the refresh token is stored under `symple.spotifyRefreshToken`. |
| SA3 | Spotify returns with a code and another `state` value. | No token call is made and nothing is stored. |
| SA4 | Spotify returns with a code and no `state` value was stored. | No token call is made and nothing is stored. |
| SA5 | The access token runs out within 60 seconds and a token is asked for. | One renewal call is made, also when two callers ask at once. |
| SA6 | The caregiver signs out of Symple. | `symple.spotifyRefreshToken` and `symple.spotifyPlaylist` are removed. |
| SP1 | The home screen of the web app is shown with Spotify not connected. | It shows no cell for Music, Photos or Video, and the scan visits two columns only. |
| SP2 | Spotify is not connected and the address `/board/music` is opened. | The home screen is shown. |
| SP3 | In the settings panel, Connect Spotify is pressed and the canned Spotify returns to `/spotify-callback`. | The settings panel shows the account Test User and the playlists Favourites and Empty, and after the panel is closed the home screen shows the cell Music and no cell for Photos or Video. |
| SP4 | Favourites is picked in the settings panel and Music is opened. | The board lists Song 1 to Song 6. |
| SP5 | In `scan` mode, the switch picks the third column, Music, and then Song 2. | One play call names the playlist Favourites, Song 2 and the device This Mac, and the cell of Song 2 is marked as playing for screen readers. |
| SP6 | Song 2 plays and the switch picks Play or pause, Next song and Previous song. | One pause call, one next call and one previous call are made. |
| SP7 | The canned Spotify says that Song 5 plays, and five seconds of the clock of the page pass. | The cell of Song 5 is marked as playing, on the page that holds it. |
| SP8 | The Music board is on show, the canned Spotify loses its device, and Song 2 is picked. | The home screen is shown with no cell Music. |
| SP9 | The canned Spotify gives a free account at the sign in. | The Music category says that Spotify Premium is needed, and the home screen shows no cell Music. |
| SP10 | The playlist Empty is picked. | The home screen shows no cell Music. |
| SP11 | The Music board with songs, in every theme. | axe finds nothing against WCAG 2.2 Level AA. |
| SP12 | Spotify is connected and the Music category of the settings panel is opened. | The category shows the device This Mac. |
| SP13 | The canned Spotify has no device and the Music category is opened. Then the canned Spotify gets the device This Mac, Check again is pressed and the panel is closed. | The category shows the line "No Spotify player found. Open Spotify on this computer to play music", and then the device This Mac. The home screen shows no cell Music before the press and shows it after the panel is closed. |

### A7. A song, a photo or a video that cannot be played (16, 18, 21, 25)

Commands: `npm test` for F2a to F2h, and `npm run e2e:mac` for F2i and F2j

These cases cover finding 2 of review.md, which is the song or the video that the Mac app cannot decode. F2a to F2e are in `src/app/media/folder-media-source.spec.ts` and use a stand-in for the audio element with Song 1 to Song 3. F2f is in `src/app/media/media-player.spec.ts`, and F2g and F2h are in `src/app/boards/board-screen.spec.ts`, and they use the fake source. F2i and F2j are in `e2e/electron/mac-app.spec.ts`. They start the Mac app on a Music folder that holds `Broken song.m4a` and a copy of Song 1, and a Movies folder that holds `Broken video.mp4` and a copy of Video 1. Each broken file is text, which Chromium cannot decode. Case MP8 of check A2 still holds: a source that has gone opens the home screen.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| F2a | Song 2 cannot be decoded: the element fires `error` and the play fails with `NotSupportedError`. Song 2 is picked, and then Previous song. | The pick does not fail, and Song 3 plays. Previous song skips Song 2 and plays Song 1. |
| F2b | The file of Song 2 has gone, so its play fails with no event. Song 2 is picked. | The pick does not fail, and Song 3 plays. |
| F2c | Song 2 and Song 3 cannot be played, and Song 2 is picked. | The pick does not fail, no song plays and no song is marked as playing. |
| F2d | Song 1 plays and the element fires `error` part way through it. | Song 2 follows. |
| F2e | Song 2 could not be played, and the music is listed again. | The list holds Song 1 and Song 3. |
| F2f | The video player is on show and Video 1 is dropped as a video that cannot be played. Then the videos are listed again. | The video player stays on show. The list holds Video 2 only, and the songs keep all eight. |
| F2g | The video player shows Video 1 and the video fires `error`. | The screen goes back once, the status line says "Video 1 cannot be played", and the next list of videos holds Video 2 only. |
| F2h | The photo viewer shows Photo 1 and the photo fires `error`. | The screen goes back once, the status line says "Photo 1 cannot be shown", and the next list of photos has no Photo 1. |
| F2i | In the Mac app, Broken song is picked on the Music board. Then Back and Music are picked. | Song 1 plays and is marked as playing, and the Music board stays on show. When the board opens again, it lists Song 1 only. |
| F2j | In the Mac app, Broken video is picked on the Video board. | The video player closes and the Video board is on show. The status line says "Broken video cannot be played", and the board lists Video 1 and no Broken video. |

### A8. A playlist with no songs, from finding 3 of review.md (21, 31, 32, 33)

Commands: `npm test` for F3a to F3e, and `npx playwright test e2e/media.spec.ts` for F3f and F3g

These cases cover finding 3 of review.md, which is the Music category that does not say why Music is hidden when the picked playlist has no songs that Symple can play, or its songs cannot be read. F3a to F3c are in `src/app/media/spotify-media-source.spec.ts` and use the fake Spotify service, where Favourites holds Song 1 to Song 8, Empty holds none, and any other playlist answers 404. F3d and F3e are in `src/app/settings/settings-panel.spec.ts`. F3f and F3g are in `e2e/media.spec.ts` and use the canned Spotify. The line of the playlist shows only while Spotify is connected, the account is not known to be free, and a playlist is picked. Case SP10 of check A6 still holds.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| F3a | The music is listed with Favourites picked, then with Empty, then with a playlist whose songs call answers 404. | The source says in turn that the playlist has songs, that it has none, and that its songs could not be read. |
| F3b | Empty was listed. Then Favourites is picked, Empty is picked again, Spotify is disconnected, and no playlist is picked. | The source says nothing of Favourites before it is read, says again that Empty has none, and says nothing with no sign in or no playlist. |
| F3c | The panel checks the songs of Favourites twice and the music is listed. Then Empty is checked, songs are added to Empty, and Empty is checked again. Then a playlist that answers 404 is checked twice. | Favourites is read once in all. Empty is read again at once on the second check, which finds the two songs, and the next listing makes no call. The playlist that failed is read at each check. With no sign in or no playlist a check asks Spotify nothing. |
| F3d | The Music category is opened with Empty picked. Then Favourites is picked, Empty is picked, and Disconnect Spotify is pressed. | Under the Playlist row the category says "This playlist has no songs that Symple can play. Pick another playlist.", the line goes with Favourites, comes back with Empty, and goes with the disconnect. |
| F3e | The songs call of every playlist answers 500 and the Music category is opened. Then the songs call answers again and the category is opened again. | The category says "The songs of this playlist could not be read from Spotify.", and the line is gone after the second opening. |
| F3f | Home shows the cell Music with Favourites picked. Empty is picked in the Music category and the panel is closed. Then the app is opened on Needs with Empty stored as picked, and the Music category is opened. | The category shows no line with Favourites and the line "This playlist has no songs that Symple can play. Pick another playlist." with Empty. Home shows no cell Music. On the second opening the line shows with no visit to home, and no call plays, pauses or skips. |
| F3g | The canned Spotify answers 500 for the songs of every playlist, home is opened and the Music category is opened. Then the canned Spotify gives the songs again, the category is opened again and the panel is closed. | Home shows no cell Music. The category names the player This Mac and says "The songs of this playlist could not be read from Spotify.". After the second opening the line is gone, and home shows the cell Music once the panel is closed. |

### A9. A video that is picked while the music cannot be paused, from finding 4 of review.md (18, 21)

Command: `npm test`

The case is in `src/app/media/media-player.spec.ts` and uses the fake source. It covers finding 4 of review.md, which is the pick on a video that opened the home screen when the pause of the music failed.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| F4a | Song 2 plays, the source then fails every call that plays or pauses, and Video 2 is picked on the Video board. | Video 2 is the video on show, the player does not ask for the home screen, and music is still ready. |

### A10. Previews on the three home cells (3, 12)

Commands: `npm test` for PV1 to PV10, `npm run e2e:mac` for MA33 to MA35, and `npm run e2e` for SP14

The user asked for the previews on 2026-11-30. PV1 and PV2 are in `src/app/boards/board-data.spec.ts`. PV3 to PV8 and PV10 are in `src/app/boards/board-screen.spec.ts` and PV9 is in `src/app/media/media-player.spec.ts`, and they use the fake source. MA33 to MA35 are in `e2e/electron/mac-app.spec.ts` and use the made-up folders. SP14 is in `e2e/media.spec.ts` and uses the canned Spotify.

| Case | Input | Expected result |
| ---- | ----- | --------------- |
| PV1 | The built-in data files are loaded. | The tiles `home-music`, `home-photos` and `home-video` carry the field `preview` with `music`, `photos` and `video`. |
| PV2 | A tile with `preview: "games"`. | `loadBoards` refuses the set. |
| PV3 | The home board is drawn in the Mac app. | The cell Photos shows Photo 1 as its picture and the label Photos. The cell Video shows a still of Video 1 that is muted and does not play, and the label Video. Each is one button. |
| PV4 | The home board is drawn and no song was chosen. | The cell Music shows its icon and the label Music, and its name for screen readers is "Music". |
| PV5 | Song 2 plays, and is then paused. | The cell Music shows Song 2 over its second line with a pause sign, and its name is "Music, playing Song 2". After the pause it shows a play sign, and its name is "Music, paused, Song 2". |
| PV6 | The source says that the song is 30 seconds into 120. Then the source gives no place in the song. | The progress line is a quarter full. Then no progress line is shown. |
| PV7 | The picture of the cell Photos fires `error`. | The cell shows its icon and its label, and no picture. |
| PV8 | The source gives a picture of the album for the song that plays. Then it gives none. | The cell Music draws the picture behind the player. Then it draws none. |
| PV9 | The player lists the photos and the videos. Then the source holds no photos. | The preview of the photos is Photo 1 and that of the videos is Video 1. Then the photos have no preview. |
| PV10 | The video of the cell Video says that it is 100 seconds long. | The video stands at 10 seconds and does not play. |
| MA33 | The home screen of the Mac app is shown. | The picture of the cell Photos is Photo 1 with a natural width above 0. The video of the cell Video holds a frame a tenth of the way in, is muted and is paused. |
| MA34 | Song 2 is picked, Back is picked, and two seconds pass. Then the cell Music is picked in `step` mode. | The cell Music shows Song 2 and its progress line has grown. The pick opens the Music board. |
| MA35 | The home screen with a white photo and with a black photo as the first photo, in every theme. | axe finds nothing against WCAG 2.2 Level AA, and the labels Photos and Video have a contrast of at least 4.5 to 1 against what lies behind them. |
| SP14 | Spotify is connected and the canned Spotify says that Song 5 plays, with a picture of the album. The home screen is shown. | The cell Music shows Song 5 and its second line, and draws the picture of the album. |

## Manual checks

The user runs these on the development Mac.

### H1. Music in the Mac app (1, 6, 16, 19, 23, 27)

1. Put at least eight songs in `~/Music`. Open Symple from the disk image and open Music with one switch on Enter.
2. Expected: the songs are listed, and macOS asks nothing or asks once. Write down which.
3. Pick a song, wait for it to end, and pick a phrase on Needs while the next song plays.
4. Expected: the song is heard, the next one follows, and the music is paused while the phrase is spoken.

### H2. Photos and video in the Mac app (1, 6, 17, 18, 25, 42, 43)

1. Put photos in `~/Pictures` and a video of at least five minutes in `~/Movies`. Open Photos, pick a photo, and step through three photos with one switch on Enter.
2. Expected: each photo fills the window and is sharp. The first press shows the glass tiles, the photo is seen through them, every label is easy to read, and the tiles go away after each pick.
3. Open Video, pick the video, and pick Forward 10 seconds six times. Then pick Close once and Exit once.
4. Expected: the video fills the window, plays with sound and jumps each time with no long wait. Close hides the tiles and the video goes on. Exit opens the home screen.
5. Write down whether any photo or video of yours was left out of the lists, and its file ending.

### H3. Spotify in the web app (1, 7, 28, 30 to 34)

1. Open the Spotify app on the Mac. In Chrome at `https://symple-aac.com`, open the settings panel, press Connect Spotify and sign in with a real Spotify account.
2. Expected: Chrome comes back to Symple, and the settings panel shows the name of the account, its playlists and the name of the Mac as the Spotify device.
3. Pick a playlist, close the panel, and with one switch on Enter open Music and pick a song.
4. Expected: the song is heard from the Spotify app, and its cell is marked.
5. By scanning, pick Play or pause twice, then Next song. Let a song end.
6. Expected: the music stops and starts, the next song plays, and the mark follows within about five seconds each time.
7. Reload the page and open Music.
8. Expected: the songs are listed with no new sign in to Spotify.

### H4. Spotify in the Mac app (6, 35, 36)

1. Build the disk image with `npm run mac`, put Symple in Applications and open it. Open the Spotify app on the Mac.
2. In the settings panel, press Connect Spotify and sign in in the browser.
3. Expected: the browser asks whether it may open Symple, and Symple then shows the name of the account and its playlists.
4. Pick a playlist, set Music from to Spotify, and with one switch on Enter open Music and pick a song.
5. Expected: the song is heard from the Spotify app.
6. Set Music from to This Mac and open Music.
7. Expected: the songs of `~/Music` are listed.

### H5. Spotify with no device (21, 32)

1. With Spotify connected and a playlist picked, quit the Spotify app on every device of the account. Reload Symple.
2. Expected: the home screen shows no cell Music.
3. Open the Music category of the settings panel. Then open the Spotify app and press Check again.
4. Expected: the category says "No Spotify player found. Open Spotify on this computer to play music", and after the press it names the Mac. After the panel is closed, the home screen shows the cell Music.

## Results, 2026-11-29

The run was on the branch `feature/14-music-photos-video` at commit da4982e, with Node 22.23.5.

### Automated checks

| Check | Result | Summary |
| ----- | ------ | ------- |
| A1, the build, lint, format and the old tests | Pass | All nine commands ended with no errors. `npm test` passed 586 tests in 46 files. `npm run e2e` passed 353 tests. `npm run test:mac` passed 22 tests. `npm run e2e:mac` passed 40 tests. `npm run check:release` passed 5 tests. No test was skipped. |
| A2, the unit tests of the player | Pass | Cases MP1 to MP9 are in `media-player.spec.ts` and passed. |
| A3, the unit tests of the board data and the board screen | Pass | Cases BD1 to BD4 and BS1 to BS3 are in their two files and passed. |
| A4, the unit tests of the Electron code | Pass | Cases MF1 to MF7 and CB1 to CB3 passed. |
| A5, the end to end tests of the media in the Mac app | Pass | Cases MA18 to MA32, with MA23a to MA23e and MA26a, passed. |
| A6, Spotify with canned replies | Pass | Cases SA1 to SA6 and SP1 to SP13 passed. |
| A7, a song, a photo or a video that cannot be played | Pass | Cases F2a to F2j passed. |
| A8, a playlist with no songs | Pass | Cases F3a to F3g passed. |
| A9, a video that is picked while the music cannot be paused | Pass | Case F4a passed. |

### Manual checks

| Check | Result | Summary |
| ----- | ------ | ------- |
| H1, music from `~/Music` in the Mac app | Pass | The user ran it with five sample songs in `~/Music/Symple samples`. macOS asked once for leave to read the folder, which answers item 27. The list fitted on one page, so the More tile was not seen. Case MA21 of check A5 covers the page turn. |
| H2, photos and video in the Mac app | Fail | The user ran it on 2026-11-30 with six sample photos and a ten minute video. The user asked for two changes. Exit must open the home screen, where item 42 of requirements.md, on the overlay, says it opens the Photos or the Video board. The three home cells must have previews as in the home mockup, which item 12, on the home cells, left for later. The user did not say whether the other steps passed. Before the run, the home screen of the user showed none of the three cells, because the account held a set of boards from before this feature. This is finding 1 of review.md. The cells showed only after the boards document of the account was deleted in Firestore and the offline copy of the Mac app was cleared. |
| H3, Spotify in the web app | Not run yet | |
| H4, Spotify in the Mac app | Not run yet | |
| H5, Spotify with no device | Not run yet | |

### Requirements with no passing check

- Item 27, which asks whether macOS lets the app read the three folders with no question, is covered only by check H1, which is not run yet.
- Item 30, which is the reuse of the Spotify client id and the four return addresses, is covered only by check H3, which is not run yet.
- Items 2, 9, 10, 11, 37, 38, 40 and 41 have no check in this file. Each states a rule or a limit of scope: the three activities in one feature, no Apple Music, no iPad app, the patent check, the cloud rule, the file layout, the test rule and no volume tiles. A read of the code on this date found nothing against them. `firestore.rules` is unchanged against main, the files of item 38 are in `src/app/media/`, `cells.json` has no volume tile, and no code names Apple Music or YouTube.

### Verdict

Not ready. The automated checks all pass. Check H1, which is music from `~/Music` in the Mac app, passed. Check H2, which is photos and video in the Mac app, failed with two changes asked by the user. The user paused the run on 2026-11-30 to have the changes made first, so checks H3, H4 and H5, which are the three Spotify checks, are not run yet.

## Results, 2026-11-30

The run was on the branch `feature/14-music-photos-video` at commit 418d085, with Node 22.23.5. It follows three changes made after the first run: Exit opens the home screen, the three home cells show previews, and the still of the cell Video is the frame a tenth of the way in.

### Automated checks

| Check | Result | Summary |
| ----- | ------ | ------- |
| A1, the build, lint, format and the old tests | Pass | All nine commands ended with no errors. `npm test` passed 596 tests in 46 files. `npm run e2e` passed 355 tests. `npm run test:mac` passed 22 tests. `npm run e2e:mac` passed 43 tests. No test was skipped. |
| A2 to A9, the checks of the player, the board data, the Electron code, the media in the Mac app, Spotify with canned replies, and findings 2, 3 and 4 of review.md | Pass | Every case passed, with cases MA23d and MA26, which are the picks on Exit, at their new expected results. |
| A10, the previews on the three home cells | Pass | Cases PV1 to PV10, MA33 to MA35 and SP14 passed. |

### Manual checks

| Check | Result | Summary |
| ----- | ------ | ------- |
| H1, music from `~/Music` in the Mac app | Pass | The pass of 2026-11-29 stands. It was run on the build before the three changes and was not run again. |
| H2, photos and video in the Mac app | Pass | The user ran it again on the build of commit 418d085, with the previews and with Exit to the home screen. The first try of the day showed a dark cell Video, because the sample video opens on a black frame. The still was moved a tenth of the way in, and the check then passed. |
| H3, Spotify in the web app | Not run | Spotify refused the sign in with "redirect_uri: Not matching configuration". The return address `http://127.0.0.1:4200/spotify-callback` is not on the list of the Spotify app in the dashboard of Spotify. The user skipped the check. |
| H4, Spotify in the Mac app | Not run | It needs the return address `symple://spotify-callback` in the same dashboard. |
| H5, Spotify with no device | Not run | It needs a working sign in to Spotify first. |

### Requirements with no passing check

- Item 30, which is the reuse of the Spotify client id and the four return addresses, is covered only by check H3, which is not run. The four addresses are not in the dashboard yet.
- Items 2, 9, 10, 11, 37, 38, 40 and 41 have no check in this file. Each states a rule or a limit of scope, as the results of 2026-11-29 say.

### Verdict

Incomplete. Every automated check passes, and the manual checks H1 and H2 pass. The three Spotify checks H3, H4 and H5 are not run, and no real Spotify account has been tried. The user chose on 2026-11-30 to merge the feature and to run the three checks later. Finding 1 of review.md, which is the saved set of boards that never gets the new boards, the previews or the new Exit, is still open. The account of the user got the cells only after its boards document was deleted in Firestore twice.
