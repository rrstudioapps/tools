// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { BuildDay } from '../../core/build-day';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { Icon } from '../../shared/icon';
import { PrintButton } from '../../shared/print-button';
import { PrivacyNote } from '../../shared/privacy-note';
import {
  Bridge,
  DayNo,
  bestBridges,
  buildIcs,
  classicBridges,
  daysInYear,
  easterDay,
  holidayKind,
  leaveCombinations,
  workdaysByMonth,
  yearHolidays,
} from './ponti-e-festivita';
import { PONTI_E_FESTIVITA_DICTIONARIES } from './ponti-e-festivita.i18n';
import { PONTI_E_FESTIVITA_PATH, availableYears } from './ponti-e-festivita.routes';

const MS_DAY = 86400000;

/** Pagina di un anno: festività, ponti, combinazioni di ferie, giorni lavorativi, .ics e stampa. */
@Component({
  selector: 'app-ponti-e-festivita-anno',
  imports: [RouterLink, PrivacyNote, PrintButton, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ponti-e-festivita-anno.page.html',
  styleUrl: './ponti-e-festivita-anno.page.scss',
})
export class PontiEFestivitaAnnoPage {
  protected readonly i18n = inject(I18nService);
  private readonly buildDay = inject(BuildDay);
  private readonly route = inject(ActivatedRoute);
  /** Conferma accanto al pulsante dopo il download (la regione aria-live è nel template). */
  protected readonly exported = signal('');

  private readonly years = computed(() => availableYears(this.buildDay.day));
  /** Anno della pagina; senza parametro (l'indirizzo dello strumento) è l'anno in corso al momento della build. */
  private readonly yearParam = (): number => {
    const p = this.route.snapshot.paramMap.get('anno');
    return p ? Number(p) : this.years()[0];
  };
  protected readonly year = toSignal(this.route.paramMap.pipe(map((p) => (p.get('anno') ? Number(p.get('anno')) : this.years()[0]))), {
    initialValue: this.yearParam(),
  });
  /** Tutti gli anni con pagina, per il selettore in cima. */
  protected readonly yearList = this.years;

  private readonly holidays = computed(() => yearHolidays(this.year()));
  private readonly months = computed(() => workdaysByMonth(this.year()));

  private readonly locale = computed(() => (this.i18n.lang() === 'it' ? 'it-IT' : 'en-GB'));
  /** Formatta un giorno nel fuso UTC (nessuno spostamento di fuso né ora legale). */
  private fmt(day: DayNo, o: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat(this.locale(), { timeZone: 'UTC', ...o }).format(new Date(day * MS_DAY));
  }
  private readonly dm = (d: DayNo): string => this.fmt(d, { day: 'numeric', month: 'long' });
  private readonly short = (d: DayNo): string => this.fmt(d, { weekday: 'short', day: 'numeric', month: 'short' });

  protected readonly holidayRows = computed(() =>
    this.holidays().map((h) => ({
      key: h.key,
      iso: h.iso + h.key,
      date: this.dm(h.day),
      weekday: this.fmt(h.day, { weekday: 'long' }),
      name: this.i18n.t('pf.h.' + h.key),
      weekend: h.weekend,
      note: this.i18n.t('pf.note.' + holidayKind(h, this.year())),
    })),
  );

  protected readonly easter = computed(() => {
    const d = easterDay(this.year());
    return { easter: this.dm(d), monday: this.dm(d + 1) };
  });

  private period(b: { start: DayNo; end: DayNo }): string {
    return `${this.short(b.start)} – ${this.short(b.end)}`;
  }

  /** Giorni di ferie raggruppati per mese: «27, 28, 29, 30, 31 dic · 3, 4, 5 gen». */
  private leaveText(leave: DayNo[]): string {
    const groups: { month: string; days: string[] }[] = [];
    for (const d of leave) {
      const month = this.fmt(d, { month: 'short', year: undefined });
      const day = this.fmt(d, { day: 'numeric' });
      const last = groups[groups.length - 1];
      if (last && last.month === month) last.days.push(day);
      else groups.push({ month, days: [day] });
    }
    return groups.map((g) => `${g.days.join(', ')} ${g.month}`).join(' · ');
  }

  private bridgeRow(b: Bridge) {
    return {
      id: `${b.start}-${b.end}`,
      leave: b.leaveCount,
      free: b.free,
      period: this.period(b),
      leaveDays: this.leaveText(b.leave),
      holidays: b.holidays.map((k) => this.i18n.t('pf.h.' + k)).join(', '),
      ratio: (Math.round(b.ratio * 100) / 100).toLocaleString(this.locale()),
    };
  }

  protected readonly classicRows = computed(() =>
    classicBridges(this.year()).map((c) => ({
      id: c.holiday.iso,
      name: this.i18n.t('pf.h.' + c.holiday.key),
      leave: this.short(c.leave),
      free: c.free,
      period: this.period(c),
    })),
  );
  protected readonly comboRows = computed(() => leaveCombinations(this.year()).map((b) => this.bridgeRow(b)));
  protected readonly bestRows = computed(() => bestBridges(this.year()).map((b) => this.bridgeRow(b)));

  protected readonly workRows = computed(() =>
    this.months().months.map((m) => ({
      month: this.fmt(toDay(this.year(), m.month), { month: 'long' }),
      weekdays: m.weekdays,
      holidays: m.holidaysOnWeekdays,
      workdays: m.workdays,
    })),
  );
  protected readonly workTotal = computed(() => this.months().total);

  /** Riepilogo "In breve". */
  protected readonly brief = computed(() => {
    const t = (k: string, p?: Record<string, string | number>) => this.i18n.t(k, p);
    const hs = this.holidays();
    const onWeek = hs.filter((h) => !h.weekend).length;
    const best = this.bestRows()[0];
    const total = this.workTotal();
    return {
      holidays: t('pf.brief.holidays.v', { n: hs.length, w: onWeek }),
      workdays: t('pf.brief.workdays.v', { n: total.workdays, days: daysInYear(this.year()) }),
      best: best ? t('pf.brief.best.v', { leave: best.leave, free: best.free }) : '',
      bestPeriod: best ? best.period : '',
    };
  });

  constructor() {
    this.i18n.register(PONTI_E_FESTIVITA_DICTIONARIES);
  }

  protected link(year: number): string {
    return this.i18n.link(`${PONTI_E_FESTIVITA_PATH}/${year}`);
  }

  /** Scarica le festività dell'anno come file .ics (eventi di un giorno intero). Tutto nel browser. */
  protected downloadIcs(): void {
    const year = this.year();
    const text = buildIcs({
      year,
      calendarName: this.i18n.t('pf.ics.name', { year }),
      summary: (h) => this.i18n.t('pf.h.' + h.key),
    });
    saveBytes(new Blob([text], { type: 'text/calendar;charset=utf-8' }), `festivita-italia-${year}.ics`, 'text/calendar');
    this.exported.set(this.i18n.t('pf.export.done', { year }));
  }
}

const toDay = (y: number, m: number): DayNo => Math.round(Date.UTC(y, m - 1, 1) / MS_DAY);
