// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  FORMATS, MAX_YEAR, MIN_YEAR, ORIENTATIONS, SCOPES, WEEK_STARTS, buildCalendar, columnOrder, entries, entryDate, parseEvents,
  type CalendarOptions, type Format, type Orientation, type Scope, type WeekStart,
} from './printable-calendar';
import { PCL_DICTIONARIES } from './printable-calendar.i18n';
import { SHARE_SCHEMA } from './printable-calendar.share';

/** Errori sulle righe mostrati per esteso. */
const SHOWN_ERRORS = 5;
const DEFAULTS = { scope: 'month', weekStart: 'mon', weekNumbers: true, holidays: true, format: 'a4', orientation: 'landscape' } as const;

interface Settings {
  scope: Scope;
  weekStart: WeekStart;
  weekNumbers: boolean;
  holidays: boolean;
  format: Format;
  orientation: Orientation;
}

@Component({
  selector: 'app-printable-calendar',
  imports: [ShareLink, PrivacyNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './printable-calendar.page.html',
  styleUrl: './printable-calendar.page.scss',
})
export class PrintableCalendarPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly scopes = SCOPES;
  protected readonly weekStarts = WEEK_STARTS;
  protected readonly formats = FORMATS;
  protected readonly orientations = ORIENTATIONS;
  protected readonly monthNumbers = Array.from({ length: 12 }, (_, i) => i + 1);
  protected readonly entryDate = entryDate;

  protected readonly settings = signal<Settings>({ ...DEFAULTS });
  /** Vuoto finché non si è nel browser: l'anno corrente non va nell'HTML prerenderizzato. */
  protected readonly year = signal('');
  protected readonly month = signal(1);
  protected readonly eventsText = signal('');

  private readonly options = computed<CalendarOptions>(() => {
    const text = this.year().trim();
    return { ...this.settings(), year: /^\d{4}$/.test(text) ? Number(text) : Number.NaN, month: this.month() };
  });
  private readonly parsed = computed(() => parseEvents(this.eventsText()));
  private readonly months = computed(() => buildCalendar(this.options(), this.parsed().events, this.i18n.lang()));

  protected readonly yearError = computed(() => this.year() !== '' && this.months().length === 0);
  protected readonly eventErrors = computed(() =>
    this.parsed()
      .errors.slice(0, SHOWN_ERRORS)
      .map((e) => this.i18n.t('pcl.err.line', { n: e.line, msg: this.i18n.t('pcl.err.' + e.code) })),
  );
  protected readonly moreErrors = computed(() => Math.max(0, this.parsed().errors.length - SHOWN_ERRORS));

  protected readonly columns = computed(() =>
    columnOrder(this.settings().weekStart).map((wd) => ({
      short: this.i18n.t(`pcl.${this.settings().scope === 'month' ? 'wd' : 'wdi'}.${wd + 1}`),
      full: this.i18n.t('pcl.wd.' + (wd + 1)),
    })),
  );
  protected readonly preview = computed(() =>
    this.months().map((m) => ({ ...m, title: `${this.i18n.t('pcl.month.' + m.month)} ${m.year}` })),
  );
  protected readonly list = computed(() => entries(this.months()));

  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const { year, month } = this.options();
    const data: ShareData = { ...this.settings(), month };
    if (year >= MIN_YEAR && year <= MAX_YEAR) data['year'] = year;
    return data;
  };

  constructor() {
    this.i18n.register(PCL_DICTIONARIES);
    this.today();
  }

  private today(): void {
    if (!this.browser) return;
    const now = new Date();
    this.year.set(String(now.getFullYear()));
    this.month.set(now.getMonth() + 1);
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Settings> & { year?: number; month?: number };
    this.settings.update((c) => ({
      scope: s.scope ?? c.scope,
      weekStart: s.weekStart ?? c.weekStart,
      weekNumbers: s.weekNumbers ?? c.weekNumbers,
      holidays: s.holidays ?? c.holidays,
      format: s.format ?? c.format,
      orientation: s.orientation ?? c.orientation,
    }));
    if (s.year !== undefined) this.year.set(String(s.year));
    if (s.month !== undefined) this.month.set(s.month);
  }

  protected set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.settings.update((s) => ({ ...s, [key]: value }));
    this.failed.set(false);
  }

  protected reset(): void {
    this.settings.set({ ...DEFAULTS });
    this.eventsText.set('');
    this.failed.set(false);
    this.today();
  }

  protected async download(): Promise<void> {
    const months = this.months();
    if (this.busy() || !months.length || this.parsed().errors.length) return;
    const t = (key: string) => this.i18n.t(key);
    const s = this.settings();
    const suffix = s.scope === 'month' ? `-${String(this.month()).padStart(2, '0')}` : '';
    const name = `${t('pcl.file')}-${months[0].year}${suffix}.pdf`;
    const seven = (prefix: string) => Array.from({ length: 7 }, (_, i) => t(`${prefix}.${i + 1}`));
    const labels = {
      title: t('pcl.title'),
      months: this.monthNumbers.map((m) => t('pcl.month.' + m)),
      weekdays: seven('pcl.wd'),
      initials: seven('pcl.wdi'),
      week: t('pcl.week'),
      list: t('pcl.list'),
    };
    this.busy.set(true);
    this.failed.set(false);
    try {
      const { buildCalendarPdf } = await import('./printable-calendar-pdf');
      saveBytes(await buildCalendarPdf({ ...s, months, labels }), name, 'application/pdf');
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
