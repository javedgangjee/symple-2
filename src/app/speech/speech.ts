import { Injectable, inject } from '@angular/core';
import { MediaPlayer } from '../media/media-player';
import { VoiceSettings } from './voice-settings';
import { VOICE_SOURCE } from './voice-source';

/**
 * Speaks text aloud for the screens, through the voice source in use, with the voice,
 * the rate, the pitch and the volume that the caregiver set.
 * No look depends on whether a speech runs. It tells the media player when a phrase starts and
 * when it ends, so a song that the app plays itself is paused for the length of the phrase.
 */
@Injectable({ providedIn: 'root' })
export class Speech {
  private readonly source = inject(VOICE_SOURCE);
  private readonly settings = inject(VoiceSettings);
  private readonly player = inject(MediaPlayer);

  /**
   * Counts the phrases. When a phrase ends, only the last one to start lets the music go on, so a
   * second phrase that stops the first keeps the music paused until it ends too.
   */
  private phrases = 0;

  /**
   * Speaks a text from its start. A speech that still runs is stopped first.
   * An empty text, or one of only white space, is not spoken and stops nothing.
   */
  say(text: string): void {
    if (text.trim() === '') {
      return;
    }
    this.source.stop();
    const phrase = ++this.phrases;
    this.player.quiet(true);
    // The source settles its promise when the speech ends, is stopped or fails, and never
    // rejects it. The promise of a stopped speech settles after the next phrase has started.
    void this.source.speak(text, this.settings.values()).then(() => {
      if (phrase === this.phrases) {
        this.player.quiet(false);
      }
    });
  }
}
