// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './calcolo-tfr.share';
import { TFR_DICTIONARIES } from './calcolo-tfr.i18n';
import { IVS_BP, computeTfr, dayNumber, formatCents, parseBp, parseCents, type TfrError, type TfrOutput } from './calcolo-tfr';

const DEFAULTS = { ral: '', hire: '', end: '', infl: '2', advance: '', sub: '17', sep: '23' } as const;

@Component({
  selector: 'app-calcolo-tfr',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './calcolo-tfr.page.html',
  styleUrl: './calcolo-tfr.page.scss',
})
export class CalcoloTfrPage {
  protected readonly i18n = inject(I18nService);

  protected readonly ral = signal<string>(DEFAULTS.ral);
  protected readonly hire = signal<string>(DEFAULTS.hire);
  protected readonly end = signal<string>(DEFAULTS.end);
  protected readonly infl = signal<string>(DEFAULTS.infl);
  protected readonly advance = signal<string>(DEFAULTS.advance);
  protected readonly sub = signal<string>(DEFAULTS.sub);
  protected readonly sep = signal<string>(DEFAULTS.sep);

  private readonly parsed = computed(() => {
    const lang = this.i18n.lang();
    return {
      ral: parseCents(this.ral(), lang),
      infl: parseBp(this.infl(), lang, 50),
      advance: this.advance().trim() === '' ? 0 : parseCents(this.advance(), lang),
      sub: parseBp(this.sub(), lang),
      sep: parseBp(this.sep(), lang),
    };
  });

  private readonly result = computed(() => {
    const p = this.parsed();
    if (!p.ral || p.infl === null || p.advance === null || p.sub === null || p.sep === null) return null;
    if (dayNumber(this.hire()) === null || dayNumber(this.end()) === null) return null;
    return computeTfr({ ralCents: p.ral, hire: this.hire(), end: this.end(), inflBp: p.infl, advanceCents: p.advance, subBp: p.sub, sepBp: p.sep, ivsBp: IVS_BP });
  });

  protected readonly errors = computed(() => {
    const p = this.parsed();
    const e = new Set<TfrError>();
    if (this.ral().trim() !== '' && !p.ral) e.add('ral');
    if (this.hire() !== '' && dayNumber(this.hire()) === null) e.add('hire');
    if (this.end() !== '' && dayNumber(this.end()) === null) e.add('end');
    if (p.infl === null) e.add('infl');
    if (p.advance === null) e.add('advance');
    if (p.sub === null) e.add('sub');
    if (p.sep === null) e.add('sep');
    const r = this.result();
    if (r && !r.ok) e.add(r.error);
    return e;
  });

  /** Risultato già formattato per la lingua corrente; null se mancano dati o ci sono errori. */
  protected readonly view = computed(() => {
    const r = this.result();
    if (!r || !r.ok) return null;
    const lang = this.i18n.lang();
    const f = (c: number) => formatCents(c, lang);
    const v: TfrOutput = r.value;
    return {
      days: v.days,
      quotaAnnual: f(v.quotaAnnualCents),
      quota: f(v.quotaCents),
      reval: f(v.revalCents),
      subTax: f(-v.subTaxCents),
      gross: f(v.grossCents),
      advance: f(-v.advanceCents),
      after: f(v.afterAdvanceCents),
      sepTax: f(-v.sepTaxCents),
      net: f(v.netCents),
      years: v.years.map((y) => ({ year: y.year, days: y.days, quota: f(y.quotaCents), reval: f(y.revalCents), fund: f(y.fundCents) })),
    };
  });

  protected readonly copyText = computed(() => {
    const v = this.view();
    if (!v) return '';
    const t = (k: string) => this.i18n.t(k);
    return [
      `${t('tfr.quotaAnnual')}: ${v.quotaAnnual} €`,
      `${t('tfr.quota')}: ${v.quota} €`,
      `${t('tfr.reval')}: ${v.reval} €`,
      `${t('tfr.subTax')}: ${v.subTax} €`,
      `${t('tfr.gross')}: ${v.gross} €`,
      `${t('tfr.advanceOut')}: ${v.advance} €`,
      `${t('tfr.after')}: ${v.after} €`,
      `${t('tfr.sepTax')}: ${v.sepTax} €`,
      `${t('tfr.net')}: ${v.net} €`,
    ].join('\n');
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    ral: this.ral().slice(0, 20),
    hire: this.hire().slice(0, 10),
    end: this.end().slice(0, 10),
    infl: this.infl().slice(0, 10),
    advance: this.advance().slice(0, 20),
    sub: this.sub().slice(0, 10),
    sep: this.sep().slice(0, 10),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    const text = (k: string, set: (v: string) => void) => {
      if (typeof s[k] === 'string') set(s[k]);
    };
    text('ral', (v) => this.ral.set(v));
    text('hire', (v) => this.hire.set(v));
    text('end', (v) => this.end.set(v));
    text('infl', (v) => this.infl.set(v));
    text('advance', (v) => this.advance.set(v));
    text('sub', (v) => this.sub.set(v));
    text('sep', (v) => this.sep.set(v));
  }

  constructor() {
    this.i18n.register(TFR_DICTIONARIES);
  }

  protected clear(): void {
    this.ral.set(DEFAULTS.ral);
    this.hire.set(DEFAULTS.hire);
    this.end.set(DEFAULTS.end);
    this.infl.set(DEFAULTS.infl);
    this.advance.set(DEFAULTS.advance);
    this.sub.set(DEFAULTS.sub);
    this.sep.set(DEFAULTS.sep);
  }

  protected has(e: TfrError): boolean {
    return this.errors().has(e);
  }
}
