import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { AUTH_SOURCE } from './auth/auth';
import { FakeAuthSource } from './auth/fake-auth-source';
import { FakeMediaSource } from './media/fake-media-source';
import { MEDIA_SOURCES } from './media/media-source';
import {
  SIGN_IN_PAGE,
  SPOTIFY_REFRESH_TOKEN_KEY,
  SPOTIFY_SIGN_IN_KEY,
  SpotifyAuth,
} from './media/spotify-auth';
import { SettingsOpen } from './settings/settings-open';

describe('The routes', () => {
  let media: FakeMediaSource;
  let router: Router;

  beforeEach(() => {
    localStorage.clear();
    media = new FakeMediaSource();
    const auth = new FakeAuthSource();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: AUTH_SOURCE, useValue: auth },
        { provide: MEDIA_SOURCES, useValue: media },
        // The sign in to Spotify sends the page nowhere.
        {
          provide: SIGN_IN_PAGE,
          useValue: { address: () => 'https://symple-aac.com/', go: () => undefined },
        },
      ],
    });
    auth.report(FakeAuthSource.ACCOUNT);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  describe('a board route', () => {
    it('opens a media board whose kind is ready', async () => {
      await router.navigateByUrl('/board/music');
      expect(router.url).toBe('/board/music');
      await router.navigateByUrl('/board/photo-viewer');
      expect(router.url).toBe('/board/photo-viewer');
    });

    it('opens the home screen for a media board whose kind is not ready', async () => {
      media.items.music = [];
      media.items.photos = [];
      await router.navigateByUrl('/board/music');
      expect(router.url).toBe('/');
      await router.navigateByUrl('/board/photo-viewer');
      expect(router.url).toBe('/');
      await router.navigateByUrl('/board/photos');
      expect(router.url).toBe('/');
    });

    it('opens a board that needs no media, and the home screen for an unknown board', async () => {
      media.items.music = [];
      await router.navigateByUrl('/board/needs');
      expect(router.url).toBe('/board/needs');
      await router.navigateByUrl('/board/no-such-board');
      expect(router.url).toBe('/');
    });
  });

  describe('the route spotify-callback', () => {
    it('finishes the sign in and opens the home screen with the settings panel on Music', async () => {
      vi.spyOn(window, 'fetch').mockImplementation(async (input) =>
        String(input).includes('/api/token')
          ? Response.json({
              access_token: 'access-1',
              refresh_token: 'rt-1',
              expires_in: 3600,
            })
          : Response.json({ id: 'test-user', display_name: 'Test User', product: 'premium' }),
      );
      await TestBed.inject(SpotifyAuth).connect();
      const stored: unknown = JSON.parse(localStorage.getItem(SPOTIFY_SIGN_IN_KEY) ?? 'null');
      const state =
        typeof stored === 'object' && stored !== null ? Reflect.get(stored, 'state') : undefined;
      expect(typeof state).toBe('string');

      await router.navigateByUrl(`/spotify-callback?code=code-1&state=${String(state)}`);

      expect(router.url).toBe('/');
      expect(localStorage.getItem(SPOTIFY_REFRESH_TOKEN_KEY)).toBe('rt-1');
      const settings = TestBed.inject(SettingsOpen);
      expect(settings.isOpen()).toBe(true);
      expect(settings.category()).toBe('music');
    });

    it('opens the home screen with the panel on Music and stores nothing for a refused answer', async () => {
      const fetch = vi.spyOn(window, 'fetch');
      await router.navigateByUrl('/spotify-callback?error=access_denied');
      expect(router.url).toBe('/');
      expect(fetch).not.toHaveBeenCalled();
      expect(localStorage.getItem(SPOTIFY_REFRESH_TOKEN_KEY)).toBeNull();
      expect(TestBed.inject(SettingsOpen).category()).toBe('music');
      expect(TestBed.inject(SpotifyAuth).signInFailed()).toBe(true);
    });
  });
});
