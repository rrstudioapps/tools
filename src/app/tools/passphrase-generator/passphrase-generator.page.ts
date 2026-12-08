// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  LANGS, RATES, WORDLISTS, crackTime, entropyBits, formatNumber, generateMany, validate, validateCount, type Lang, type Options,
} from './passphrase-generator';
import { PPH_DICTIONARIES } from './passphrase-generator.i18n';
import { SHARE_SCHEMA } from './passphrase-generator.share';

@Component({
  selector: 'app-passphrase-generator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './passphrase-generator.page.html',
  styleUrl: './passphrase-generator.page.scss',
})
export class PassphraseGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly words = signal('5');
  protected readonly separator = signal('-');
  protected readonly capitalize = signal(false);
  protected readonly number = signal(false);
  protected readonly symbol = signal(false);
  protected readonly lang = signal<Lang>('it');
  protected readonly count = signal('1');

  /** Ultimo gruppo di frasi ottenuto con il pulsante (mai ricalcolato mentre si cambiano i campi). */
  protected readonly phrases = signal<string[]>([]);

  protected readonly langOptions = computed<SegmentOption<Lang>[]>(() => LANGS.map((l) => ({ value: l, label: this.i18n.t('pph.lang.' + l) })));
  protected readonly listSize = computed(() => WORDLISTS[this.lang()].length);

  private readonly options = computed<Options>(() => ({
    words: this.parse(this.words()),
    separator: this.separator(),
    capitalize: this.capitalize(),
    number: this.number(),
    symbol: this.symbol(),
    lang: this.lang(),
  }));
  private readonly countValue = computed(() => this.parse(this.count()));

  protected readonly wordsError = computed(() => (validate({ ...this.options(), separator: '' }) ? this.i18n.t('pph.err.words') : ''));
  protected readonly separatorError = computed(() => (validate({ ...this.options(), words: 3 }) ? this.i18n.t('pph.err.separator') : ''));
  protected readonly countError = computed(() => (validateCount(this.countValue()) ? this.i18n.t('pph.err.count') : ''));
  private readonly valid = computed(() => validate(this.options()) === null);

  /** Entropia esatta in bit (`null` se le opzioni non sono valide). */
  protected readonly bits = computed(() => (this.valid() ? entropyBits(this.options()) : null));
  protected readonly bitsText = computed(() => {
    const b = this.bits();
    return b === null ? '' : this.fmt(Math.round(b * 10) / 10);
  });
  protected readonly times = computed(() => {
    const b = this.bits();
    if (b === null) return [];
    return RATES.map((rate) => {
      const d = crackTime(b, rate);
      return {
        key: 'r' + Math.log10(rate),
        rate: this.fmt(formatNumber(rate)),
        text: d.unit === 'instant' ? this.i18n.t('pph.time.instant') : this.i18n.t('pph.time.' + d.unit, { n: this.fmt(formatNumber(d.value)) }),
      };
    });
  });
  protected readonly strength = computed(() => {
    const b = this.bits();
    return b === null ? '' : this.i18n.t(b < 50 ? 'pph.level.low' : b < 70 ? 'pph.level.ok' : b < 90 ? 'pph.level.good' : 'pph.level.great');
  });

  protected readonly copyText = computed(() => this.phrases().join('\n'));
  protected readonly canGenerate = computed(() => this.valid() && validateCount(this.countValue()) === null);

  // Link di condivisione: solo le impostazioni, nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    words: this.words, separator: this.separator, capitalize: this.capitalize, number: this.number, symbol: this.symbol, lang: this.lang, count: this.count,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    this.phrases.set([]);
  }

  constructor() {
    this.i18n.register(PPH_DICTIONARIES);
  }

  /** Intero da testo; NaN se non valido. */
  private parse(text: string): number {
    const t = text.trim();
    return /^\d{1,3}$/.test(t) ? Number(t) : NaN;
  }

  /** Numero nella lingua corrente (virgola decimale in italiano). */
  private fmt(x: number | string): string {
    const t = String(x);
    return this.i18n.lang() === 'it' ? t.replace('.', ',') : t;
  }

  protected setLang(l: Lang): void {
    this.lang.set(l);
    this.phrases.set([]);
  }

  protected generate(): void {
    if (!this.canGenerate()) {
      this.phrases.set([]);
      return;
    }
    this.phrases.set(generateMany(this.options(), this.countValue()));
  }

  /** Azzera le frasi mostrate (le impostazioni restano). */
  protected clear(): void {
    this.phrases.set([]);
  }
}
