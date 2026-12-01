import { Injectable, signal } from '@angular/core';

/** The categories of the settings panel, by id. */
export type SettingsCategory =
  'boards' | 'selection' | 'speech' | 'music' | 'appearance' | 'account' | 'about';

/**
 * Says whether the settings panel is open. The header and the shortcut open it, and the panel
 * closes it. The scan, the switch keys, the dwell press and the round cursor read it, so the
 * board behind the panel stays quiet while the caregiver works in the panel.
 */
@Injectable({ providedIn: 'root' })
export class SettingsOpen {
  private readonly current = signal(false);
  private readonly asked = signal<SettingsCategory | null>(null);

  readonly isOpen = this.current.asReadonly();

  /**
   * The category that the panel opens on, or null for the first one. The return from the sign in
   * to Spotify asks for Music.
   */
  readonly category = this.asked.asReadonly();

  open(category: SettingsCategory | null = null): void {
    this.asked.set(category);
    this.current.set(true);
  }

  close(): void {
    this.current.set(false);
  }
}
