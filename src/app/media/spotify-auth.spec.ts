import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AUTH_SOURCE, Auth } from '../auth/auth';
import { FakeAuthSource } from '../auth/fake-auth-source';
import {
  SIGN_IN_PAGE,
  SPOTIFY_PLAYLIST_KEY,
  SPOTIFY_REFRESH_TOKEN_KEY,
  SPOTIFY_SIGN_IN_KEY,
  SignInPage,
  SpotifyAuth,
  codeChallengeOf,
} from './spotify-auth';
import { SPOTIFY_CLIENT_ID, SPOTIFY_TOKEN_ADDRESS } from './spotify-config';

/** The page that the sign in starts on in SA1. */
const PAGE = 'https://symple-aac.com/board/needs';

/** A page that records where the sign in sends it, and sends it nowhere. */
class FakePage implements SignInPage {
  /** The addresses that the page was sent to, in order. */
  readonly gone: string[] = [];

  address(): string {
    return PAGE;
  }

  go(address: string): void {
    this.gone.push(address);
  }
}

/** One call that the service made through `fetch`. */
interface Call {
  readonly address: string;
  /** The form that a token call sent, or null for a call with no form. */
  readonly form: URLSearchParams | null;
}

describe('SpotifyAuth', () => {
  let page: FakePage;
  let calls: Call[];
  /** Answers each call. A test replaces it to answer as Spotify does in that case. */
  let answer: (call: Call) => Promise<Response>;

  /** The calls to the token address, which gives a token for a code or renews one. */
  const tokenCalls = () => calls.filter((call) => call.address === SPOTIFY_TOKEN_ADDRESS);

  /** The answer of Spotify to a token call. */
  const tokens = (body: Record<string, unknown>) =>
    Promise.resolve(Response.json({ token_type: 'Bearer', ...body }));

  /** Answers every call as Spotify does when all goes well, with the access token `access-1`. */
  function answerWell(lastsFor = 3600): void {
    answer = (call) =>
      call.address === SPOTIFY_TOKEN_ADDRESS
        ? tokens({ access_token: 'access-1', refresh_token: 'rt-1', expires_in: lastsFor })
        : Promise.resolve(
            Response.json({ id: 'test-user', display_name: 'Test User', product: 'premium' }),
          );
  }

  /** Makes the service, with the page and `fetch` replaced. */
  function make(): SpotifyAuth {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: SIGN_IN_PAGE, useValue: page }],
    });
    return TestBed.inject(SpotifyAuth);
  }

  /** The query of the last address that the page was sent to. */
  function sentQuery(): URLSearchParams {
    const address = page.gone.at(-1);
    if (address === undefined) {
      throw new Error('The page was sent nowhere.');
    }
    return new URL(address).searchParams;
  }

  /** Starts the sign in and gives the `state` value that went to Spotify. */
  async function start(spotify: SpotifyAuth): Promise<string> {
    await spotify.connect();
    const state = sentQuery().get('state');
    if (state === null) {
      throw new Error('The address names no state value.');
    }
    return state;
  }

  beforeEach(() => {
    localStorage.clear();
    page = new FakePage();
    calls = [];
    answerWell();
    vi.spyOn(window, 'fetch').mockImplementation((input, init) => {
      const address = input instanceof Request ? input.url : String(input);
      const body = init?.body;
      const call = { address, form: body instanceof URLSearchParams ? body : null };
      calls.push(call);
      return answer(call);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('SA1: the address handed to Spotify names the return address, a state value and a code challenge', async () => {
    const spotify = make();
    await spotify.connect();

    expect(page.gone).toHaveLength(1);
    const sent = new URL(page.gone[0]);
    expect(`${sent.origin}${sent.pathname}`).toBe('https://accounts.spotify.com/authorize');
    const query = sent.searchParams;
    expect(query.get('redirect_uri')).toBe('https://symple-aac.com/spotify-callback');
    expect(query.get('state')).toMatch(/^[\w-]{16,}$/);
    expect(query.get('code_challenge')).toMatch(/^[\w-]{43}$/);
    expect(query.get('code_challenge_method')).toBe('S256');
    expect(query.get('client_id')).toBe(SPOTIFY_CLIENT_ID);
    expect(query.get('response_type')).toBe('code');
    expect(query.get('scope')?.split(' ')).toContain('user-read-private');
    // The challenge is made from the verifier that is kept for the answer.
    const stored: unknown = JSON.parse(localStorage.getItem(SPOTIFY_SIGN_IN_KEY) ?? 'null');
    const verifier: unknown =
      typeof stored === 'object' && stored !== null ? Reflect.get(stored, 'verifier') : undefined;
    expect(typeof verifier).toBe('string');
    expect(query.get('code_challenge')).toBe(await codeChallengeOf(String(verifier)));
    // No call to Spotify is made before the caregiver signs in.
    expect(calls).toEqual([]);
    expect(spotify.connected()).toBe(false);
  });

  it('SA2: an answer with a code and the same state value makes the token call and stores the refresh token', async () => {
    const spotify = make();
    const state = await start(spotify);
    const challenge = sentQuery().get('code_challenge');

    expect(await spotify.finish(new URLSearchParams({ code: 'code-1', state }))).toBe(true);

    expect(tokenCalls()).toHaveLength(1);
    const form = tokenCalls()[0].form;
    expect(form?.get('grant_type')).toBe('authorization_code');
    expect(form?.get('code')).toBe('code-1');
    expect(form?.get('redirect_uri')).toBe('https://symple-aac.com/spotify-callback');
    expect(form?.get('client_id')).toBe(SPOTIFY_CLIENT_ID);
    expect(form?.has('client_secret')).toBe(false);
    expect(await codeChallengeOf(form?.get('code_verifier') ?? '')).toBe(challenge);
    expect(localStorage.getItem(SPOTIFY_REFRESH_TOKEN_KEY)).toBe('rt-1');
    expect(localStorage.getItem(SPOTIFY_SIGN_IN_KEY)).toBeNull();
    expect(spotify.connected()).toBe(true);
    // The kind of account is read at the sign in.
    expect(spotify.account()).toEqual({ name: 'Test User', premium: true });
    expect(await spotify.token()).toBe('access-1');
  });

  it('SA3: an answer with another state value makes no token call and stores nothing', async () => {
    const spotify = make();
    await start(spotify);

    expect(await spotify.finish(new URLSearchParams({ code: 'code-1', state: 'other' }))).toBe(
      false,
    );

    expect(calls).toEqual([]);
    expect(localStorage.getItem(SPOTIFY_REFRESH_TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(SPOTIFY_SIGN_IN_KEY)).toBeNull();
    expect(spotify.connected()).toBe(false);
    expect(spotify.signInFailed()).toBe(true);
  });

  it('SA4: an answer when no state value was stored makes no token call and stores nothing', async () => {
    const spotify = make();

    expect(await spotify.finish(new URLSearchParams({ code: 'code-1', state: 'xyz' }))).toBe(false);

    expect(calls).toEqual([]);
    expect(localStorage.getItem(SPOTIFY_REFRESH_TOKEN_KEY)).toBeNull();
    expect(spotify.connected()).toBe(false);
  });

  it('SA5: a token that runs out within 60 seconds is renewed with one call, also when two callers ask at once', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const spotify = make();
    const state = await start(spotify);
    await spotify.finish(new URLSearchParams({ code: 'code-1', state }));
    expect(await spotify.token()).toBe('access-1');
    const before = tokenCalls().length;

    // The token lasts an hour. With 50 seconds left, it is renewed, and Spotify gives a new
    // refresh token, which is kept.
    vi.setSystemTime(Date.now() + 3550 * 1000);
    answer = () => tokens({ access_token: 'access-2', refresh_token: 'rt-2', expires_in: 3600 });
    expect(await Promise.all([spotify.token(), spotify.token()])).toEqual(['access-2', 'access-2']);
    const renewals = tokenCalls().slice(before);
    expect(renewals).toHaveLength(1);
    expect(renewals[0].form?.get('grant_type')).toBe('refresh_token');
    expect(renewals[0].form?.get('refresh_token')).toBe('rt-1');
    expect(localStorage.getItem(SPOTIFY_REFRESH_TOKEN_KEY)).toBe('rt-2');
    // The new token is used as it is until it too runs out.
    expect(await spotify.token()).toBe('access-2');
    expect(tokenCalls().slice(before)).toHaveLength(1);

    // A renewal that meets a network fault gives no token and keeps the sign in.
    vi.setSystemTime(Date.now() + 3550 * 1000);
    answer = () => Promise.reject(new TypeError('Failed to fetch'));
    expect(await spotify.token()).toBeNull();
    expect(localStorage.getItem(SPOTIFY_REFRESH_TOKEN_KEY)).toBe('rt-2');
    expect(spotify.connected()).toBe(true);

    // A renewal that Spotify refuses as invalid ends the sign in.
    answer = () => Promise.resolve(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    expect(await spotify.token()).toBeNull();
    expect(localStorage.getItem(SPOTIFY_REFRESH_TOKEN_KEY)).toBeNull();
    expect(spotify.connected()).toBe(false);
    expect(spotify.account()).toBeNull();
  });

  it('SA6: a sign out of Symple removes the refresh token and the playlist', async () => {
    const source = new FakeAuthSource();
    TestBed.configureTestingModule({
      providers: [
        // The sign out opens the sign in screen, which is an empty route here.
        provideRouter([{ path: '**', children: [] }]),
        { provide: SIGN_IN_PAGE, useValue: page },
        { provide: AUTH_SOURCE, useValue: source },
      ],
    });
    localStorage.setItem(SPOTIFY_REFRESH_TOKEN_KEY, 'rt-1');
    localStorage.setItem(SPOTIFY_PLAYLIST_KEY, 'playlist-1');
    const auth = TestBed.inject(Auth);
    const spotify = TestBed.inject(SpotifyAuth);
    source.report(FakeAuthSource.ACCOUNT);
    expect(spotify.connected()).toBe(true);

    await auth.signOut();

    expect(localStorage.getItem(SPOTIFY_REFRESH_TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(SPOTIFY_PLAYLIST_KEY)).toBeNull();
    expect(spotify.connected()).toBe(false);
    // The panel and the music source read the playlist from the service, so it is gone there too.
    expect(spotify.playlist()).toBeNull();
  });

  it('keeps the picked playlist on the device, and Disconnect Spotify removes it', () => {
    localStorage.setItem(SPOTIFY_REFRESH_TOKEN_KEY, 'rt-1');
    localStorage.setItem(SPOTIFY_PLAYLIST_KEY, 'p-1');
    const spotify = make();
    expect(spotify.playlist()).toBe('p-1');

    spotify.pickPlaylist('p-2');
    expect(spotify.playlist()).toBe('p-2');
    expect(localStorage.getItem(SPOTIFY_PLAYLIST_KEY)).toBe('p-2');

    spotify.disconnect();
    expect(spotify.playlist()).toBeNull();
    expect(localStorage.getItem(SPOTIFY_PLAYLIST_KEY)).toBeNull();
  });

  it('drops an access token that Spotify refused, so the next call renews it', async () => {
    const spotify = make();
    const state = await start(spotify);
    await spotify.finish(new URLSearchParams({ code: 'code-1', state }));
    expect(await spotify.token()).toBe('access-1');
    const before = tokenCalls().length;

    // A token that is no longer the one in use changes nothing.
    spotify.refused('access-0');
    expect(await spotify.token()).toBe('access-1');
    expect(tokenCalls()).toHaveLength(before);

    answer = () => tokens({ access_token: 'access-2', expires_in: 3600 });
    spotify.refused('access-1');
    expect(await spotify.token()).toBe('access-2');
    expect(tokenCalls()).toHaveLength(before + 1);
  });
});
