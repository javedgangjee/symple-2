import { isMacApp } from './folder-media-source';

/**
 * The client id of the Spotify app that Symple signs in with. It is the id of the Spotify app of
 * the reference project, which the user chose to reuse. A client id is public. The sign in uses
 * PKCE, so the app holds no secret and needs no server. A new Spotify app would change only this.
 */
export const SPOTIFY_CLIENT_ID = '4baf1343707a444b92b23cccd9ed6316';

/** The page of Spotify where the caregiver signs in and allows Symple. */
export const SPOTIFY_SIGN_IN_ADDRESS = 'https://accounts.spotify.com/authorize';

/** The address that gives a token for a code, and a new token for a refresh token. */
export const SPOTIFY_TOKEN_ADDRESS = 'https://accounts.spotify.com/api/token';

/** The start of every address of the Spotify service. */
export const SPOTIFY_API_ADDRESS = 'https://api.spotify.com/v1';

/**
 * What Symple asks Spotify to allow, and nothing more. The first reads the kind of account, the
 * next two read the playlists, and the last three read and control what the Spotify app plays.
 */
export const SPOTIFY_SCOPES = [
  'user-read-private',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-read-playback-state',
  'user-modify-playback-state',
  'user-read-currently-playing',
] as const;

/** The path of the screen that Spotify returns to. The routes of the app name it too. */
export const SPOTIFY_CALLBACK_PATH = 'spotify-callback';

/**
 * The address that Spotify returns to in the Mac app. macOS hands it to the Mac app, whose main
 * process then loads app://symple/spotify-callback with the same query in the window.
 */
export const MAC_RETURN_ADDRESS = `symple://${SPOTIFY_CALLBACK_PATH}`;

/**
 * Gives the address that Spotify returns to after the sign in, built from the address of the page.
 * The web app returns to /spotify-callback on its own origin, so each place the app is served
 * from works with no change, and no fixed local address ever ships. The Mac app returns to
 * symple://spotify-callback. Each address must also be listed for the Spotify app in the
 * dashboard of Spotify.
 */
export function spotifyReturnAddress(pageAddress: string): string {
  if (isMacApp(pageAddress)) {
    return MAC_RETURN_ADDRESS;
  }
  return `${new URL(pageAddress).origin}/${SPOTIFY_CALLBACK_PATH}`;
}
