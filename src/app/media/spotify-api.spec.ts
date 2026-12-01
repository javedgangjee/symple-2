import { TestBed } from '@angular/core/testing';
import { MOST_SONGS, SpotifyApi, SpotifyError } from './spotify-api';
import { SpotifyAuth } from './spotify-auth';
import { SPOTIFY_API_ADDRESS } from './spotify-config';

/** The access token that the fake sign in gives. */
const TOKEN = 'at-1';

/** One call that the service made through `fetch`. */
interface Call {
  readonly method: string;
  /** The address with the start of every Spotify address taken off, such as /me/player/pause?device_id=d-1. */
  readonly path: string;
  readonly authorization: string | null;
  /** The JSON that the call sent, or undefined for a call with no body. */
  readonly body: unknown;
}

/** A song of a playlist, as Spotify gives it since 2026. */
function song(id: string, name: string, artists: string[] = ['Artist']): object {
  return {
    type: 'track',
    id,
    uri: `spotify:track:${id}`,
    name,
    is_local: false,
    artists: artists.map((artist) => ({ name: artist })),
  };
}

/** The sign in, as far as the calls need it. A test can take the token away. */
class FakeSignIn {
  token: string | null = TOKEN;
  readonly refusedTokens: string[] = [];

  async getToken(): Promise<string | null> {
    return this.token;
  }
}

