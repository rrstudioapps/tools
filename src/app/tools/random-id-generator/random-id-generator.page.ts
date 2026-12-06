// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_LENGTH, MIN_LENGTH, PRESET_ALPHABETS, PRESET_KEYS, collisionProbability, entropyBits, formatSci, generateIds, idsForProbability, parseAlphabet,
  parseIntStrict, validateSizes, type PresetKey,
} from './random-id-generator';
import { RID_DICTIONARIES } from './random-id-generator.i18n';
import { SHARE_SCHEMA } from './random-id-generator.share';

@Component({
  selector: 'app-random-id-generator',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './random-id-generator.page.html',
  styleUrl: './random-id-generator.page.scss',
})
export class RandomIdGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly presets = PRESET_KEYS;
  protected readonly preset = signal<PresetKey>('urlsafe');
  protected readonly custom = signal('');
  protected readonly length = signal('21');
  protected readonly count = signal('5');
  protected readonly population = signal('1000000');

  /** Ultimo gruppo di ID ottenuto con il pulsante (mai ricalcolato mentre si cambiano i campi). */
  protected readonly ids = signal<string[]>([]);

  /** Alfabeto in uso o chiave d'errore. */
  private readonly alphabet = computed(() => {
    const p = this.preset();
    if (p !== 'custom') return { ok: true as const, symbols: Array.from(PRESET_ALPHABETS[p]), duplicates: 0 };
    const r = parseAlphabet(this.custom());
    return r.ok ? { ok: true as const, symbols: r.value.symbols, duplicates: r.value.duplicates } : { ok: false as const, error: r.error };
  });
  protected readonly alphabetError = computed(() => {
    const a = this.alphabet();
    return !a.ok && this.custom() !== '' ? this.i18n.t('rid.err.alphabet.' + a.error) : '';
  });
  protected readonly alphabetShown = computed(() => {
    const a = this.alphabet();
    return a.ok ? a.symbols.join('') : '';
  });
  protected readonly alphabetSize = computed(() => {
    const a = this.alphabet();
    return a.ok ? a.symbols.length : 0;
  });
  protected readonly duplicates = computed(() => {
    const a = this.alphabet();
    return a.ok ? a.duplicates : 0;
  });

  private readonly sizes = computed(() => ({
    length: parseIntStrict(this.length()),
    count: parseIntStrict(this.count()),
    population: parseIntStrict(this.population()),
  }));
  /** Chiave del primo errore nei numeri (length, count, population) o null. */
  protected readonly badField = computed(() => validateSizes(this.sizes()));
  protected readonly sizeError = computed(() => {
    const e = this.badField();
    return e ? this.i18n.t('rid.err.' + e) : '';
  });

  /** Entropia in bit, se alfabeto e lunghezza sono validi. */
  protected readonly entropy = computed(() => {
    const len = this.sizes().length;
    if (this.alphabetSize() < 2 || !Number.isInteger(len) || len < MIN_LENGTH || len > MAX_LENGTH) return null;
    return entropyBits(this.alphabetSize(), len);
  });
  protected readonly entropyText = computed(() => {
    const e = this.entropy();
    return e === null ? '' : this.fmt(Math.round(e * 10) / 10);
  });

  /** Stima di collisione per `population` ID; null se i dati non sono validi. */
  protected readonly collision = computed(() => {
    const s = this.sizes();
    if (this.entropy() === null || validateSizes({ ...s, count: 1 }) !== null) return null;
    const size = this.alphabetSize();
    const p = collisionProbability(size, s.length, s.population);
    const pct = p * 100;
    return {
      percent: p === 0 ? '' : pct >= 99.999 ? this.fmt('> 99.999') : this.fmt(Number(pct.toPrecision(3))),
      oneIn: p === 0 ? '' : this.fmt(formatSci(1 / p)),
      for1: this.fmt(formatSci(idsForProbability(size, s.length, 0.01))),
      for50: this.fmt(formatSci(idsForProbability(size, s.length, 0.5))),
    };
  });

  protected readonly copyText = computed(() => this.ids().join('\n'));

  // Link di condivisione: solo le impostazioni, nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { preset: this.preset, custom: this.custom, length: this.length, count: this.count, population: this.population };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    this.ids.set([]);
  }

  constructor() {
    this.i18n.register(RID_DICTIONARIES);
  }

  /** Numero nella lingua corrente (virgola decimale in italiano). */
  private fmt(x: number | string): string {
    const t = String(x);
    return this.i18n.lang() === 'it' ? t.replace('.', ',') : t;
  }

  protected setPreset(p: PresetKey): void {
    this.preset.set(p);
    this.ids.set([]);
  }

  protected generate(): void {
    const a = this.alphabet();
    const s = this.sizes();
    if (!a.ok || validateSizes({ ...s, population: 1 }) !== null) {
      this.ids.set([]);
      return;
    }
    this.ids.set(generateIds(a.symbols, s.length, s.count));
  }
}
