// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber } from '../../shared/decimal';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  type System, dayOfYear, daysInYear, isoLabel, isoWeek, julian, parseDate, toInputDate, usWeek, utc, weekRange,
  weeksInYear, validYear, yearWeeks,
} from './week-number';
import { WKN_DICTIONARIES } from './week-number.i18n';
import { SHARE_SCHEMA } from './week-number.share';

@Component({
  selector: 'app-week-number',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './week-number.page.html',
  styleUrl: './week-number.page.scss',
})
export class WeekNumberPage {
  protected readonly i18n = inject(I18nService);

  /** Vuoti nell'HTML prerenderizzato: "oggi" si legge solo nel browser. */
  protected readonly date = signal('');
  protected readonly year = signal('');
  protected readonly week = signal('');
  protected readonly system = signal<System>('iso');
  protected readonly systems = computed<SegmentOption<System>[]>(() => [
    { value: 'iso', label: this.i18n.t('wkn.system.iso') },
    { value: 'us', label: this.i18n.t('wkn.system.us') },
  ]);

  private readonly time = computed(() => parseDate(this.date()));
  protected readonly dateError = computed(() => this.date() !== '' && this.time() === null);

  private readonly longDate = computed(
    () => new Intl.DateTimeFormat(this.i18n.locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
  );
  private readonly shortDate = computed(
    () => new Intl.DateTimeFormat(this.i18n.locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }),
  );

  protected readonly info = computed(() => {
    const t = this.time();
    if (t === null) return null;
    const lang = this.i18n.lang();
    const iso = isoWeek(t);
    const us = usWeek(t);
    const day = dayOfYear(t);
    const j = julian(t);
    const rows = [
      { key: 'us', value: this.i18n.t('wkn.weekOf', { week: us.week, year: us.year }) },
      { key: 'isoDate', value: isoLabel(iso) },
      { key: 'dayOfYear', value: this.i18n.t('wkn.dayOf', { day, total: daysInYear(us.year) }) },
      { key: 'left', value: String(daysInYear(us.year) - day) },
      { key: 'ordinal', value: j.ordinal },
      { key: 'jdn', value: String(j.jdn) },
      { key: 'jd', value: formatNumber(j.jd, lang, 1).replace(lang === 'it' ? /\./g : /,/g, '') },
      { key: 'mjd', value: String(j.mjd) },
    ].map((r) => ({ ...r, label: this.i18n.t('wkn.out.' + r.key) }));
    return {
      date: this.longDate().format(t),
      title: this.i18n.t('wkn.weekOf', { week: iso.week, year: iso.year }),
      rows,
    };
  });

  protected readonly copyText = computed(() => {
    const i = this.info();
    if (!i) return '';
    return [i.date, `ISO 8601: ${i.title}`, ...i.rows.map((r) => `${r.label}: ${r.value}`)].join('\n');
  });

  private readonly yearNumber = computed(() => (/^\d{4}$/.test(this.year().trim()) ? Number(this.year()) : NaN));

  protected readonly lookup = computed(() => {
    const year = this.yearNumber();
    if (!this.year().trim() || !this.week().trim()) return { state: 'empty' as const, text: '' };
    if (!validYear(year)) return { state: 'error' as const, text: this.i18n.t('wkn.err.year') };
    const range = weekRange(year, Number(this.week().trim()), this.system());
    if (!range) return { state: 'error' as const, text: this.i18n.t('wkn.err.week', { year, max: weeksInYear(year, this.system()) }) };
    const format = this.shortDate();
    return { state: 'ok' as const, text: `${format.format(range.start)} – ${format.format(range.end)}` };
  });

  protected readonly list = computed(() => {
    const year = this.yearNumber();
    const format = this.shortDate();
    const t = this.time();
    const chosen = t === null ? null : (this.system() === 'iso' ? isoWeek : usWeek)(t);
    return yearWeeks(year, this.system()).map((r) => ({
      week: r.week,
      from: format.format(r.start),
      to: format.format(r.end),
      chosen: chosen?.year === year && chosen.week === r.week,
    }));
  });

  protected readonly listText = computed(() =>
    this.list().map((r) => `${r.week}\t${r.from}\t${r.to}`).join('\n'),
  );

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { date: this.date, system: this.system, year: this.year, week: this.week };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(WKN_DICTIONARIES);
    afterNextRender(() => {
      const today = this.today();
      const week = isoWeek(today);
      if (!this.date()) this.date.set(toInputDate(today));
      if (!this.year()) this.year.set(String(week.year));
      if (!this.week()) this.week.set(String(week.week));
    });
  }

  protected setToday(): void {
    const today = this.today();
    this.date.set(toInputDate(today));
    this.showDateWeek();
  }

  /** Scegliendo una data, ricerca ed elenco passano alla sua settimana. */
  protected setDate(value: string): void {
    this.date.set(value);
    this.showDateWeek();
  }

  protected setSystem(system: System): void {
    this.system.set(system);
    this.showDateWeek();
  }

  private showDateWeek(): void {
    const t = this.time();
    if (t === null) return;
    const w = (this.system() === 'iso' ? isoWeek : usWeek)(t);
    this.year.set(String(w.year));
    this.week.set(String(w.week));
  }

  /** Il giorno di calendario dell'utente, trattato poi in UTC. */
  private today(): number {
    const now = new Date();
    return utc(now.getFullYear(), now.getMonth() + 1, now.getDate());
  }
}