describe('SpotifyApi', () => {
  let calls: Call[];
  let signIn: FakeSignIn;
  /** The answers of the fake Spotify, by the path of the call. A test fills it. */
  let answers: Map<string, () => Response>;

  function make(): SpotifyApi {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SpotifyAuth,
          useValue: {
            token: () => signIn.getToken(),
            refused: (token: string) => signIn.refusedTokens.push(token),
          },
        },
      ],
    });
    return TestBed.inject(SpotifyApi);
  }

  /** Waits for a call to fail and gives its error. The test fails when the call does not. */
  async function faultOf(call: Promise<unknown>): Promise<SpotifyError> {
    try {
      await call;
    } catch (error) {
      if (error instanceof SpotifyError) {
        return error;
      }
      throw error;
    }
    throw new Error('The call did not fail.');
  }

  beforeEach(() => {
    calls = [];
    signIn = new FakeSignIn();
    answers = new Map();
    vi.spyOn(window, 'fetch').mockImplementation(async (input, init) => {
      const address = input instanceof Request ? input.url : String(input);
      const path = address.replace(SPOTIFY_API_ADDRESS, '');
      const headers = new Headers(init?.headers);
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      calls.push({
        method: init?.method ?? 'GET',
        path,
        authorization: headers.get('Authorization'),
        body,
      });
      const answer = answers.get(path);
      return answer ? answer() : new Response(null, { status: 404 });
    });
  });

  afterEach(() => vi.restoreAllMocks());

  it('reads the playlists of every page with the token, and leaves out an entry with no id', async () => {
    const api = make();
    const second = `${SPOTIFY_API_ADDRESS}/me/playlists?offset=50&limit=50`;
    answers.set('/me/playlists?limit=50', () =>
      Response.json({
        items: [{ id: 'p-1', name: 'Favourites' }, { name: 'No id' }, null],
        next: second,
      }),
    );
    answers.set('/me/playlists?offset=50&limit=50', () =>
      Response.json({ items: [{ id: 'p-2', name: 'Empty' }], next: null }),
    );

    expect(await api.playlists()).toEqual([
      { id: 'p-1', name: 'Favourites' },
      { id: 'p-2', name: 'Empty' },
    ]);
    expect(calls.map((call) => call.authorization)).toEqual([`Bearer ${TOKEN}`, `Bearer ${TOKEN}`]);
  });

  it('follows no next page outside the Spotify service, so the token goes nowhere else', async () => {
    const api = make();
    answers.set('/me/playlists?limit=50', () =>
      Response.json({
        items: [{ id: 'p-1', name: 'Favourites' }],
        next: 'https://example.com/next',
      }),
    );
    expect(await api.playlists()).toEqual([{ id: 'p-1', name: 'Favourites' }]);
    expect(calls).toHaveLength(1);
  });

  it('reads the songs of a playlist over its pages and leaves out what cannot be played', async () => {
    const api = make();
    answers.set('/playlists/p-1?market=from_token', () =>
      Response.json({
        id: 'p-1',
        items: {
          items: [
            { item: song('s-1', 'Song 1', ['Artist A', 'Artist B']) },
            { item: null },
            { item: { ...song('s-local', 'Local'), is_local: true }, is_local: true },
            { item: { ...song('e-1', 'Episode'), type: 'episode' } },
            { item: { ...song('s-blocked', 'Blocked'), is_playable: false } },
            // A second entry of the same song gets no cell of its own.
            { item: song('s-1', 'Song 1') },
          ],
          next: `${SPOTIFY_API_ADDRESS}/playlists/p-1/items?offset=100&limit=100`,
        },
      }),
    );
    answers.set('/playlists/p-1/items?offset=100&limit=100', () =>
      Response.json({
        items: [
          { item: song('s-2', 'Song 2', []) },
          // Spotify plays another copy of this song, and names the song of the playlist.
          { item: { ...song('s-copy', 'Song 3'), linked_from: { id: 's-3' } } },
        ],
        next: null,
      }),
    );

    expect(await api.songs('p-1')).toEqual([
      { id: 's-1', uri: 'spotify:track:s-1', name: 'Song 1', artists: 'Artist A, Artist B' },
      { id: 's-2', uri: 'spotify:track:s-2', name: 'Song 2', artists: '' },
      { id: 's-3', uri: 'spotify:track:s-copy', name: 'Song 3', artists: 'Artist' },
    ]);
  });

  it('also reads a playlist in the shape from before 2026, with tracks and track', async () => {
    const api = make();
    answers.set('/playlists/p-1?market=from_token', () =>
      Response.json({ tracks: { items: [{ track: song('s-1', 'Song 1') }], next: null } }),
    );
    expect(await api.songs('p-1')).toEqual([
      { id: 's-1', uri: 'spotify:track:s-1', name: 'Song 1', artists: 'Artist' },
    ]);
  });

  it(`stops after ${MOST_SONGS} entries of a long playlist`, async () => {
    const api = make();
    const pageOf = (start: number) => ({
      items: Array.from({ length: 100 }, (_, index) => ({
        item: song(`s-${start + index}`, `Song ${start + index}`),
      })),
      next: `${SPOTIFY_API_ADDRESS}/playlists/p-1/items?offset=${start + 100}&limit=100`,
    });
    answers.set('/playlists/p-1?market=from_token', () => Response.json({ items: pageOf(0) }));
    for (let start = 100; start <= 2000; start += 100) {
      answers.set(`/playlists/p-1/items?offset=${start}&limit=100`, () =>
        Response.json(pageOf(start)),
      );
    }

    expect(await api.songs('p-1')).toHaveLength(MOST_SONGS);
    expect(calls).toHaveLength(MOST_SONGS / 100);
  });

  it('gives the devices that take calls, and leaves out a restricted device and one with no id', async () => {
    const api = make();
    answers.set('/me/player/devices', () =>
      Response.json({
        devices: [
          { id: 'd-1', name: 'This Mac', is_active: false },
          { id: 'd-2', name: 'Speaker', is_active: true, is_restricted: true },
          { id: null, name: 'No id', is_active: false },
          { id: 'd-3', name: 'Phone', is_active: true },
        ],
      }),
    );
    expect(await api.devices()).toEqual([
      { id: 'd-1', name: 'This Mac', active: false },
      { id: 'd-3', name: 'Phone', active: true },
    ]);
  });

  it('reads the song that plays, and gives null when nothing plays or an episode plays', async () => {
    const api = make();
    answers.set('/me/player/currently-playing', () =>
      Response.json({ is_playing: true, item: song('s-2', 'Song 2') }),
    );
    expect(await api.nowPlaying()).toEqual({ id: 's-2', paused: false });

    answers.set('/me/player/currently-playing', () =>
      Response.json({ is_playing: false, item: song('s-2', 'Song 2') }),
    );
    expect(await api.nowPlaying()).toEqual({ id: 's-2', paused: true });

    answers.set('/me/player/currently-playing', () => new Response(null, { status: 204 }));
    expect(await api.nowPlaying()).toBeNull();

    answers.set('/me/player/currently-playing', () =>
      Response.json({ is_playing: true, item: { ...song('e-1', 'Episode'), type: 'episode' } }),
    );
    expect(await api.nowPlaying()).toBeNull();
  });

  it('plays a playlist from a song on a device in one call', async () => {
    const api = make();
    answers.set('/me/player/play?device_id=d-1', () => new Response(null, { status: 204 }));
    await api.play('d-1', 'p-1', 'spotify:track:s-2');
    expect(calls).toEqual([
      {
        method: 'PUT',
        path: '/me/player/play?device_id=d-1',
        authorization: `Bearer ${TOKEN}`,
        body: { context_uri: 'spotify:playlist:p-1', offset: { uri: 'spotify:track:s-2' } },
      },
    ]);
  });

  it('pauses, goes on, and skips on a device, and takes 204 and 202 with no body as a success', async () => {
    const api = make();
    answers.set('/me/player/pause?device_id=d-1', () => new Response(null, { status: 204 }));
    answers.set('/me/player/play?device_id=d-1', () => new Response(null, { status: 202 }));
    answers.set('/me/player/next?device_id=d-1', () => new Response(null, { status: 204 }));
    answers.set('/me/player/previous?device_id=d-1', () => new Response(null, { status: 200 }));

    await api.pause('d-1');
    await api.resume('d-1');
    await api.next('d-1');
    await api.previous('d-1');

    expect(calls.map(({ method, path, body }) => [method, path, body])).toEqual([
      ['PUT', '/me/player/pause?device_id=d-1', undefined],
      ['PUT', '/me/player/play?device_id=d-1', undefined],
      ['POST', '/me/player/next?device_id=d-1', undefined],
      ['POST', '/me/player/previous?device_id=d-1', undefined],
    ]);
  });

  it('says that the device has gone when Spotify answers 404 with NO_ACTIVE_DEVICE, or 404 to a call on a device', async () => {
    const api = make();
    answers.set('/me/player/next?device_id=d-1', () =>
      Response.json(
        { error: { status: 404, message: 'Player command failed', reason: 'NO_ACTIVE_DEVICE' } },
        { status: 404 },
      ),
    );
    expect((await faultOf(api.next('d-1'))).fault).toBe('no-device');

    // The pause address has no answer, so the fake gives 404 with no body.
    expect((await faultOf(api.pause('d-1'))).fault).toBe('no-device');
  });

  it('says that a read that gets 404 or 500 was refused, which is no fault of the device', async () => {
    const api = make();
    expect((await faultOf(api.songs('gone'))).fault).toBe('refused');
    answers.set('/me/player/devices', () => new Response(null, { status: 500 }));
    const error = await faultOf(api.devices());
    expect(error.fault).toBe('refused');
    expect(error.status).toBe(500);
  });

  it('drops a token that Spotify refuses with 401, and says the sign in has gone', async () => {
    const api = make();
    answers.set('/me/player/devices', () => new Response(null, { status: 401 }));
    expect((await faultOf(api.devices())).fault).toBe('signed-out');
    expect(signIn.refusedTokens).toEqual([TOKEN]);
  });

  it('makes no call with no token, and says the sign in has gone', async () => {
    const api = make();
    signIn.token = null;
    expect((await faultOf(api.pause('d-1'))).fault).toBe('signed-out');
    expect(calls).toEqual([]);
  });

  it('says that Spotify could not be reached when the call gets no answer', async () => {
    const api = make();
    vi.mocked(window.fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect((await faultOf(api.next('d-1'))).fault).toBe('unreachable');
  });
});
