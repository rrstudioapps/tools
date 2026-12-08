// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { randomInt } from '../random-number-generator/random-number-generator';
import {
  DICE_SIDES, TOMBOLA_MAX, diceLabel, drawTombola, flipCoin, normalizeDice, parseEntries, pickIndex, rollDice, rotationFor, sliceBounds, slicePath,
} from './random-picker';
import { RPK_DICTIONARIES } from './random-picker.i18n';
import { SHARE_SCHEMA } from './random-picker.share';

type Mode = 'wheel' | 'dice' | 'coin' | 'tombola';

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

const toInt = (text: string): number => (text.trim() === '' ? 0 : Number(text.trim()));

@Component({
  selector: 'app-random-picker',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './random-picker.page.html',
  styleUrl: './random-picker.page.scss',
})
export class RandomPickerPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private spinTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly mode = signal<Mode>('wheel');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'wheel', label: this.i18n.t('rpk.mode.wheel') },
    { value: 'dice', label: this.i18n.t('rpk.mode.dice') },
    { value: 'coin', label: this.i18n.t('rpk.mode.coin') },
    { value: 'tombola', label: this.i18n.t('rpk.mode.tombola') },
  ]);

  // ruota
  protected readonly list = signal('Anna\nBruno*3\nCarla\nDavide\nElena');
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
    if (p.invalid.length > 0) return this.i18n.t('rpk.err.weight', { names: p.invalid.join(', ') });
    if (p.tooMany) return this.i18n.t('rpk.err.tooMany');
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

  // dadi
  protected readonly faces = DICE_SIDES;
  protected readonly sides = signal<number>(6);
  protected readonly dcount = signal('2');
  protected readonly dmod = signal('0');
  protected readonly diceShown = signal<{ label: string; rolls: number[]; total: number } | null>(null);
  protected readonly diceHistory = signal<string[]>([]);
  protected readonly diceError = signal('');

  // moneta
  protected readonly coin = signal<boolean | null>(null);
  protected readonly heads = signal(0);
  protected readonly tails = signal(0);

  // tombola
  protected readonly tombola = signal<number[]>([]);
  protected readonly board = Array.from({ length: TOMBOLA_MAX }, (_, i) => i + 1);
  protected readonly tombolaSet = computed(() => new Set(this.tombola()));
  protected readonly lastDrawn = computed(() => this.tombola().slice(-10).reverse());

  /** Testo del risultato, letto dai lettori di schermo (regione live). */
  protected readonly announce = signal('');
  protected readonly error = signal('');

  protected readonly history = computed(() => {
    switch (this.mode()) {
      case 'wheel':
        return this.wheelHistory();
      case 'dice':
        return this.diceHistory();
      default:
        return [];
    }
  });

  protected readonly copyText = computed(() => {
    switch (this.mode()) {
      case 'wheel':
        return [...this.wheelHistory()].reverse().join('\n');
      case 'dice':
        return [...this.diceHistory()].reverse().join('\n');
      case 'coin':
        return this.announce() === '' ? '' : this.i18n.t('rpk.coin.tally', { n: this.heads() + this.tails(), h: this.heads(), t: this.tails() });
      case 'tombola':
        return this.tombola().join(', ');
    }
  });

  // Link di condivisione: solo le impostazioni e l'elenco dei nomi, mai le estrazioni
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { mode: this.mode, list: this.list, unique: this.unique, sides: this.sides, dcount: this.dcount, dmod: this.dmod };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    this.resetAll();
  }

  constructor() {
    this.i18n.register(RPK_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.clearSpin());
  }

  private clearSpin(): void {
    if (this.spinTimer !== null) clearTimeout(this.spinTimer);
    this.spinTimer = null;
  }

  private resetAll(): void {
    this.clearSpin();
    this.spinning.set(false);
    this.animating.set(false);
    this.drawn.set([]);
    this.wheelHistory.set([]);
    this.diceShown.set(null);
    this.diceHistory.set([]);
    this.diceError.set('');
    this.coin.set(null);
    this.heads.set(0);
    this.tails.set(0);
    this.tombola.set([]);
    this.announce.set('');
    this.error.set('');
  }

  protected setMode(m: Mode): void {
    if (this.spinning()) return;
    this.mode.set(m);
    this.announce.set('');
    this.error.set('');
  }

  // --- ruota ---

  protected setList(text: string): void {
    if (this.spinning()) return;
    this.list.set(text);
    this.drawn.set([]);
    this.wheelHistory.set([]);
    this.announce.set('');
    this.error.set('');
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
      this.error.set(this.i18n.t('rpk.err.noList'));
      return;
    }
    const idx = pickIndex(entries, new Set(this.unique() ? this.drawn() : []));
    if (idx < 0) {
      this.error.set(this.i18n.t('rpk.err.allDrawn'));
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
    this.announce.set(this.i18n.t('rpk.wheel.result', { name }));
  }

  // --- dadi ---

  protected roll(): void {
    this.diceError.set('');
    const spec = normalizeDice(toInt(this.dcount()), this.sides(), toInt(this.dmod()));
    if (!spec) {
      this.diceShown.set(null);
      this.announce.set('');
      this.diceError.set(this.i18n.t('rpk.err.dice'));
      return;
    }
    const r = rollDice(spec);
    const label = diceLabel(spec);
    const text = this.i18n.t('rpk.dice.result', { label, rolls: r.rolls.join(' + '), total: r.total });
    this.diceShown.set({ label, ...r });
    this.diceHistory.update((h) => [text, ...h].slice(0, HISTORY_MAX));
    this.announce.set(text);
  }

  // --- moneta ---

  protected flip(): void {
    const isHeads = flipCoin();
    this.coin.set(isHeads);
    if (isHeads) this.heads.update((n) => n + 1);
    else this.tails.update((n) => n + 1);
    this.announce.set(this.i18n.t('rpk.coin.result', { side: this.coinLabel(isHeads) }));
  }

  protected coinLabel(isHeads: boolean): string {
    return this.i18n.t(isHeads ? 'rpk.coin.heads' : 'rpk.coin.tails');
  }

  protected resetCoin(): void {
    this.coin.set(null);
    this.heads.set(0);
    this.tails.set(0);
    this.announce.set('');
  }

  // --- tombola ---

  protected drawNumber(): void {
    const n = drawTombola(this.tombola());
    if (n === null) {
      this.announce.set(this.i18n.t('rpk.tombola.done'));
      return;
    }
    this.tombola.update((d) => [...d, n]);
    this.announce.set(this.i18n.t('rpk.tombola.result', { n }));
  }

  protected newTombola(): void {
    this.tombola.set([]);
    this.announce.set('');
  }
}
