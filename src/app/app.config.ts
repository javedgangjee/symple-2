import {
  ApplicationConfig,
  Injectable,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withEnabledBlockingInitialNavigation,
} from '@angular/router';
import { routes } from './app.routes';
import { AUTH_SOURCE, Auth } from './auth/auth';
import { FirebaseAuthSource } from './auth/firebase-auth-source';
import { FolderMediaSource, IN_MAC_APP } from './media/folder-media-source';
import { MEDIA_SOURCES, MediaSource, MediaSources } from './media/media-source';
import { ScanSettings } from './scan/scan-settings';
import { ScreenTitle } from './shell/screen-title';
import { SystemVoiceSource } from './speech/system-voice-source';
import { VoiceSettings } from './speech/voice-settings';
import { VOICE_SOURCE } from './speech/voice-source';
import { BoardSync } from './sync/board-sync';
import { CLOUD_STORE } from './sync/cloud-store';
import { FirestoreCloudStore } from './sync/firestore-cloud-store';
import { SettingsSync } from './sync/settings-sync';
import { Theme } from './theme/theme';

/**
 * Says which media source each kind uses. In the Mac app the folders of the Mac give the songs,
 * the photos and the videos. The web app has no media source yet, so it shows no media cell.
 * A source for another kind or another app is added here.
 */
@Injectable()
class AppMediaSources implements MediaSources {
  private readonly folders = inject(IN_MAC_APP) ? inject(FolderMediaSource) : null;

  /** The source of a kind. Every kind uses the same source for now, so the kind is not read. */
  source(): MediaSource | null {
    return this.folders;
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      // The board screen takes the board id from the route as an input.
      withComponentInputBinding(),
      // The first screen is chosen before the shell is drawn, so the header and the footer
      // never show for a moment around the sign in screen.
      withEnabledBlockingInitialNavigation(),
    ),
    // The route title goes to the header. The page title in the browser stays "Symple".
    { provide: TitleStrategy, useExisting: ScreenTitle },
    // Firebase Auth holds the caregiver accounts, and Firestore holds the cloud copy of the
    // settings and the boards.
    { provide: AUTH_SOURCE, useClass: FirebaseAuthSource },
    { provide: CLOUD_STORE, useClass: FirestoreCloudStore },
    // The system voices speak the phrases and the message.
    { provide: VOICE_SOURCE, useClass: SystemVoiceSource },
    // The media sources of this app, which hold the songs, the photos and the videos.
    { provide: MEDIA_SOURCES, useClass: AppMediaSources },
    // The theme is applied before the first screen is drawn.
    provideAppInitializer(() => inject(Theme).load()),
    // The scan settings are read before the first screen is drawn.
    provideAppInitializer(() => inject(ScanSettings).load()),
    // The voice and its rate, pitch and volume are read before the first screen is drawn.
    provideAppInitializer(() => inject(VoiceSettings).load()),
    // The stored sign in is read before the first screen is drawn.
    provideAppInitializer(() => inject(Auth).ready()),
    // Each sync starts when its service is made.
    provideAppInitializer(() => void inject(SettingsSync)),
    provideAppInitializer(() => void inject(BoardSync)),
  ],
};
