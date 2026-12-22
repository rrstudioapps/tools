// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';

export type Theme = 'light' | 'dark';
const STORAGE_KEY = 'rrtools.theme';
/** Barra del browser su telefono: gli stessi colori di `--bg` in styles.scss. */
const BAR: Record<Theme, string> = { light: '#f7f6f3', dark: '#121211' };

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly doc = inject(DOCUMENT);
  readonly theme = signal<Theme>('light');
  readonly isDark = computed(() => this.theme() === 'dark');
  private ready = false;

  constructor() {
    effect(() => {
      const t = this.theme();
      if (!this.ready) return;
      this.doc.documentElement.setAttribute('data-theme', t);
      this.doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[t]);
    });
  }

  /** Solo nel browser: legge il tema già applicato dallo script inline in index.html. */
  initFromBrowser(): void {
    let t: Theme = this.doc.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') t = saved;
      else if (!this.doc.documentElement.hasAttribute('data-theme')) {
        t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      }
    } catch {
      /* tema di sistema */
    }
    this.ready = true;
    this.theme.set(t);
    this.doc.documentElement.setAttribute('data-theme', t);
  }

  toggle(): void {
    this.set(this.theme() === 'dark' ? 'light' : 'dark');
  }

  /** Imposta e salva il tema (anche da un'importazione delle impostazioni). */
  set(next: Theme): void {
    this.ready = true;
    this.theme.set(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* preferenza non salvata */
    }
  }
}
