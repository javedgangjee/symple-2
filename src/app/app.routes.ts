import { inject } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  CanActivateFn,
  RedirectCommand,
  ResolveFn,
  Router,
  Routes,
} from '@angular/router';
import { Auth, SIGN_IN_URL } from './auth/auth';
import { SignInScreen } from './auth/sign-in-screen';
import { signedInGuard, signedOutGuard } from './auth/signed-in-guard';
import { BoardData, HOME_BOARD_ID, mediaKindOf } from './boards/board-data';
import { BoardScreen } from './boards/board-screen';
import { MediaPlayer } from './media/media-player';
import { SpotifyAuth } from './media/spotify-auth';
import { SPOTIFY_CALLBACK_PATH } from './media/spotify-config';
import { SettingsOpen } from './settings/settings-open';

/** The id of the board that a route shows. The home route gives it as data and a board route as a parameter. */
function boardId(route: ActivatedRouteSnapshot): string {
  return route.paramMap.get('id') ?? HOME_BOARD_ID;
}

/** The header shows the title of the board. */
const boardTitle: ResolveFn<string> = (route) =>
  inject(BoardData).board(boardId(route))?.title ?? '';

/**
 * The title of a board is read again each time its route is asked for, also when the route is
 * already on show. The board screen asks for it again when the caregiver renames the board,
 * so the header follows the rename.
 */
const READ_TITLE_AGAIN = 'always';

/**
 * An unknown board id opens the home screen. So does the address of a media board whose kind is
 * not ready, because nothing is shown that does not work. The kind is listed again first, so a
 * folder that has just been filled or a source that has just been connected counts.
 */
const boardOpens: CanActivateFn = async (route) => {
  const router = inject(Router);
  const player = inject(MediaPlayer);
  const board = inject(BoardData).board(boardId(route));
  const kind = board ? mediaKindOf(board) : null;
  if (!board || (kind !== null && !(await player.check(kind)))) {
    return router.createUrlTree(['/']);
  }
  return true;
};

/**
 * Finishes the sign in to Spotify with the answer in the query, and then opens the home screen
 * with the settings panel open on Music, where the caregiver sees the account or can try again.
 * The address is replaced, so the code of the answer does not stay in the history.
 *
 * The router runs the guards of a route side by side, so this guard does not rely on
 * `signedInGuard` and waits for the sign in of Symple itself. With no caregiver signed in, the
 * sign in to Spotify is not finished, and the sign in screen opens.
 */
const finishSpotifySignIn: CanActivateFn = async (route) => {
  const router = inject(Router);
  const auth = inject(Auth);
  const spotify = inject(SpotifyAuth);
  const settings = inject(SettingsOpen);
  await auth.ready();
  if (!auth.signedIn()) {
    return router.parseUrl(SIGN_IN_URL);
  }
  await spotify.finish(route.queryParamMap);
  settings.open('music');
  return new RedirectCommand(router.createUrlTree(['/']), { replaceUrl: true });
};

/** The route data that marks a screen drawn alone, with no header and no footer. */
export const BARE_SCREEN = 'bare';

export const routes: Routes = [
  // Every screen but the sign in screen needs a signed in caregiver.
  {
    path: '',
    component: BoardScreen,
    canActivate: [signedInGuard],
    data: { id: HOME_BOARD_ID },
    title: boardTitle,
    runGuardsAndResolvers: READ_TITLE_AGAIN,
  },
  {
    path: 'board/:id',
    component: BoardScreen,
    canActivate: [signedInGuard, boardOpens],
    title: boardTitle,
    runGuardsAndResolvers: READ_TITLE_AGAIN,
  },
  {
    path: 'sign-in',
    component: SignInScreen,
    canActivate: [signedOutGuard],
    data: { [BARE_SCREEN]: true },
  },
  // Spotify returns here after the sign in. The route shows nothing of its own.
  {
    path: SPOTIFY_CALLBACK_PATH,
    canActivate: [signedInGuard, finishSpotifySignIn],
    children: [],
  },
  // Any unknown path opens the home screen.
  { path: '**', redirectTo: '' },
];
