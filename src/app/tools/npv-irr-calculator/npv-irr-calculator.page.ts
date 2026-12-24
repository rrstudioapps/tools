// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { analyze, toCsv, type Mode, type Payback } from './npv-irr-calculator';
import { NPI_DICTIONARIES } from './npv-irr-calculator.i18n';
import { SHARE_SCHEMA } from './npv-irr-calculator.share';

@Component({
  selector: 'app-npv-irr-calculator',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './npv-irr-calculator.page.html',
  styleUrl: './npv-irr-calculator.page.scss',
})
export class NpvIrrCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('periods');
  protected readonly rate = signal('8');
  protected readonly flows = signal('');

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'periods', label: this.i18n.t('npi.mode.periods') },
    { value: 'dates', label: this.i18n.t('npi.mode.dates') },
  ]);

  private readonly result = computed(() => analyze(this.flows(), this.rate(), this.mode(), this.i18n.lang()));
  protected readonly data = computed(() => {
    const r = this.result();
    return r.ok ? r.data : null;
  });
  /** L'elenco vuoto non è un errore: si mostra solo l'invito a scrivere. */
  protected readonly error = computed(() => {
    const r = this.result();
    return r.ok || r.error.code === 'empty' ? null : r.error;
  });

  protected readonly summary = computed(() => {
    const d = this.data();
    if (!d) return [];
    const rates = d.irr.kind === 'ok' ? d.irr.rates.map((r) => this.percent(r)).join('; ') : this.i18n.t('npi.irr.' + d.irr.kind);
    return [
      { id: 'npv', label: this.i18n.t('npi.npv'), value: this.money(d.npv) },
      { id: 'irr', label: this.i18n.t('npi.irr'), value: rates },
      { id: 'payback', label: this.i18n.t('npi.payback'), value: this.paybackText(d.payback) },
      { id: 'discounted', label: this.i18n.t('npi.discounted'), value: this.paybackText(d.discountedPayback) },
      { id: 'total', label: this.i18n.t('npi.total'), value: this.money(d.total) },
    ];
  });
  protected readonly notes = computed(() => {
    const d = this.data();
    if (!d) return [];
    const out = [this.i18n.t(d.npv > 0 ? 'npi.verdict.positive' : d.npv < 0 ? 'npi.verdict.negative' : 'npi.verdict.zero')];
    if (d.irr.kind === 'ok' && d.irr.rates.length > 1) out.push(this.i18n.t('npi.multipleIrr'));
    const lost = [d.payback, d.discountedPayback].some((p) => typeof p === 'object' && p.lost);
    if (lost) out.push(this.i18n.t('npi.lost'));
    return out;
  });
  protected readonly summaryText = computed(() => this.summary().map((s) => `${s.label}: ${s.value}`).join('\n'));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ mode: this.mode(), rate: this.rate(), flows: this.flows() });

  constructor() {
    this.i18n.register(NPI_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    if (data['mode'] === 'periods' || data['mode'] === 'dates') this.mode.set(data['mode']);
    if (typeof data['rate'] === 'string') this.rate.set(data['rate']);
    if (typeof data['flows'] === 'string') this.flows.set(data['flows']);
  }

  private number(value: number, digits: number): string {
    // «always»: anche 1.234,00 in italiano (il tipo di TypeScript non lo prevede ancora)
    const useGrouping = 'always' as unknown as boolean;
    return value.toLocaleString(this.i18n.locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping });
  }

  protected money(cents: number): string {
    // «+ 0» evita «-0,00»
    return this.number(Math.round(cents) / 100 + 0, 2);
  }

  private percent(rate: number): string {
    return this.number(rate * 100, 2) + '%';
  }

  protected date(ms: number): string {
    // mese a parole: non si confonde giorno e mese in nessuna lingua
    return new Date(ms).toLocaleDateString(this.i18n.locale(), { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
  }

  private paybackText(p: Payback | 'never' | 'notNeeded'): string {
    if (typeof p === 'string') return this.i18n.t('npi.payback.' + p);
    const t = this.number(p.t, 2);
    return p.date === null ? this.i18n.t('npi.payback.periods', { t }) : this.i18n.t('npi.payback.date', { t, date: this.date(p.date) });
  }

  protected example(): void {
    const it = this.i18n.lang() === 'it';
    const amounts = ['-10000', '2750', '4250', '3250', '2750'];
    const dates = it
      ? ['01/01/2026', '01/03/2026', '30/10/2026', '15/02/2027', '01/04/2027']
      : ['2026-01-01', '2026-03-01', '2026-10-30', '2027-02-15', '2027-04-01'];
    this.flows.set(amounts.map((a, i) => (this.mode() === 'dates' ? `${dates[i]}; ${a}` : a)).join('\n'));
  }

  protected download(): void {
    const d = this.data();
    if (!d) return;
    const headers = [this.mode() === 'dates' ? 'npi.col.date' : 'npi.col.period', 'npi.col.flow', 'npi.col.present', 'npi.col.cum', 'npi.col.cumPresent'];
    const csv = toCsv(d.rows, headers.map((k) => this.i18n.t(k)), this.i18n.lang());
    // il BOM fa leggere gli accenti ai fogli di calcolo
    saveBytes(new TextEncoder().encode('\ufeff' + csv), this.i18n.lang() === 'it' ? 'flussi-di-cassa.csv' : 'cash-flows.csv', 'text/csv;charset=utf-8');
  }
}
