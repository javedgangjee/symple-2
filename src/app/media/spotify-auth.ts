import { DOCUMENT, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import { LocalStore } from '../storage/local-store';
import { IN_MAC_APP } from './folder-media-source';
import {
  SPOTIFY_API_ADDRESS,
  SPOTIFY_CLIENT_ID,
  SPOTIFY_SCOPES,
  SPOTIFY_SIGN_IN_ADDRESS,
  SPOTIFY_TOKEN_ADDRESS,
  spotifyReturnAddress,
} from './spotify-config';

/**
 * The local storage key of the refresh token of Spotify. It stays on the device and is never
 * synced. A sign out of Symple and Disconnect Spotify remove it.
 */
export const SPOTIFY_REFRESH_TOKEN_KEY = 'symple.spotifyRefreshToken';

/**
 * The local storage key of the id of the playlist that the caregiver picked. It stays on the
 * device and is never synced. The settings panel writes it, and a sign out of Symple and
 * Disconnect Spotify remove it.
 */
export const SPOTIFY_PLAYLIST_KEY = 'symple.spotifyPlaylist';

/**
 * The local storage key of the sign in that is under way: its `state` value, its code verifier
 * and the address that Spotify returns to. They must outlive the trip to Spotify and back, which
 * is a new load of the page in the web app and in the Mac app alike. Local storage also keeps
 * them when the Mac app is quit and macOS starts it again with the answer. They are removed when
 * the answer comes, whatever it says, so each sign in can be finished once only.
 */
export const SPOTIFY_SIGN_IN_KEY = 'symple.spotifySignIn';

/** An access token that runs out within this many milliseconds is renewed before it is used. */
export const EARLY_RENEWAL_MS = 60_000;

/**
 * The number of random bytes of the code verifier. It gives 86 characters, inside the 43 to 128
 * characters that PKCE allows.
 */
const VERIFIER_BYTES = 64;

/** The number of random bytes of the `state` value. */
const STATE_BYTES = 16;

/** The form that both token calls send. */
const FORM_HEADERS = { 'Content-Type': 'application/x-www-form-urlencoded' };

/** The Spotify account that is connected, as the settings panel and the music source need it. */
export interface SpotifyAccount {
  /** The name that the account shows on Spotify, or its id when it gives no name. */
  readonly name: string;
  /** Whether the account has Spotify Premium, which Spotify asks for before another app can play. */
  readonly premium: boolean;
}

/** The query of the address that Spotify returns to. A `ParamMap` of the router and a `URLSearchParams` both fit. */
export interface CallbackQuery {
  get(name: string): string | null;
}

/** The part of the page that the sign in uses. The unit tests give a fake. */
export interface SignInPage {
  /** The address of the page now. The return address is built from it. */
  address(): string;
  /** Opens the sign in page of Spotify. */
  go(address: string): void;
}

/**
 * The page of this app. In the web app the page itself goes to Spotify and comes back. In the Mac
 * app the sign in page opens in the default browser: the main process hands an `https` address
 * that the page opens in a new window to the browser, and opens no window of its own.
 */
export const SIGN_IN_PAGE = new InjectionToken<SignInPage>('SIGN_IN_PAGE', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    const inMacApp = inject(IN_MAC_APP);
    return {
      address: () => document.location.href,
      go: (address) => {
        if (inMacApp) {
          document.defaultView?.open(address, '_blank', 'noopener');
        } else {
          document.location.assign(address);
        }
      },
    };
  },
});

/** The sign in that is under way, as it is stored. */
interface PendingSignIn {
  readonly state: string;
  readonly verifier: string;
  readonly returnTo: string;
}

/** What a token call gives back. The refresh token comes with the first token, and a renewal can give a new one. */
interface Tokens {
  readonly access: string;
  /** How long the access token lasts, in seconds. */
  readonly lastsFor: number;
  readonly refresh?: string;
}

/** The access token in use, and the time in milliseconds when it runs out. */
interface AccessToken {
  readonly token: string;
  readonly runsOutAt: number;
}

