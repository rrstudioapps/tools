// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { randomInt } from './random-number-generator';
import { TOMBOLA_MAX, drawTombola, parseEntries, pickIndex, rotationFor, sliceBounds, slicePath } from './wheel-tombola';

type Mode = 'wheel' | 'tombola';

const SPIN_MS = 4000;
const HISTORY_MAX = 100;
const MAX_LABEL = 14;

interface SliceView {
  d: string;
  fill: string;
  drawn: boolean;
  label: string;
  textTransform: string;
}

@Component({
  selector: 'app-wheel-tombola',
  imports: [CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './wheel-tombola.component.html',
  styleUrl: './wheel-tombola.component.scss',
})
export class WheelTombola {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private spinTimer: ReturnType<typeof setTimeout> | null = null;

  readonly mode = input.required<Mode>();
  /** Elenco dei nomi: lo stesso della scheda «Elenco», così passa da una all'altra e nel link. */
  readonly list = model.required<string>();

  // ruota
  protected readonly unique = signal(false);
  protected readonly parsed = computed(() => parseEntries(this.list()));
  protected readonly entries = computed(() => this.parsed().entries);
  private readonly drawn = signal<number[]>([]);
  protected readonly rotation = signal(0);
  protected readonly animating = signal(false);
  protected readonly spinning = signal(false);
  protected readonly wheelHistory = signal<string[]>([]);
  protected readonly left = computed(() => this.entries().length - this.drawn().length);
  protected readonly wheelError = computed(() => {
    const p = this.parsed();
    if (p.invalid.length > 0) return this.i18n.t('rnd.err.weight', { names: p.invalid.join(', ') });
    if (p.tooMany) return this.i18n.t('rnd.err.tooManyNames');
    return '';
  });
  protected readonly slices = computed<SliceView[]>(() => {
    const entries = this.entries();
    const out = new Set(this.drawn());
    const showLabels = entries.length <= 24;
    return sliceBounds(entries).map((b, i) => {
      const mid = (b.start + b.end) / 2;
      const name = entries[i].name;
      return {
        d: slicePath(100, 100, 92, b.start, b.end),
        fill: `hsl(${(i * 47) % 360} 65% 80%)`,
        drawn: out.has(i),
        label: showLabels && b.end - b.start >= 8 ? (name.length > MAX_LABEL ? name.slice(0, MAX_LABEL - 1) + '…' : name) : '',
        textTransform: `rotate(${Math.round((mid - 90) * 100) / 100} 100 100)`,
      };
    });
  });
  protected readonly transition = computed(() => (this.animating() ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.6, 0.1, 1)` : 'none'));

  // tombola
  protected readonly tombola = signal<number[]>([]);
  protected readonly board = Array.from({ length: TOMBOLA_MAX }, (_, i) => i + 1);
  protected readonly tombolaSet = computed(() => new Set(this.tombola()));
  protected readonly lastDrawn = computed(() => this.tombola().slice(-10).reverse());

  /** Testo del risultato, letto dai lettori di schermo (regione live). */
  protected readonly announce = signal('');
  protected readonly error = signal('');

  protected readonly copyText = computed(() => {
    switch (this.mode()) {
      case 'wheel':
        return [...this.wheelHistory()].reverse().join('\n');
      case 'tombola':
        return this.tombola().join(', ');
    }
  });

  constructor() {
    // elenco o scheda cambiati da fuori (link condiviso, passaggio ruota/tombola): si riparte puliti
    effect(() => {
      this.mode();
      this.list();
      untracked(() => this.reset());
    });
    inject(DestroyRef).onDestroy(() => this.clearSpin());
  }

  private clearSpin(): void {
    if (this.spinTimer !== null) clearTimeout(this.spinTimer);
    this.spinTimer = null;
  }

  private reset(): void {
    this.clearSpin();
    this.spinning.set(false);
    this.animating.set(false);
    this.drawn.set([]);
    this.wheelHistory.set([]);
    this.announce.set('');
    this.error.set('');
  }

  // --- ruota ---

  protected setList(text: string): void {
    if (this.spinning()) return;
    this.list.set(text);
  }

  protected resetWheel(): void {
    this.drawn.set([]);
    this.announce.set('');
    this.error.set('');
  }

  protected spin(): void {
    if (this.spinning()) return;
    this.error.set('');
    const entries = this.entries();
    if (entries.length === 0) {
      this.error.set(this.i18n.t('rnd.err.noList'));
      return;
    }
    const idx = pickIndex(entries, new Set(this.unique() ? this.drawn() : []));
    if (idx < 0) {
      this.error.set(this.i18n.t('rnd.err.allDrawn'));
      return;
    }
    const bounds = sliceBounds(entries)[idx];
    const angle = bounds.start + ((bounds.end - bounds.start) * randomInt(10, 90)) / 100;
    const reduced = this.browser && typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.announce.set('');
    this.animating.set(!reduced);
    this.rotation.set(rotationFor(this.rotation(), angle, 5));
    if (reduced) {
      this.finishSpin(idx);
      return;
    }
    this.spinning.set(true);
    this.spinTimer = setTimeout(() => this.finishSpin(idx), SPIN_MS + 100);
  }

  private finishSpin(idx: number): void {
    this.spinTimer = null;
    this.spinning.set(false);
    const name = this.entries()[idx]?.name ?? '';
    if (this.unique()) this.drawn.update((d) => [...d, idx]);
    this.wheelHistory.update((h) => [name, ...h].slice(0, HISTORY_MAX));
    this.announce.set(this.i18n.t('rnd.wheel.result', { name }));
  }

  // --- tombola ---

  protected drawNumber(): void {
    const n = drawTombola(this.tombola());
    if (n === null) {
      this.announce.set(this.i18n.t('rnd.tombola.done'));
      return;
    }
    this.tombola.update((d) => [...d, n]);
    this.announce.set(this.i18n.t('rnd.tombola.result', { n }));
  }

  protected newTombola(): void {
    this.tombola.set([]);
    this.announce.set('');
  }
}