/** Reads a field of a value from JSON. A value that is no object has no fields. */
function fieldOf(value: unknown, name: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, name) : undefined;
}

/** Encodes bytes as base64url with no padding, as PKCE asks. */
function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** A random text made from a number of random bytes. */
function randomText(bytes: number): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

/** The code challenge of PKCE: the SHA-256 of the verifier, as base64url. */
export async function codeChallengeOf(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

/** Reads the stored sign in. A text that cannot be read gives none. */
function readPending(text: string | null): PendingSignIn | null {
  if (text === null) {
    return null;
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const state = fieldOf(value, 'state');
  const verifier = fieldOf(value, 'verifier');
  const returnTo = fieldOf(value, 'returnTo');
  return typeof state === 'string' &&
    state !== '' &&
    typeof verifier === 'string' &&
    typeof returnTo === 'string'
    ? { state, verifier, returnTo }
    : null;
}

/** Reads the answer of a token call. An answer with no access token or no time gives none. */
function readTokens(value: unknown): Tokens | null {
  const access = fieldOf(value, 'access_token');
  const lastsFor = fieldOf(value, 'expires_in');
  const refresh = fieldOf(value, 'refresh_token');
  if (typeof access !== 'string' || typeof lastsFor !== 'number') {
    return null;
  }
  return { access, lastsFor, ...(typeof refresh === 'string' && refresh !== '' && { refresh }) };
}

/** Reads the account from the answer of GET /me. */
function readAccount(value: unknown): SpotifyAccount | null {
  const id = fieldOf(value, 'id');
  const name = fieldOf(value, 'display_name');
  if (typeof id !== 'string') {
    return null;
  }
  return {
    name: typeof name === 'string' && name !== '' ? name : id,
    premium: fieldOf(value, 'product') === 'premium',
  };
}

/** The JSON of an answer, or undefined when it holds none. */
async function jsonOf(answer: Response): Promise<unknown> {
  try {
    return await answer.json();
  } catch {
    return undefined;
  }
}

/**
 * Signs in to Spotify and keeps the sign in. It follows the reference project: the authorization
 * code flow with PKCE, a public client id and no secret, so no server is needed. Unlike the
 * reference project, it checks the `state` value that comes back, and it builds the return
 * address from the address of the page.
 *
 * The refresh token is stored on the device. The access token is kept in memory only, and it is
 * renewed with the refresh token when it runs out. Every call to Spotify goes through the global
 * `fetch`, so the unit tests and the end to end tests can answer it.
 */
@Injectable({ providedIn: 'root' })
export class SpotifyAuth {
  private readonly store = inject(LocalStore);
  private readonly page = inject(SIGN_IN_PAGE);

  /** The stored refresh token, or null when Spotify is not connected. */
  private readonly refreshToken = signal(this.store.read(SPOTIFY_REFRESH_TOKEN_KEY));

  /** Whether Spotify is connected on this device. */
  readonly connected = computed(() => this.refreshToken() !== null);

  private readonly current = signal<SpotifyAccount | null>(null);

  /** The connected account, or null until it has been read from Spotify. */
  readonly account = this.current.asReadonly();

  private readonly failed = signal(false);

  /** Whether the last sign in did not finish, so the settings panel can say so. */
  readonly signInFailed = this.failed.asReadonly();

  /** The stored id of the playlist that the caregiver picked, or null when none is picked. */
  private readonly picked = signal(this.store.read(SPOTIFY_PLAYLIST_KEY));

  /**
   * The id of the playlist whose songs the Music board lists, or null when none is picked. It is
   * kept here, beside the sign in, because Disconnect Spotify and a sign out of Symple remove it
   * with the sign in, and the settings panel and the music source then both see that at once.
   */
  readonly playlist = this.picked.asReadonly();

  private access: AccessToken | null = null;

  /** The renewal under way. Every caller that asks for a token meanwhile waits for this one. */
  private renewal: Promise<string | null> | null = null;

  /** The read of the account under way, so two callers make one call. */
  private accountRead: Promise<SpotifyAccount | null> | null = null;

  /**
   * Counts each new sign in and each disconnect. An answer that comes back after the count has
   * moved belongs to a sign in that has gone, and it is dropped.
   */
  private session = 0;

  /**
   * Starts the sign in. It stores a new `state` value and code verifier, and opens the sign in
   * page of Spotify with the code challenge and the return address of this page.
   */
  async connect(): Promise<void> {
    const verifier = randomText(VERIFIER_BYTES);
    const state = randomText(STATE_BYTES);
    const challenge = await codeChallengeOf(verifier);
    const returnTo = spotifyReturnAddress(this.page.address());
    const pending: PendingSignIn = { state, verifier, returnTo };
    this.store.write(SPOTIFY_SIGN_IN_KEY, JSON.stringify(pending));
    this.failed.set(false);
    const query = new URLSearchParams({
      client_id: SPOTIFY_CLIENT_ID,
      response_type: 'code',
      redirect_uri: returnTo,
      code_challenge_method: 'S256',
      code_challenge: challenge,
      state,
      scope: SPOTIFY_SCOPES.join(' '),
    });
    this.page.go(`${SPOTIFY_SIGN_IN_ADDRESS}?${query}`);
  }

  /**
   * Finishes the sign in with the query that Spotify returned. It gives a code for the tokens only
   * when the `state` value matches the one stored at the start. An answer with an error, with no
   * code, with another `state` value, or with no sign in under way makes no call and stores
   * nothing. The stored sign in is removed in every case. It resolves to whether Spotify is now
   * connected, and it never rejects.
   */
  async finish(query: CallbackQuery): Promise<boolean> {
    const pending = readPending(this.store.read(SPOTIFY_SIGN_IN_KEY));
    this.store.remove(SPOTIFY_SIGN_IN_KEY);
    const code = query.get('code');
    const state = query.get('state');
    if (query.get('error') !== null || !code || pending === null || state !== pending.state) {
      this.failed.set(true);
      return false;
    }
    const tokens = await this.askForTokens({
      grant_type: 'authorization_code',
      code,
      redirect_uri: pending.returnTo,
      code_verifier: pending.verifier,
    });
    if (tokens?.refresh === undefined) {
      this.failed.set(true);
      return false;
    }
    this.forget();
    this.keep(tokens);
    this.failed.set(false);
    // The kind of account is read at the sign in, so the panel can say when Premium is needed.
    await this.readAccount();
    return true;
  }

  /**
   * Gives an access token, or null when Spotify is not connected or cannot be reached. A token
   * that runs out within `EARLY_RENEWAL_MS` is renewed first. Callers that ask while a renewal is
   * under way wait for it, so they make one call between them. It never rejects.
   */
  token(): Promise<string | null> {
    const access = this.access;
    if (access !== null && Date.now() < access.runsOutAt - EARLY_RENEWAL_MS) {
      return Promise.resolve(access.token);
    }
    if (this.renewal === null) {
      const renewal = this.renew().finally(() => {
        // A disconnect can have dropped this renewal and a new one can have started since.
        if (this.renewal === renewal) {
          this.renewal = null;
        }
      });
      this.renewal = renewal;
    }
    return this.renewal;
  }

  /**
   * Gives the connected account. It is read from Spotify once for each sign in, and later calls
   * give the same answer. It gives null when Spotify is not connected or cannot be reached, and
   * the next call then tries again. It never rejects.
   */
  readAccount(): Promise<SpotifyAccount | null> {
    const known = this.current();
    if (known !== null || !this.connected()) {
      return Promise.resolve(known);
    }
    if (this.accountRead === null) {
      const read = this.askForAccount().finally(() => {
        if (this.accountRead === read) {
          this.accountRead = null;
        }
      });
      this.accountRead = read;
    }
    return this.accountRead;
  }

  /**
   * Removes the sign in to Spotify from this device: the refresh token, the picked playlist and a
   * sign in under way. Disconnect Spotify and a sign out of Symple both end here. Spotify offers
   * no way for an app with no secret to cancel a token, so the token that Spotify holds runs out
   * on its own.
   */
  disconnect(): void {
    this.forget();
    this.store.remove(SPOTIFY_PLAYLIST_KEY);
    this.picked.set(null);
    this.store.remove(SPOTIFY_SIGN_IN_KEY);
    this.failed.set(false);
  }

  /** Keeps the playlist that the caregiver picked in the settings panel, on this device only. */
  pickPlaylist(id: string): void {
    this.store.write(SPOTIFY_PLAYLIST_KEY, id);
    this.picked.set(id);
  }

  /**
   * Spotify refused an access token, as it does when the caregiver has taken the leave of Symple
   * back on Spotify. The token is dropped when it is still the one in use, so the next call
   * renews it, and a renewal that Spotify refuses then ends the sign in.
   */
  refused(token: string): void {
    if (this.access?.token === token) {
      this.access = null;
    }
  }

  /** Drops the tokens and the account of the sign in that is kept, and removes the stored token. */
  private forget(): void {
    this.session++;
    this.access = null;
    this.renewal = null;
    this.accountRead = null;
    this.current.set(null);
    this.refreshToken.set(null);
    this.store.remove(SPOTIFY_REFRESH_TOKEN_KEY);
  }

  /** Keeps the tokens of a token call. A new refresh token takes the place of the old one. */
  private keep(tokens: Tokens): void {
    this.access = { token: tokens.access, runsOutAt: Date.now() + tokens.lastsFor * 1000 };
    if (tokens.refresh !== undefined) {
      this.store.write(SPOTIFY_REFRESH_TOKEN_KEY, tokens.refresh);
      this.refreshToken.set(tokens.refresh);
    }
  }

  /**
   * Renews the access token with the refresh token. When Spotify refuses the refresh token as
   * invalid, the sign in is gone, for example because the caregiver removed Symple from the apps
   * of the account on Spotify, so it is removed and the panel shows Connect Spotify again. A network fault or
   * any other refusal keeps it, so a short loss of the network does not end the sign in.
   */
  private async renew(): Promise<string | null> {
    const session = this.session;
    const refresh = this.refreshToken();
    if (refresh === null) {
      return null;
    }
    let answer: Response;
    try {
      answer = await fetch(SPOTIFY_TOKEN_ADDRESS, {
        method: 'POST',
        headers: FORM_HEADERS,
        body: new URLSearchParams({
          client_id: SPOTIFY_CLIENT_ID,
          grant_type: 'refresh_token',
          refresh_token: refresh,
        }),
      });
    } catch {
      return null;
    }
    const body = await jsonOf(answer);
    if (session !== this.session) {
      return null;
    }
    if (!answer.ok) {
      if (answer.status === 400 && fieldOf(body, 'error') === 'invalid_grant') {
        this.forget();
      }
      return null;
    }
    const tokens = readTokens(body);
    if (tokens === null) {
      return null;
    }
    this.keep(tokens);
    return tokens.access;
  }

  /** Gives a code for the tokens. It gives null when the call fails or Spotify refuses it. */
  private async askForTokens(form: Record<string, string>): Promise<Tokens | null> {
    try {
      const answer = await fetch(SPOTIFY_TOKEN_ADDRESS, {
        method: 'POST',
        headers: FORM_HEADERS,
        body: new URLSearchParams({ client_id: SPOTIFY_CLIENT_ID, ...form }),
      });
      return answer.ok ? readTokens(await jsonOf(answer)) : null;
    } catch {
      return null;
    }
  }

  /** Reads the account from Spotify and keeps it, unless the sign in has changed meanwhile. */
  private async askForAccount(): Promise<SpotifyAccount | null> {
    const session = this.session;
    const token = await this.token();
    if (token === null || session !== this.session) {
      return null;
    }
    try {
      const answer = await fetch(`${SPOTIFY_API_ADDRESS}/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const account = answer.ok ? readAccount(await jsonOf(answer)) : null;
      if (account === null || session !== this.session) {
        return null;
      }
      this.current.set(account);
      return account;
    } catch {
      return null;
    }
  }
}
